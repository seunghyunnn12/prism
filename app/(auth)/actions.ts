'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createSupabaseServer } from '@/lib/supabase/server'

/**
 * Server actions for auth. Forms post to these so cookies are written from
 * a server context (the only place Supabase SSR can mutate them reliably).
 *
 * Returning `{ error }` lets the client form render the error inline. We
 * never throw the raw Supabase error message — it can leak email-existence
 * signals for enumeration attacks.
 */

export interface AuthActionResult {
  error?: string
}

export async function signInAction(
  _prevState: AuthActionResult | null,
  formData: FormData,
): Promise<AuthActionResult> {
  const email = (formData.get('email') as string | null)?.trim()
  const password = formData.get('password') as string | null
  if (!email || !password) {
    return { error: '이메일과 비밀번호를 입력해주세요.' }
  }

  const supabase = await createSupabaseServer()
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) {
    return { error: '이메일 또는 비밀번호가 올바르지 않습니다.' }
  }

  revalidatePath('/', 'layout')
  redirect('/')
}

export async function signUpAction(
  _prevState: AuthActionResult | null,
  formData: FormData,
): Promise<AuthActionResult> {
  const email = (formData.get('email') as string | null)?.trim()
  const password = formData.get('password') as string | null
  if (!email || !password) {
    return { error: '이메일과 비밀번호를 입력해주세요.' }
  }
  if (password.length < 8) {
    return { error: '비밀번호는 8자 이상이어야 합니다.' }
  }

  const supabase = await createSupabaseServer()
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000'
  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${appUrl}/auth/callback` },
  })
  if (error) {
    // Don't echo the raw message — generic copy avoids enumeration.
    return { error: '가입에 실패했습니다. 잠시 후 다시 시도해주세요.' }
  }

  revalidatePath('/', 'layout')
  redirect('/?signup=ok')
}

export async function signOutAction(): Promise<void> {
  const supabase = await createSupabaseServer()
  await supabase.auth.signOut()
  revalidatePath('/', 'layout')
  redirect('/')
}
