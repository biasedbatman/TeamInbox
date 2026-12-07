'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

type Registration = {
  id: string
  enterprise: string
  administrator: string
  email: string
  mobile: string
  decision: 'approved' | 'declined' | null
  verified: boolean
}

type Overview = {
  requests: Registration[]
  enterprises: { id: string; name: string; members: number; staff_paused: boolean }[]
  audit: { id: number; action: string; subject: string; recorded_at: string }[]
}

async function loadOverview(): Promise<Overview> {
  const { data, error } = await createClient().rpc('teaminbox_platform_overview')
  if (error) throw error
  return data as Overview
}

export default function PlatformPage() {
  const [overview, setOverview] = useState<Overview>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    void loadOverview().then(
      (data) => { if (active) setOverview(data) },
      (failure) => {
        if (active) setError(failure.code === '42501' ? 'Platform owner access is required.' : 'Could not load platform administration.')
      },
    )
    return () => { active = false }
  }, [])

  async function mutate(
    action: 'teaminbox_platform_review' | 'teaminbox_platform_pause_staff',
    args: { target: string; decision: 'approve' | 'decline' } | { target: string; paused: boolean },
  ) {
    setBusy(true)
    setError('')
    try {
      const { error: failure } = await createClient().rpc(action, args)
      if (failure) throw failure
      setOverview(await loadOverview())
    } catch (failure) {
      const conflict = typeof failure === 'object' && failure !== null && 'code' in failure && failure.code === 'PT409'
      setError(conflict ? 'This request is resolved, its email needs verification, or an account already uses its details.' : 'The action could not be completed. Refresh to check its status.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Platform administration</h1>
        {overview && <button className="underline" onClick={async () => {
          await createClient().auth.signOut({ scope: 'local' })
          window.location.assign('/owner/login')
        }}>Sign out</button>}
      </div>
      {error && <p role="alert">{error}</p>}
      {!overview && !error && <p role="status">Loading platform administration…</p>}
      {overview && (
        <>
          <section className="space-y-2">
            <h2 className="text-lg font-semibold">Registration requests</h2>
            {!overview.requests.length && <p>No unresolved or recently declined requests.</p>}
            {overview.requests.map((request) => {
              return (
                <article key={request.id} className="space-y-1 break-words rounded border p-4">
                  <h3 className="font-semibold">{request.enterprise}</h3>
                  <p>{request.administrator} · {request.email} · {request.mobile}</p>
                  <p>{request.decision === 'declined' ? 'Declined' : request.verified ? request.decision === 'approved' ? 'Approved' : 'Verified email · awaiting review' : 'Legacy request · applicant must verify email through registration'}</p>
                  {request.decision !== 'declined' && !(request.decision === 'approved' && request.verified) && (
                    <div className="flex flex-wrap gap-4">
                      {request.verified && <button disabled={busy} className="underline disabled:opacity-50" onClick={() => void mutate('teaminbox_platform_review', { target: request.id, decision: 'approve' })}>
                        Approve registration
                      </button>}
                      <button disabled={busy} className="underline disabled:opacity-50" onClick={() => {
                        if (window.confirm('Reject this registration?')) void mutate('teaminbox_platform_review', { target: request.id, decision: 'decline' })
                      }}>Reject</button>
                    </div>
                  )}
                </article>
              )
            })}
          </section>
          <section className="space-y-2">
            <h2 className="text-lg font-semibold">Enterprises</h2>
            {overview.enterprises.map((enterprise) => (
              <article key={enterprise.id} className="rounded border p-4">
                <h3 className="font-semibold">{enterprise.name}</h3>
                <p>{enterprise.members} members · Direct employee creation {enterprise.staff_paused ? 'paused' : 'enabled'}</p>
                <button disabled={busy} className="underline disabled:opacity-50" onClick={() => void mutate('teaminbox_platform_pause_staff', { target: enterprise.id, paused: !enterprise.staff_paused })}>
                  {enterprise.staff_paused ? 'Resume direct employee creation' : 'Pause direct employee creation'}
                </button>
              </article>
            ))}
          </section>
          <section className="space-y-2">
            <h2 className="text-lg font-semibold">Recent platform audit history</h2>
            {!overview.audit.length && <p>No platform events recorded yet.</p>}
            <ul className="space-y-2">
              {overview.audit.map((event) => <li className="break-words" key={event.id}>{new Date(event.recorded_at).toLocaleString()} · {event.action.replaceAll('_', ' ')} · {event.subject}</li>)}
            </ul>
          </section>
        </>
      )}
    </main>
  )
}
