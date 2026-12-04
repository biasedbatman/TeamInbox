'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { LanguageSwitch } from '@/components/enterprise/form-controls'
import type { EnterpriseLanguage } from '@/components/enterprise/labels'

type Reading = { used: number; limit: number; sampled_at: string }
type Messaging = { inbound: number; outbound_attempts: number; provider_accepted: number; delivered: number; uncertain: number }
type Snapshot = {
  enterprise_count: number; registered_users: number; active_users_30d: number
  database_bytes: number; storage_bytes: number; sampled_at: string
  limits: { max_enterprises: number; max_users: number; max_database_bytes: number; warn_percent: number; provider_paused: boolean }
  provider_metrics: Record<string, Reading>
}

export default function UsagePage() {
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [messaging, setMessaging] = useState<Messaging>()
  const [error, setError] = useState(false)
  const [language, setLanguage] = useState<EnterpriseLanguage>('en')
  const ta = language === 'ta'
  useEffect(() => {
    let current = true
    void createClient().rpc('teaminbox_capacity_snapshot').then(({ data, error }) => {
      if (!current) return
      if (error) setError(true)
      else setSnapshot(data)
    })
    void createClient().rpc('teaminbox_twilio_usage').then(({ data, error }) => {
      if (current && !error) setMessaging(data)
    })
    return () => { current = false }
  }, [])

  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 2 })
  const provider = snapshot?.provider_metrics
  const readings: Array<[string, number | undefined, number | undefined, string?, string?]> = snapshot ? [
    [ta ? 'பதிவுசெய்த நிறுவனங்கள்' : 'Registered enterprises', snapshot.enterprise_count, snapshot.limits.max_enterprises],
    [ta ? 'பதிவுசெய்த பயனர்கள்' : 'Registered users', snapshot.registered_users, snapshot.limits.max_users],
    [ta ? '30 நாட்களில் உள்நுழைந்தவர்கள்' : 'Users signed in in the last 30 days', snapshot.active_users_30d, undefined],
    [ta ? 'தரவுத்தள அளவு' : 'Database size', snapshot.database_bytes / 1e6, snapshot.limits.max_database_bytes / 1e6, 'MB'],
    [ta ? 'கோப்பு சேமிப்பு' : 'Storage objects', snapshot.storage_bytes / 1e6, 1000, 'MB'],
    [ta ? 'நிகழ்நேர உச்ச இணைப்புகள்' : 'Realtime peak connections', provider?.realtime_peak?.used, 200, '', provider?.realtime_peak?.sampled_at],
    [ta ? 'WhatsApp வரவு' : 'WhatsApp inbound', messaging?.inbound, undefined],
    [ta ? 'WhatsApp அனுப்பும் முயற்சிகள்' : 'WhatsApp send attempts', messaging?.outbound_attempts, undefined],
    [ta ? 'Twilio ஏற்ற செய்திகள்' : 'Twilio accepted messages', messaging?.provider_accepted, undefined],
    [ta ? 'வழங்கப்பட்ட செய்திகள்' : 'WhatsApp delivered or read', messaging?.delivered, undefined],
    [ta ? 'உறுதிப்படுத்தப்படாதவை' : 'WhatsApp submission unconfirmed', messaging?.uncertain, undefined],
    ...([['render_hours', 'Render hours', 'Render மணிநேரம்'], ['render_build_minutes', 'Render build minutes', 'Render கட்டுமான நிமிடங்கள்'],
      ['render_bandwidth_gb', 'Render bandwidth (GB)', 'Render அலைவரிசை (GB)'], ['supabase_egress_gb', 'Supabase egress (GB)', 'Supabase தரவு வெளியேற்றம் (GB)'],
      ['supabase_edge_invocations', 'Supabase Edge invocations', 'Supabase Edge அழைப்புகள்']
    ].map(([key, en, tamil]): [string, number | undefined, number | undefined, string, string | undefined] =>
      [ta ? tamil : en, provider?.[key]?.used, provider?.[key]?.limit, '', provider?.[key]?.sampled_at])),
  ] : []

  return <main lang={language} className="mx-auto grid w-full max-w-3xl gap-4 p-4 sm:p-8">
    <header className="flex flex-wrap justify-between gap-3">
      <h1 className="text-2xl font-semibold">{ta ? 'பயன்பாடு மற்றும் கொள்ளளவு' : 'Usage and capacity'}</h1>
      <LanguageSwitch value={language} onChange={setLanguage} />
    </header>
    {error && <p role="status">{ta ? 'செயல்பாட்டு நிர்வாகி அணுகல் தேவை.' : 'Platform operator access required.'}</p>}
    {!error && !snapshot && <p role="status">{ta ? 'ஏற்றப்படுகிறது…' : 'Loading…'}</p>}
    {snapshot && <>
      <p>{ta ? 'மாதிரிப் பயன்பாடு தனியாகக் கிடைக்கும்' : 'Simulation remains available separately'}</p>
      {snapshot.limits.provider_paused && <p role="alert">{ta ? 'புதிய பதிவுகள் இடைநிறுத்தப்பட்டுள்ளன.' : 'New provisioning is paused.'}</p>}
      <dl className="divide-y rounded-lg border px-4">
        {readings.map(([label, used, limit, unit, sampled]) => {
          const near = used !== undefined && limit !== undefined && limit > 0 && used / limit * 100 >= snapshot.limits.warn_percent
          return <div key={label} className="flex flex-wrap justify-between gap-2 py-3">
            <dt>{label}</dt>
            <dd>{used === undefined ? (ta ? 'அளவிடப்படவில்லை' : 'Not measured') : `${number.format(used)}${limit !== undefined ? ' / ' + number.format(limit) : ''} ${unit ?? ''}`}
              {near && <strong role="alert"> · {ta ? 'வரம்பை நெருங்குகிறது' : 'Capacity warning'}</strong>}
              {sampled && <small className="block">{new Date(sampled).toLocaleString(language)}</small>}
            </dd>
          </div>
        })}
      </dl>
      <p className="text-sm">{ta ? 'தரவுத்தள அளவீடு' : 'Database snapshot'} {new Date(snapshot.sampled_at).toLocaleString(language)}</p>
    </>}
  </main>
}
