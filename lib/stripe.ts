import Stripe from 'stripe'

/**
 * Server-side Stripe client. Constructed lazily so the app still boots
 * (in pure-BYOK guest mode) without STRIPE_SECRET_KEY set.
 */
let cached: Stripe | null = null

export function getStripe(): Stripe {
  if (cached) return cached
  const secret = process.env.STRIPE_SECRET_KEY
  if (!secret) {
    throw new Error(
      'Stripe is not configured: set STRIPE_SECRET_KEY in your environment.',
    )
  }
  cached = new Stripe(secret, {
    // Pin a known API version. Update this consciously when migrating.
    apiVersion: '2026-04-22.dahlia',
    typescript: true,
  })
  return cached
}

export const PLAN_CREDIT_GRANTS = {
  free: 100,
  pro: 5000,
  team: 25000,
} as const

export type Plan = keyof typeof PLAN_CREDIT_GRANTS
