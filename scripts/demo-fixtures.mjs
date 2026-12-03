import { createHash, randomBytes } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { createClient } from '@supabase/supabase-js'

const options = { auth: { persistSession: false, autoRefreshToken: false } }
const { TEAMINBOX_DEMO_URL: url, TEAMINBOX_DEMO_PUBLIC_KEY: key, TEAMINBOX_DEMO_SERVICE_KEY: secret } = process.env

export function demoClient() {
  if (!url || !key) throw new Error('Set the dedicated demo URL and public key.')
  return createClient(url, key, options)
}

export function demoServiceClient() {
  if (!url || !secret || process.env.TEAMINBOX_DEMO_CONFIRM !== 'dedicated-demo') {
    throw new Error('Confirm the dedicated demo project and set its service key.')
  }
  return createClient(url, secret, options)
}

export async function checked(operation) {
  const { data, error } = await operation
  if (error) throw new Error(`${error.code ?? 'API'}: ${error.message}`)
  return data
}

export async function signIn(account) {
  const client = demoClient()
  await checked(client.auth.signInWithPassword({
    email: `${account.phone.slice(1)}@login.teaminbox.example`,
    password: account.password,
  }))
  return client
}

async function createStaff(admin, number, fullName) {
  // NANP 555-0100–0199 numbers are reserved for fictional use.
  const phone = `+1202555${number}`
  const password = randomBytes(24).toString('base64url')
  const { user } = await checked(admin.auth.admin.createUser({
    email: `${phone.slice(1)}@login.teaminbox.example`, password,
    email_confirm: true, user_metadata: { full_name: fullName },
  }))
  return { id: user.id, phone, password }
}

export async function seedDemo(outputPath) {
  if (!url || !secret) throw new Error('Set URL and service key for the dedicated demo project.')
  if (process.env.TEAMINBOX_DEMO_CONFIRM !== 'dedicated-demo') {
    throw new Error('Confirm the target is a dedicated synthetic-data project.')
  }
  const absolute = resolve(outputPath ?? '')
  const fromRepo = relative(process.cwd(), absolute)
  if (!outputPath || !isAbsolute(outputPath) || (fromRepo !== '..' && !fromRepo.startsWith(`..${sep}`) && !isAbsolute(fromRepo))) {
    throw new Error('Provide an absolute credential file path outside this repository.')
  }
  // Reserve the destination before touching the database. Existing
  // credentials stay intact if an operator accidentally reruns the seed.
  await writeFile(absolute, '[]\n', { flag: 'wx', mode: 0o600 })
  const admin = demoServiceClient()
  const fixtures = []
  for (const [index, name] of ['Marina Books', 'Kaveri Studio'].entries()) {
    const base = 110 + index * 20
    const owner = await createStaff(admin, `0${base}`, `${name} Admin`)
    const workspace = await checked(admin.from('profiles').select('account_id').eq('user_id', owner.id).single())
    const accountId = workspace.account_id
    await checked(admin.from('accounts').update({
      name, default_currency: 'INR', simulated_phone: `+12025550${base + 8}`,
    }).eq('id', accountId))
    const fixture = { name, accountId, owner, employees: [], conversations: [] }
    fixtures.push(fixture)
    await writeFile(absolute, JSON.stringify(fixtures, null, 2), { mode: 0o600 })
    const ownerClient = await signIn(owner)
    for (let employee = 1; employee <= 5; employee++) {
      const staff = await createStaff(admin, `0${base + employee}`, `${name} Employee ${employee}`)
      fixture.employees.push(staff)
      await writeFile(absolute, JSON.stringify(fixtures, null, 2), { mode: 0o600 })
      const tokenHash = createHash('sha256').update(randomBytes(32)).digest('hex')
      await checked(admin.from('account_invitations').insert({
        account_id: accountId, token_hash: tokenHash, role: 'agent',
        created_by_user_id: owner.id, expires_at: new Date(Date.now() + 86_400_000).toISOString(),
      }))
      const client = await signIn(staff)
      await checked(client.rpc('redeem_invitation', { p_token_hash: tokenHash }))
      const contact = await checked(admin.from('contacts').insert({
        account_id: accountId, user_id: owner.id,
        name: `Synthetic customer ${employee}`, phone: `+12025550${base + 9 + employee}`,
      }).select('id').single())
      const conversation = await checked(admin.from('conversations').insert({
        account_id: accountId, user_id: owner.id, contact_id: contact.id,
        assigned_agent_id: staff.id,
      }).select('id').single())
      fixture.conversations.push(conversation.id)
      await checked(ownerClient.rpc('record_simulated_message', {
        workspace_id: accountId, thread_id: conversation.id,
        body: `Hello ${name}, could you help with demo enquiry ${employee}?`, incoming: true,
      }))
    }
    await writeFile(absolute, JSON.stringify(fixtures, null, 2), { mode: 0o600 })
  }
  process.stdout.write('Created two synthetic workspaces. Credentials were saved to the requested private file.\n')
}
