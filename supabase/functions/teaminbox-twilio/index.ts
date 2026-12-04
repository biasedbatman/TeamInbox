import { createClient } from 'npm:@supabase/supabase-js@2.119.0'
import twilio from 'npm:twilio@6.3.1'

const base = Deno.env.get('SUPABASE_URL')!
const db = createClient(base, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
})
const origin = 'https://teaminbox.onrender.com'
const callbackBase = Deno.env.get('TEAMINBOX_TWILIO_CALLBACK_BASE') ??
  base + '/functions/v1/teaminbox-twilio'
const headers = {
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type, x-supabase-api-version',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
}
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const messageSid = /^(SM|MM)[0-9a-f]{32}$/i
const address = /^whatsapp:(\+[1-9]\d{7,14})$/
const reply = (status: number, code: string) => Response.json({ code }, { status, headers })

async function receive(request: Request, url: URL, raw: string) {
  const connection = url.searchParams.get('connection')
  const event = url.searchParams.get('event')
  if (!connection || !uuid.test(connection) || (event !== null && !uuid.test(event))) return reply(404, 'unavailable')
  if (!request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')) return reply(415, 'invalid')
  const { data: credential, error: lookupError } = await db.rpc('teaminbox_twilio_credentials', { connection_id: connection })
  if (lookupError) return reply(503, 'unavailable')
  const fields: Record<string, string | string[]> = Object.create(null)
  for (const [key, value] of new URLSearchParams(raw)) {
    const old = fields[key]
    fields[key] = old === undefined ? value : Array.isArray(old) ? [...old, value] : [old, value]
  }
  const signature = request.headers.get('x-twilio-signature')
  if (!credential || !signature || fields.AccountSid !== credential.account_sid ||
      !twilio.validateRequest(credential.token, signature, callbackBase + url.search, fields)) {
    return reply(403, 'forbidden')
  }
  const sid = fields.MessageSid ?? fields.SmsSid
  if (typeof sid !== 'string' || !messageSid.test(sid)) return reply(400, 'invalid')
  if (event !== null) {
    if (fields.From !== 'whatsapp:' + credential.number) return reply(403, 'forbidden')
    const state = fields.MessageStatus ?? fields.SmsStatus
    if (typeof state !== 'string') return reply(400, 'invalid')
    const { error } = await db.rpc('teaminbox_twilio_status', {
      connection_id: connection, event_key: event, sid, state,
      code: typeof fields.ErrorCode === 'string' ? fields.ErrorCode : null,
    })
    return error ? reply(503, 'unavailable') : new Response(null, { status: 204 })
  }
  const customer = typeof fields.From === 'string' ? address.exec(fields.From)?.[1] : null
  if (!customer || fields.To !== 'whatsapp:' + credential.number) return reply(403, 'forbidden')
  const text = typeof fields.Body === 'string' ? fields.Body.trim().slice(0, 4096) : ''
  const attachment = typeof fields.NumMedia === 'string' && Number(fields.NumMedia) > 0
  const { error } = await db.rpc('teaminbox_twilio_receive', {
    connection_id: connection, sid, customer,
    customer_name: typeof fields.ProfileName === 'string' ? fields.ProfileName : '',
    body: text + (attachment ? (text ? '\n' : '') + '[WhatsApp attachment not imported]' : '') || '[Unsupported WhatsApp message]',
  })
  if (error) return reply(error.code === '42501' ? 403 : 503, 'unavailable')
  return new Response('<Response/>', { headers: { 'Content-Type': 'text/xml', 'Cache-Control': 'no-store' } })
}

async function send(request: Request, raw: string) {
  const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1]
  if (!token) return reply(401, 'forbidden')
  const { data: { user }, error: authError } = await db.auth.getUser(token)
  if (authError || !user) return reply(401, 'forbidden')
  let body
  try { body = JSON.parse(raw) } catch { return reply(400, 'invalid') }
  if (typeof body?.thread !== 'string' || !uuid.test(body.thread) ||
      typeof body?.key !== 'string' || !uuid.test(body.key) ||
      (body.text !== undefined && (typeof body.text !== 'string' || body.text.length > 1600))) return reply(400, 'invalid')
  const { data: reservation, error } = await db.rpc('teaminbox_twilio_reserve', {
    actor: user.id, thread_id: body.thread, request_key: body.key, body: body.text ?? null,
  })
  if (error) return reply(error.code === 'PT429' ? 429 : error.code === 'PT409' ? 409 : error.code === '42501' ? 403 : 503,
    error.code === 'PT429' ? 'limit' : error.code === 'PT409' ? 'window' : 'unavailable')
  if (reservation.duplicate) return reply(202, 'duplicate')
  const callback = callbackBase + '?connection=' + reservation.connection + '&event=' + reservation.event
  const form = new URLSearchParams({
    From: 'whatsapp:' + reservation.from, To: 'whatsapp:' + reservation.to, StatusCallback: callback,
  })
  if (reservation.mode === 'trial') form.set('ContentSid', reservation.template)
  else form.set('Body', reservation.body)
  let sid: string | null = null
  let state = 'uncertain'
  let code: string | null = null
  try {
    const response = await fetch('https://api.twilio.com/2010-04-01/Accounts/' + reservation.account_sid + '/Messages.json', {
      method: 'POST', body: form, redirect: 'error',
      headers: { Authorization: 'Basic ' + btoa(reservation.account_sid + ':' + reservation.token) },
      signal: AbortSignal.timeout(10000),
    })
    const accepted = await response.json()
    if (response.ok && messageSid.test(accepted.sid)) {
      sid = accepted.sid
      state = ['accepted','queued','sending','sent','delivered','read','failed','undelivered','canceled'].includes(accepted.status)
        ? accepted.status : 'accepted'
    } else if (response.status >= 400 && response.status < 500 && response.status !== 408) {
      state = 'failed'
      code = String(accepted.code ?? '')
    }
  } catch { /* Delivery may still occur. Retain the reservation and let the callback reconcile it. */ }
  const recorded = await db.rpc('teaminbox_twilio_status', {
    connection_id: reservation.connection, event_key: reservation.event, sid, state, code,
  })
  return reply(state === 'failed' && !recorded.error ? 422 : 202,
    recorded.error ? 'uncertain' : state)
}

Deno.serve(async (request) => {
  const url = new URL(request.url)
  const webhook = url.searchParams.has('connection')
  if (!webhook && request.headers.get('origin') && request.headers.get('origin') !== origin) return reply(403, 'forbidden')
  if (!webhook && request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (request.method !== 'POST') return reply(405, 'method')
  if (Number(request.headers.get('content-length')) > 65536) return reply(413, 'invalid')
  try {
    const raw = await request.text()
    if (raw.length > 65536) return reply(413, 'invalid')
    return await (webhook ? receive(request, url, raw) : send(request, raw))
  } catch { return reply(503, 'unavailable') }
})
