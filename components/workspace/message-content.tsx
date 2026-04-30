'use client'

import { useState, type ReactNode } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeHighlight from 'rehype-highlight'
import { Check, Copy } from 'lucide-react'
import { cn } from '@/lib/utils'

interface MessageContentProps {
  content: string
  /** Visual emphasis when this content is actively streaming (caret etc.). */
  streaming?: boolean
  className?: string
}

/**
 * Terminal-styled markdown renderer for AI chat output.
 *
 * - Streams safely: react-markdown re-parses on each render, and partial
 *   markdown (unclosed code fence, half-written list) degrades to plain text
 *   until completed.
 * - HTML in source is dropped (no rehype-raw): we never render attacker-
 *   controlled markup, so prompt-injected `<script>` / `<iframe>` is inert.
 * - Code blocks get syntax highlighting via rehype-highlight (highlight.js).
 *   Theme classes (`.hljs`, `.hljs-keyword`, etc.) are styled in
 *   `app/globals.css` so they match the rest of the editorial palette.
 */
export function MessageContent({ content, streaming, className }: MessageContentProps) {
  return (
    <div
      className={cn(
        'mc-md text-[13.5px] leading-[1.65] text-foreground/90',
        className,
      )}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeHighlight]}
        components={MARKDOWN_COMPONENTS}
      >
        {content}
      </ReactMarkdown>
      {streaming && <BlinkingCaret />}
    </div>
  )
}

const MARKDOWN_COMPONENTS: Components = {
  p({ children }) {
    return <p className="mb-2 last:mb-0">{children}</p>
  },
  h1({ children }) {
    return (
      <h1 className="mb-2 mt-3 text-[16px] font-semibold text-foreground first:mt-0">
        {children}
      </h1>
    )
  },
  h2({ children }) {
    return (
      <h2 className="mb-2 mt-3 text-[14.5px] font-semibold text-foreground first:mt-0">
        {children}
      </h2>
    )
  },
  h3({ children }) {
    return (
      <h3 className="mb-1.5 mt-2.5 text-[13.5px] font-semibold text-foreground first:mt-0">
        {children}
      </h3>
    )
  },
  ul({ children }) {
    return <ul className="mb-2 ml-5 list-disc space-y-1 last:mb-0">{children}</ul>
  },
  ol({ children }) {
    return (
      <ol className="mb-2 ml-5 list-decimal space-y-1 last:mb-0 marker:font-mono marker:text-muted-foreground">
        {children}
      </ol>
    )
  },
  li({ children }) {
    return <li className="leading-[1.6]">{children}</li>
  },
  a({ href, children }) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noreferrer noopener"
        className="text-foreground underline decoration-muted-foreground/60 underline-offset-2 hover:decoration-foreground"
      >
        {children}
      </a>
    )
  },
  strong({ children }) {
    return <strong className="font-semibold text-foreground">{children}</strong>
  },
  em({ children }) {
    return <em className="italic">{children}</em>
  },
  blockquote({ children }) {
    return (
      <blockquote className="mb-2 border-l-2 border-border pl-3 italic text-muted-foreground last:mb-0">
        {children}
      </blockquote>
    )
  },
  hr() {
    return <hr className="my-3 border-border" />
  },
  table({ children }) {
    return (
      <div className="mb-2 overflow-x-auto last:mb-0">
        <table className="w-full border-collapse font-mono text-[12px]">
          {children}
        </table>
      </div>
    )
  },
  thead({ children }) {
    return <thead className="border-b border-border">{children}</thead>
  },
  th({ children }) {
    return (
      <th className="border-b border-border px-2 py-1.5 text-left font-medium text-foreground/90">
        {children}
      </th>
    )
  },
  td({ children }) {
    return (
      <td className="border-b border-border/40 px-2 py-1.5 text-foreground/85">
        {children}
      </td>
    )
  },
  code(props) {
    // react-markdown v10 no longer types `inline` on the props; we infer it
    // from whether the content contains a newline (block) or doesn't (inline).
    // This is the workaround the maintainers recommend.
    const { className, children } = props as {
      className?: string
      children?: ReactNode
    }
    const text = childrenToString(children)
    const isBlock = text.includes('\n') || (className?.includes('language-') ?? false)
    if (isBlock) {
      // The actual <pre> wrapper handles the block container; here we just
      // return a styled <code> so highlight.js classes still apply.
      return (
        <code className={cn('hljs', className)}>{children}</code>
      )
    }
    return (
      <code className="rounded-[2px] border border-border bg-secondary/60 px-[5px] py-[1px] font-mono text-[12.5px] text-foreground">
        {children}
      </code>
    )
  },
  pre({ children }) {
    // Lift the code element out of children to read its language + text for
    // header + copy. We wrap it ourselves with our own header strip.
    const codeEl = extractCodeElement(children)
    const language = codeEl?.props?.className
      ?.toString()
      ?.match(/language-([\w-]+)/)?.[1]
    const codeText = codeEl ? childrenToString(codeEl.props.children) : ''
    return (
      <div className="mb-2 overflow-hidden rounded-sm border border-border/80 bg-[#0A0A0B] last:mb-0">
        <div className="flex items-center justify-between border-b border-border/60 px-2.5 py-1">
          <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground/80">
            {language ?? 'code'}
          </span>
          <CopyButton text={codeText} />
        </div>
        <pre className="overflow-x-auto px-3 py-2 font-mono text-[12.5px] leading-[1.55] text-foreground/90">
          {children}
        </pre>
      </div>
    )
  },
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  const copy = () => {
    navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 1200)
  }
  return (
    <button
      type="button"
      onClick={copy}
      aria-label="Copy code"
      className="flex items-center gap-1 rounded-[2px] px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
    >
      {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
      {copied ? 'copied' : 'copy'}
    </button>
  )
}

function BlinkingCaret() {
  return (
    <span className="ml-[1px] inline-block h-[1.05em] w-[7px] translate-y-[2px] bg-foreground/70 align-middle [animation:status-pulse_1.1s_ease-in-out_infinite]" />
  )
}

// ---------- helpers ----------

function childrenToString(children: ReactNode): string {
  if (typeof children === 'string') return children
  if (typeof children === 'number') return String(children)
  if (Array.isArray(children)) return children.map(childrenToString).join('')
  if (children && typeof children === 'object' && 'props' in children) {
    return childrenToString(
      (children as { props: { children?: ReactNode } }).props.children,
    )
  }
  return ''
}

function extractCodeElement(children: ReactNode): {
  props: { className?: string; children?: ReactNode }
} | null {
  if (Array.isArray(children)) {
    for (const c of children) {
      const found = extractCodeElement(c)
      if (found) return found
    }
    return null
  }
  if (children && typeof children === 'object' && 'props' in children) {
    const el = children as {
      type?: unknown
      props: { className?: string; children?: ReactNode }
    }
    if (el.type === 'code' || (typeof el.type === 'string' && el.type === 'code')) {
      return el
    }
    // Sometimes wrapped — recurse into children
    if (el.props?.children) {
      return extractCodeElement(el.props.children)
    }
  }
  return null
}
