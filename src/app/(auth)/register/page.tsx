'use client'

import Link from 'next/link'
import { useState, type FormEvent } from 'react'
import { onboard, type OnboardingResult } from '@/lib/supabase/onboarding'
import { actionClass, Field, LanguageSwitch } from '@/components/enterprise/form-controls'
import { enterpriseLabels, type EnterpriseLanguage } from '@/components/enterprise/labels'

export default function RegisterEnterprise() {
  const [language, setLanguage] = useState<EnterpriseLanguage>('en')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<OnboardingResult>()
  const t = enterpriseLabels[language]

  async function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const secret = new URLSearchParams(window.location.hash.slice(1)).get('invite')
    setBusy(true)
    setResult(undefined)
    try {
      const status = await onboard({
        kind: 'enterprise',
        enterprise: String(form.get('enterprise')),
        name: String(form.get('name')),
        mobile: String(form.get('mobile')),
        email: String(form.get('email')),
        password: String(form.get('password')),
        invite: String(form.get('invite') || secret || '').trim(),
      })
      setResult(status)
      if (status === 'created') window.history.replaceState(null, '', window.location.pathname)
    } catch {
      setResult('unavailable')
    } finally {
      setBusy(false)
    }
  }

  return <main lang={language} className="mx-auto grid min-h-screen w-full max-w-xl content-start gap-5 px-5 py-8">
    <div className="flex items-center justify-between gap-3">
      <Link href="/" className="text-lg font-semibold">TeamInbox</Link>
      <LanguageSwitch value={language} onChange={setLanguage} />
    </div>
    <h1 className="text-3xl font-semibold">{t.register}</h1>
    {result === 'created' ? <div className="grid gap-4">
      <p role="status">{t.registered}</p>
      <Link href="/login" className="w-fit underline">{t.signIn}</Link>
    </div> : <>
      <p className="text-sm text-muted-foreground">{t.invitation} {t.unverified}</p>
      <form className="grid gap-4" onSubmit={register}>
        <Field label={t.enterprise} name="enterprise" maxLength={120} autoComplete="organization" />
        <Field label={t.admin} name="name" maxLength={100} autoComplete="name" />
        <Field label={t.mobile} name="mobile" type="tel" autoComplete="tel" />
        <Field label={t.email} name="email" type="email" maxLength={254} autoComplete="email" />
        <Field label={t.password} name="password" type="password" minLength={12} maxLength={72} autoComplete="new-password" />
        <Field label={t.invite} name="invite" required={false} maxLength={64} autoComplete="off" />
        {result && <p role="alert" className="text-sm text-destructive">{result === 'invite' ? t.expired : t[result]}</p>}
        <button className={actionClass} disabled={busy}>{busy ? t.saving : t.register}</button>
      </form>
      <Link href="/login" className="w-fit underline">{t.signIn}</Link>
    </>}
  </main>
}
