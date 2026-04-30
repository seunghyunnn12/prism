'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createSupabaseBrowser } from '@/lib/supabase/client'

export type Plan = 'free' | 'pro' | 'team'

export interface AuthState {
  /** True until the initial fetch completes. */
  loading: boolean
  /** Whether Supabase env is configured at all. If false, the entire auth
   *  layer is disabled and the app runs in pure-BYOK mode. */
  available: boolean
  user: { id: string; email: string | null } | null
  plan: Plan
  status: string | null
  credits: number
  monthlyGrant: number
  resetsAt: string | null
  refresh: () => Promise<void>
  /** Optimistically update the credit balance (used by chat hook after a
   *  successful streaming completion to avoid a network round-trip). */
  setCredits: (next: number | ((prev: number) => number)) => void
}

/**
 * Reads the current Supabase user + subscription + credit balance and keeps
 * them up to date as the auth state changes (login/logout). When Supabase
 * env vars are missing we no-op into the "guest" shape so the UI still
 * renders in pure-BYOK mode.
 */
export function useAuthState(): AuthState {
  const available =
    typeof window !== 'undefined' &&
    Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL) &&
    Boolean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)

  const [loading, setLoading] = useState(available)
  const [user, setUser] = useState<AuthState['user']>(null)
  const [plan, setPlan] = useState<Plan>('free')
  const [status, setStatus] = useState<string | null>(null)
  const [credits, setCreditsState] = useState(0)
  const [monthlyGrant, setMonthlyGrant] = useState(0)
  const [resetsAt, setResetsAt] = useState<string | null>(null)

  const inflightRef = useRef<Promise<void> | null>(null)

  const refresh = useCallback(async () => {
    if (!available) return
    if (inflightRef.current) return inflightRef.current
    const supabase = createSupabaseBrowser()
    const promise = (async () => {
      try {
        const {
          data: { user: authUser },
        } = await supabase.auth.getUser()
        if (!authUser) {
          setUser(null)
          setPlan('free')
          setStatus(null)
          setCreditsState(0)
          setMonthlyGrant(0)
          setResetsAt(null)
          return
        }
        setUser({ id: authUser.id, email: authUser.email ?? null })

        const [{ data: sub }, { data: bal }] = await Promise.all([
          supabase
            .from('subscriptions')
            .select('plan, status')
            .eq('user_id', authUser.id)
            .maybeSingle(),
          supabase
            .from('credit_balances')
            .select('credits, monthly_grant, resets_at')
            .eq('user_id', authUser.id)
            .maybeSingle(),
        ])

        setPlan((sub?.plan as Plan | undefined) ?? 'free')
        setStatus(sub?.status ?? null)
        setCreditsState(bal?.credits ?? 0)
        setMonthlyGrant(bal?.monthly_grant ?? 0)
        setResetsAt(bal?.resets_at ?? null)
      } finally {
        setLoading(false)
        inflightRef.current = null
      }
    })()
    inflightRef.current = promise
    return promise
  }, [available])

  // Initial fetch + subscribe to auth changes.
  useEffect(() => {
    if (!available) {
      setLoading(false)
      return
    }
    void refresh()

    const supabase = createSupabaseBrowser()
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(() => {
      void refresh()
    })
    return () => subscription.unsubscribe()
  }, [available, refresh])

  const setCredits = useCallback(
    (next: number | ((prev: number) => number)) => {
      setCreditsState((prev) => (typeof next === 'function' ? next(prev) : next))
    },
    [],
  )

  return {
    loading,
    available,
    user,
    plan,
    status,
    credits,
    monthlyGrant,
    resetsAt,
    refresh,
    setCredits,
  }
}
