import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

/**
 * Supabase server-side client.
 *
 * Use inside Server Components, Route Handlers, and Server Actions. Reads
 * and writes the auth cookies via Next's `cookies()` helper so sessions stay
 * in sync across server and client.
 *
 * For privileged admin operations (e.g. webhook → grant credits) use
 * `createSupabaseAdmin()` instead — that one uses the service-role key and
 * bypasses Row Level Security.
 */
export async function createSupabaseServer() {
  const cookieStore = await cookies()
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            )
          } catch {
            // setAll is called from a Server Component; cookie writes only
            // succeed inside Route Handlers / Server Actions / middleware.
            // We swallow because middleware refreshes the session anyway.
          }
        },
      },
    },
  )
}

/**
 * Service-role client. Bypasses Row Level Security — only use in trusted
 * server-side paths (webhooks, scheduled jobs, internal admin endpoints).
 * NEVER import this from a client component.
 */
import { createClient } from '@supabase/supabase-js'

export function createSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) {
    throw new Error(
      'createSupabaseAdmin: NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set',
    )
  }
  return createClient(url, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  })
}
