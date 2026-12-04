'use client'

import Link from 'next/link'
import { useEffect, useState, type FormEvent } from 'react'
import { demoLoginEmail } from '@/lib/auth/demo-login'
import { createClient } from '@/lib/supabase/client'
import { onboard, type OnboardingResult } from '@/lib/supabase/onboarding'
import { actionClass, Field, LanguageSwitch } from '@/components/enterprise/form-controls'
import { enterpriseLabels, type EnterpriseLanguage } from '@/components/enterprise/labels'

export default function RegisterEnterprise() {
  const [language, setLanguage] = useState<EnterpriseLanguage>('en')
  const [hasInvite, setHasInvite] = useState(false)
  const [requestSent, setRequestSent] = useState(false)
  const [intakeBusy, setIntakeBusy] = useState(false)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<OnboardingResult>()
  const t = enterpriseLabels[language]

  useEffect(() => {
    const sync = () => setHasInvite(new URLSearchParams(window.location.hash.slice(1)).has('invite'))
    window.addEventListener('hashchange', sync)
    sync()
    return () => window.removeEventListener('hashchange', sync)
  }, [])

  const request = language === 'ta' ? {
    submit: 'பதிவுக்கு விண்ணப்பிக்கவும்',
    info: 'நிறுவனப் பதிவுக்கு எப்போது வேண்டுமானாலும் விண்ணப்பிக்கலாம். ஒப்புதல் கிடைத்ததும் தொடர்பு மின்னஞ்சல் மூலம் அழைப்பு அனுப்பப்படும்.',
    limited: 'பதிவுக் கோரிக்கைகள் அதிகமாக உள்ளன. சிறிது நேரம் கழித்து மீண்டும் முயற்சிக்கவும்.',
    sent: 'கோரிக்கை பரிசீலனைக்கு அனுப்பப்பட்டது.',
    enter: 'அழைப்பைப் பயன்படுத்தவும்', back: 'பதிவுக்கு விண்ணப்பிக்கவும்',
  } : {
    submit: 'Request registration',
    info: 'Request an enterprise workspace at any time. If approved, we will send an invitation to your contact email.',
    limited: 'Registration intake is busy. Please try again later.',
    sent: 'Registration request submitted for review.',
    enter: 'Use an invitation', back: 'Request registration',
  }

  async function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const secret = new URLSearchParams(window.location.hash.slice(1)).get('invite')
    setBusy(true)
    setResult(undefined)
    setIntakeBusy(false)
    try {
      if (!hasInvite) {
        const alias = demoLoginEmail(String(form.get('mobile')))
        if (!alias) { setResult('invalid'); return }
        if (form.get('website')) { setRequestSent(true); return }
        const { data, error } = await createClient().rpc('request_teaminbox_registration', {
          enterprise: String(form.get('enterprise')),
          administrator: String(form.get('name')),
          mobile: '+' + alias.split('@')[0],
          email: String(form.get('email')),
        })
        if (error?.code === 'PT429') setIntakeBusy(true)
        else if (error || !data) setResult(error ? 'unavailable' : 'invalid')
        else setRequestSent(true)
        return
      }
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
    {requestSent ? <p role="status">{request.sent}</p> : result === 'created' ? <div className="grid gap-4">
      <p role="status">{t.registered}</p>
      <Link href="/login" className="w-fit underline">{t.signIn}</Link>
    </div> : <>
      <p className="text-sm text-muted-foreground">{hasInvite ? t.invitation : request.info} {t.unverified}</p>
      <form className="grid gap-4" onSubmit={register}>
        <Field label={t.enterprise} name="enterprise" maxLength={120} autoComplete="organization" />
        <Field label={t.admin} name="name" maxLength={100} autoComplete="name" />
        <Field label={t.mobile} name="mobile" type="tel" autoComplete="tel" />
        <Field label={t.email} name="email" type="email" maxLength={254} autoComplete="email" />
        {hasInvite && <><Field label={t.password} name="password" type="password" minLength={12} maxLength={72} autoComplete="new-password" />
        <Field label={t.invite} name="invite" required={false} maxLength={64} autoComplete="off" /></>}
        {!hasInvite && <input name="website" type="text" hidden tabIndex={-1} autoComplete="off" />}
        {intakeBusy && <p role="alert" className="text-sm text-destructive">{request.limited}</p>}
        {result && <p role="alert" className="text-sm text-destructive">{result === 'invite' ? t.expired : t[result]}</p>}
        <button className={actionClass} disabled={busy}>{busy ? t.saving : hasInvite ? t.register : request.submit}</button>
      </form>
      <button type="button" className="w-fit underline" onClick={() => { setHasInvite(!hasInvite); setResult(undefined); setIntakeBusy(false) }}>
        {hasInvite ? request.back : request.enter}
      </button>
      <Link href="/login" className="w-fit underline">{t.signIn}</Link>
    </>}
  </main>
}
