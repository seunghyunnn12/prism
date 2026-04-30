import Link from 'next/link'
import type { ReactNode } from 'react'

/**
 * Minimal centered layout for /login and /signup. Doesn't render the
 * workspace shell — the auth pages are a different surface and should feel
 * like a focused step.
 */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-border px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="flex h-6 w-6 items-center justify-center rounded-[2px] border border-foreground/30 bg-foreground/5">
            <span className="font-mono text-[10px] font-medium tracking-tighter text-foreground">
              PR
            </span>
          </div>
          <span className="text-[13px] font-medium">prism</span>
        </Link>
        <Link
          href="/"
          className="font-mono text-[11px] uppercase tracking-[0.1em] text-muted-foreground transition-colors hover:text-foreground"
        >
          ← 워크스페이스
        </Link>
      </header>
      <main className="flex flex-1 items-center justify-center p-4">
        <div className="w-full max-w-[400px]">{children}</div>
      </main>
    </div>
  )
}
