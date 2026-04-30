'use client'

import { createBrowserClient } from '@supabase/ssr'

/**
 * Supabase browser client. Singleton-style — `createBrowserClient` itself
 * dedupes auth state internally, so creating a fresh instance per call is
 * safe but wasteful; we cache it for the lifetime of the page.
 */
let cached: ReturnType<typeof createBrowserClient> | null = null

export function createSupabaseBrowser() {
  if (cached) return cached
  cached = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  )
  return cached
}
