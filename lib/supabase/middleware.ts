import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

/**
 * Refresh the Supabase auth session on every request and forward the
 * updated cookies back to the browser. Without this, expired access tokens
 * never get refreshed and authenticated server routes start failing.
 *
 * Returns the (possibly mutated) NextResponse the caller should hand back
 * to Next.js.
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request })

  // If Supabase env isn't configured (early-stage local dev), short-circuit
  // so the app still boots in pure-BYOK mode.
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !anon) return response

  const supabase = createServerClient(url, anon, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value),
        )
        response = NextResponse.next({ request })
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        )
      },
    },
  })

  // Touch the user — this triggers a token refresh if the access token has
  // expired. We don't actually need the user object here; the side effect
  // on the cookies is the goal.
  await supabase.auth.getUser()

  return response
}
