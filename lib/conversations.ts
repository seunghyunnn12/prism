/**
 * Conversation list — metadata storage.
 *
 * Two storage keys back this module:
 *
 *   - `prism:conversations` → Conversation[] (newest first)
 *   - `prism:active-conversation` → string (id)
 *
 * The actual messages for each conversation live at a per-conversation key
 * (`prism:chat:<id>`) and are managed by `useChat` via its
 * `persistKey` option. This split keeps the list cheap to load (no message
 * bodies) and lets `useChat` stay focused on streaming logic.
 */

const LIST_KEY = 'prism:conversations'
const ACTIVE_KEY = 'prism:active-conversation'
const MESSAGES_KEY_PREFIX = 'prism:chat:'

export interface Conversation {
  id: string
  /** Auto-derived from the first user message; '' until that exists. */
  title: string
  /** Unix ms timestamps. */
  createdAt: number
  updatedAt: number
}

export function messagesKeyFor(conversationId: string): string {
  return `${MESSAGES_KEY_PREFIX}${conversationId}`
}

export function makeConversationId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

export function loadConversations(): Conversation[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(LIST_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isPlausibleConversation)
  } catch {
    return []
  }
}

export function saveConversations(list: Conversation[]): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(LIST_KEY, JSON.stringify(list))
  } catch {
    /* quota / unavailable — drop silently */
  }
}

export function loadActiveId(): string | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage.getItem(ACTIVE_KEY)
  } catch {
    return null
  }
}

export function saveActiveId(id: string | null): void {
  if (typeof window === 'undefined') return
  try {
    if (id === null) window.localStorage.removeItem(ACTIVE_KEY)
    else window.localStorage.setItem(ACTIVE_KEY, id)
  } catch {
    /* ignore */
  }
}

export function clearMessagesFor(conversationId: string): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(messagesKeyFor(conversationId))
  } catch {
    /* ignore */
  }
}

/** Pick a short title from the first user message — clipped to 40 chars. */
export function deriveTitle(firstUserMessage: string): string {
  const trimmed = firstUserMessage.trim().replace(/\s+/g, ' ')
  if (trimmed.length === 0) return ''
  if (trimmed.length <= 40) return trimmed
  return trimmed.slice(0, 39).trimEnd() + '…'
}

function isPlausibleConversation(value: unknown): value is Conversation {
  if (!value || typeof value !== 'object') return false
  const v = value as Record<string, unknown>
  return (
    typeof v.id === 'string' &&
    typeof v.title === 'string' &&
    typeof v.createdAt === 'number' &&
    typeof v.updatedAt === 'number'
  )
}
