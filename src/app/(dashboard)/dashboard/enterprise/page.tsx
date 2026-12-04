'use client'

import Link from 'next/link'
import { useEffect, useState, type FormEvent } from 'react'
import { TwilioSettings } from '@/components/enterprise/twilio-settings'
import { Field, LanguageSwitch, actionClass } from '@/components/enterprise/form-controls'
import { enterpriseLabels, type EnterpriseLanguage } from '@/components/enterprise/labels'
import { useAuth } from '@/hooks/use-auth'
import { demoLoginEmail } from '@/lib/auth/demo-login'
import { createClient } from '@/lib/supabase/client'
import { onboard } from '@/lib/supabase/onboarding'

type Staff = { user_id: string; full_name: string | null; login_mobile: string | null; email?: string }
type Roster = { accountId: string; phone: string; active: Staff[]; suspended: Staff[] }
type Notice = 'invalid' | 'conflict' | 'forbidden' | 'unavailable' | 'saved'

export default function EnterprisePage() {
  const { account, accountId, canManageMembers } = useAuth()
  const [language, setLanguage] = useState<EnterpriseLanguage>('en')
  const [roster, setRoster] = useState<Roster>()
  const [revision, setRevision] = useState(0)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice>()
  const t = enterpriseLabels[language]

  useEffect(() => {
    if (!canManageMembers || !accountId) return
    let stale = false
    const db = createClient()
    void Promise.all([
      db.from('accounts').select('simulated_phone').eq('id', accountId).single(),
      db.from('profiles').select('user_id,full_name,login_mobile,email').eq('account_id', accountId).in('account_role', ['agent', 'viewer']).order('full_name'),
      db.from('suspended_workspace_employees').select('user_id,full_name,login_mobile').eq('account_id', accountId).order('full_name'),
    ]).then(([workspace, active, suspended]) => {
      if (stale) return
      if (workspace.error || active.error || suspended.error) {
        setNotice('unavailable')
        return
      }
      setRoster({ accountId, phone: workspace.data.simulated_phone ?? '', active: active.data, suspended: suspended.data })
    })
    return () => { stale = true }
  }, [accountId, canManageMembers, revision])

  async function run(operation: () => Promise<Notice>) {
    setBusy(true)
    setNotice(undefined)
    try {
      const result = await operation()
      setNotice(result)
      if (result === 'saved') setRevision((value) => value + 1)
    } catch {
      setNotice('unavailable')
    } finally {
      setBusy(false)
    }
  }

  function saveNumber(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const phone = demoLoginEmail(String(new FormData(event.currentTarget).get('phone')))
    void run(async () => {
      if (!phone) return 'invalid'
      const { error } = await createClient().from('accounts')
        .update({ simulated_phone: '+' + phone.split('@')[0] }).eq('id', accountId).select('id').single()
      return error ? 'unavailable' : 'saved'
    })
  }

  function createEmployee(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    void run(async () => {
      const result = await onboard({
        kind: 'employee', name: String(fields.get('name')),
        mobile: String(fields.get('mobile')), password: String(fields.get('password')),
      })
      if (result !== 'created') return result === 'invite' ? 'unavailable' : result
      form.reset()
      return 'saved'
    })
  }

  function updateEmployee(id: string, action: 'remove' | 'suspend' | 'restore') {
    if (action === 'remove' && !window.confirm(t.removeConfirm)) return
    void run(async () => {
      const db = createClient()
      const { error } = action === 'remove'
        ? await db.rpc('remove_account_member', { p_user_id: id })
        : await db.rpc('set_workspace_employee_suspended', { target: id, suspended: action === 'suspend' })
      return error ? 'unavailable' : 'saved'
    })
  }

  if (!canManageMembers || !accountId) return <p className="p-6" role="status">{t.forbidden}</p>
  const current = roster?.accountId === accountId ? roster : undefined

  return <main lang={language} className="mx-auto grid w-full max-w-4xl gap-6 p-4 sm:p-8">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold">{account?.name || t.staff}</h1>
        {current?.phone && <p>{current.phone}</p>}
        <p className="text-sm text-muted-foreground">{t.staff}</p>
      </div>
      <LanguageSwitch value={language} onChange={setLanguage} />
    </header>
    <nav className="flex flex-wrap gap-4 text-sm underline">
      <Link href="/inbox">{t.inbox}</Link>
      <Link href="/settings?tab=members">{t.settings}</Link>
    </nav>
    {notice && <p role="status">{t[notice]}</p>}
    {!current ? <p>{t.loading}</p> : <>
      <TwilioSettings key={accountId} language={language} />
      <form key={current.phone} onSubmit={saveNumber} className="grid gap-3 rounded-lg border p-4">
        <Field label={t.number} name="phone" type="tel" defaultValue={current.phone} />
        {current.phone && <p className="text-sm">{t.numberStatus}</p>}
        <button type="submit" className={actionClass} disabled={busy}>{t.save}</button>
      </form>
      <form onSubmit={createEmployee} className="grid gap-3 rounded-lg border p-4">
        <h2 className="font-semibold">{t.create}</h2>
        <Field label={t.employeeName} name="name" maxLength={100} />
        <Field label={t.mobile} name="mobile" type="tel" />
        <Field label={t.password} name="password" type="password" autoComplete="new-password" minLength={12} />
        <p className="text-sm">{t.unverified}</p>
        <button type="submit" className={actionClass} disabled={busy}>{t.create}</button>
      </form>
      <section className="grid gap-3 rounded-lg border p-4">
        <h2 className="font-semibold">{t.members}</h2>
        <p className="text-sm">{t.suspendInfo}</p>
        <ul className="divide-y">
          {[...current.active.map((staff) => ({ staff, suspended: false })),
            ...current.suspended.map((staff) => ({ staff, suspended: true }))].map(({ staff, suspended }) =>
            <li key={staff.user_id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="break-all">
                <p>{staff.full_name || staff.email || staff.user_id}</p>
                <p className="text-sm">{[staff.login_mobile, suspended ? t.suspended : t.active].filter(Boolean).join(' · ')}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="rounded-md border px-3 py-2" disabled={busy} onClick={() => updateEmployee(staff.user_id, suspended ? 'restore' : 'suspend')}>
                  {suspended ? t.restore : t.suspend}
                </button>
                {!suspended && <button type="button" className="rounded-md border px-3 py-2" disabled={busy} onClick={() => updateEmployee(staff.user_id, 'remove')}>{t.remove}</button>}
              </div>
            </li>)}
        </ul>
      </section>
    </>}
  </main>
}
