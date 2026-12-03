'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useAuth } from '@/hooks/use-auth'
import type { Message } from '@/types'

export function SimulationComposer({
  conversationId,
  onMessage,
}: {
  conversationId: string
  onMessage: (message: Message) => void
}) {
  const { canSendMessages, canManageMembers } = useAuth()
  const [text, setText] = useState('')
  const [incoming, setIncoming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const active = useRef(false)

  useEffect(() => {
    active.current = true
    return () => { active.current = false }
  }, [])

  if (!canSendMessages) return null

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/simulation/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ conversationId, text, incoming }),
      })
      if (!response.ok) {
        setError('Could not record the simulated message.')
        return
      }
      const { message } = await response.json()
      if (active.current) onMessage(message)
      setText('')
    } catch {
      setError('Could not reach TeamInbox. Check the conversation before retrying.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="grid shrink-0 gap-2 border-t p-3">
      <label className="text-sm font-medium" htmlFor="simulation-text">Simulated message</label>
      <textarea
        id="simulation-text"
        className="min-h-16 resize-y rounded-md border bg-background p-2"
        value={text}
        maxLength={4096}
        disabled={busy}
        onChange={(event) => setText(event.target.value)}
        required
      />
      <div className="flex flex-wrap items-center gap-3">
        {canManageMembers && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={incoming} disabled={busy} onChange={(event) => setIncoming(event.target.checked)} />
            Simulate a customer message
          </label>
        )}
        <button type="submit" disabled={busy || !text.trim()} className="ml-auto rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground disabled:opacity-50">
          {busy ? 'Recording…' : 'Record message'}
        </button>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </form>
  )
}
