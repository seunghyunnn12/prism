'use client'

import { useState } from 'react'
import { Loader2 } from 'lucide-react'

export function UpgradeButton() {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const upgrade = async () => {
    setPending(true)
    setError(null)
    try {
      const res = await fetch('/api/stripe/checkout', { method: 'POST' })
      const data = (await res.json()) as { url?: string; message?: string }
      if (!res.ok || !data.url) {
        throw new Error(data.message || `Checkout failed (${res.status})`)
      }
      window.location.href = data.url
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error')
      setPending(false)
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={upgrade}
        disabled={pending}
        className="flex w-full items-center justify-center gap-1.5 rounded-sm bg-foreground px-3 py-2 font-mono text-[11.5px] uppercase tracking-[0.1em] text-background transition-colors hover:bg-foreground/90 disabled:pointer-events-none disabled:opacity-50"
      >
        {pending ? (
          <>
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            redirecting
          </>
        ) : (
          'pro로 업그레이드'
        )}
      </button>
      {error && (
        <p className="font-mono text-[10.5px] text-destructive">{error}</p>
      )}
    </div>
  )
}
