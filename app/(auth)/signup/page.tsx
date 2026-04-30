import Link from 'next/link'
import { SignupForm } from './signup-form'

export default function SignupPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="font-mono text-[12px] uppercase tracking-[0.18em] text-foreground/80">
          sign up
        </h1>
        <p className="text-[14px] text-foreground">회원가입</p>
        <p className="mt-1 text-[12.5px] text-muted-foreground">
          가입하면 무료 크레딧 100개가 즉시 지급됩니다. 카드 등록 없이 시작하세요.
        </p>
      </div>

      <SignupForm />

      <p className="text-[12.5px] text-muted-foreground">
        이미 계정이 있으신가요?{' '}
        <Link
          href="/login"
          className="text-foreground underline underline-offset-2 hover:decoration-foreground"
        >
          로그인
        </Link>
      </p>
    </div>
  )
}
