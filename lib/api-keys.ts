/**
 * BYOK (Bring Your Own Key) storage.
 *
 * Keys live in localStorage on the user's device. They are sent per-request
 * to our server proxy (/api/chat), which forwards them to the upstream
 * provider and never persists them. This is the dev/MVP approach; a future
 * iteration will move to subscription + server-side managed keys.
 */

/**
 * Keep this in sync with the IDs in `lib/ai-providers.ts`. We use an explicit
 * literal union (rather than deriving it from the array) because the provider
 * array is typed as `AIProvider[]`, which widens `id` to `string`.
 */
export type ProviderId = 'claude' | 'chatgpt' | 'gemini' | 'grok' | 'perplexity'

const KNOWN_PROVIDER_IDS: readonly ProviderId[] = [
  'claude',
  'chatgpt',
  'gemini',
  'grok',
  'perplexity',
]

export function isProviderId(value: unknown): value is ProviderId {
  return typeof value === 'string' && (KNOWN_PROVIDER_IDS as readonly string[]).includes(value)
}

const STORAGE_PREFIX = 'prism:api-key:'

function storageKey(providerId: ProviderId): string {
  return `${STORAGE_PREFIX}${providerId}`
}

export function getApiKey(providerId: ProviderId): string | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage.getItem(storageKey(providerId))
  } catch {
    return null
  }
}

export function setApiKey(providerId: ProviderId, key: string): void {
  if (typeof window === 'undefined') return
  const trimmed = key.trim()
  try {
    if (trimmed.length === 0) {
      window.localStorage.removeItem(storageKey(providerId))
    } else {
      window.localStorage.setItem(storageKey(providerId), trimmed)
    }
  } catch {
    /* localStorage unavailable (private mode, quota) — silently no-op */
  }
}

export function clearApiKey(providerId: ProviderId): void {
  setApiKey(providerId, '')
}

export function hasApiKey(providerId: ProviderId): boolean {
  const k = getApiKey(providerId)
  return k !== null && k.length > 0
}

export function maskApiKey(key: string): string {
  if (key.length <= 8) return '••••••••'
  return `${key.slice(0, 4)}••••${key.slice(-4)}`
}
