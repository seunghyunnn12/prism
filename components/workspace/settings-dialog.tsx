'use client'

import { useEffect, useMemo, useState } from 'react'
import { Eye, EyeOff, KeyRound, Trash2 } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  getApiKey,
  maskApiKey,
  setApiKey,
  type ProviderId,
} from '@/lib/api-keys'

interface SettingsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

interface ProviderField {
  id: ProviderId
  label: string
  placeholder: string
  consoleHref: string
  consoleLabel: string
}

// Order matches what we currently support end-to-end. Grok / Perplexity slots
// will be added when their stream functions land in app/api/chat/route.ts.
const PROVIDER_FIELDS: readonly ProviderField[] = [
  {
    id: 'claude',
    label: 'Claude (Anthropic)',
    placeholder: 'sk-ant-api03-…',
    consoleHref: 'https://console.anthropic.com/settings/keys',
    consoleLabel: 'console.anthropic.com',
  },
  {
    id: 'chatgpt',
    label: 'ChatGPT (OpenAI)',
    placeholder: 'sk-proj-…',
    consoleHref: 'https://platform.openai.com/api-keys',
    consoleLabel: 'platform.openai.com',
  },
  {
    id: 'gemini',
    label: 'Gemini (Google AI)',
    placeholder: 'AIza…',
    consoleHref: 'https://aistudio.google.com/apikey',
    consoleLabel: 'aistudio.google.com',
  },
]

export function SettingsDialog({ open, onOpenChange }: SettingsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-mono text-[13px] uppercase tracking-[0.1em]">
            <KeyRound className="h-3.5 w-3.5 text-foreground/80" />
            api keys
          </DialogTitle>
          <DialogDescription className="text-[12.5px] leading-relaxed">
            BYOK — 키는 사용자 브라우저의 localStorage에만 저장됩니다. 매 요청 시
            로컬 서버를 거쳐 해당 provider로 한 번 전달될 뿐, 서버는 키를 기록하지도
            저장하지도 않습니다.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col divide-y divide-border">
          {PROVIDER_FIELDS.map((field) => (
            <ProviderKeyRow key={field.id} field={field} dialogOpen={open} />
          ))}
        </div>

        <DialogFooter className="sm:justify-end">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="font-mono text-[11px] uppercase tracking-[0.1em]"
          >
            close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

interface ProviderKeyRowProps {
  field: ProviderField
  /** Re-syncs the row from storage every time the dialog opens. */
  dialogOpen: boolean
}

function ProviderKeyRow({ field, dialogOpen }: ProviderKeyRowProps) {
  const [draft, setDraft] = useState('')
  const [reveal, setReveal] = useState(false)
  const [savedMask, setSavedMask] = useState<string | null>(null)
  const [justSaved, setJustSaved] = useState(false)

  useEffect(() => {
    if (!dialogOpen) return
    const existing = getApiKey(field.id)
    setSavedMask(existing ? maskApiKey(existing) : null)
    setDraft('')
    setReveal(false)
    setJustSaved(false)
  }, [dialogOpen, field.id])

  const trimmed = useMemo(() => draft.trim(), [draft])

  const save = () => {
    if (trimmed.length === 0) return
    setApiKey(field.id, trimmed)
    setSavedMask(maskApiKey(trimmed))
    setDraft('')
    setReveal(false)
    setJustSaved(true)
  }

  const clear = () => {
    setApiKey(field.id, '')
    setSavedMask(null)
    setDraft('')
    setReveal(false)
    setJustSaved(false)
  }

  return (
    <div className="flex flex-col gap-2 py-3">
      <div className="flex items-center justify-between gap-2">
        <Label
          htmlFor={`api-key-${field.id}`}
          className="font-mono text-[11px] uppercase tracking-[0.08em] text-foreground/90"
        >
          {field.label}
        </Label>
        {savedMask && (
          <span className="font-mono text-[10.5px] text-muted-foreground">
            saved · {savedMask}
          </span>
        )}
      </div>

      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Input
            id={`api-key-${field.id}`}
            type={reveal ? 'text' : 'password'}
            value={draft}
            placeholder={savedMask ? 'enter a new key to replace…' : field.placeholder}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => {
              setDraft(e.target.value)
              setJustSaved(false)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') save()
            }}
            className="pr-9 font-mono text-[12px]"
          />
          <button
            type="button"
            onClick={() => setReveal((v) => !v)}
            aria-label={reveal ? 'Hide key' : 'Show key'}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          >
            {reveal ? (
              <EyeOff className="h-3.5 w-3.5" />
            ) : (
              <Eye className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        <Button
          type="button"
          size="sm"
          onClick={save}
          disabled={trimmed.length === 0}
          className="font-mono text-[11px] uppercase tracking-[0.1em]"
        >
          save
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={clear}
          disabled={!savedMask}
          aria-label={`Clear ${field.label} key`}
          className="text-muted-foreground hover:text-destructive"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>

      <div className="flex items-center justify-between text-[10.5px] text-muted-foreground">
        <a
          href={field.consoleHref}
          target="_blank"
          rel="noreferrer"
          className="font-mono underline-offset-2 hover:text-foreground hover:underline"
        >
          키 발급 · {field.consoleLabel}
        </a>
        {justSaved && (
          <span
            className="font-mono uppercase tracking-[0.1em]"
            style={{ color: 'var(--chart-1)' }}
          >
            saved
          </span>
        )}
      </div>
    </div>
  )
}
