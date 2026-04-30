import { NextRequest, NextResponse } from 'next/server'
import type Stripe from 'stripe'
import { getStripe, PLAN_CREDIT_GRANTS } from '@/lib/stripe'
import { createSupabaseAdmin } from '@/lib/supabase/server'

export const runtime = 'nodejs'
// Stripe verifies signatures against the raw body, so we MUST disable any
// auto-parsing. Using `force-dynamic` + reading `req.text()` avoids that.
export const dynamic = 'force-dynamic'

/**
 * Stripe webhook receiver.
 *
 * Listens to subscription lifecycle events and mirrors state into our
 * `subscriptions` and `credit_balances` tables.
 *
 * Set up locally:
 *   stripe listen --forward-to localhost:3000/api/stripe/webhook
 *
 * Set the printed `whsec_...` value as STRIPE_WEBHOOK_SECRET. In production,
 * configure the endpoint URL in the Stripe Dashboard → Developers → Webhooks
 * and pick the same events listed below.
 */

const RELEVANT_EVENTS = new Set<Stripe.Event['type']>([
  'checkout.session.completed',
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'invoice.paid',
])

export async function POST(req: NextRequest) {
  const stripe = getStripe()
  const secret = process.env.STRIPE_WEBHOOK_SECRET
  if (!secret) {
    return NextResponse.json(
      { error: 'missing_secret', message: 'STRIPE_WEBHOOK_SECRET is not set.' },
      { status: 500 },
    )
  }

  const sig = req.headers.get('stripe-signature')
  if (!sig) {
    return NextResponse.json({ error: 'no_signature' }, { status: 400 })
  }

  const rawBody = await req.text()
  let event: Stripe.Event
  try {
    event = stripe.webhooks.constructEvent(rawBody, sig, secret)
  } catch (err) {
    console.error('[stripe/webhook] signature verification failed', err)
    return NextResponse.json({ error: 'bad_signature' }, { status: 400 })
  }

  if (!RELEVANT_EVENTS.has(event.type)) {
    // Ack untracked events so Stripe stops retrying.
    return NextResponse.json({ received: true })
  }

  try {
    await handleEvent(event)
  } catch (err) {
    console.error('[stripe/webhook] handler failed', event.type, err)
    return NextResponse.json({ error: 'handler_failed' }, { status: 500 })
  }
  return NextResponse.json({ received: true })
}

async function handleEvent(event: Stripe.Event): Promise<void> {
  const admin = createSupabaseAdmin()
  const stripe = getStripe()

  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object as Stripe.Checkout.Session
      const userId = session.client_reference_id
      const customerId =
        typeof session.customer === 'string' ? session.customer : null
      if (!userId) return

      // Persist the customer id so future checkouts re-use it.
      if (customerId) {
        await admin
          .from('subscriptions')
          .upsert(
            {
              user_id: userId,
              stripe_customer_id: customerId,
            },
            { onConflict: 'user_id' },
          )
      }
      // The actual subscription details land in `subscription.created`.
      return
    }

    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted': {
      const sub = event.data.object as Stripe.Subscription
      const userId =
        (sub.metadata?.user_id as string | undefined) ??
        (await userIdFromCustomer(admin, sub.customer))
      if (!userId) return

      const plan = inferPlanFromSubscription(sub) ?? 'pro'
      const status: Stripe.Subscription.Status | 'free' =
        event.type === 'customer.subscription.deleted' ? 'canceled' : sub.status

      // We type the subscription object loosely because Stripe's TS types
      // diverge across API versions — `current_period_end` lives at the
      // item level on newer API versions and at the top level on older ones.
      const periodEnd = readCurrentPeriodEndUnix(sub)

      await admin.from('subscriptions').upsert(
        {
          user_id: userId,
          stripe_customer_id:
            typeof sub.customer === 'string' ? sub.customer : null,
          stripe_subscription_id: sub.id,
          status,
          plan: status === 'canceled' ? 'free' : plan,
          current_period_end: periodEnd
            ? new Date(periodEnd * 1000).toISOString()
            : null,
          cancel_at_period_end: sub.cancel_at_period_end,
        },
        { onConflict: 'user_id' },
      )

      // Refill credits when the subscription becomes (or stays) active.
      // For cancellations we leave the existing balance untouched until the
      // period ends; for paid → free we just stop refilling.
      if (status === 'active' || status === 'trialing') {
        const grant = PLAN_CREDIT_GRANTS[plan as keyof typeof PLAN_CREDIT_GRANTS] ?? 0
        await admin.from('credit_balances').upsert(
          {
            user_id: userId,
            credits: grant,
            monthly_grant: grant,
            resets_at: periodEnd
              ? new Date(periodEnd * 1000).toISOString()
              : null,
          },
          { onConflict: 'user_id' },
        )
      }
      return
    }

    case 'invoice.paid': {
      // Treat each successful invoice as a credit refill. This handles the
      // recurring monthly renewal — `subscription.updated` doesn't always
      // fire on its own when only the period dates roll forward.
      const invoice = event.data.object as Stripe.Invoice
      // `subscription` lives on the invoice as a string id (or null on
      // one-off invoices). Older type defs don't surface it directly.
      const subId = readInvoiceSubscriptionId(invoice)
      if (!subId) return
      const sub = await stripe.subscriptions.retrieve(subId)
      const userId =
        (sub.metadata?.user_id as string | undefined) ??
        (await userIdFromCustomer(admin, sub.customer))
      if (!userId) return
      const plan = inferPlanFromSubscription(sub) ?? 'pro'
      const grant = PLAN_CREDIT_GRANTS[plan as keyof typeof PLAN_CREDIT_GRANTS] ?? 0
      const periodEnd = readCurrentPeriodEndUnix(sub)
      await admin.from('credit_balances').upsert(
        {
          user_id: userId,
          credits: grant,
          monthly_grant: grant,
          resets_at: periodEnd
            ? new Date(periodEnd * 1000).toISOString()
            : null,
        },
        { onConflict: 'user_id' },
      )
      return
    }
  }
}

// ---------- helpers ----------

async function userIdFromCustomer(
  admin: ReturnType<typeof createSupabaseAdmin>,
  customer: string | Stripe.Customer | Stripe.DeletedCustomer | null,
): Promise<string | null> {
  const id = typeof customer === 'string' ? customer : customer?.id
  if (!id) return null
  const { data } = await admin
    .from('subscriptions')
    .select('user_id')
    .eq('stripe_customer_id', id)
    .maybeSingle()
  return data?.user_id ?? null
}

/**
 * Map a Stripe Subscription onto our `plan` column. We currently only have
 * one paid plan, so this is a coarse mapping; expand when adding tiers.
 */
function inferPlanFromSubscription(sub: Stripe.Subscription): 'pro' | 'team' | null {
  const proId = process.env.STRIPE_PRICE_ID_PRO
  for (const item of sub.items?.data ?? []) {
    if (item.price?.id === proId) return 'pro'
  }
  return 'pro' // default — we only sell one plan today
}

/**
 * Stripe moved `current_period_end` from the Subscription object to the
 * Subscription Item in newer API versions, and TS types differ across
 * library versions. Read defensively from both.
 */
function readCurrentPeriodEndUnix(sub: Stripe.Subscription): number | null {
  const subAny = sub as unknown as { current_period_end?: number }
  if (typeof subAny.current_period_end === 'number') {
    return subAny.current_period_end
  }
  const item = sub.items?.data?.[0] as unknown as { current_period_end?: number } | undefined
  if (item && typeof item.current_period_end === 'number') {
    return item.current_period_end
  }
  return null
}

function readInvoiceSubscriptionId(invoice: Stripe.Invoice): string | null {
  const inv = invoice as unknown as {
    subscription?: string | { id?: string } | null
  }
  if (typeof inv.subscription === 'string') return inv.subscription
  if (inv.subscription && typeof inv.subscription === 'object') {
    return inv.subscription.id ?? null
  }
  return null
}
