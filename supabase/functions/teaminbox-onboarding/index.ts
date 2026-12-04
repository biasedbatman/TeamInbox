import { createClient } from 'npm:@supabase/supabase-js@2.119.0'

const options = { auth: { persistSession: false, autoRefreshToken: false } }
const url = Deno.env.get('SUPABASE_URL')
const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'), options)
const origin = 'https://teaminbox.onrender.com'

function normalizeMobile(value) {
  const digits = typeof value === 'string' ? value.trim().replace(/[\s()-]/g, '') : ''
  const phone = /^[6-9]\d{9}$/.test(digits) ? `+91${digits}` : digits
  return /^\+[1-9]\d{7,14}$/.test(phone) ? phone : null
}

async function sha256(text) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

Deno.serve(async (request) => {
  const callerOrigin = request.headers.get('origin')
  const localOrigin = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(callerOrigin ?? '')
    && !url.endsWith('.supabase.co')
  const headers = {
    'Access-Control-Allow-Origin': localOrigin ? callerOrigin : origin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-api-version',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Cache-Control': 'no-store',
    'Vary': 'Origin',
  }
  const reply = (status, code) => Response.json({ code }, { status, headers })
  if (callerOrigin && callerOrigin !== origin && !localOrigin) return reply(403, 'forbidden')
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (request.method !== 'POST') return reply(405, 'method')
  if (Number(request.headers.get('content-length')) > 4096) return reply(413, 'invalid')

  try {
    const raw = await request.text()
    if (raw.length > 4096) return reply(413, 'invalid')
    const body = JSON.parse(raw)
    const name = typeof body?.name === 'string' ? body.name.trim() : ''
    const phone = normalizeMobile(body?.mobile)
    const password = body?.password
    if (!name || name.length > 100 || !phone ||
        typeof password !== 'string' || password.length < 12 || new TextEncoder().encode(password).length > 72) {
      return reply(400, 'invalid')
    }

    let onboarding
    if (body.kind === 'enterprise') {
      const enterprise = typeof body.enterprise === 'string' ? body.enterprise.trim() : ''
      const email = typeof body.email === 'string' ? body.email.trim() : ''
      if (!enterprise || enterprise.length > 120 || email.length > 254 ||
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
          typeof body.invite !== 'string' || !/^[0-9a-f]{64}$/.test(body.invite)) return reply(400, 'invalid')

      const hash = await sha256(body.invite)
      const { data, error } = await admin.from('enterprise_registration_invites')
        .select('token_hash').eq('token_hash', hash).is('used_by', null)
        .gt('expires_at', new Date().toISOString()).maybeSingle()
      if (error) return reply(503, 'unavailable')
      if (!data) return reply(403, 'invite')
      onboarding = { kind: 'enterprise', invite_hash: hash, enterprise_name: enterprise, contact_email: email }
    } else if (body.kind === 'employee') {
      const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1]
      if (!token) return reply(401, 'forbidden')
      const { data: session, error } = await admin.auth.getUser(token)
      if (error || !session.user) return reply(401, 'forbidden')
      const { data: membership, error: membershipError } = await admin.from('profiles')
        .select('account_id,account_role').eq('user_id', session.user.id).maybeSingle()
      if (membershipError) return reply(503, 'unavailable')
      if (!membership || !['owner', 'admin'].includes(membership.account_role)) return reply(403, 'forbidden')
      const { data: workspace, error: workspaceError } = await admin.from('accounts')
        .select('enterprise_onboarded').eq('id', membership.account_id).maybeSingle()
      if (workspaceError) return reply(503, 'unavailable')
      if (!workspace?.enterprise_onboarded) return reply(403, 'forbidden')
      onboarding = { kind: 'employee', actor_id: session.user.id, account_id: membership.account_id }
    } else {
      return reply(400, 'invalid')
    }

    const { error } = await admin.auth.admin.createUser({
      email: `${phone.slice(1)}@login.teaminbox.example`,
      password,
      // This confirms an internal Auth alias. The actual mobile and
      // supplied contact email receive no verification claim.
      email_confirm: true,
      user_metadata: { full_name: name },
      app_metadata: { teaminbox_onboarding: onboarding },
    })
    if (error) return reply(error.status === 429 ? 429 : 409, error.status === 429 ? 'limited' : 'conflict')
    return reply(201, 'created')
  } catch {
    return reply(400, 'invalid')
  }
})
