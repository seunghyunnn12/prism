import { createSupabaseServer } from './server'

/**
 * Authenticated chat context resolved server-side at the start of /api/chat.
 *
 * - guest: not signed in → must BYOK or the request is rejected.
 * - free / pro: signed in. We may issue a server-key call and debit credits
 *   from `credit_balances`.
 *
 * `consume_credits` is set when the request should debit; the caller invokes
 * the RPC after a successful streaming completion (so failed calls don't
 * burn the user's balance).
 */
export type ChatContext =
  | {
      kind: 'guest'
    }
  | {
      kind: 'authenticated'
      userId: string
      email: string | null
      plan: 'free' | 'pro' | 'team'
      status: string
      credits: number
    }

export async function resolveChatContext(): Promise<ChatContext> {
  // Without Supabase env, every request is treated as a guest. Useful for
  // local dev and for the standalone BYOK landing experience.
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return { kind: 'guest' }
  }

  const supabase = await createSupabaseServer()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { kind: 'guest' }

  // Fetch subscription and credit state in parallel. We intentionally use
  // `maybeSingle` so an unprovisioned account (race between signup and the
  // trigger inserting rows) reads as nulls rather than throwing.
  const [{ data: sub }, { data: bal }] = await Promise.all([
    supabase
      .from('subscriptions')
      .select('plan, status')
      .eq('user_id', user.id)
      .maybeSingle(),
    supabase
      .from('credit_balances')
      .select('credits')
      .eq('user_id', user.id)
      .maybeSingle(),
  ])

  return {
    kind: 'authenticated',
    userId: user.id,
    email: user.email ?? null,
    plan: (sub?.plan as 'free' | 'pro' | 'team' | undefined) ?? 'free',
    status: sub?.status ?? 'free',
    credits: bal?.credits ?? 0,
  }
}
