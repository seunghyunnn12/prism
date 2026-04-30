import Link from 'next/link'
import { LoginForm } from './login-form'

export default function LoginPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="font-mono text-[12px] uppercase tracking-[0.18em] text-foreground/80">
          sign in
        </h1>
        <p className="text-[14px] text-foreground">로그인</p>
      </div>

      <LoginForm />

      <p className="text-[12.5px] text-muted-foreground">
        아직 계정이 없으신가요?{' '}
        <Link
          href="/signup"
          className="text-foreground underline underline-offset-2 hover:decoration-foreground"
        >
          회원가입
        </Link>
      </p>
    </div>
  )
}
