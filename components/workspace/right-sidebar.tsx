'use client'

import { useEffect, useMemo, useState } from 'react'
import { TrendingUp } from 'lucide-react'
import {
  aiProviders,
  getProvider,
  isSupportedProviderId,
  SUPPORTED_PROVIDER_IDS,
  type Message,
  type SupportedProviderId,
} from '@/lib/ai-providers'
import { hasApiKey } from '@/lib/api-keys'
import { costForProvider, PROVIDER_DEFAULT_MODEL } from '@/lib/pricing'
import { AIAvatar } from './ai-avatar'
import { cn } from '@/lib/utils'

interface RightSidebarProps {
  messages: Message[]
  isStreaming: boolean
  /** Optional credit summary from useAuthState. Shown above active.ais
   *  whenever the user is signed in, regardless of plan. */
  credits?: {
    plan: 'free' | 'pro' | 'team'
    credits: number
    monthlyGrant: number
    resetsAt: string | null
  }
}

interface ProviderUsage {
  providerId: SupportedProviderId
  inputTokens: number
  outputTokens: number
  cost: number
  /** Whether this provider has any in-flight (thinking/responding) message. */
  active: boolean
}

export function RightSidebar({
  messages,
  isStreaming,
  credits,
}: RightSidebarProps) {
  const usageByProvider = useMemo(() => aggregate(messages), [messages])
  const totalCost = useMemo(
    () => usageByProvider.reduce((s, p) => s + p.cost, 0),
    [usageByProvider],
  )
  const totalTokens = useMemo(
    () =>
      usageByProvider.reduce((s, p) => s + p.inputTokens + p.outputTokens, 0),
    [usageByProvider],
  )

  return (
    <aside className="flex h-full w-full shrink-0 flex-col border-l border-border bg-sidebar lg:w-[300px]">
      {credits && <CreditsBlock credits={credits} />}

      {/* Active AIs */}
      <div className="border-b border-border p-4">
        <div className="mb-3 flex items-center justify-between">
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
            active.ais
          </span>
          <span className="font-mono text-[10px] text-muted-foreground">
            {usageByProvider.length}/3
          </span>
        </div>

        {usageByProvider.length === 0 ? (
          <ProviderListEmpty />
        ) : (
          <div className="flex flex-col gap-2">
            {usageByProvider.map((p) => (
              <ProviderCard key={p.providerId} usage={p} streaming={p.active} />
            ))}

            {/* Inactive providers (not yet used in this session) */}
            <InactiveProviderChips usedIds={usageByProvider.map((p) => p.providerId)} />
          </div>
        )}
      </div>

      {/* Session spend */}
      <div className="border-b border-border p-4">
        <div className="mb-2 flex items-center justify-between">
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
            session.spend
          </span>
          <span className="font-mono text-[10px] text-muted-foreground">
            {formatTokensTotal(totalTokens)} tok
          </span>
        </div>
        <div className="flex items-end justify-between gap-2">
          <div className="flex items-baseline gap-0.5">
            <span className="font-mono text-[11px] text-muted-foreground">$</span>
            <span className="font-mono text-[26px] font-medium leading-none tracking-tight text-foreground">
              {totalCost.toFixed(totalCost < 1 ? 4 : 2)}
            </span>
          </div>
          {usageByProvider.length > 0 && (
            <SpendBreakdown usage={usageByProvider} total={totalCost} />
          )}
        </div>
        {isStreaming && (
          <div className="mt-3 flex items-center gap-2 font-mono text-[10px] text-muted-foreground">
            <span
              className="h-1.5 w-1.5 rounded-[1px] status-pulse"
              style={{ backgroundColor: 'var(--chart-1)' }}
            />
            <span className="uppercase tracking-[0.1em]">streaming · 비용 증가 중</span>
          </div>
        )}
      </div>

      {/* API key status — replaces the previous "recent.sessions" mock. */}
      <div className="flex-1 overflow-y-auto p-4">
        <ApiKeyStatusSection />
      </div>
    </aside>
  )
}

function CreditsBlock({
  credits,
}: {
  credits: NonNullable<RightSidebarProps['credits']>
}) {
  const pct =
    credits.monthlyGrant > 0
      ? Math.max(
          0,
          Math.min(100, Math.round((credits.credits / credits.monthlyGrant) * 100)),
        )
      : 0
  const resetsLabel = credits.resetsAt
    ? new Date(credits.resetsAt).toLocaleDateString('ko-KR', {
        month: 'short',
        day: 'numeric',
      })
    : null
  const planColor =
    credits.plan === 'pro' || credits.plan === 'team'
      ? 'var(--chart-1)'
      : 'var(--muted-foreground)'
  return (
    <div className="border-b border-border p-4">
      <div className="mb-2 flex items-center justify-between">
        <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
          credits
        </span>
        <span
          className="font-mono text-[10px] uppercase tracking-[0.08em]"
          style={{ color: planColor }}
        >
          {credits.plan}
        </span>
      </div>
      <div className="flex items-baseline gap-1">
        <span className="font-mono text-[26px] font-medium leading-none tracking-tight text-foreground">
          {credits.credits.toLocaleString('en-US')}
        </span>
        <span className="font-mono text-[11px] text-muted-foreground">
          / {credits.monthlyGrant.toLocaleString('en-US')}
        </span>
      </div>
      <div className="relative mt-2 h-[3px] overflow-hidden bg-secondary">
        <div
          className="h-full transition-[width] duration-300 ease-out"
          style={{ width: `${pct}%`, background: 'var(--foreground)' }}
        />
      </div>
      {resetsLabel && (
        <div className="mt-2 font-mono text-[10px] text-muted-foreground/80">
          다음 충전 · {resetsLabel}
        </div>
      )}
      {credits.plan === 'free' && (
        <a
          href="/pricing"
          className="mt-2 block rounded-sm border border-border bg-card/40 px-2 py-1 text-center font-mono text-[10.5px] uppercase tracking-[0.08em] text-foreground transition-colors hover:bg-secondary"
        >
          pro로 업그레이드
        </a>
      )}
    </div>
  )
}

function ApiKeyStatusSection() {
  // Recompute on mount and on `storage` events (other tabs editing keys).
  // localStorage isn't reactive, so we keep a small fingerprint of which
  // providers are currently configured.
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (typeof window === 'undefined') return
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key.startsWith('prism:api-key:')) {
        setTick((n) => n + 1)
      }
    }
    window.addEventListener('storage', onStorage)
    // Also poll once per minute as a safety net for in-tab edits that don't
    // emit a storage event (Settings dialog → setApiKey writes silently).
    const id = window.setInterval(() => setTick((n) => n + 1), 60_000)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.clearInterval(id)
    }
  }, [])

  const rows = useMemo(() => {
    return SUPPORTED_PROVIDER_IDS.map((id) => {
      const provider = getProvider(id)
      return {
        id,
        name: provider?.name ?? id,
        color: provider?.color ?? '#666',
        configured: hasApiKey(id),
      }
    })
    // Recompute when `tick` changes — eslint can't see the indirection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick])

  return (
    <>
      <div className="mb-3 flex items-center justify-between">
        <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
          api.keys
        </span>
        <span className="font-mono text-[10px] text-muted-foreground">
          {rows.filter((r) => r.configured).length}/{rows.length}
        </span>
      </div>
      <div className="flex flex-col gap-1">
        {rows.map((r) => (
          <div
            key={r.id}
            className="flex items-center gap-2.5 rounded-sm border border-border/60 bg-card/40 px-2.5 py-1.5"
          >
            <div
              className="h-1.5 w-1.5 shrink-0 rounded-[1px]"
              style={{ backgroundColor: r.color }}
            />
            <span className="flex-1 truncate font-mono text-[12px] text-foreground">
              {r.name.toLowerCase()}
            </span>
            {r.configured ? (
              <span
                className="font-mono text-[10px] uppercase tracking-[0.08em]"
                style={{ color: 'var(--chart-1)' }}
              >
                ok
              </span>
            ) : (
              <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground/70">
                미등록
              </span>
            )}
          </div>
        ))}
      </div>
      <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground/80">
        키는 사용자 브라우저에만 저장됩니다. Settings에서 추가·삭제할 수 있어요.
      </p>
    </>
  )
}

// ---------- pieces ----------

function ProviderCard({
  usage,
  streaming,
}: {
  usage: ProviderUsage
  streaming: boolean
}) {
  const provider = getProvider(usage.providerId)
  if (!provider) return null
  const totalTokens = usage.inputTokens + usage.outputTokens
  const model = PROVIDER_DEFAULT_MODEL[usage.providerId]

  return (
    <div
      className={cn(
        'group relative overflow-hidden rounded-sm border bg-card/60 p-2.5 transition-colors',
        streaming ? 'border-border/80' : 'border-border',
      )}
      style={
        streaming ? { boxShadow: `inset 0 0 0 1px ${provider.color}40` } : undefined
      }
    >
      <div className="relative flex items-center gap-2.5">
        <AIAvatar provider={provider} size="md" thinking={streaming} />
        <div className="flex min-w-0 flex-1 flex-col leading-tight">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-[13px] font-medium text-foreground">
              {provider.name}
            </span>
            <span className="font-mono text-[10px] text-muted-foreground">
              ${usage.cost < 0.01 ? usage.cost.toFixed(4) : usage.cost.toFixed(3)}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <div
              className={cn(
                'h-1.5 w-1.5 rounded-[1px]',
                streaming && 'status-pulse',
              )}
              style={{ backgroundColor: provider.color }}
            />
            <span
              className="font-mono text-[10px] uppercase tracking-[0.08em]"
              style={{ color: provider.color }}
            >
              {streaming ? 'streaming' : 'idle'}
            </span>
            <span className="ml-auto font-mono text-[10px] text-muted-foreground">
              {formatTokens(totalTokens)} tok
            </span>
          </div>
        </div>
      </div>
      <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-muted-foreground/80">
        <span>in {formatTokens(usage.inputTokens)}</span>
        <span>out {formatTokens(usage.outputTokens)}</span>
        <span className="truncate">{model}</span>
      </div>
    </div>
  )
}

function ProviderListEmpty() {
  return (
    <div className="flex flex-col gap-2 rounded-sm border border-dashed border-border/70 px-3 py-4 text-center">
      <span className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground">
        no usage yet
      </span>
      <span className="text-[11.5px] leading-relaxed text-muted-foreground/80">
        메시지를 보내면 사용한 AI와 토큰·비용이 여기에 누적됩니다.
      </span>
    </div>
  )
}

function InactiveProviderChips({ usedIds }: { usedIds: SupportedProviderId[] }) {
  const used = new Set<string>(usedIds)
  const inactive = aiProviders.filter(
    (p) => isSupportedProviderId(p.id) && !used.has(p.id),
  )
  if (inactive.length === 0) return null
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {inactive.map((p) => (
        <div
          key={p.id}
          className="flex items-center gap-1.5 rounded-[2px] border border-border bg-transparent px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground"
        >
          <div
            className="h-1.5 w-1.5 rounded-[1px]"
            style={{ backgroundColor: p.color }}
          />
          {p.name.toLowerCase()}
        </div>
      ))}
    </div>
  )
}

function SpendBreakdown({
  usage,
  total,
}: {
  usage: ProviderUsage[]
  total: number
}) {
  if (total === 0) return null
  const w = 120
  const h = 28
  const visible = usage.filter((u) => u.cost > 0)
  if (visible.length === 0) return null

  // Stacked horizontal proportion bar — avoids the AI-default line+area sparkline.
  let cursor = 0
  return (
    <svg width={w} height={h} className="overflow-visible" shapeRendering="crispEdges">
      {visible.map((u) => {
        const provider = getProvider(u.providerId)
        if (!provider) return null
        const width = (u.cost / total) * w
        const x = cursor
        cursor += width
        return (
          <rect
            key={u.providerId}
            x={x}
            y={h - 6}
            width={Math.max(width - 1, 0)}
            height={6}
            fill={provider.color}
          />
        )
      })}
      {visible.map((u, i) => {
        const provider = getProvider(u.providerId)
        if (!provider) return null
        return (
          <text
            key={`l-${u.providerId}`}
            x={i * 40}
            y={10}
            fontSize="9"
            fontFamily="var(--font-mono)"
            fill={provider.color}
          >
            {provider.name.slice(0, 1).toLowerCase()} ${u.cost.toFixed(3)}
          </text>
        )
      })}
    </svg>
  )
}

// ---------- helpers ----------

function aggregate(messages: Message[]): ProviderUsage[] {
  const byId = new Map<SupportedProviderId, ProviderUsage>()

  for (const m of messages) {
    if (m.role !== 'ai' || !m.providerId) continue
    if (!isSupportedProviderId(m.providerId)) continue
    const id = m.providerId
    const entry: ProviderUsage =
      byId.get(id) ??
      {
        providerId: id,
        inputTokens: 0,
        outputTokens: 0,
        cost: 0,
        active: false,
      }

    if (m.usage) {
      entry.inputTokens += m.usage.inputTokens
      entry.outputTokens += m.usage.outputTokens
      entry.cost += costForProvider(id, {
        inputTokens: m.usage.inputTokens,
        outputTokens: m.usage.outputTokens,
      })
    }
    if (m.status === 'thinking' || m.status === 'responding') {
      entry.active = true
    }
    byId.set(id, entry)
  }

  // Stable order: by aiProviders array order, filtered to those with messages.
  const order = aiProviders
    .map((p) => p.id)
    .filter(isSupportedProviderId) as SupportedProviderId[]
  const result: ProviderUsage[] = []
  for (const id of order) {
    const u = byId.get(id)
    if (u) result.push(u)
  }
  return result
}

function formatTokens(n: number): string {
  if (n === 0) return '0'
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`
  return n.toString()
}

function formatTokensTotal(n: number): string {
  if (n === 0) return '0'
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`
  return n.toString()
}
