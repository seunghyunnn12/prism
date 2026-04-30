import { NextRequest } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import OpenAI from 'openai'
import { GoogleGenAI } from '@google/genai'
import { z } from 'zod'

/**
 * Multi-provider chat proxy.
 *
 * Wire format (request → server):
 *   { providerId: 'claude' | 'chatgpt' | 'gemini',
 *     apiKey: string,
 *     messages: [{ role: 'user' | 'assistant', content: string }] }
 *
 * Wire format (server → client, NDJSON):
 *   one event per line, in order:
 *     { type: 'delta',  text: string } * N
 *     { type: 'done',   stopReason, usage }   ← exactly one
 *     { type: 'error',  message, status? }   ← in place of done on failure
 *
 * The user's API key never leaves their device except in this single request.
 * We do not log it, store it, or echo it in any response.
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
  apiKey: z.string().min(1, 'API key is required'),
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

  const { providerId, apiKey, messages, system } = parsed.data

  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: StreamEvent) => {
        controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'))
      }

      try {
        const onDelta = (text: string) => send({ type: 'delta', text })
        const done = await dispatch(providerId, { apiKey, messages, system, onDelta })
        send({ type: 'done', ...done })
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
