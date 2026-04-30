'use client'

import { RotateCcw } from 'lucide-react'
import { cn } from '@/lib/utils'

interface FailureBlockProps {
  /** Short status word like "cancelled" or the full error sentence. */
  label: string
  tone: 'muted' | 'destructive'
  onRetry?: () => void
  retryDisabled?: boolean
}

/**
 * Inline marker for AI messages that didn't produce real content. Replaces
 * the body when the message is `[error]` or `[cancelled]`. Shows a Retry
 * button right where the user is looking instead of relying on a hover-only
 * toolbar — important because failed responses are exactly when the user
 * needs the action surfaced.
 */
export function FailureBlock({
  label,
  tone,
  onRetry,
  retryDisabled,
}: FailureBlockProps) {
  return (
    <div
      className={cn(
        'flex w-full items-center gap-2 rounded-sm border px-2.5 py-1.5',
        tone === 'destructive'
          ? 'border-destructive/40 bg-destructive/5'
          : 'border-border bg-card/50',
      )}
    >
      <span
        className={cn(
          'h-1.5 w-1.5 shrink-0 rounded-[1px]',
          tone === 'destructive' ? 'bg-destructive' : 'bg-muted-foreground',
        )}
      />
      <span
        className={cn(
          'min-w-0 flex-1 truncate font-mono text-[11.5px]',
          tone === 'destructive' ? 'text-destructive' : 'text-muted-foreground',
        )}
        title={label}
      >
        {label}
      </span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          disabled={retryDisabled}
          className="flex shrink-0 items-center gap-1 rounded-[2px] border border-border bg-background px-1.5 py-[2px] font-mono text-[10.5px] uppercase tracking-[0.08em] text-foreground transition-colors hover:bg-secondary disabled:pointer-events-none disabled:opacity-40"
        >
          <RotateCcw className="h-3 w-3" />
          retry
        </button>
      )}
    </div>
  )
}
