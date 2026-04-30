import { costFor, PROVIDER_DEFAULT_MODEL } from './pricing'
import type { ProviderId } from './api-keys'

/**
 * Convert raw token usage into a credit charge.
 *
 * Pricing model: 1 credit ≈ $0.0005 USD spend (i.e. 2,000 credits ≈ $1).
 * That gives us round numbers in the UI ("Pro: 5,000 credits / month")
 * while staying close to the underlying cost. We add a 30% margin on top
 * of the raw provider cost so the company isn't running at break-even on
 * input + output alone (no overhead for infra/support/free tier).
 *
 * Tweak these constants when you finalize pricing.
 */
const CREDIT_USD_VALUE = 0.0005 // 1 credit = $0.0005
const MARGIN_MULTIPLIER = 1.3

export function creditsFor(
  providerId: ProviderId,
  usage: { inputTokens: number; outputTokens: number },
): number {
  const model = PROVIDER_DEFAULT_MODEL[providerId]
  if (!model) return 0
  const baseCostUsd = costFor(model, usage)
  const adjusted = baseCostUsd * MARGIN_MULTIPLIER
  // Round up — never charge less than 1 credit if there was any spend at all.
  return Math.max(1, Math.ceil(adjusted / CREDIT_USD_VALUE))
}

/**
 * Conservative pre-flight estimate for credit reservation. We don't know
 * the output length until streaming finishes, so we assume a "typical" cap
 * (per-mode) and pre-check against the user's balance. The actual debit
 * after the fact uses real usage numbers.
 */
export function estimateMaxCreditsForTurn(
  providerId: ProviderId,
  inputTokens: number,
  expectedOutputCap = 4000,
): number {
  return creditsFor(providerId, {
    inputTokens,
    outputTokens: expectedOutputCap,
  })
}
