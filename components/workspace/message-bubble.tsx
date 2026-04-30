'use client'

import { Check, Copy, FileCode, MoreHorizontal, RotateCcw } from 'lucide-react'
import { getProvider, type Message } from '@/lib/ai-providers'
import {
  costForProvider,
  PROVIDER_DEFAULT_MODEL,
} from '@/lib/pricing'
import { isProviderId } from '@/lib/api-keys'
import { AIAvatar } from './ai-avatar'
import { MessageContent } from './message-content'
import { FailureBlock } from './failure-block'
import { useState } from 'react'

interface MessageBubbleProps {
  message: Message
  allMessages?: Message[]
  onRetry?: (messageId: string) => void
  /** Disable the retry button (e.g., another stream is in flight). */
  retryDisabled?: boolean
}

export function MessageBubble({
  message,
  allMessages,
  onRetry,
  retryDisabled,
}: MessageBubbleProps) {
  const [copied, setCopied] = useState(false)

  const copy = (text: string) => {
    navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 1200)
  }

  // USER MESSAGE
  if (message.role === 'user') {
    return (
      <div className="group flex gap-4">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[2px] border border-border bg-card font-mono text-[11px] text-foreground">
          ak
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2 pt-1">
          <div className="flex items-baseline gap-2">
            <span className="font-mono text-[12px] uppercase tracking-[0.08em] text-foreground">
              you
            </span>
            <span className="font-mono text-[10px] text-muted-foreground/70">
              {message.timestamp}
            </span>
          </div>
          <div className="text-[14.5px] leading-[1.65] text-foreground/90">
            {message.content}
          </div>
          {message.fileRefs && message.fileRefs.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {message.fileRefs.map((file) => (
                <div
                  key={file}
                  className="flex items-center gap-1.5 rounded border border-border/60 bg-secondary/40 px-2 py-0.5 font-mono text-[11px] text-muted-foreground transition-colors hover:border-border hover:text-foreground"
                >
                  <FileCode className="h-3 w-3 opacity-60" />
                  {file}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    )
  }

  // AI MESSAGE
  const provider = message.providerId ? getProvider(message.providerId) : undefined
  if (!provider) return null

  const isThinking = message.status === 'thinking'

  // Find referenced messages for the reply indicator
  const referencedProviders = (message.references ?? [])
    .map((id) => allMessages?.find((m) => m.id === id))
    .filter((m): m is Message => Boolean(m && m.providerId))
    .map((m) => getProvider(m.providerId!))
    .filter((p): p is NonNullable<typeof p> => Boolean(p))

  return (
    <div className="group flex gap-4">
      <AIAvatar provider={provider} thinking={isThinking} />

      <div className="flex min-w-0 flex-1 flex-col gap-2 pt-1">
        {/* Header: name + model + timestamp */}
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          {message.pipelineStep && (
            <span
              className="rounded-[2px] border border-border bg-card/60 px-1.5 py-[1px] font-mono text-[10px] uppercase tracking-[0.08em] text-foreground/80"
              title={`Pipeline step ${message.pipelineStep.current} of ${message.pipelineStep.total}`}
            >
              step {message.pipelineStep.current}/{message.pipelineStep.total}
            </span>
          )}
          <span
            className="font-mono text-[12px] uppercase tracking-[0.08em]"
            style={{ color: provider.color }}
          >
            {provider.name.toLowerCase()}
          </span>
          <span className="font-mono text-[10px] text-muted-foreground/70">
            {provider.model}
          </span>
          <span className="text-muted-foreground/40">·</span>
          <span className="font-mono text-[10px] text-muted-foreground/70">{message.timestamp}</span>
          {referencedProviders.length > 0 && (
            <>
              <span className="text-muted-foreground/40">·</span>
              <span className="text-[11px] text-muted-foreground/70">
                replying to{' '}
                {referencedProviders.map((p, i) => (
                  <span key={p.id}>
                    <span style={{ color: p.color }}>{p.name}</span>
                    {i < referencedProviders.length - 1 && (
                      <span className="text-muted-foreground/40">, </span>
                    )}
                  </span>
                ))}
              </span>
            </>
          )}
          {isThinking && (
            <>
              <span className="text-muted-foreground/40">·</span>
              <span
                className="flex items-center gap-1 text-[11px] italic"
                style={{ color: provider.color }}
              >
                <span className="thinking-dot-1 inline-block h-1 w-1 rounded-full bg-current" />
                <span className="thinking-dot-2 inline-block h-1 w-1 rounded-full bg-current" />
                <span className="thinking-dot-3 inline-block h-1 w-1 rounded-full bg-current" />
                <span className="ml-0.5">thinking</span>
              </span>
            </>
          )}
        </div>

        {/* Message content — markdown rendered, code highlighted */}
        {message.content === '[cancelled]' ? (
          <FailureBlock label="cancelled" tone="muted" onRetry={onRetry ? () => onRetry(message.id) : undefined} retryDisabled={retryDisabled} />
        ) : message.content.startsWith('[error]') ? (
          <FailureBlock
            label={message.content.replace(/^\[error\]\s*/, '') || 'error'}
            tone="destructive"
            onRetry={onRetry ? () => onRetry(message.id) : undefined}
            retryDisabled={retryDisabled}
          />
        ) : (
          <MessageContent
            content={message.content}
            streaming={message.status === 'responding'}
          />
        )}

        {/* Code block */}
        {message.codeBlock && (
          <div className="mt-1 overflow-hidden rounded border border-border/60 bg-[#08080C]">
            <div className="flex items-center justify-between border-b border-border/60 px-3 py-1.5">
              <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground/80">
                {message.codeBlock.language}
              </span>
              <button
                onClick={() => copy(message.codeBlock!.code)}
                className="flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              >
                {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="overflow-x-auto p-3 font-mono text-[12px] leading-relaxed">
              <code className="text-foreground/85">{message.codeBlock.code}</code>
            </pre>
          </div>
        )}

        {/* Action toolbar + per-message usage */}
        {!isThinking && (
          <div className="-ml-1 flex items-center gap-1.5">
            <div className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
              <button
                onClick={() => copy(message.content)}
                className="flex items-center gap-1 rounded px-1.5 py-1 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                title="Copy"
              >
                <Copy className="h-3 w-3" />
              </button>
              {onRetry && (
                <button
                  onClick={() => onRetry(message.id)}
                  disabled={retryDisabled}
                  title="Regenerate"
                  className="flex items-center gap-1 rounded px-1.5 py-1 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
                >
                  <RotateCcw className="h-3 w-3" />
                </button>
              )}
              <button
                className="flex items-center gap-1 rounded px-1.5 py-1 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                title="More"
              >
                <MoreHorizontal className="h-3 w-3" />
              </button>
            </div>
            <UsageStat message={message} />
          </div>
        )}
      </div>
    </div>
  )
}

function UsageStat({ message }: { message: Message }) {
  if (!message.usage || !message.providerId) return null
  if (!isProviderId(message.providerId)) return null
  const { inputTokens, outputTokens } = message.usage
  const total = inputTokens + outputTokens
  if (total === 0) return null
  const cost = costForProvider(message.providerId, message.usage)
  const model = PROVIDER_DEFAULT_MODEL[message.providerId]
  return (
    <span
      className="font-mono text-[10px] text-muted-foreground/70"
      title={`${inputTokens} in · ${outputTokens} out · ${model}`}
    >
      {formatTokensCompact(total)} tok · ${cost < 0.01 ? cost.toFixed(4) : cost.toFixed(3)}
    </span>
  )
}

function formatTokensCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`
  return String(n)
}
