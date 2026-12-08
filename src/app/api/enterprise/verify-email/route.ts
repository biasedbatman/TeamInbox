import { createHash } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

export async function POST(request: Request) {
  const reply = (status: number) => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } })
  if (request.headers.get('origin') !== new URL(process.env.NEXT_PUBLIC_APP_URL ?? 'https://teaminbox.onrender.com').origin) return reply(403)
  if (process.env.TEAMINBOX_REGISTRATION_EMAIL_ENABLED !== 'true' || !process.env.SUPABASE_SERVICE_ROLE_KEY) return reply(503)
  if (Number(request.headers.get('content-length')) > 1024) return reply(413)

  const reader = request.body?.getReader()
  if (!reader) return reply(400)
  const decoder = new TextDecoder()
  let raw = ''
  let size = 0
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > 1024) {
        await reader.cancel()
        return reply(413)
      }
      raw += decoder.decode(value, { stream: true })
    }
    raw += decoder.decode()
  } catch {
    return reply(400)
  }

  let email: string
  try {
    const body = JSON.parse(raw)
    email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
  } catch {
    return reply(400)
  }
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply(400)

  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: retryAfter, error: limitError } = await admin.rpc('teaminbox_verification_retry_after', {
    address_hash: createHash('sha256').update(email).digest('hex'),
  })
  if (limitError) return reply(503)
  if (typeof retryAfter !== 'number') return reply(503)
  if (retryAfter > 0) return new Response(null, {
    status: 429, headers: { 'Cache-Control': 'no-store', 'Retry-After': String(retryAfter) },
  })
  const { error } = await admin.auth.admin.createUser({
    email,
    email_confirm: false,
    app_metadata: { teaminbox_identity: 'pending_enterprise' },
  })
  if (error && error.code !== 'email_exists' && error.code !== 'user_already_exists') {
    console.error('Registration verification preparation failed', error.code ?? 'unknown')
    return reply(503)
  }
  return reply(202)
}
