'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { getProvider, type Message } from '@/lib/ai-providers'
import { getApiKey, isProviderId, type ProviderId } from '@/lib/api-keys'

interface ChatTurnError {
  message: string
  status?: number
}

interface UseChatOptions {
  initialMessages?: Message[]
  /** Override the default Korean-first system prompt. Pass `null` to disable. */
  system?: string | null
  /**
   * localStorage key for persisting messages across reloads. Pass `null` to
   * opt out. Default: 'prism:chat'. Persistence is best-effort —
   * if storage is unavailable (private browsing, quota), the hook silently
   * runs in memory only.
   */
  persistKey?: string | null
  /**
   * Called when a managed-key flow's `done` event surfaces a fresh credit
   * balance. The auth-state hook uses this to update the in-app counter
   * without an extra round-trip to Supabase.
   */
  onCreditsUpdate?: (remaining: number) => void
}

/**
 * Korean-first default. We ask the model to mirror the user's language and
 * default to Korean (한국어) when the input language is ambiguous, since
 * Prism launches in Korea first. Concise + direct because the chat
 * UI shows responses inline rather than as long-form articles.
 */
const DEFAULT_SYSTEM_PROMPT =
  "Respond in the user's language. Default to Korean (한국어) when the language is ambiguous. Be concise and direct. When showing code, use fenced code blocks with the correct language tag."

/** How a single send distributes the user message across providers. */
export type ChatMode = 'parallel' | 'debate' | 'pipeline'

interface UseChatResult {
  messages: Message[]
  isStreaming: boolean
  error: ChatTurnError | null
  /**
   * Send `text` to one or more providers.
   *
   * - 'parallel' (default): every provider receives the same user turn and
   *   streams concurrently into its own column.
   * - 'debate': providers respond sequentially. Each non-first provider sees
   *   the prior in-round responses appended to its user turn, plus debate
   *   framing (critique/extend rather than restate). Prior providers are
   *   linked via `references`.
   * - 'pipeline': providers run sequentially as a refinement chain. Each step
   *   receives the IMMEDIATELY previous step's output and produces an improved
   *   version (not commentary). The final step's output is the finished result.
   */
  send: (
    text: string,
    providerIds: ProviderId[],
    mode?: ChatMode,
  ) => Promise<void>
  /**
   * Re-stream a single AI message in place. Used by the per-message Retry
   * button to recover an errored / cancelled response without losing the
   * surrounding conversation.
   *
   * The retry replays the original user message to the same provider with
   * that provider's own history. For debate/pipeline messages, the cross-AI
   * framing is NOT reconstructed — the retry behaves like a single-provider
   * regeneration of the underlying question. This is intentional for MVP:
   * deterministic and simple; users can re-send the whole turn if they need
   * the full debate orchestration again.
   */
  retry: (aiMessageId: string) => Promise<void>
  /** Abort all in-flight streams without clearing the message history. */
  cancel: () => void
  reset: () => void
  clearError: () => void
}

/**
 * Solo + Parallel chat hook.
 *
 * - 1 provider: classic solo turn.
 * - N providers (≥2): one user message + N parallel streams, each with its own
 *   AI message tagged with a shared `turnId` so the renderer can group them
 *   into a side-by-side row.
 *
 * History per provider: each provider only sees user turns + its OWN past
 * replies. Cross-provider mixing is filtered out so we never feed Claude a
 * previous Gemini reply as if it were Claude's own.
 */
const DEFAULT_PERSIST_KEY = 'prism:chat'

export function useChat(options: UseChatOptions = {}): UseChatResult {
  const [messages, setMessages] = useState<Message[]>(options.initialMessages ?? [])
  const [isStreaming, setIsStreaming] = useState(false)
  const [error, setError] = useState<ChatTurnError | null>(null)
  const abortControllersRef = useRef<AbortController[]>([])

  // `null` explicitly disables the system prompt. `undefined` falls back to default.
  const systemPrompt =
    options.system === null
      ? undefined
      : (options.system ?? DEFAULT_SYSTEM_PROMPT)

  // Pull through to streamOne — capture in a ref so a reference change
  // to the callback doesn't recreate `send`.
  const onCreditsUpdateRef = useRef(options.onCreditsUpdate)
  onCreditsUpdateRef.current = options.onCreditsUpdate

  // localStorage key — `null` opts out entirely.
  const persistKey =
    options.persistKey === null
      ? null
      : (options.persistKey ?? DEFAULT_PERSIST_KEY)
  // Track which key we've already hydrated for, so when `persistKey` changes
  // (the user switches conversations) we re-hydrate exactly once for the new
  // key without thrashing storage.
  const hydratedForKeyRef = useRef<string | null | 'pending'>('pending')

  // Restore on mount AND whenever `persistKey` changes. On switch we abort
  // any in-flight stream because its message ids belong to the previous
  // conversation and would land in the wrong storage bucket otherwise.
  useEffect(() => {
    // Switch path — cancel anything still running for the previous key.
    if (
      hydratedForKeyRef.current !== 'pending' &&
      hydratedForKeyRef.current !== persistKey
    ) {
      abortControllersRef.current.forEach((c) => c.abort())
      abortControllersRef.current = []
      setIsStreaming(false)
      setError(null)
    }

    if (!persistKey || typeof window === 'undefined') {
      setMessages([])
      hydratedForKeyRef.current = persistKey ?? null
      return
    }

    let next: Message[] = []
    try {
      const raw = window.localStorage.getItem(persistKey)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed)) {
          const cleaned: Message[] = parsed.filter(
            (m: unknown): m is Message => isPlausibleMessage(m),
          )
          next = cleaned.map((m) =>
            m.role === 'ai' &&
            (m.status === 'thinking' || m.status === 'responding')
              ? {
                  ...m,
                  status: 'complete' as const,
                  content: m.content || '[cancelled]',
                }
              : m,
          )
        }
      }
    } catch {
      /* malformed JSON or storage error — start clean */
    }
    setMessages(next)
    hydratedForKeyRef.current = persistKey
  }, [persistKey])

  // Persist on change. Skip until hydration for the current key completes,
  // so we never blow away storage with an empty-array initial state.
  useEffect(() => {
    if (!persistKey || typeof window === 'undefined') return
    if (hydratedForKeyRef.current !== persistKey) return
    try {
      window.localStorage.setItem(persistKey, JSON.stringify(messages))
    } catch {
      /* storage full / unavailable — drop silently */
    }
  }, [messages, persistKey])

  // We use a ref-mirror of the message list so `streamOne` can read the
  // history at the moment the request starts without depending on a stale
  // closure. `setMessages` is the source of truth for renders.
  const messagesRef = useRef<Message[]>(messages)
  messagesRef.current = messages

  const updateMessage = useCallback(
    (id: string, updater: (msg: Message) => Message) => {
      setMessages((prev) => prev.map((m) => (m.id === id ? updater(m) : m)))
    },
    [],
  )

  const send = useCallback(
    async (text: string, providerIds: ProviderId[], mode: ChatMode = 'parallel') => {
      const trimmed = text.trim()
      if (trimmed.length === 0 || isStreaming) return
      if (providerIds.length === 0) {
        setError({ message: 'Select at least one AI before sending.' })
        return
      }

      // Validate keys upfront so the user sees one clear error instead of N
      // racing failures partway through.
      const missing = providerIds.filter((p) => !getApiKey(p))
      if (missing.length > 0) {
        const names = missing.map((p) => getProvider(p)?.name ?? p).join(', ')
        setError({
          message: `${names} API key${missing.length > 1 ? 's are' : ' is'} not set. Open Settings to add.`,
        })
        return
      }

      setError(null)

      const now = new Date()
      const timestamp = now.toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
      })
      // Parallel groups by turnId; debate keeps each bubble separate (sequential
      // single-column rendering).
      const turnId =
        mode === 'parallel' && providerIds.length > 1 ? makeId() : undefined

      const userMessage: Message = {
        id: makeId(),
        role: 'user',
        content: trimmed,
        timestamp,
      }
      const aiMessageIds = providerIds.map(() => makeId())
      const totalSteps = providerIds.length
      const aiMessages: Message[] = providerIds.map((providerId, i) => ({
        id: aiMessageIds[i],
        role: 'ai',
        providerId,
        content: '',
        status: 'thinking',
        timestamp,
        turnId,
        // Debate links back to ALL prior speakers; pipeline only to the
        // immediate previous step. MessageBubble renders this as "replying
        // to X" / "building on X".
        references:
          i === 0
            ? undefined
            : mode === 'debate'
              ? aiMessageIds.slice(0, i)
              : mode === 'pipeline'
                ? [aiMessageIds[i - 1]]
                : undefined,
        // Step indicator only matters for pipeline (where order = workflow).
        pipelineStep:
          mode === 'pipeline' ? { current: i + 1, total: totalSteps } : undefined,
      }))

      setMessages((prev) => [...prev, userMessage, ...aiMessages])
      setIsStreaming(true)
      abortControllersRef.current = []

      try {
        if (mode === 'debate' || mode === 'pipeline') {
          // Sequential. We pull prior responses from the latest messages
          // snapshot via messagesRef rather than capturing here, because
          // earlier streams keep updating until their own setMessages flushes.
          for (let i = 0; i < providerIds.length; i++) {
            const userTextForTurn =
              i === 0
                ? trimmed
                : mode === 'debate'
                  ? buildDebateUserMessage(
                      trimmed,
                      aiMessageIds.slice(0, i),
                      () => messagesRef.current,
                    )
                  : buildPipelineUserMessage(
                      trimmed,
                      aiMessageIds[i - 1], // immediate previous step only
                      () => messagesRef.current,
                    )
            await streamOne({
              providerId: providerIds[i],
              userText: userTextForTurn,
              system: systemPrompt,
              aiMessageId: aiMessageIds[i],
              currentUserMessageId: userMessage.id,
              registerAbort: (controller) => {
                abortControllersRef.current.push(controller)
              },
              getHistory: () => messagesRef.current,
              updateMessage,
              setError,
              onCreditsUpdate: (n) => onCreditsUpdateRef.current?.(n),
            })
          }
        } else {
          // Parallel: fan out concurrently.
          await Promise.all(
            providerIds.map((providerId, i) =>
              streamOne({
                providerId,
                userText: trimmed,
                system: systemPrompt,
                aiMessageId: aiMessageIds[i],
                currentUserMessageId: userMessage.id,
                registerAbort: (controller) => {
                  abortControllersRef.current.push(controller)
                },
                getHistory: () => messagesRef.current,
                updateMessage,
                setError,
                onCreditsUpdate: (n) => onCreditsUpdateRef.current?.(n),
              }),
            ),
          )
        }
      } finally {
        setIsStreaming(false)
        abortControllersRef.current = []
      }
    },
    [isStreaming, systemPrompt, updateMessage],
  )

  const cancel = useCallback(() => {
    if (abortControllersRef.current.length === 0) return
    abortControllersRef.current.forEach((c) => c.abort())
    abortControllersRef.current = []
  }, [])

  const retry = useCallback(
    async (aiMessageId: string) => {
      if (isStreaming) return
      const all = messagesRef.current
      const idx = all.findIndex((m) => m.id === aiMessageId)
      if (idx < 0) return
      const aiMsg = all[idx]
      if (aiMsg.role !== 'ai' || !aiMsg.providerId) return
      const providerId = aiMsg.providerId
      if (!isProviderId(providerId)) return

      // The user message that triggered this turn — the most recent user
      // message *before* this AI message in the list.
      let userMsg: Message | undefined
      for (let i = idx - 1; i >= 0; i--) {
        if (all[i].role === 'user') {
          userMsg = all[i]
          break
        }
      }
      if (!userMsg) return

      const apiKey = getApiKey(providerId)
      if (!apiKey) {
        const provider = getProvider(providerId)
        setError({
          message: `${provider?.name ?? providerId} API key is not set. Open Settings to add one.`,
        })
        return
      }

      setError(null)

      // Reset the existing message in place — clear content, mark thinking.
      // Keep the same id so any UI reference (refs, scroll) stays stable.
      updateMessage(aiMessageId, (m) => ({
        ...m,
        content: '',
        status: 'thinking',
        usage: undefined,
      }))

      setIsStreaming(true)
      abortControllersRef.current = []

      try {
        await streamOne({
          providerId,
          userText: userMsg.content,
          system: systemPrompt,
          aiMessageId,
          currentUserMessageId: userMsg.id,
          registerAbort: (controller) => {
            abortControllersRef.current.push(controller)
          },
          getHistory: () => messagesRef.current,
          updateMessage,
          setError,
          onCreditsUpdate: (n) => onCreditsUpdateRef.current?.(n),
        })
      } finally {
        setIsStreaming(false)
        abortControllersRef.current = []
      }
    },
    [isStreaming, systemPrompt, updateMessage],
  )

  const reset = useCallback(() => {
    abortControllersRef.current.forEach((c) => c.abort())
    abortControllersRef.current = []
    setMessages([])
    setError(null)
    setIsStreaming(false)
    if (persistKey && typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(persistKey)
      } catch {
        /* ignore */
      }
    }
  }, [persistKey])

  const clearError = useCallback(() => setError(null), [])

  return { messages, isStreaming, error, send, retry, cancel, reset, clearError }
}

// ---------- per-provider streaming ----------

interface StreamOneArgs {
  providerId: ProviderId
  userText: string
  system?: string
  aiMessageId: string
  /**
   * The id of the user message added for this round. We omit it from the
   * history-derived wire payload so we can replace it with `userText`
   * (which may be enriched in debate mode) without duplicating the turn.
   */
  currentUserMessageId: string
  registerAbort: (controller: AbortController) => void
  getHistory: () => Message[]
  updateMessage: (id: string, updater: (msg: Message) => Message) => void
  setError: (e: ChatTurnError) => void
  onCreditsUpdate?: (remaining: number) => void
}

async function streamOne({
  providerId,
  userText,
  system,
  aiMessageId,
  currentUserMessageId,
  registerAbort,
  getHistory,
  updateMessage,
  setError,
  onCreditsUpdate,
}: StreamOneArgs): Promise<void> {
  const apiKey = getApiKey(providerId)
  if (!apiKey) {
    // Should not normally hit — the caller validates upfront — but be safe.
    updateMessage(aiMessageId, (m) => ({
      ...m,
      content: '[error] API key missing',
      status: 'complete',
    }))
    return
  }

  const wirePayload = [
    ...buildWireMessages(getHistory(), providerId, currentUserMessageId),
    { role: 'user' as const, content: userText },
  ]

  const controller = new AbortController()
  registerAbort(controller)

  try {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        providerId,
        apiKey,
        messages: wirePayload,
        ...(system ? { system } : {}),
      }),
      signal: controller.signal,
    })

    if (!response.ok || !response.body) {
      let details = `Request failed with status ${response.status}`
      try {
        const data = (await response.json()) as { error?: string }
        if (data.error) details = data.error
      } catch {
        /* body wasn't JSON — keep default */
      }
      throw new ChatHttpError(details, response.status)
    }

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let received = ''
    let firstDelta = true

    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })

      let newlineIndex = buffer.indexOf('\n')
      while (newlineIndex !== -1) {
        const line = buffer.slice(0, newlineIndex).trim()
        buffer = buffer.slice(newlineIndex + 1)
        newlineIndex = buffer.indexOf('\n')
        if (line.length === 0) continue

        let event: StreamEvent
        try {
          event = JSON.parse(line) as StreamEvent
        } catch {
          continue
        }

        if (event.type === 'delta') {
          received += event.text
          if (firstDelta) {
            firstDelta = false
            updateMessage(aiMessageId, (m) => ({
              ...m,
              content: received,
              status: 'responding',
            }))
          } else {
            updateMessage(aiMessageId, (m) => ({ ...m, content: received }))
          }
        } else if (event.type === 'error') {
          throw new ChatHttpError(event.message, event.status)
        } else if (event.type === 'done') {
          const usage = event.usage
            ? {
                inputTokens: event.usage.input_tokens,
                outputTokens: event.usage.output_tokens,
              }
            : undefined
          updateMessage(aiMessageId, (m) => ({
            ...m,
            content: received,
            status: 'complete',
            ...(usage ? { usage } : {}),
          }))
          if (typeof event.credits_remaining === 'number') {
            onCreditsUpdate?.(event.credits_remaining)
          }
        }
      }
    }

    // Defensive: if the stream ended without a `done` event, finalize anyway.
    updateMessage(aiMessageId, (m) =>
      m.status === 'complete'
        ? m
        : { ...m, content: received, status: 'complete' },
    )
  } catch (err) {
    // Cancellation is a user-initiated action, not an error worth banner-ing.
    // Mark the in-flight message as cancelled (preserving any partial output)
    // and return without surfacing a banner-level error.
    const isAbort = err instanceof DOMException && err.name === 'AbortError'
    if (isAbort) {
      updateMessage(aiMessageId, (m) => ({
        ...m,
        content: m.content.length > 0 ? `${m.content}\n\n[cancelled]` : '[cancelled]',
        status: 'complete',
      }))
      return
    }

    const turnError: ChatTurnError =
      err instanceof ChatHttpError
        ? { message: err.message, status: err.status }
        : { message: err instanceof Error ? err.message : 'Unknown error' }

    setError(turnError)
    updateMessage(aiMessageId, (m) => ({
      ...m,
      content: m.content || `[error] ${turnError.message}`,
      status: 'complete',
    }))
  }
}

// ---------- helpers ----------

type StreamEvent =
  | { type: 'delta'; text: string }
  | {
      type: 'done'
      stopReason: string | null
      usage: { input_tokens: number; output_tokens: number } | null
      credits_charged?: number
      credits_remaining?: number | null
    }
  | { type: 'error'; message: string; status?: number }

class ChatHttpError extends Error {
  status?: number
  constructor(message: string, status?: number) {
    super(message)
    this.name = 'ChatHttpError'
    this.status = status
  }
}

function makeId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

/**
 * Loose runtime shape check for messages restored from localStorage. We
 * never trust storage blindly — a previous version of the app could have
 * written a different shape, or a user could have hand-edited the value.
 */
function isPlausibleMessage(value: unknown): value is Message {
  if (!value || typeof value !== 'object') return false
  const v = value as Record<string, unknown>
  if (typeof v.id !== 'string' || typeof v.content !== 'string') return false
  if (typeof v.timestamp !== 'string') return false
  if (v.role !== 'user' && v.role !== 'ai') return false
  return true
}

/**
 * Convert visible messages to wire format for `targetProviderId`.
 *
 * Only assistant turns from the *same* provider are kept. Cross-provider
 * mixing produces nonsensical "as I mentioned…" callbacks and degrades
 * coherence. Errored or in-flight AI turns are also dropped.
 */
function buildWireMessages(
  messages: Message[],
  targetProviderId: ProviderId,
  skipMessageId?: string,
): Array<{ role: 'user' | 'assistant'; content: string }> {
  const wire: Array<{ role: 'user' | 'assistant'; content: string }> = []
  for (const m of messages) {
    if (skipMessageId && m.id === skipMessageId) continue
    if (m.role === 'user') {
      wire.push({ role: 'user', content: m.content })
    } else if (
      m.role === 'ai' &&
      m.providerId === targetProviderId &&
      m.status === 'complete' &&
      m.content.length > 0 &&
      !m.content.startsWith('[error]') &&
      !m.content.startsWith('[cancelled]')
    ) {
      wire.push({ role: 'assistant', content: m.content })
    }
  }
  return wire
}

/**
 * Build a user message for a debate participant that includes the prior
 * speakers' responses inline. The wire shape stays simple — single user
 * turn with framing — instead of injecting fake assistant turns that the
 * model would mistake for its own past output.
 */
function buildDebateUserMessage(
  originalQuestion: string,
  priorAiMessageIds: string[],
  getMessages: () => Message[],
): string {
  const all = getMessages()
  const blocks: string[] = []
  for (const id of priorAiMessageIds) {
    const m = all.find((x) => x.id === id)
    if (!m || m.role !== 'ai' || !m.providerId) continue
    if (m.content.length === 0 || m.content.startsWith('[error]') || m.content.startsWith('[cancelled]')) {
      continue
    }
    const provider = getProvider(m.providerId)
    blocks.push(`[${provider?.name ?? m.providerId}]\n${m.content.trim()}`)
  }

  if (blocks.length === 0) return originalQuestion

  return [
    `Question:`,
    originalQuestion,
    ``,
    `Other AIs have already responded to the same question. Their answers:`,
    ``,
    blocks.join('\n\n---\n\n'),
    ``,
    `---`,
    ``,
    `Now give your own response. Treat this as a debate: critique points you disagree with (cite the AI by name), fill in what they missed, and add a fresh angle. Do NOT just restate their points. Stay in the user's language (default Korean if ambiguous).`,
  ].join('\n')
}

/**
 * Build a user message for a pipeline step. Each step transforms the
 * IMMEDIATELY previous step's output, not all prior steps. The previous
 * output is the working state — the new step refines it and emits a
 * complete improved version (not commentary on the previous step).
 */
function buildPipelineUserMessage(
  originalRequest: string,
  previousAiMessageId: string,
  getMessages: () => Message[],
): string {
  const all = getMessages()
  const previous = all.find((x) => x.id === previousAiMessageId)
  if (
    !previous ||
    previous.role !== 'ai' ||
    !previous.providerId ||
    previous.content.length === 0 ||
    previous.content.startsWith('[error]') ||
    previous.content.startsWith('[cancelled]')
  ) {
    // Previous step failed or was cancelled — fall back to the original
    // request so this step can still attempt the work from scratch.
    return originalRequest
  }

  const prevName = getProvider(previous.providerId)?.name ?? previous.providerId

  return [
    `Original user request:`,
    originalRequest,
    ``,
    `Previous step (${prevName}) produced:`,
    ``,
    previous.content.trim(),
    ``,
    `---`,
    ``,
    `This is a pipeline. Take the previous step's output and produce an improved version. You can refine clarity, fix errors, fill in missing context, restructure, or polish phrasing — whichever improvements the work most needs. Output the COMPLETE improved result, not commentary on the previous step. Stay in the user's language (default Korean if ambiguous).`,
  ].join('\n')
}
