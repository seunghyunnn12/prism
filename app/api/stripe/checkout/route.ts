import { NextRequest, NextResponse } from 'next/server'
import { getStripe } from '@/lib/stripe'
import { createSupabaseAdmin, createSupabaseServer } from '@/lib/supabase/server'

export const runtime = 'nodejs'

/**
 * Create a Stripe Checkout session for the Pro plan and return the URL the
 * client should navigate to. Stripe takes over from there and bounces the
 * user back to /pricing/success or /pricing/cancel afterwards.
 *
 * - Requires the user to be signed in. Anonymous users go through /signup
 *   first (the button on /pricing handles that redirect on the client).
 * - Re-uses the user's existing `stripe_customer_id` if we've ever billed
 *   them before, so subscriptions roll up under one Stripe customer.
 */
export async function POST(req: NextRequest) {
  const supabase = await createSupabaseServer()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json(
      { error: 'unauthenticated', message: '먼저 로그인해주세요.' },
      { status: 401 },
    )
  }

  const priceId = process.env.STRIPE_PRICE_ID_PRO
  if (!priceId) {
    return NextResponse.json(
      {
        error: 'missing_price',
        message: 'STRIPE_PRICE_ID_PRO is not configured on the server.',
      },
      { status: 500 },
    )
  }

  const stripe = getStripe()
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? new URL(req.url).origin

  // Look up an existing customer record for this user. We use the admin
  // client because the row is read-only via RLS for the user themselves.
  const admin = createSupabaseAdmin()
  const { data: sub } = await admin
    .from('subscriptions')
    .select('stripe_customer_id')
    .eq('user_id', user.id)
    .maybeSingle()

  try {
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${appUrl}/pricing/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${appUrl}/pricing?cancelled=1`,
      // Either re-use a known customer or have Stripe create one tagged with
      // the user's email. Either way we'll persist the customer id in the
      // webhook handler.
      ...(sub?.stripe_customer_id
        ? { customer: sub.stripe_customer_id }
        : {
            customer_email: user.email ?? undefined,
          }),
      // Map back to our user in the webhook (Stripe returns this verbatim).
      client_reference_id: user.id,
      subscription_data: {
        metadata: { user_id: user.id },
      },
      allow_promotion_codes: true,
    })

    if (!session.url) {
      return NextResponse.json(
        { error: 'no_url', message: 'Stripe did not return a checkout URL.' },
        { status: 500 },
      )
    }
    return NextResponse.json({ url: session.url })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    console.error('[stripe/checkout] failed', err)
    return NextResponse.json(
      { error: 'checkout_failed', message },
      { status: 500 },
    )
  }
}
