import { getProvider, type Message } from './ai-providers'
import { PROVIDER_DEFAULT_MODEL } from './pricing'
import { isProviderId } from './api-keys'

/**
 * Serialise a conversation to a Markdown document. Preserves user/assistant
 * roles, provider+model attribution, timestamps, and the raw markdown body
 * (so code blocks survive verbatim).
 */
export function conversationToMarkdown(args: {
  title: string
  messages: Message[]
  exportedAt?: Date
}): string {
  const exportedAt = args.exportedAt ?? new Date()
  const lines: string[] = []
  lines.push(`# ${args.title || '제목 없음'}`)
  lines.push('')
  lines.push(
    `_Exported from Prism on ${exportedAt.toLocaleString('ko-KR')}_`,
  )
  lines.push('')

  for (const m of args.messages) {
    if (m.content.length === 0) continue
    if (m.content === '[cancelled]' || m.content.startsWith('[error]')) continue

    if (m.role === 'user') {
      lines.push(`## You · ${m.timestamp}`)
      lines.push('')
      lines.push(m.content.trim())
      lines.push('')
      continue
    }

    // ai role
    const provider = m.providerId ? getProvider(m.providerId) : undefined
    const providerName = provider?.name ?? m.providerId ?? 'AI'
    const model =
      m.providerId && isProviderId(m.providerId)
        ? PROVIDER_DEFAULT_MODEL[m.providerId]
        : undefined
    const heading = model
      ? `## ${providerName} (${model}) · ${m.timestamp}`
      : `## ${providerName} · ${m.timestamp}`
    lines.push(heading)

    const meta: string[] = []
    if (m.pipelineStep) {
      meta.push(`step ${m.pipelineStep.current}/${m.pipelineStep.total}`)
    }
    if (m.usage) {
      meta.push(
        `${m.usage.inputTokens + m.usage.outputTokens} tokens (in ${m.usage.inputTokens} · out ${m.usage.outputTokens})`,
      )
    }
    if (meta.length > 0) {
      lines.push(`_${meta.join(' · ')}_`)
    }
    lines.push('')
    lines.push(m.content.trim())
    lines.push('')
  }

  return lines.join('\n')
}

/**
 * Trigger a browser download of `content` with `filename`. Used by the export
 * button — keeps the side-effecting blob+URL plumbing out of the React tree.
 */
export function downloadTextFile(
  content: string,
  filename: string,
  mimeType = 'text/markdown;charset=utf-8',
): void {
  if (typeof window === 'undefined') return
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  // Defer revoke so Safari has time to begin the download.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * Sanitise a conversation title into a safe-ish filename slug.
 * Korean characters are fine to keep verbatim — we only strip path separators
 * and reserved Windows characters.
 */
export function safeFilenameSlug(title: string, fallback = 'conversation'): string {
  const cleaned = title
    .trim()
    .replace(/[\\/:*?"<>|\r\n\t]+/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 60)
  return cleaned.length > 0 ? cleaned : fallback
}
