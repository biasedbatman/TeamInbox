'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useAuth } from '@/hooks/use-auth'

export function TwilioComposer({ conversationId }: { conversationId: string }) {
  const { canSendMessages } = useAuth()
  const [mode, setMode] = useState<'trial' | 'client'>()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const key = useRef<string | null>(null)
  const inFlight = useRef(false)

  useEffect(() => {
    let current = true
    void createClient().rpc('teaminbox_twilio_thread_mode', { thread_id: conversationId }).then(({ data }) => {
      if (current && (data === 'trial' || data === 'client')) setMode(data)
    })
    return () => { current = false }
  }, [conversationId])

  if (!canSendMessages || !mode) return null

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setNotice('')
    key.current ??= crypto.randomUUID()
    try {
      const { data, error } = await createClient().functions.invoke('teaminbox-twilio', {
        body: { thread: conversationId, key: key.current, text: mode === 'client' ? text.trim() : undefined },
      })
      if (error) {
        const code = await error.context?.json?.().catch(() => null)
        setNotice(code?.code === 'limit' ? 'The approved WhatsApp send budget is exhausted.' :
          code?.code === 'window' ? 'The 24-hour WhatsApp reply window has closed.' :
            'WhatsApp submission could not be confirmed. Check the thread before resending.')
      } else {
        key.current = null
        setText('')
        setNotice(data?.code === 'uncertain' ? 'Submission is unconfirmed. Wait for a provider status.' :
          data?.code === 'duplicate' ? 'This reply was already submitted.' : 'Reply submitted to Twilio.')
      }
    } catch {
      setNotice('WhatsApp submission could not be confirmed. Check the thread before resending.')
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  return <form onSubmit={submit} className="grid shrink-0 gap-2 border-t p-3">
    {mode === 'client' && <label className="grid gap-2 text-sm">WhatsApp reply
      <textarea className="min-h-16 rounded-md border p-2" value={text} maxLength={1600}
        onChange={(event) => { key.current = null; setText(event.target.value) }} disabled={busy} required />
    </label>}
    <button type="submit" disabled={busy || (mode === 'client' && !text.trim())}
      className="ml-auto rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground disabled:opacity-50">
      {busy ? 'Submitting…' : mode === 'trial' ? 'Send approved trial template' : 'Send WhatsApp reply'}
    </button>
    {notice && <p role="status" className="text-sm">{notice}</p>}
  </form>
}
