'use client'

import Link from 'next/link'
import { useEffect, useState, type FormEvent } from 'react'
import { demoLoginEmail } from '@/lib/auth/demo-login'
import { createClient } from '@/lib/supabase/client'
import { actionClass, Field, LanguageSwitch } from '@/components/enterprise/form-controls'
import { enterpriseLabels, type EnterpriseLanguage } from '@/components/enterprise/labels'

type Stage = 'loading' | 'email' | 'details' | 'pending' | 'approved' | 'declined'

export default function RegisterEnterprise() {
  const [language, setLanguage] = useState<EnterpriseLanguage>('en')
  const [stage, setStage] = useState<Stage>('loading')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const t = enterpriseLabels[language]
  const tamil = language === 'ta'

  useEffect(() => {
    let active = true
    void createClient().rpc('teaminbox_registration_status').then(({ data }) => {
      if (active) setStage(data === 'incomplete' ? 'details' : data === 'pending' || data === 'approved' || data === 'declined' ? data : 'email')
    })
    return () => { active = false }
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const client = createClient()
    setBusy(true)
    setMessage('')
    try {
      if (stage === 'email') {
        if (form.get('website')) return
        const email = String(form.get('email')).trim().toLowerCase()
        const prepared = await fetch('/api/enterprise/verify-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email }),
        })
        if (prepared.status === 429) {
          const seconds = Number(prepared.headers.get('Retry-After'))
          const retryAt = new Date(Date.now() + seconds * 1000).toLocaleTimeString(tamil ? 'ta' : 'en', {
            hour: 'numeric', minute: '2-digit', second: '2-digit',
          })
          setMessage(seconds > 0
            ? tamil ? `${retryAt} மணிக்கு மீண்டும் முயற்சிக்கவும்.` : `Try again at ${retryAt} (your local time).`
            : tamil ? 'சிறிது நேரம் கழித்து மீண்டும் முயற்சிக்கவும்.' : 'Too many verification requests. Try again later.')
          return
        }
        if (!prepared.ok) {
          setMessage(tamil ? 'மின்னஞ்சல் சரிபார்ப்பு தற்போது கிடைக்கவில்லை. பின்னர் முயற்சிக்கவும்.' : 'Email verification is currently unavailable. Try again later.')
          return
        }
        const { error } = await client.auth.resend({
          email,
          type: 'signup',
          options: { emailRedirectTo: new URL('/auth/callback', location.origin).href },
        })
        if (error) throw error
        setMessage(tamil ? 'இந்த உலாவியில் மின்னஞ்சல் இணைப்பைத் திறந்து தொடரவும்.' : 'Open the verification link in your email to continue.')
        return
      }

      const alias = demoLoginEmail(String(form.get('mobile')))
      const password = String(form.get('password'))
      if (!alias || password.length < 12 || new TextEncoder().encode(password).length > 72) {
        setMessage(t.invalid)
        return
      }
      const updated = await client.auth.updateUser({ password })
      if (updated.error) throw updated.error
      const { error } = await client.rpc('teaminbox_submit_verified_registration', {
        enterprise: String(form.get('enterprise')),
        administrator: String(form.get('name')),
        mobile: '+' + alias.split('@')[0],
      })
      if (error) throw error
      setStage('pending')
    } catch {
      setMessage(t.unavailable)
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
    {stage === 'pending' && <p role="status">{tamil ? 'நிறுவனப் பதிவு ஒப்புதலுக்குக் காத்திருக்கிறது.' : 'Your enterprise registration is pending approval. Sign in later with your email and password to check its status.'}</p>}
    {stage === 'declined' && <p role="status">{tamil ? 'நிறுவனப் பதிவு நிராகரிக்கப்பட்டது.' : 'Your registration was declined.'}</p>}
    {stage === 'approved' && <Link className="underline" href="/dashboard">{tamil ? 'பணியிடத்தைத் திறக்கவும்' : 'Open your workspace'}</Link>}
    {(stage === 'email' || stage === 'details') && <form className="grid gap-4" onSubmit={submit}>
      {stage === 'email' ? <>
        <Field label={t.email} name="email" type="email" maxLength={254} autoComplete="email" />
        <input name="website" type="text" hidden tabIndex={-1} autoComplete="off" />
      </> : <>
        <Field label={t.enterprise} name="enterprise" maxLength={120} autoComplete="organization" />
        <Field label={t.admin} name="name" maxLength={100} autoComplete="name" />
        <Field label={t.mobile} name="mobile" type="tel" autoComplete="tel" />
        <p>{t.unverified}</p>
        <Field label={t.password} name="password" type="password" minLength={12} maxLength={72} autoComplete="new-password" />
      </>}
      {message && <p role="status">{message}</p>}
      <button className={actionClass} disabled={busy}>{busy ? t.saving : stage === 'details' ? t.register : tamil ? 'மின்னஞ்சலைச் சரிபார்க்கவும்' : 'Verify email'}</button>
    </form>}
    {stage === 'email' && <Link href="/login" className="w-fit underline">{t.signIn}</Link>}
    {stage !== 'email' && stage !== 'loading' && <button className="w-fit underline" onClick={async () => {
      await createClient().auth.signOut({ scope: 'local' })
      window.location.assign('/login')
    }}>{tamil ? 'வெளியேறு' : 'Sign out'}</button>}
  </main>
}
