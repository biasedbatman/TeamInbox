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
  expires_at: string | null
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
  const [invitation, setInvitation] = useState('')
  const [copied, setCopied] = useState(false)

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
      const { data, error: failure } = await createClient().rpc(action, args)
      if (failure) throw failure
      if (data?.invitation) {
        setInvitation(new URL('/register#invite=' + data.invitation, window.location.origin).href)
        setCopied(false)
      }
      setOverview(await loadOverview())
    } catch (failure) {
      const conflict = typeof failure === 'object' && failure !== null && 'code' in failure && failure.code === 'PT409'
      setError(conflict ? 'This request has already been resolved, its mobile is registered, or its invitation is still valid.' : 'The action could not be completed. Refresh to check its status.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-6">
      <h1 className="text-2xl font-semibold">Platform administration</h1>
      {error && <p role="alert">{error}</p>}
      {!overview && !error && <p role="status">Loading platform administration…</p>}
      {invitation && (
        <section className="space-y-2 rounded border p-4">
          <h2 className="font-semibold">Single-use administrator invitation</h2>
          <p>Share privately with the verified requester. This link expires in seven days and is only shown on issuance.</p>
          <input aria-label="Private administrator invitation" className="w-full rounded border bg-background p-2" value={invitation} readOnly />
          <button className="mr-4 underline" onClick={() => {
            void navigator.clipboard.writeText(invitation).then(() => setCopied(true), () => setError('Select and copy the invitation manually.'))
          }}>{copied ? 'Copied' : 'Copy link'}</button>
          <button className="underline" onClick={() => setInvitation('')}>Hide link</button>
        </section>
      )}
      {overview && (
        <>
          <section className="space-y-2">
            <h2 className="text-lg font-semibold">Registration requests</h2>
            {!overview.requests.length && <p>No unresolved or recently declined requests.</p>}
            {overview.requests.map((request) => {
              const valid = request.expires_at && Date.parse(request.expires_at) > Date.now()
              return (
                <article key={request.id} className="space-y-1 break-words rounded border p-4">
                  <h3 className="font-semibold">{request.enterprise}</h3>
                  <p>{request.administrator} · {request.email} · {request.mobile}</p>
                  <p>{request.decision === 'declined' ? 'Declined' : valid ? 'Invitation awaiting activation' : request.decision === 'approved' ? 'Invitation expired' : 'Awaiting review'}</p>
                  {request.decision !== 'declined' && (
                    <div className="flex flex-wrap gap-4">
                      {!valid && <button disabled={busy || !!invitation} className="underline disabled:opacity-50" onClick={() => void mutate('teaminbox_platform_review', { target: request.id, decision: 'approve' })}>
                        {request.decision === 'approved' ? 'Issue replacement invitation' : 'Approve and issue invitation'}
                      </button>}
                      <button disabled={busy} className="underline disabled:opacity-50" onClick={() => {
                        if (window.confirm('Reject this registration and invalidate its invitation?')) void mutate('teaminbox_platform_review', { target: request.id, decision: 'decline' })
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
