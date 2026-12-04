'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { createClient } from '@/lib/supabase/client'
import { demoLoginEmail } from '@/lib/auth/demo-login'
import type { EnterpriseLanguage } from './labels'
import { Field, actionClass } from './form-controls'

type Settings = {
  requested_number?: string; sender_number?: string; mode?: 'trial' | 'client'
  inbound_verified?: boolean; outbound_verified?: boolean
  outbound_attempts?: number; inbound_received?: number; total_limit?: number
}

export function TwilioSettings({ language }: { language: EnterpriseLanguage }) {
  const [settings, setSettings] = useState<Settings>()
  const [notice, setNotice] = useState<'error' | 'saved'>()
  const [busy, setBusy] = useState(false)
  const ta = language === 'ta'

  useEffect(() => {
    let current = true
    void createClient().rpc('teaminbox_twilio_settings').then(({ data, error }) => {
      if (!current) return
      if (error) setNotice('error')
      else setSettings(data)
    })
    return () => { current = false }
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const phone = demoLoginEmail(String(new FormData(event.currentTarget).get('number')))
    if (!phone) { setNotice('error'); return }
    setBusy(true)
    try {
      const { data, error } = await createClient().rpc('teaminbox_twilio_settings', { company_number: '+' + phone.split('@')[0] })
      if (error) setNotice('error')
      else { setSettings(data); setNotice('saved') }
    } finally {
      setBusy(false)
    }
  }

  const verified = settings?.inbound_verified && settings.outbound_verified
  return <section className="grid gap-2 rounded-lg border p-4">
    <h2 className="font-semibold">{ta ? 'நேரடி WhatsApp (Twilio)' : 'Live WhatsApp (Twilio)'}</h2>
    {settings?.sender_number && <p>{settings.sender_number} · {settings.mode === 'trial' ?
      (ta ? 'சோதனை அனுப்புநர்' : 'Trial sender') : verified ?
        (ta ? 'இருவழி செய்தி சரிபார்க்கப்பட்டது' : 'Two-way delivery verified') :
        (ta ? 'சரிபார்ப்பு நிலுவையில்' : 'Verification pending')}</p>}
    <p className="text-sm">{ta ? 'எண்ணைச் சமர்ப்பிக்கவும். அனுப்புநர் உரிமையையும் செய்தி வரம்பையும் செயல்பாட்டு நிர்வாகி உறுதிசெய்வார்.' :
      'Submit a company number. A platform operator will verify sender authorization and the approved send budget.'}</p>
    {settings && <form key={settings.requested_number} onSubmit={submit} className="grid gap-2">
      <Field name="number" type="tel" label={ta ? 'நிறுவன WhatsApp எண்' : 'Company WhatsApp number'} defaultValue={settings.requested_number} />
      <button type="submit" disabled={busy} className={actionClass}>{ta ? 'எண்ணைச் சமர்ப்பிக்கவும்' : 'Submit number'}</button>
    </form>}
    {settings?.sender_number && <p className="text-sm">
      {ta ? 'பெறப்பட்டவை' : 'Received'} {settings.inbound_received} · {ta ? 'அனுப்பும் முயற்சிகள்' : 'Send attempts'} {settings.outbound_attempts} / {settings.total_limit}
    </p>}
    {notice && <p role="status">{notice === 'saved' ? (ta ? 'கோரிக்கை சேமிக்கப்பட்டது.' : 'Request saved.') :
      (ta ? 'கோரிக்கையைச் செயலாக்க முடியவில்லை.' : 'Could not process the request.')}</p>}
  </section>
}
