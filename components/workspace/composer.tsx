'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowUp, AtSign, ChevronRight, Mic, Paperclip, Square } from 'lucide-react'
import {
  aiProviders,
  SUPPORTED_PROVIDER_IDS,
  type Mode,
} from '@/lib/ai-providers'
import { AIAvatar } from './ai-avatar'
import { cn } from '@/lib/utils'

const SUPPORTED_SET = new Set<string>(SUPPORTED_PROVIDER_IDS)
const visibleProviders = aiProviders.filter((p) => SUPPORTED_SET.has(p.id))

interface ComposerProps {
  activeProviderIds: string[]
  onToggleProvider: (id: string) => void
  onSend: (text: string) => Promise<void>
  onCancel: () => void
  isStreaming: boolean
  /** Whether the surrounding pane is wired to a real chat backend. */
  isLive: boolean
  mode: Mode
  /** Number of providers the next send will fan out to (0 disables Send). */
  recipientCount: number
}

export function Composer({
  activeProviderIds,
  onToggleProvider,
  onSend,
  onCancel,
  isStreaming,
  isLive,
  mode,
  recipientCount,
}: ComposerProps) {
  const [value, setValue] = useState('')
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`
  }, [value])

  // Focus on mount so the user can start typing immediately. We don't refocus
  // on subsequent renders (conversation switches, etc.) — the user might be
  // reading the just-loaded history.
  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    // Skip on touch devices to avoid forcing the on-screen keyboard up.
    const isTouch =
      typeof window !== 'undefined' &&
      'matchMedia' in window &&
      window.matchMedia('(hover: none)').matches
    if (!isTouch) el.focus()
  }, [])

  const trimmed = value.trim()
  const minRecipients = mode === 'debate' || mode === 'pipeline' ? 2 : 1
  const canSend =
    trimmed.length > 0 &&
    !isStreaming &&
    (!isLive || recipientCount >= minRecipients)

  const handleSend = async () => {
    if (!canSend) return
    const toSend = trimmed
    setValue('')
    try {
      await onSend(toSend)
    } catch {
      // The hook surfaces errors via the `error` prop on the parent — no need
      // to duplicate handling here. Keep the input cleared so the user can
      // retry from a clean slate.
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Cmd/Ctrl+Enter is an explicit send (works mid-IME composition too).
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      void handleSend()
      return
    }
    // Plain Enter sends; Shift+Enter inserts a newline. IME composition
    // (Korean, Japanese, Chinese) must NOT trigger send — `isComposing`
    // blocks that, otherwise a half-typed Hangul syllable submits the form.
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      void handleSend()
    }
  }

  return (
    <div className="px-3 pb-4 pt-2 md:px-6 md:pb-5">
      <div className="group relative rounded-sm border border-border bg-card/60 transition-colors focus-within:border-foreground/40">
        {/* Textarea row */}
        <div className="flex items-start gap-2 px-3 pt-3">
          <ChevronRight className="mt-[3px] h-3.5 w-3.5 shrink-0 text-muted-foreground/70" />
          <textarea
            ref={textareaRef}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              isLive
                ? mode === 'parallel'
                  ? recipientCount === 0
                    ? '아래 칩에서 AI를 1개 이상 선택해주세요…'
                    : `${recipientCount}개 AI에 동시 전송 — 메시지 입력`
                  : mode === 'debate'
                    ? recipientCount < 2
                      ? 'Debate 모드는 AI 2개 이상이 필요합니다…'
                      : `${recipientCount}개 AI가 순서대로 토론 — 메시지 입력`
                    : mode === 'pipeline'
                      ? recipientCount < 2
                        ? 'Pipeline 모드는 AI 2개 이상이 필요합니다…'
                        : `${recipientCount}단계 파이프라인 — 각 AI가 직전 결과를 다듬습니다`
                      : 'Claude에게 메시지 보내기'
                : '메시지를 입력하세요 · @로 AI 호출 · 파일을 끌어다 첨부'
            }
            rows={1}
            disabled={isStreaming}
            className="flex-1 resize-none bg-transparent text-[13.5px] leading-relaxed text-foreground placeholder:text-muted-foreground/60 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
            style={{ minHeight: '22px' }}
          />
        </div>

        {/* Bottom bar */}
        <div className="flex items-center gap-2 border-t border-border/60 px-2 py-2">
          {/* AI chips */}
          <div className="flex flex-1 items-center gap-1.5 overflow-x-auto">
            <AtSign className="h-3 w-3 shrink-0 text-muted-foreground/70" />
            {visibleProviders.map((provider) => {
              const active = activeProviderIds.includes(provider.id)
              return (
                <button
                  key={provider.id}
                  onClick={() => onToggleProvider(provider.id)}
                  className={cn(
                    'flex shrink-0 items-center gap-1.5 rounded-sm border px-1.5 py-[3px] font-mono text-[11px] transition-colors',
                    active
                      ? ''
                      : 'border-border bg-transparent text-muted-foreground hover:text-foreground',
                  )}
                  style={
                    active
                      ? {
                          borderColor: `${provider.color}80`,
                          background: `${provider.color}1A`,
                          color: provider.color,
                        }
                      : undefined
                  }
                >
                  <AIAvatar provider={provider} size="sm" />
                  {provider.name.toLowerCase()}
                </button>
              )
            })}
          </div>

          {/* Actions */}
          <div className="flex shrink-0 items-center gap-1 border-l border-border/60 pl-2">
            <button
              type="button"
              className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              aria-label="Attach"
            >
              <Paperclip className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              aria-label="Voice"
            >
              <Mic className="h-3.5 w-3.5" />
            </button>
            {isStreaming ? (
              <button
                type="button"
                onClick={onCancel}
                aria-label="Cancel"
                className="ml-1 flex h-7 items-center gap-1.5 rounded-sm border border-destructive/50 bg-destructive/10 px-2.5 font-mono text-[11px] uppercase tracking-[0.08em] text-destructive transition-colors hover:bg-destructive/20"
              >
                <Square className="h-3 w-3 fill-current" />
                cancel
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSend}
                disabled={!canSend}
                className={cn(
                  'ml-1 flex h-7 items-center gap-1.5 rounded-sm px-2.5 font-mono text-[11px] uppercase tracking-[0.08em] transition-colors',
                  canSend
                    ? 'bg-foreground text-background hover:bg-foreground/90'
                    : 'cursor-not-allowed border border-border bg-transparent text-muted-foreground/60',
                )}
                aria-label="Send"
              >
                send
                <ArrowUp className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Hint row */}
      <div className="mt-1.5 flex items-center justify-between px-1 font-mono text-[10px] text-muted-foreground/80">
        <span>
          <kbd className="rounded-[2px] border border-border bg-transparent px-1 py-px">↵</kbd> send{' '}
          ·{' '}
          <kbd className="rounded-[2px] border border-border bg-transparent px-1 py-px">⇧↵</kbd>{' '}
          newline
          {isStreaming && (
            <>
              {' · '}
              <kbd className="rounded-[2px] border border-border bg-transparent px-1 py-px">
                esc
              </kbd>{' '}
              cancel
            </>
          )}
        </span>
        <span className="uppercase tracking-[0.1em]">
          {isLive
            ? `${mode} · ${recipientCount} ai${recipientCount === 1 ? '' : 's'} · ${
                isStreaming ? 'streaming' : 'ready'
              }`
            : `${activeProviderIds.length} ais · ${mode}`}
        </span>
      </div>
    </div>
  )
}
