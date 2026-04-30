import { type NextRequest } from 'next/server'
import { updateSession } from '@/lib/supabase/middleware'

export async function middleware(request: NextRequest) {
  return updateSession(request)
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static assets)
     * - _next/image (image optimisation)
     * - favicon, icons, public images
     *
     * We intentionally let API routes pass through this so Supabase auth
     * cookies are kept fresh on every chat request.
     */
    '/((?!_next/static|_next/image|favicon.ico|apple-icon.png|icon-.*\\.png|placeholder.*\\.(?:png|jpg|svg)).*)',
  ],
}
