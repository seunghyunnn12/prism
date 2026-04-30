/**
 * Per-million-token USD prices for the models we currently call.
 *
 * NOTE: prices are point-in-time estimates. Verify against each provider's
 * pricing page before relying on these for billing. They are accurate enough
 * for an in-app spend indicator but are not authoritative.
 *
 *   - Anthropic: https://www.anthropic.com/pricing
 *   - OpenAI:    https://openai.com/api/pricing/
 *   - Google AI: https://ai.google.dev/pricing
 */

import type { ProviderId } from './api-keys'

export interface ModelPricing {
  /** USD per 1M input tokens. */
  input: number
  /** USD per 1M output tokens. */
  output: number
}

export const MODEL_PRICING: Record<string, ModelPricing> = {
  // Anthropic — official pricing page (verify before billing-grade use).
  'claude-opus-4-7': { input: 5, output: 25 },
  'claude-opus-4-6': { input: 5, output: 25 },
  'claude-sonnet-4-6': { input: 3, output: 15 },
  'claude-haiku-4-5': { input: 1, output: 5 },

  // OpenAI — estimate; treat as approximate.
  'gpt-5': { input: 1.25, output: 10 },
  'gpt-4o': { input: 2.5, output: 10 },

  // Google — Gemini 2.5 Pro tier 1 (≤200k input).
  'gemini-2.5-pro': { input: 1.25, output: 10 },
  'gemini-2.0-flash': { input: 0.1, output: 0.4 },
}

/**
 * The model ID each provider currently dispatches to in `/api/chat`.
 * Keep in sync with the per-provider stream functions in
 * `app/api/chat/route.ts`.
 */
export const PROVIDER_DEFAULT_MODEL: Record<ProviderId, string> = {
  claude: 'claude-opus-4-7',
  chatgpt: 'gpt-5',
  gemini: 'gemini-2.5-pro',
  // No backend support yet — placeholder rows so the type is exhaustive.
  grok: 'grok-4',
  perplexity: 'sonar-pro',
}

export interface UsageLike {
  inputTokens: number
  outputTokens: number
}

/** Calculate the USD cost for a single (model, usage) pair. */
export function costFor(modelId: string, usage: UsageLike): number {
  const p = MODEL_PRICING[modelId]
  if (!p) return 0
  return (usage.inputTokens * p.input + usage.outputTokens * p.output) / 1_000_000
}

export function costForProvider(providerId: ProviderId, usage: UsageLike): number {
  return costFor(PROVIDER_DEFAULT_MODEL[providerId], usage)
}
