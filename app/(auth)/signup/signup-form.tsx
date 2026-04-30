'use client'

import { useActionState } from 'react'
import { Loader2 } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { signUpAction, type AuthActionResult } from '../actions'

const initialState: AuthActionResult | null = null

export function SignupForm() {
  const [state, formAction, isPending] = useActionState(signUpAction, initialState)

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="email" className="font-mono text-[11px] uppercase tracking-[0.08em]">
          email
        </Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          className="font-mono text-[12.5px]"
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label
          htmlFor="password"
          className="font-mono text-[11px] uppercase tracking-[0.08em]"
        >
          password (8자 이상)
        </Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
          className="font-mono text-[12.5px]"
        />
      </div>

      {state?.error && (
        <p className="rounded-sm border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 font-mono text-[11.5px] text-destructive">
          {state.error}
        </p>
      )}

      <button
        type="submit"
        disabled={isPending}
        className="mt-2 flex h-9 items-center justify-center gap-1.5 rounded-sm bg-foreground font-mono text-[11.5px] uppercase tracking-[0.1em] text-background transition-colors hover:bg-foreground/90 disabled:pointer-events-none disabled:opacity-50"
      >
        {isPending ? (
          <>
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            creating account
          </>
        ) : (
          'create account'
        )}
      </button>

      <p className="font-mono text-[10px] leading-relaxed text-muted-foreground/70">
        가입 시 입력한 이메일로 확인 링크가 발송될 수 있습니다 (Supabase 설정에 따름).
        링크를 클릭하면 로그인됩니다.
      </p>
    </form>
  )
}
