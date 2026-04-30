import Link from 'next/link'
import { createSupabaseServer } from '@/lib/supabase/server'
import { UpgradeButton } from './upgrade-button'

export const metadata = {
  title: '가격 · Prism',
}

/**
 * Public pricing page. We render the user's auth state server-side so the
 * Pro CTA can route to /signup vs. /api/stripe/checkout without a flash.
 */
export default async function PricingPage() {
  let isSignedIn = false
  let plan: 'free' | 'pro' | 'team' = 'free'
  if (
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    const supabase = await createSupabaseServer()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (user) {
      isSignedIn = true
      const { data } = await supabase
        .from('subscriptions')
        .select('plan')
        .eq('user_id', user.id)
        .maybeSingle()
      if (data?.plan === 'pro' || data?.plan === 'team') plan = data.plan
    }
  }

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="flex h-14 items-center justify-between border-b border-border px-6">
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
          className="font-mono text-[11px] uppercase tracking-[0.1em] text-muted-foreground hover:text-foreground"
        >
          ← 워크스페이스
        </Link>
      </header>

      <main className="mx-auto max-w-[960px] px-4 py-14 md:py-20">
        <div className="mb-10 flex flex-col gap-2 text-center md:mb-14">
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
            pricing
          </p>
          <h1 className="text-[28px] font-medium leading-tight md:text-[34px]">
            크레딧 기반 멀티 AI
          </h1>
          <p className="mx-auto max-w-[520px] text-[14px] leading-relaxed text-muted-foreground">
            Free로 시작하고, 더 깊이 쓸 때 Pro로 업그레이드하세요. 모든 플랜에서
            Solo · Parallel · Debate · Pipeline 4가지 모드 모두 사용 가능합니다.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <Card
            tier="free"
            price="₩0"
            cadence="평생"
            credits="월 100 크레딧"
            highlights={[
              'Solo · Parallel · Debate · Pipeline 모두 사용 가능',
              '본인 API 키 사용 시 (BYOK) 크레딧 소모 없음',
              '대화·키 모두 브라우저에 저장 — 서버에 기록되지 않음',
            ]}
            cta={
              isSignedIn ? (
                plan === 'free' ? (
                  <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-muted-foreground">
                    현재 플랜
                  </span>
                ) : null
              ) : (
                <Link
                  href="/signup"
                  className="block w-full rounded-sm border border-foreground/40 px-3 py-2 text-center font-mono text-[11.5px] uppercase tracking-[0.1em] text-foreground transition-colors hover:bg-secondary"
                >
                  free로 시작
                </Link>
              )
            }
          />
          <Card
            tier="pro"
            price="₩29,900"
            cadence="월"
            credits="월 5,000 크레딧"
            highlights={[
              '회사 보유 키 사용 — API 키 등록 불필요',
              '모든 provider (Claude · ChatGPT · Gemini)',
              'Parallel · Debate · Pipeline 모드의 멀티 호출 비용 포함',
              '추가 크레딧 별도 구매 (예정)',
            ]}
            highlight
            cta={
              !isSignedIn ? (
                <Link
                  href="/signup?next=/pricing"
                  className="block w-full rounded-sm bg-foreground px-3 py-2 text-center font-mono text-[11.5px] uppercase tracking-[0.1em] text-background transition-colors hover:bg-foreground/90"
                >
                  가입하고 pro 시작
                </Link>
              ) : plan === 'pro' || plan === 'team' ? (
                <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-muted-foreground">
                  현재 플랜
                </span>
              ) : (
                <UpgradeButton />
              )
            }
          />
        </div>

        <div className="mt-12 grid gap-4 md:grid-cols-3">
          <FAQ
            q="크레딧이 다 떨어지면 어떻게 되나요?"
            a="다음 결제 주기까지 멀티 AI 호출이 일시 정지됩니다. BYOK 키를 등록하면 크레딧과 무관하게 계속 사용할 수 있습니다."
          />
          <FAQ
            q="크레딧은 어떻게 차감되나요?"
            a="provider · 모델 · 입출력 토큰 기준으로 산정됩니다. Parallel 모드처럼 여러 AI가 동시에 응답하면 각각의 크레딧이 따로 차감됩니다."
          />
          <FAQ
            q="언제든지 취소할 수 있나요?"
            a="네, 언제든 취소 가능하며 결제 주기 끝까지는 사용할 수 있습니다."
          />
        </div>
      </main>
    </div>
  )
}

function Card({
  tier,
  price,
  cadence,
  credits,
  highlights,
  cta,
  highlight,
}: {
  tier: string
  price: string
  cadence: string
  credits: string
  highlights: string[]
  cta: React.ReactNode
  highlight?: boolean
}) {
  return (
    <div
      className={
        'flex flex-col gap-4 rounded-sm border bg-card/40 p-6 ' +
        (highlight ? 'border-foreground/40' : 'border-border')
      }
    >
      <div className="flex items-baseline justify-between">
        <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-foreground/80">
          {tier}
        </span>
        <span className="font-mono text-[10px] text-muted-foreground">
          {credits}
        </span>
      </div>
      <div className="flex items-baseline gap-1">
        <span className="font-mono text-[28px] font-medium tracking-tight text-foreground">
          {price}
        </span>
        <span className="font-mono text-[11px] text-muted-foreground">/ {cadence}</span>
      </div>
      <ul className="flex flex-col gap-1.5 text-[13px] text-foreground/85">
        {highlights.map((h) => (
          <li key={h} className="flex items-start gap-2">
            <span className="mt-1 h-1 w-1 shrink-0 rounded-[1px] bg-foreground/60" />
            <span>{h}</span>
          </li>
        ))}
      </ul>
      <div className="mt-auto pt-2">{cta}</div>
    </div>
  )
}

function FAQ({ q, a }: { q: string; a: string }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-sm border border-border/60 bg-card/30 p-4">
      <p className="text-[13px] font-medium text-foreground">{q}</p>
      <p className="text-[12.5px] leading-relaxed text-muted-foreground">{a}</p>
    </div>
  )
}
