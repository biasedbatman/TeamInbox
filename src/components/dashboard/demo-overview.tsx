'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useAuth } from '@/hooks/use-auth'
import { createClient } from '@/lib/supabase/client'

const labels = {
  en: {
    dashboard: 'Workspace overview', number: 'Simulated business number · disconnected',
    enterprise_registered: 'Enterprise registered', employee_provisioned: 'Employee created', employee_suspended: 'Employee suspended', employee_restored: 'Employee restored',
    inbox: 'Open inbox', staff: 'Manage staff', audit: 'Workspace audit log',
    noEvents: 'No workspace changes yet.', loading: 'Loading workspace…',
    failure: 'Workspace information is unavailable.', conversations: 'Accessible conversations',
    member_departed: 'Member removed', member_joined: 'Member joined',
    member_role_changed: 'Member role changed', conversation_assignment_changed: 'Conversation assignment changed',
  },
  ta: {
    dashboard: 'பணியிடக் கண்ணோட்டம்', number: 'மாதிரி வணிகத் தொலைபேசி எண்',
    enterprise_registered: 'நிறுவனம் பதிவு செய்யப்பட்டது', employee_provisioned: 'பணியாளர் உருவாக்கப்பட்டார்', employee_suspended: 'பணியாளர் இடைநிறுத்தப்பட்டார்', employee_restored: 'பணியாளர் மீட்டமைக்கப்பட்டார்',
    inbox: 'செய்திப்பெட்டியைத் திற', staff: 'பணியாளர்களை நிர்வகி', audit: 'பணியிடத் தணிக்கைப் பதிவு',
    noEvents: 'இதுவரை பணியிட மாற்றங்கள் இல்லை.', loading: 'பணியிடம் ஏற்றப்படுகிறது…',
    failure: 'பணியிடத் தகவல் கிடைக்கவில்லை.', conversations: 'அணுகக்கூடிய உரையாடல்கள்',
    member_departed: 'உறுப்பினர் நீக்கப்பட்டார்', member_joined: 'உறுப்பினர் சேர்ந்தார்',
    member_role_changed: 'உறுப்பினர் பங்கு மாற்றப்பட்டது', conversation_assignment_changed: 'உரையாடல் ஒதுக்கீடு மாற்றப்பட்டது',
  },
}

type Event = { id: number; action: string; recorded_at: string }
type Overview = { phone: string | null; count: number; events: Event[] }

export function DemoOverview() {
  const { account, canManageMembers } = useAuth()
  const accountId = account?.id
  const [language, setLanguage] = useState<'en' | 'ta'>('en')
  const [result, setResult] = useState<{ accountId: string; overview: Overview | null }>()
  const t = labels[language]

  useEffect(() => {
    if (!accountId) return
    let active = true
    const db = createClient()
    void Promise.all([
      db.from('accounts').select('simulated_phone').eq('id', accountId).single(),
      db.from('conversations').select('id', { count: 'exact', head: true }).eq('account_id', accountId),
      canManageMembers
        ? db.from('workspace_audit_log').select('id, action, recorded_at').eq('account_id', accountId).order('recorded_at', { ascending: false }).limit(20)
        : null,
    ]).then(([workspace, conversations, audit]) => {
      if (!active) return
      const overview = workspace.error || conversations.error || audit?.error ? null : {
        phone: workspace.data.simulated_phone,
        count: conversations.count ?? 0,
        events: audit?.data ?? [],
      }
      setResult({ accountId, overview })
    }, () => {
      if (active) setResult({ accountId, overview: null })
    })
    return () => { active = false }
  }, [accountId, canManageMembers])

  const overview = result && result.accountId === accountId ? result.overview : undefined

  return (
    <section lang={language} className="mx-auto grid max-w-4xl gap-6">
      <header className="flex flex-wrap justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">{t.dashboard}</p>
          <h1 className="mt-2 text-3xl font-semibold">{account?.name ?? 'TeamInbox'}</h1>
          {overview?.phone && <p className="mt-2 text-sm">{t.number} <span className="whitespace-nowrap font-medium">{overview.phone}</span></p>}
        </div>
        <button className="self-start rounded-md border px-3 py-2" onClick={() => setLanguage(language === 'en' ? 'ta' : 'en')} lang={language === 'en' ? 'ta' : 'en'}>
          {language === 'en' ? 'தமிழ்' : 'English'}
        </button>
      </header>
      <nav className="flex flex-wrap gap-3">
        <Link href="/inbox" className="rounded-md bg-primary px-4 py-2 text-primary-foreground">{t.inbox}</Link>
        {canManageMembers && <Link href="/dashboard/enterprise" className="rounded-md border px-4 py-2">{t.staff}</Link>}
      </nav>
      {overview === undefined && <p role="status">{t.loading}</p>}
      {overview === null && <p role="alert">{t.failure}</p>}
      {overview && (
        <div className="rounded-xl border p-5">
          <p className="text-sm text-muted-foreground">{t.conversations}</p>
          <p className="mt-2 text-3xl font-semibold">{overview.count}</p>
        </div>
      )}
      {overview && canManageMembers && (
        <div className="rounded-xl border p-5">
          <h2 className="font-semibold">{t.audit}</h2>
          {overview.events.length ? <ul className="mt-3 divide-y">
            {overview.events.map(event => (
              <li key={event.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                <span>{t[event.action as keyof typeof t] ?? event.action}</span>
                <time dateTime={event.recorded_at}>{new Date(event.recorded_at).toLocaleString(language === 'ta' ? 'ta-IN' : 'en-IN')}</time>
              </li>
            ))}
          </ul> : <p className="mt-3 text-sm text-muted-foreground">{t.noEvents}</p>}
        </div>
      )}
    </section>
  )
}
