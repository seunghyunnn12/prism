'use client'

import { useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  ArrowDown,
  ChevronRight,
  Download,
  Menu,
  MoreHorizontal,
  PanelRight,
  Terminal,
  Upload,
  X,
} from 'lucide-react'
import type { Message, Mode } from '@/lib/ai-providers'
import { MessageBubble } from './message-bubble'
import { ParallelRow } from './parallel-row'
import { Composer } from './composer'
import { cn } from '@/lib/utils'

interface CenterPaneProps {
  mode: Mode
  activeProviderIds: string[]
  onToggleProvider: (id: string) => void
  messages: Message[]
  /** When true, the displayed messages are real (Solo / Parallel); else mock. */
  isLive: boolean
  isStreaming: boolean
  error: { message: string; status?: number } | null
  onSend: (text: string) => Promise<void>
  onCancel: () => void
  /** When defined, render Retry buttons on AI messages. */
  onRetry?: (messageId: string) => void
  onClearError: () => void
  /** Number of providers the next send will fan out to. */
  recipientCount: number
  /** True iff at least one supported provider has a key configured. */
  hasAnyKey: boolean
  /** Open the API keys / settings dialog (used by the empty state CTA). */
  onOpenSettings: () => void
  /** Open the left sidebar as a drawer on small screens. */
  onOpenLeftDrawer?: () => void
  /** Open the right sidebar as a drawer on small screens. */
  onOpenRightDrawer?: () => void
  /** Export the current conversation as Markdown. Hidden when undefined. */
  onExport?: () => void
}

const SUGGESTION_PROMPTS = [
  '미들웨어 diff를 보여줘',
  'Suspense 접근부터 적용해보자',
  '가장 임팩트 큰 수정은?',
] as const

export function CenterPane({
  mode,
  activeProviderIds,
  onToggleProvider,
  messages,
  isLive,
  isStreaming,
  error,
  onSend,
  onCancel,
  onRetry,
  onClearError,
  recipientCount,
  hasAnyKey,
  onOpenSettings,
  onOpenLeftDrawer,
  onOpenRightDrawer,
  onExport,
}: CenterPaneProps) {
  const [isDragOver, setIsDragOver] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const stickToBottomRef = useRef(true)
  const [showJumpToBottom, setShowJumpToBottom] = useState(false)

  // Track whether the viewport is anchored to the bottom. While anchored we
  // auto-follow streaming output; once the user scrolls up we *stop* yanking
  // them around so they can read earlier turns. They scroll back down (or hit
  // the jump-to-bottom pill) to re-anchor.
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const onScroll = () => {
      const distance = el.scrollHeight - el.scrollTop - el.clientHeight
      const atBottom = distance < 80
      stickToBottomRef.current = atBottom
      setShowJumpToBottom(!atBottom && messages.length > 0)
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => el.removeEventListener('scroll', onScroll)
  }, [messages.length])

  // Auto-scroll only when anchored to the bottom.
  useEffect(() => {
    if (!stickToBottomRef.current) return
    const el = scrollRef.current
    if (!el) return
    el.scrollTop = el.scrollHeight
  }, [messages, isStreaming])

  const jumpToBottom = () => {
    const el = scrollRef.current
    if (!el) return
    el.scrollTop = el.scrollHeight
    stickToBottomRef.current = true
    setShowJumpToBottom(false)
  }

  const showEmptyState = isLive && messages.length === 0
  const showSuggestionChips = !isLive && messages.length > 0

  return (
    <main
      className="relative flex h-full min-w-0 flex-1 flex-col bg-background"
      onDragOver={(e) => {
        e.preventDefault()
        setIsDragOver(true)
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return
        setIsDragOver(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setIsDragOver(false)
      }}
    >
      {/* Header */}
      <div className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-3 md:gap-3 md:px-6">
        {onOpenLeftDrawer && (
          <button
            type="button"
            onClick={onOpenLeftDrawer}
            aria-label="Open navigation"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground md:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>
        )}
        <div className="flex min-w-0 flex-1 items-center gap-1.5 text-[13px]">
          <span className="hidden font-mono text-muted-foreground sm:inline">
            quantum-dashboard
          </span>
          <ChevronRight className="hidden h-3.5 w-3.5 text-muted-foreground/50 sm:inline" />
          <span className="truncate font-medium text-foreground">
            {sessionTitle(mode, isLive, recipientCount)}
          </span>
          <div className="ml-2 flex items-center gap-1.5 rounded-[2px] border border-border bg-transparent px-1.5 py-[3px] font-mono text-[10px] text-muted-foreground">
            <div
              className={cn(
                'h-1.5 w-1.5 rounded-[1px]',
                isStreaming
                  ? 'bg-[var(--chart-1)] status-pulse'
                  : 'bg-foreground/60',
              )}
            />
            <span className="uppercase tracking-[0.1em]">{mode}</span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {onExport && (
            <button
              type="button"
              onClick={onExport}
              aria-label="대화를 Markdown으로 내보내기"
              title="Markdown으로 내보내기"
              className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              <Download className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            className="hidden h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground sm:flex"
            title="More"
          >
            <MoreHorizontal className="h-3.5 w-3.5" />
          </button>
          {onOpenRightDrawer && (
            <button
              type="button"
              onClick={onOpenRightDrawer}
              aria-label="Open usage panel"
              className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground lg:hidden"
            >
              <PanelRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-[820px] flex-col gap-6 px-3 py-6 md:px-6 md:py-8">
          {showEmptyState ? (
            <EmptyState
              mode={mode}
              recipientCount={recipientCount}
              hasAnyKey={hasAnyKey}
              onOpenSettings={onOpenSettings}
            />
          ) : (
            <>
              <div className="flex items-center gap-3">
                <div className="h-px flex-1 bg-border" />
                <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  {isLive ? 'Live conversation' : 'Today · 10:24 AM'}
                </span>
                <div className="h-px flex-1 bg-border" />
              </div>

              {groupForRender(messages).map((g) =>
                g.kind === 'user' ? (
                  <MessageBubble
                    key={g.message.id}
                    message={g.message}
                    allMessages={messages}
                  />
                ) : g.kind === 'ai-single' ? (
                  <MessageBubble
                    key={g.message.id}
                    message={g.message}
                    allMessages={messages}
                    onRetry={onRetry}
                    retryDisabled={isStreaming}
                  />
                ) : (
                  <ParallelRow
                    key={g.messages[0].id}
                    messages={g.messages}
                    onRetry={onRetry}
                    retryDisabled={isStreaming}
                  />
                ),
              )}

              {showSuggestionChips && (
                <div className="pl-[52px] pt-3">
                  <div className="mb-2 font-mono text-[10px] uppercase tracking-wider text-muted-foreground/60">
                    Try
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {SUGGESTION_PROMPTS.map((s) => (
                      <button
                        key={s}
                        className="rounded border border-border/60 bg-transparent px-2.5 py-1 text-[11.5px] text-muted-foreground transition-colors hover:border-border hover:text-foreground"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Jump to bottom — appears when the user has scrolled up off the tail. */}
      {showJumpToBottom && (
        <button
          type="button"
          onClick={jumpToBottom}
          aria-label="Jump to latest"
          className="pointer-events-auto absolute bottom-[112px] left-1/2 z-10 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-border bg-card/95 px-2.5 py-1 font-mono text-[11px] uppercase tracking-[0.08em] text-foreground shadow-md backdrop-blur-sm transition-colors hover:bg-secondary"
        >
          <ArrowDown className="h-3 w-3" />
          latest
        </button>
      )}

      {/* Error banner */}
      {error && (
        <div className="shrink-0 border-t border-destructive/40 bg-destructive/10 px-6 py-2">
          <div className="mx-auto flex w-full max-w-[820px] items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
            <div className="flex-1 text-[12.5px] text-foreground/90">
              <span className="font-medium text-destructive">
                {error.status ? `Error ${error.status}: ` : 'Error: '}
              </span>
              {error.message}
            </div>
            <button
              onClick={onClearError}
              aria-label="Dismiss error"
              className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Composer */}
      <div className="shrink-0 border-t border-border bg-gradient-to-t from-background via-background to-transparent">
        <Composer
          activeProviderIds={activeProviderIds}
          onToggleProvider={onToggleProvider}
          onSend={onSend}
          onCancel={onCancel}
          isStreaming={isStreaming}
          isLive={isLive}
          mode={mode}
          recipientCount={recipientCount}
        />
      </div>

      {/* Drag overlay */}
      {isDragOver && (
        <div className="pointer-events-none absolute inset-4 z-50 flex items-center justify-center rounded-xl border-2 border-dashed border-primary bg-primary/5 backdrop-blur-sm drag-overlay-active">
          <div className="flex flex-col items-center gap-3 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full border border-primary/40 bg-background">
              <Upload className="h-7 w-7 text-primary" />
            </div>
            <div>
              <p className="text-[15px] font-semibold text-foreground">Drop files to attach</p>
              <p className="text-[12px] text-muted-foreground">
                They&apos;ll be shared with all active AIs in this conversation
              </p>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}

function sessionTitle(mode: Mode, isLive: boolean, recipientCount: number): string {
  if (!isLive) return 'Auth refactor review' // mock-mode placeholder
  switch (mode) {
    case 'solo':
      return '솔로 대화'
    case 'parallel':
      return `병렬 · ${recipientCount}개 AI`
    case 'debate':
      return `토론 · ${recipientCount}개 AI`
    case 'pipeline':
      return `파이프라인 · ${recipientCount}단계`
  }
}

type RenderGroup =
  | { kind: 'user'; message: Message }
  | { kind: 'ai-single'; message: Message }
  | { kind: 'parallel'; messages: Message[] }

/**
 * Walk the flat message list and group consecutive AI messages with the same
 * `turnId` into a single `parallel` row. AI messages without a `turnId` are
 * rendered as standalone bubbles (the solo-mode shape).
 */
function groupForRender(messages: Message[]): RenderGroup[] {
  const groups: RenderGroup[] = []
  let buffer: Message[] = []
  let bufferTurnId: string | undefined

  const flush = () => {
    if (buffer.length === 0) return
    if (buffer.length === 1) {
      groups.push({ kind: 'ai-single', message: buffer[0] })
    } else {
      groups.push({ kind: 'parallel', messages: buffer })
    }
    buffer = []
    bufferTurnId = undefined
  }

  for (const m of messages) {
    if (m.role === 'user') {
      flush()
      groups.push({ kind: 'user', message: m })
      continue
    }
    // ai role
    if (!m.turnId) {
      flush()
      groups.push({ kind: 'ai-single', message: m })
      continue
    }
    if (bufferTurnId === undefined) {
      buffer = [m]
      bufferTurnId = m.turnId
    } else if (m.turnId === bufferTurnId) {
      buffer.push(m)
    } else {
      flush()
      buffer = [m]
      bufferTurnId = m.turnId
    }
  }
  flush()
  return groups
}

function EmptyState({
  mode,
  recipientCount,
  hasAnyKey,
  onOpenSettings,
}: {
  mode: Mode
  recipientCount: number
  hasAnyKey: boolean
  onOpenSettings: () => void
}) {
  // Mode badge (terminal-style — kept English mono for visual consistency).
  const headline =
    mode === 'parallel'
      ? `parallel · ${recipientCount} ai${recipientCount === 1 ? '' : 's'}`
      : mode === 'debate'
        ? `debate · ${recipientCount} ai${recipientCount === 1 ? '' : 's'}`
        : mode === 'pipeline'
          ? `pipeline · ${recipientCount} ai${recipientCount === 1 ? '' : 's'}`
          : 'solo · single ai'

  // Body copy — Korean (primary market). Keep technical names (Settings,
  // Solo, Parallel, Debate, Pipeline) recognisable without translating them.
  const body =
    mode === 'parallel'
      ? recipientCount === 0
        ? '아래 칩에서 AI를 하나 이상 선택하면 메시지를 동시에 보낼 수 있습니다.'
        : '메시지를 보내면 선택한 AI들이 각자의 컬럼에서 동시에 응답합니다.'
      : mode === 'debate'
        ? recipientCount < 2
          ? 'Debate 모드는 AI가 2개 이상 필요합니다. 아래 칩에서 골라주세요.'
          : '질문을 보내면 AI들이 순차적으로 답변합니다. 두 번째부터는 앞 답변을 보고 비평하거나 보완합니다.'
        : mode === 'pipeline'
          ? recipientCount < 2
            ? 'Pipeline 모드는 AI가 2개 이상 필요합니다. 아래 칩에서 골라주세요.'
            : '요청을 보내면 AI들이 순서대로 작업을 다듬어 갑니다. 마지막 AI의 결과물이 최종 산출물입니다.'
          : '아래 칩에서 사용할 AI를 고르고 Settings에서 API 키를 등록한 뒤 메시지를 보내주세요.'

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-4 text-center">
      <div className="flex h-10 w-10 items-center justify-center rounded-sm border border-border bg-card">
        <Terminal className="h-4 w-4 text-foreground/70" />
      </div>
      <div className="flex flex-col gap-1.5">
        <p className="font-mono text-[12px] uppercase tracking-[0.18em] text-foreground/80">
          {headline}
        </p>
        <p className="max-w-[460px] text-[13px] leading-relaxed text-muted-foreground">
          {body}
        </p>
      </div>

      {!hasAnyKey && (
        <div className="mt-2 flex flex-col items-center gap-2">
          <p className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-destructive/80">
            api 키가 등록되지 않았습니다
          </p>
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex items-center gap-1.5 rounded-sm bg-foreground px-3 py-1.5 font-mono text-[11.5px] uppercase tracking-[0.08em] text-background transition-colors hover:bg-foreground/90"
          >
            settings 열기
          </button>
          <p className="max-w-[420px] text-[11.5px] leading-relaxed text-muted-foreground/80">
            BYOK — 키는 사용자 브라우저의 localStorage에만 저장되며, 서버는 매 요청마다 받기만 하고 기록하지 않습니다.
          </p>
        </div>
      )}
    </div>
  )
}
