import Link from 'next/link'

export const metadata = { title: '결제 완료 · Prism' }

export default function CheckoutSuccessPage() {
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <main className="mx-auto flex min-h-dvh max-w-[480px] flex-col items-center justify-center gap-5 px-4 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-sm border border-foreground/30 bg-foreground/5 font-mono text-[14px]">
          ✓
        </div>
        <div className="flex flex-col gap-1.5">
          <p
            className="font-mono text-[11px] uppercase tracking-[0.18em]"
            style={{ color: 'var(--chart-1)' }}
          >
            payment received
          </p>
          <h1 className="text-[20px] font-medium">Pro 구독이 시작되었습니다</h1>
          <p className="max-w-[420px] text-[13px] leading-relaxed text-muted-foreground">
            크레딧 충전은 Stripe webhook이 처리되는 즉시 반영됩니다 (보통 몇 초).
            우측 사이드바에서 잔액을 확인하세요.
          </p>
        </div>
        <div className="mt-2 flex gap-2">
          <Link
            href="/"
            className="rounded-sm bg-foreground px-3 py-2 font-mono text-[11.5px] uppercase tracking-[0.1em] text-background transition-colors hover:bg-foreground/90"
          >
            워크스페이스로
          </Link>
          <Link
            href="/pricing"
            className="rounded-sm border border-border px-3 py-2 font-mono text-[11.5px] uppercase tracking-[0.1em] text-foreground transition-colors hover:bg-secondary"
          >
            가격 페이지
          </Link>
        </div>
      </main>
    </div>
  )
}
