'use client'

import { useState, type FormEvent } from 'react'
import { actionClass, Field } from '@/components/enterprise/form-controls'
import { createClient } from '@/lib/supabase/client'

export default function OwnerLogin() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const client = createClient()
    setBusy(true)
    setError('')
    try {
      const { error: loginError } = await client.auth.signInWithPassword({
        email: String(fields.get('email')).trim(),
        password: String(fields.get('password')),
      })
      if (loginError) {
        setError('Owner sign-in failed. Check your email and password.')
        return
      }
      const { data, error: accessError } = await client.rpc('teaminbox_has_platform_access')
      if (accessError || data !== true) {
        await client.auth.signOut({ scope: 'local' })
        setError('This account does not have platform owner access.')
        return
      }
      window.location.assign('/dashboard/platform')
    } catch {
      setError('Sign-in is temporarily unavailable.')
    } finally {
      setBusy(false)
    }
  }

  return <main className="mx-auto grid max-w-md gap-5 p-6">
    <h1 className="text-2xl font-semibold">TeamInbox owner sign-in</h1>
    <form className="grid gap-4" onSubmit={signIn}>
      <Field label="Owner email" name="email" type="email" autoComplete="username" />
      <Field label="Password" name="password" type="password" autoComplete="current-password" />
      {error && <p role="alert">{error}</p>}
      <button className={actionClass} disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
    </form>
  </main>
}
