'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import {
  GitBranch,
  LogIn,
  LogOut,
  MessageSquare,
  Plus,
  Settings,
  Sparkles,
  Swords,
  Trash2,
  Workflow,
  X,
} from 'lucide-react'
import { type Mode } from '@/lib/ai-providers'
import { type Conversation } from '@/lib/conversations'
import { cn } from '@/lib/utils'
import { signOutAction } from '@/app/(auth)/actions'

export interface AuthSummary {
  available: boolean
  user: { id: string; email: string | null } | null
  plan: 'free' | 'pro' | 'team'
}

interface LeftSidebarProps {
  mode: Mode
  onModeChange: (mode: Mode) => void
  onOpenSettings?: () => void
  /** Clear the current chat (messages + persisted storage). */
  onClearChat?: () => void
  /** Disable the clear button (e.g., already empty or streaming). */
  clearDisabled?: boolean
  conversations: Conversation[]
  activeConversationId: string | null
  onNewConversation: () => void
  onSwitchConversation: (id: string) => void
  onRemoveConversation: (id: string) => void
  onRenameConversation: (id: string, nextTitle: string) => void
  auth: AuthSummary
}

const modes: { id: Mode; label: string; description: string; icon: typeof MessageSquare }[] = [
  { id: 'solo', label: 'Solo', description: '단일 AI와 1:1 대화', icon: MessageSquare },
  { id: 'parallel', label: 'Parallel', description: '같은 질문을 여러 AI에 동시에', icon: GitBranch },
  { id: 'debate', label: 'Debate', description: 'AI들이 서로의 답을 비평·보완', icon: Swords },
  { id: 'pipeline', label: 'Pipeline', description: '각 AI가 직전 결과를 다듬는 체인', icon: Workflow },
]

export function LeftSidebar({
  mode,
  onModeChange,
  onOpenSettings,
  onClearChat,
  clearDisabled,
  conversations,
  activeConversationId,
  onNewConversation,
  onSwitchConversation,
  onRemoveConversation,
  onRenameConversation,
  auth,
}: LeftSidebarProps) {
  return (
    <aside className="flex h-full w-full shrink-0 flex-col border-r border-border bg-sidebar md:w-[260px]">
      {/* Logo */}
      <div className="flex h-14 items-center gap-2.5 border-b border-border px-4">
        <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[2px] border border-foreground/30 bg-foreground/5">
          <span className="font-mono text-[10px] font-medium tracking-tighter text-foreground">
            PR
          </span>
        </div>
        <div className="flex flex-col leading-none">
          <span className="text-[13px] font-medium text-foreground">prism</span>
          <span className="font-mono text-[10px] text-muted-foreground">
            v0.1 · byok
          </span>
        </div>
      </div>

      {/* Conversations */}
      <div className="flex-1 overflow-y-auto px-3 py-4">
        <div className="mb-2 flex items-center justify-between px-2">
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
            chats
          </span>
          <button
            type="button"
            onClick={onNewConversation}
            className="flex h-5 w-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
            aria-label="New conversation"
            title="새 대화"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex flex-col">
          {conversations.length === 0 ? (
            <div className="px-2 py-3 font-mono text-[11px] text-muted-foreground/80">
              대화가 없습니다. + 버튼으로 시작하세요.
            </div>
          ) : (
            conversations.map((c) => (
              <ConversationRow
                key={c.id}
                conversation={c}
                isActive={c.id === activeConversationId}
                onSwitch={() => onSwitchConversation(c.id)}
                onRename={(next) => onRenameConversation(c.id, next)}
                onRemove={() => {
                  if (
                    typeof window !== 'undefined' &&
                    window.confirm(
                      `"${c.title || '제목 없는 대화'}"를 삭제할까요? 되돌릴 수 없습니다.`,
                    )
                  ) {
                    onRemoveConversation(c.id)
                  }
                }}
              />
            ))
          )}
        </div>

        {/* Mode selector */}
        <div className="mt-6">
          <span className="mb-2 block px-2 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
            mode
          </span>
          <div className="flex flex-col gap-0.5">
            {modes.map((m) => {
              const Icon = m.icon
              const selected = mode === m.id
              return (
                <button
                  key={m.id}
                  onClick={() => onModeChange(m.id)}
                  className={cn(
                    'group flex items-center gap-2.5 rounded-md px-2 py-2 text-left transition-all',
                    selected
                      ? 'bg-sidebar-accent text-foreground'
                      : 'text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-foreground',
                  )}
                >
                  {/* Marker */}
                  <div
                    className={cn(
                      'flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[2px] border transition-colors',
                      selected ? 'border-foreground bg-foreground/10' : 'border-border',
                    )}
                  >
                    {selected && <div className="h-1.5 w-1.5 rounded-[1px] bg-foreground" />}
                  </div>
                  <Icon
                    className={cn(
                      'h-3.5 w-3.5 shrink-0',
                      selected ? 'text-foreground' : 'text-muted-foreground',
                    )}
                  />
                  <div className="flex min-w-0 flex-col leading-tight">
                    <span className="text-[13px] font-medium">{m.label}</span>
                    <span className="text-[10px] text-muted-foreground">{m.description}</span>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="flex items-center gap-1 border-t border-border p-3">
        <button
          onClick={onOpenSettings}
          aria-label="Open settings"
          className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
        >
          <Settings className="h-4 w-4" />
        </button>
        <button
          onClick={() => {
            if (clearDisabled) return
            if (
              typeof window !== 'undefined' &&
              window.confirm('현재 대화를 모두 지울까요? 되돌릴 수 없습니다.')
            ) {
              onClearChat?.()
            }
          }}
          disabled={clearDisabled || !onClearChat}
          aria-label="Clear conversation"
          title="Clear conversation"
          className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-destructive disabled:pointer-events-none disabled:opacity-40"
        >
          <Trash2 className="h-4 w-4" />
        </button>
        <AuthFooter auth={auth} />
      </div>
    </aside>
  )
}

function AuthFooter({ auth }: { auth: AuthSummary }) {
  // Auth disabled (no Supabase env) — show a neutral placeholder so the
  // footer doesn't shift around between modes.
  if (!auth.available) {
    return (
      <div className="ml-auto flex min-w-0 items-center gap-2 rounded-sm px-2 py-1.5">
        <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[2px] border border-border bg-card font-mono text-[10px] text-foreground">
          ?
        </div>
        <div className="flex min-w-0 flex-col leading-tight">
          <span className="truncate text-[12px] font-medium text-foreground">guest</span>
          <span className="truncate font-mono text-[10px] text-muted-foreground">
            byok · 로컬 저장
          </span>
        </div>
      </div>
    )
  }

  if (!auth.user) {
    return (
      <Link
        href="/login"
        className="ml-auto flex min-w-0 items-center gap-2 rounded-sm border border-border bg-card/40 px-2 py-1.5 text-left transition-colors hover:bg-sidebar-accent"
      >
        <LogIn className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-foreground">
          로그인
        </span>
      </Link>
    )
  }

  // Signed in
  const initials = (auth.user.email ?? '?').slice(0, 2).toLowerCase()
  return (
    <div className="ml-auto flex min-w-0 items-center gap-1">
      <div className="flex min-w-0 items-center gap-2 rounded-sm px-2 py-1.5">
        <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[2px] border border-border bg-card font-mono text-[10px] text-foreground">
          {initials}
        </div>
        <div className="flex min-w-0 flex-col leading-tight">
          <span className="truncate text-[11.5px] font-medium text-foreground">
            {auth.user.email ?? 'user'}
          </span>
          <span
            className="truncate font-mono text-[10px] uppercase tracking-[0.08em]"
            style={
              auth.plan === 'pro' || auth.plan === 'team'
                ? { color: 'var(--chart-1)' }
                : { color: 'var(--muted-foreground)' }
            }
          >
            {auth.plan === 'free' ? (
              <>
                free ·{' '}
                <Link
                  href="/pricing"
                  className="inline-flex items-center gap-1 underline underline-offset-2 hover:text-foreground"
                >
                  <Sparkles className="h-2.5 w-2.5" /> pro
                </Link>
              </>
            ) : (
              auth.plan
            )}
          </span>
        </div>
      </div>
      <form action={signOutAction}>
        <button
          type="submit"
          aria-label="Sign out"
          title="로그아웃"
          className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
        >
          <LogOut className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  )
}

function ConversationRow({
  conversation,
  isActive,
  onSwitch,
  onRename,
  onRemove,
}: {
  conversation: Conversation
  isActive: boolean
  onSwitch: () => void
  onRename: (nextTitle: string) => void
  onRemove: () => void
}) {
  const title = conversation.title || '제목 없음'
  const [isEditing, setIsEditing] = useState(false)
  const [draft, setDraft] = useState(conversation.title)
  const inputRef = useRef<HTMLInputElement>(null)

  // Whenever we enter edit mode, focus + select-all so the user can just
  // type a new name without manually clearing the field.
  useEffect(() => {
    if (!isEditing) return
    const el = inputRef.current
    if (!el) return
    el.focus()
    el.select()
  }, [isEditing])

  // If the underlying title changes externally (e.g. auto-title fires after
  // first send), keep the draft in sync so re-opening edit shows the latest.
  useEffect(() => {
    if (!isEditing) setDraft(conversation.title)
  }, [conversation.title, isEditing])

  const commit = () => {
    const next = draft.trim()
    if (next.length > 0 && next !== conversation.title) {
      onRename(next)
    } else {
      setDraft(conversation.title)
    }
    setIsEditing(false)
  }

  const cancel = () => {
    setDraft(conversation.title)
    setIsEditing(false)
  }

  return (
    <div
      className={cn(
        'group relative flex items-center gap-2 rounded-sm pr-1 transition-colors',
        isActive ? 'bg-sidebar-accent' : 'hover:bg-sidebar-accent/50',
      )}
    >
      {isActive && (
        <span className="absolute left-0 top-1/2 h-4 w-px -translate-y-1/2 bg-foreground" />
      )}
      {isEditing ? (
        <div className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1">
          <span className="h-1.5 w-1.5 shrink-0 rounded-[1px] bg-foreground" />
          <input
            ref={inputRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                commit()
              } else if (e.key === 'Escape') {
                e.preventDefault()
                cancel()
              }
            }}
            className="min-w-0 flex-1 rounded-[2px] border border-foreground/40 bg-card px-1.5 py-0.5 text-[12.5px] text-foreground outline-none focus:border-foreground"
          />
        </div>
      ) : (
        <>
          <button
            type="button"
            onClick={onSwitch}
            onDoubleClick={() => setIsEditing(true)}
            className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left"
            title="더블클릭으로 이름 수정"
          >
            <span
              className={cn(
                'h-1.5 w-1.5 shrink-0 rounded-[1px] transition-colors',
                isActive
                  ? 'bg-foreground'
                  : 'bg-muted-foreground/40 group-hover:bg-muted-foreground/70',
              )}
            />
            <span
              className={cn(
                'truncate text-[12.5px]',
                isActive ? 'text-foreground' : 'text-sidebar-foreground',
              )}
            >
              {title}
            </span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onRemove()
            }}
            aria-label="Delete conversation"
            title="대화 삭제"
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[2px] text-muted-foreground/0 transition-colors hover:bg-secondary hover:text-destructive group-hover:text-muted-foreground/70"
          >
            <X className="h-3 w-3" />
          </button>
        </>
      )}
    </div>
  )
}
