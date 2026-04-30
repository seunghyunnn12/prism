import { NextResponse, type NextRequest } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/server'

/**
 * Email confirmation / OAuth callback. Supabase appends a `code` query param
 * after the user clicks the link in their email; we exchange it for a session
 * and bounce them back to the app.
 *
 * If the exchange fails we send the user to /login with an `error` flag so
 * the form can show a friendly message.
 */
export async function GET(request: NextRequest) {
  const url = new URL(request.url)
  const code = url.searchParams.get('code')
  const next = url.searchParams.get('next') ?? '/'

  if (!code) {
    return NextResponse.redirect(new URL('/login?error=missing_code', url.origin))
  }

  const supabase = await createSupabaseServer()
  const { error } = await supabase.auth.exchangeCodeForSession(code)
  if (error) {
    return NextResponse.redirect(
      new URL('/login?error=callback_failed', url.origin),
    )
  }

  return NextResponse.redirect(new URL(next, url.origin))
}
