'use client'

import { Check, Copy } from 'lucide-react'
import { useState } from 'react'
import { getProvider, type Message } from '@/lib/ai-providers'
import {
  costForProvider,
  PROVIDER_DEFAULT_MODEL,
} from '@/lib/pricing'
import { isProviderId } from '@/lib/api-keys'
import { cn } from '@/lib/utils'
import { MessageContent } from './message-content'
import { FailureBlock } from './failure-block'

interface ParallelRowProps {
  messages: Message[]
  onRetry?: (messageId: string) => void
  retryDisabled?: boolean
}

/**
 * One parallel turn rendered as a side-by-side grid of provider columns.
 * Each column streams independently. With 1 message we degrade to a single
 * full-width column (so the same component handles solo cleanly).
 */
export function ParallelRow({ messages, onRetry, retryDisabled }: ParallelRowProps) {
  if (messages.length === 0) return null

  return (
    <div
      className={cn(
        'grid gap-2',
        // 1 col when alone; 2 when there are 2; 3+ otherwise.
        messages.length === 1 && 'grid-cols-1',
        messages.length === 2 && 'grid-cols-1 md:grid-cols-2',
        messages.length >= 3 && 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3',
      )}
    >
      {messages.map((msg) => (
        <ParallelColumn
          key={msg.id}
          message={msg}
          onRetry={onRetry}
          retryDisabled={retryDisabled}
        />
      ))}
    </div>
  )
}

function ParallelColumn({
  message,
  onRetry,
  retryDisabled,
}: {
  message: Message
  onRetry?: (messageId: string) => void
  retryDisabled?: boolean
}) {
  const [copied, setCopied] = useState(false)
  const provider = message.providerId ? getProvider(message.providerId) : undefined
  if (!provider) return null

  const isThinking = message.status === 'thinking'
  const isResponding = message.status === 'responding'
  const isComplete = message.status === 'complete'
  const isError = message.content.startsWith('[error]')
  const isCancelled = message.content.startsWith('[cancelled]')

  const copy = () => {
    navigator.clipboard.writeText(message.content)
    setCopied(true)
    setTimeout(() => setCopied(false), 1200)
  }

  return (
    <div
      className={cn(
        'group/col flex min-w-0 flex-col rounded-sm border bg-card/40 transition-colors',
        isError ? 'border-destructive/40' : 'border-border',
      )}
      style={
        isResponding && !isError
          ? { boxShadow: `inset 0 0 0 1px ${provider.color}55` }
          : undefined
      }
    >
      {/* Column header */}
      <div className="flex items-center gap-2 border-b border-border/70 px-2.5 py-1.5">
        <div
          className={cn(
            'h-1.5 w-1.5 shrink-0 rounded-[1px]',
            isThinking && 'status-pulse',
            isError && 'opacity-50',
          )}
          style={{ backgroundColor: provider.color }}
        />
        <span
          className="font-mono text-[11px] uppercase tracking-[0.08em]"
          style={{ color: provider.color }}
        >
          {provider.name.toLowerCase()}
        </span>
        <span className="font-mono text-[10px] text-muted-foreground/70">
          {provider.model}
        </span>
        <span className="ml-auto font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground/70">
          {isError
            ? 'error'
            : isCancelled
              ? 'cancelled'
              : isThinking
                ? 'thinking'
                : isResponding
                  ? 'streaming'
                  : 'done'}
        </span>
        {isComplete && !isError && !isCancelled && (
          <button
            type="button"
            onClick={copy}
            aria-label="Copy"
            className="rounded p-1 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground opacity-0 group-hover/col:opacity-100"
          >
            {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
          </button>
        )}
      </div>

      {/* Body */}
      <div className="flex-1 px-3 py-2.5">
        {isThinking && message.content.length === 0 ? (
          <ThinkingDots color={provider.color} />
        ) : isCancelled ? (
          <FailureBlock
            label="cancelled"
            tone="muted"
            onRetry={onRetry ? () => onRetry(message.id) : undefined}
            retryDisabled={retryDisabled}
          />
        ) : isError ? (
          <FailureBlock
            label={message.content.replace(/^\[error\]\s*/, '') || 'error'}
            tone="destructive"
            onRetry={onRetry ? () => onRetry(message.id) : undefined}
            retryDisabled={retryDisabled}
          />
        ) : (
          <MessageContent content={message.content} streaming={isResponding} />
        )}
      </div>

      {/* Footer: per-column usage when available */}
      {message.usage && !isError && !isCancelled && (
        <ColumnUsage message={message} />
      )}
    </div>
  )
}

function ColumnUsage({ message }: { message: Message }) {
  if (!message.usage || !message.providerId) return null
  if (!isProviderId(message.providerId)) return null
  const { inputTokens, outputTokens } = message.usage
  const total = inputTokens + outputTokens
  if (total === 0) return null
  const cost = costForProvider(message.providerId, message.usage)
  const model = PROVIDER_DEFAULT_MODEL[message.providerId]
  return (
    <div
      className="flex items-center justify-between border-t border-border/60 px-3 py-1 font-mono text-[10px] text-muted-foreground/80"
      title={`${inputTokens} in · ${outputTokens} out · ${model}`}
    >
      <span>
        in {formatTokensCompact(inputTokens)} · out {formatTokensCompact(outputTokens)}
      </span>
      <span>${cost < 0.01 ? cost.toFixed(4) : cost.toFixed(3)}</span>
    </div>
  )
}

function formatTokensCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`
  return String(n)
}

function ThinkingDots({ color }: { color: string }) {
  return (
    <span
      className="inline-flex items-center gap-1 text-[12px]"
      style={{ color }}
    >
      <span className="thinking-dot-1 inline-block h-1.5 w-1.5 rounded-[1px] bg-current" />
      <span className="thinking-dot-2 inline-block h-1.5 w-1.5 rounded-[1px] bg-current" />
      <span className="thinking-dot-3 inline-block h-1.5 w-1.5 rounded-[1px] bg-current" />
    </span>
  )
}
