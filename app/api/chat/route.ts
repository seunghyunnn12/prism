import { NextRequest } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import OpenAI from 'openai'
import { GoogleGenAI } from '@google/genai'
import { z } from 'zod'
import { resolveChatContext, type ChatContext } from '@/lib/supabase/auth-context'
import { createSupabaseAdmin, createSupabaseServer } from '@/lib/supabase/server'
import { creditsFor, estimateMaxCreditsForTurn } from '@/lib/credits'
import { costFor, PROVIDER_DEFAULT_MODEL } from '@/lib/pricing'

/**
 * Multi-provider chat proxy.
 *
 * Two execution modes:
 *
 *  1. **Guest / BYOK** — request body carries an `apiKey`. We forward to the
 *     upstream provider with that key. Same as Phase 1.
 *  2. **Authenticated + paid** — request comes from a logged-in user with an
 *     active paid plan. We ignore any client-supplied apiKey and use the
 *     server-managed master key from env. Credits are debited atomically via
 *     the `consume_credits` RPC, and a row is appended to `usage_logs`.
 *
 * Free-plan users are also "authenticated" but get the same monthly credit
 * pool granted at signup. They run through the managed-key path too.
 *
 * Wire format (request → server):
 *   { providerId, apiKey?, messages, system? }
 *   - apiKey is required for guests, ignored for paid users.
 *
 * Wire format (server → client, NDJSON):
 *     { type: 'delta',  text } * N
 *     { type: 'done',   stopReason, usage }
 *     { type: 'error',  message, status? }     ← in place of done on failure
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const PROVIDER_IDS = ['claude', 'chatgpt', 'gemini'] as const
type ProviderId = (typeof PROVIDER_IDS)[number]

const MessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().min(1),
})
type WireMessage = z.infer<typeof MessageSchema>

const ChatRequestSchema = z.object({
  providerId: z.enum(PROVIDER_IDS),
  /** Optional — guests must supply, paid users have it ignored. */
  apiKey: z.string().min(1).optional(),
  messages: z.array(MessageSchema).min(1, 'messages must contain at least one entry'),
  /**
   * Optional system instruction. Each provider receives it in its native
   * shape (Anthropic `system`, OpenAI prepended system message, Google
   * `systemInstruction`).
   */
  system: z.string().max(10_000).optional(),
})

type StreamEvent =
  | { type: 'delta'; text: string }
  | {
      type: 'done'
      stopReason: string | null
      usage: { input_tokens: number; output_tokens: number } | null
      /** Set on managed-key flows. */
      credits_charged?: number
      credits_remaining?: number | null
    }
  | { type: 'error'; message: string; status?: number }

type DoneInfo = {
  stopReason: string | null
  usage: { input_tokens: number; output_tokens: number } | null
}
type ProviderArgs = {
  apiKey: string
  messages: WireMessage[]
  system?: string
  onDelta: (text: string) => void
}

// ---------- route handler ----------

export async function POST(req: NextRequest): Promise<Response> {
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const parsed = ChatRequestSchema.safeParse(body)
  if (!parsed.success) {
    return Response.json(
      { error: 'Invalid request', issues: parsed.error.issues },
      { status: 400 },
    )
  }

  const { providerId, apiKey: byokKey, messages, system } = parsed.data

  // Decide which key to use. Authenticated users with an active subscription
  // (free or paid) draw from the server's managed key + credit pool; guests
  // must supply their own key.
  const ctx = await resolveChatContext()
  const resolved = resolveKey(providerId, byokKey, ctx)
  if ('error' in resolved) {
    return Response.json(resolved.error, { status: resolved.status })
  }
  const { apiKey, source } = resolved

  // For managed-key flows, pre-flight-check credits before opening the stream.
  // We use a generous estimate (8k output) — the real debit at the end of
  // the stream uses actual usage.
  if (source === 'managed' && ctx.kind === 'authenticated') {
    const inputApprox = estimateInputTokens(messages, system)
    const reservedNeed = estimateMaxCreditsForTurn(providerId, inputApprox, 8000)
    if (ctx.credits < reservedNeed) {
      return Response.json(
        {
          error: 'insufficient_credits',
          message: `크레딧이 부족합니다. 현재 ${ctx.credits} · 예상 필요 ${reservedNeed}`,
          credits: ctx.credits,
          estimatedRequired: reservedNeed,
        },
        { status: 402 },
      )
    }
  }

  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: StreamEvent) => {
        controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'))
      }

      try {
        const onDelta = (text: string) => send({ type: 'delta', text })
        const done = await dispatch(providerId, { apiKey, messages, system, onDelta })

        // Debit credits + log usage AFTER a successful completion. Failed
        // streams shouldn't burn the user's balance.
        if (
          source === 'managed' &&
          ctx.kind === 'authenticated' &&
          done.usage
        ) {
          const charged = await debitAndLog({
            ctx,
            providerId,
            usage: done.usage,
          })
          // Surface the debit in the `done` event so the client can update
          // the credit display without an extra round-trip.
          send({
            type: 'done',
            ...done,
            credits_charged: charged.credits,
            credits_remaining: charged.remaining,
          } as StreamEvent)
        } else {
          send({ type: 'done', ...done })
        }
      } catch (error) {
        send(toStreamError(error))
      } finally {
        controller.close()
      }
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
    },
  })
}

function dispatch(providerId: ProviderId, args: ProviderArgs): Promise<DoneInfo> {
  switch (providerId) {
    case 'claude':
      return streamClaude(args)
    case 'chatgpt':
      return streamChatGPT(args)
    case 'gemini':
      return streamGemini(args)
  }
}

// ---------- key resolution + credit accounting ----------

const PROVIDER_ENV_VARS: Record<ProviderId, string> = {
  claude: 'ANTHROPIC_API_KEY',
  chatgpt: 'OPENAI_API_KEY',
  gemini: 'GOOGLE_GENAI_API_KEY',
}

type KeyResolution =
  | { apiKey: string; source: 'byok' | 'managed' }
  | {
      error: { error: string; message: string }
      status: number
    }

/**
 * Pick the key to forward to the upstream provider.
 *
 * Authenticated users (free or paid) use the server's master key — the
 * client-supplied apiKey is intentionally ignored even if present, so a
 * paid user can't accidentally exhaust their personal Anthropic quota.
 *
 * Guests must supply a BYOK key. If they don't, we 401 — there's no
 * pure-anon path that bills Prism's master key.
 */
function resolveKey(
  providerId: ProviderId,
  byokKey: string | undefined,
  ctx: ChatContext,
): KeyResolution {
  if (ctx.kind === 'authenticated') {
    const envName = PROVIDER_ENV_VARS[providerId]
    const managed = process.env[envName]
    if (!managed) {
      // Server is mis-configured — this is a 500, not a 402, because the
      // user did everything right.
      return {
        error: {
          error: 'managed_key_unavailable',
          message: `Server is missing ${envName}. The administrator must configure it.`,
        },
        status: 500,
      }
    }
    return { apiKey: managed, source: 'managed' }
  }

  // Guest path
  if (!byokKey) {
    return {
      error: {
        error: 'unauthenticated',
        message: 'API key is required when not signed in.',
      },
      status: 401,
    }
  }
  return { apiKey: byokKey, source: 'byok' }
}

/**
 * Rough input-token estimate for pre-flight credit checks. We use 4 chars
 * per token as an order-of-magnitude approximation that works for both
 * Korean and English. The real billing call after streaming uses the
 * provider's reported `input_tokens`.
 */
function estimateInputTokens(messages: WireMessage[], system?: string): number {
  let chars = (system?.length ?? 0)
  for (const m of messages) chars += m.content.length
  return Math.max(1, Math.ceil(chars / 4))
}

/**
 * Atomically debit credits via the `consume_credits` RPC + append a row to
 * `usage_logs`. Errors are swallowed (logged) — we don't want a billing
 * failure to corrupt the user-facing stream.
 */
async function debitAndLog(args: {
  ctx: Extract<ChatContext, { kind: 'authenticated' }>
  providerId: ProviderId
  usage: { input_tokens: number; output_tokens: number }
}): Promise<{ credits: number; remaining: number | null }> {
  const { ctx, providerId, usage } = args
  const credits = creditsFor(providerId, {
    inputTokens: usage.input_tokens,
    outputTokens: usage.output_tokens,
  })

  let remaining: number | null = null
  try {
    const supabase = await createSupabaseServer()
    const { data } = await supabase.rpc('consume_credits', { amount: credits })
    if (typeof data === 'number') remaining = data
  } catch (err) {
    console.error('[chat] consume_credits failed', err)
  }

  // Audit log via service role (bypasses RLS — usage_logs is read-own-only).
  try {
    const admin = createSupabaseAdmin()
    const model = PROVIDER_DEFAULT_MODEL[providerId]
    const costUsd = costFor(model, {
      inputTokens: usage.input_tokens,
      outputTokens: usage.output_tokens,
    })
    await admin.from('usage_logs').insert({
      user_id: ctx.userId,
      provider_id: providerId,
      model,
      input_tokens: usage.input_tokens,
      output_tokens: usage.output_tokens,
      cost_usd: costUsd,
      credits_charged: credits,
    })
  } catch (err) {
    console.error('[chat] usage_logs insert failed', err)
  }

  return { credits, remaining }
}

// ---------- Claude (Anthropic) ----------

async function streamClaude({
  apiKey,
  messages,
  system,
  onDelta,
}: ProviderArgs): Promise<DoneInfo> {
  const client = new Anthropic({ apiKey })
  const claudeStream = client.messages.stream({
    model: 'claude-opus-4-7',
    max_tokens: 16000,
    ...(system ? { system } : {}),
    messages,
  })

  for await (const event of claudeStream) {
    if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
      onDelta(event.delta.text)
    }
  }

  const final = await claudeStream.finalMessage()
  return {
    stopReason: final.stop_reason,
    usage: final.usage
      ? {
          input_tokens: final.usage.input_tokens,
          output_tokens: final.usage.output_tokens,
        }
      : null,
  }
}

// ---------- ChatGPT (OpenAI) ----------

async function streamChatGPT({
  apiKey,
  messages,
  system,
  onDelta,
}: ProviderArgs): Promise<DoneInfo> {
  const client = new OpenAI({ apiKey })
  const fullMessages = system
    ? [{ role: 'system' as const, content: system }, ...messages]
    : messages
  const completion = await client.chat.completions.create({
    model: 'gpt-5',
    messages: fullMessages,
    stream: true,
    stream_options: { include_usage: true },
  })

  let stopReason: string | null = null
  let usage: DoneInfo['usage'] = null

  for await (const chunk of completion) {
    const choice = chunk.choices[0]
    if (choice?.delta?.content) onDelta(choice.delta.content)
    if (choice?.finish_reason) stopReason = choice.finish_reason
    if (chunk.usage) {
      usage = {
        input_tokens: chunk.usage.prompt_tokens,
        output_tokens: chunk.usage.completion_tokens,
      }
    }
  }

  return { stopReason, usage }
}

// ---------- Gemini (Google) ----------

async function streamGemini({
  apiKey,
  messages,
  system,
  onDelta,
}: ProviderArgs): Promise<DoneInfo> {
  const ai = new GoogleGenAI({ apiKey })

  // Google uses { role: 'user' | 'model', parts: [{text}] }. Convert.
  const contents = messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }))

  const stream = await ai.models.generateContentStream({
    model: 'gemini-2.5-pro',
    contents,
    ...(system ? { config: { systemInstruction: system } } : {}),
  })

  let usage: DoneInfo['usage'] = null
  let finishReason: string | null = null

  for await (const chunk of stream) {
    const text = chunk.text
    if (text) onDelta(text)
    if (chunk.candidates?.[0]?.finishReason) {
      finishReason = chunk.candidates[0].finishReason
    }
    if (chunk.usageMetadata) {
      usage = {
        input_tokens: chunk.usageMetadata.promptTokenCount ?? 0,
        output_tokens: chunk.usageMetadata.candidatesTokenCount ?? 0,
      }
    }
  }

  return { stopReason: finishReason, usage }
}

// ---------- error mapping ----------

function toStreamError(error: unknown): StreamEvent {
  // Anthropic
  if (error instanceof Anthropic.AuthenticationError) {
    return { type: 'error', message: 'Invalid API key', status: 401 }
  }
  if (error instanceof Anthropic.PermissionDeniedError) {
    return {
      type: 'error',
      message: 'API key lacks permission for this model',
      status: 403,
    }
  }
  if (error instanceof Anthropic.NotFoundError) {
    return { type: 'error', message: 'Requested model is unavailable', status: 404 }
  }
  if (error instanceof Anthropic.RateLimitError) {
    return {
      type: 'error',
      message: 'Rate limited — please slow down and try again',
      status: 429,
    }
  }
  if (error instanceof Anthropic.APIError) {
    return { type: 'error', message: error.message, status: error.status }
  }

  // OpenAI
  if (error instanceof OpenAI.AuthenticationError) {
    return { type: 'error', message: 'Invalid API key', status: 401 }
  }
  if (error instanceof OpenAI.PermissionDeniedError) {
    return {
      type: 'error',
      message: 'API key lacks permission for this model',
      status: 403,
    }
  }
  if (error instanceof OpenAI.NotFoundError) {
    return {
      type: 'error',
      message: 'Model not available on this API key',
      status: 404,
    }
  }
  if (error instanceof OpenAI.RateLimitError) {
    return {
      type: 'error',
      message: 'Rate limited — please slow down and try again',
      status: 429,
    }
  }
  if (error instanceof OpenAI.APIError) {
    return { type: 'error', message: error.message, status: error.status }
  }

  // Google Gen AI surfaces upstream errors as a plain Error whose `.message`
  // often embeds the entire HTTP response body as JSON. Detect the common
  // bad-API-key shape, then otherwise trim to keep the surface usable.
  if (error && typeof error === 'object') {
    const e = error as { status?: number; message?: string; name?: string }
    const rawMessage = typeof e.message === 'string' ? e.message : ''

    if (
      /api key/i.test(rawMessage) &&
      /(not valid|invalid|unauthorized|missing|expired)/i.test(rawMessage)
    ) {
      return { type: 'error', message: 'Invalid API key', status: 401 }
    }
    if (/quota/i.test(rawMessage) || /rate/i.test(rawMessage)) {
      return { type: 'error', message: 'Rate limited or quota exceeded', status: 429 }
    }
    if (/not found|unsupported|404/i.test(rawMessage) && /model/i.test(rawMessage)) {
      return { type: 'error', message: 'Requested model is unavailable', status: 404 }
    }

    if (e.status === 401 || e.status === 403) {
      return {
        type: 'error',
        message: 'Invalid or unauthorized API key',
        status: e.status,
      }
    }
    if (e.status === 404) {
      return { type: 'error', message: 'Requested model is unavailable', status: 404 }
    }
    if (e.status === 429) {
      return { type: 'error', message: 'Rate limited', status: 429 }
    }
    if (rawMessage) {
      const trimmed =
        rawMessage.length > 240 ? rawMessage.slice(0, 240) + '…' : rawMessage
      return { type: 'error', message: trimmed, status: e.status }
    }
  }

  const message = error instanceof Error ? error.message : 'Unknown server error'
  return { type: 'error', message }
}
