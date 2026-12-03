import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { checked, demoClient, demoServiceClient, signIn } from './demo-fixtures.mjs'

const [first, second] = JSON.parse(await readFile(process.argv[2], 'utf8'))
const [owner, employee, peer, otherOwner] = await Promise.all([
  signIn(first.owner), signIn(first.employees[0]), signIn(first.employees[1]), signIn(second.owner),
])
const [assigned, otherAssignment] = first.conversations
const foreign = second.conversations[0]
const visible = client => checked(client.from('conversations').select('id').in('id', [assigned, otherAssignment, foreign]))
assert.deepEqual((await visible(employee)).map(row => row.id), [assigned])
assert.deepEqual((await visible(peer)).map(row => row.id), [otherAssignment])
assert.deepEqual((await visible(otherOwner)).map(row => row.id), [foreign])
assert.equal((await visible(owner)).length, 2)
const anonymous = await demoClient().from('conversations').select('id')
assert.ok(anonymous.error || anonymous.data.length === 0)
console.log('PASS separate tenants, assigned conversation reads, anonymous rejection')

const simulate = (client, workspace, thread, incoming) => client.rpc('record_simulated_message', {
  workspace_id: workspace, thread_id: thread, body: 'Synthetic integration test', incoming,
})
const incoming = await checked(simulate(owner, first.accountId, assigned, true))
const reply = await checked(simulate(employee, first.accountId, assigned, false))
assert.equal(reply.sender_id, first.employees[0].id)
assert.equal(incoming.sender_type, 'customer')
assert.equal((await simulate(employee, first.accountId, otherAssignment, false)).error?.code, 'P0002')
assert.equal((await simulate(employee, second.accountId, foreign, false)).error?.code, '42501')
assert.equal((await simulate(employee, first.accountId, assigned, true)).error?.code, '42501')
assert.ok((await employee.from('messages').insert({ conversation_id: assigned, sender_type: 'customer' })).error)
assert.deepEqual(await checked(peer.from('messages').select('id').eq('id', reply.id)), [])
assert.ok((await employee.rpc('dashboard_overview', { p_days: 7, p_tz: 'UTC' })).error)
console.log('PASS simulated replies, sender attribution, direct writes and cross-assignment RPC rejection')

const service = demoServiceClient()
const path = `account-${second.accountId}/teaminbox-test-${Date.now()}.txt`
await checked(service.storage.from('chat-media').upload(path, 'synthetic'))
try {
  assert.ok((await owner.storage.from('chat-media').upload(`account-${first.accountId}/test.txt`, 'synthetic')).error)
  assert.ok((await employee.storage.from('chat-media').download(path)).error)
  assert.ok((await otherOwner.storage.from('chat-media').download(path)).error)
  const publicUrl = service.storage.from('chat-media').getPublicUrl(path).data.publicUrl
  assert.equal((await fetch(publicUrl)).ok, false)
} finally {
  await checked(service.storage.from('chat-media').remove([path]))
}
assert.deepEqual(await checked(employee.from('workspace_audit_log').select('id')), [])
assert.ok((await employee.from('workspace_audit_log').insert({ account_id: first.accountId })).error)
console.log('PASS chat media is disabled and audit rows are protected')

// Run this section only on disposable fixtures. The same employee
// session must lose access immediately when workspace membership changes.
if (process.env.TEAMINBOX_TEST_REVOKE === 'true') {
  await checked(owner.rpc('remove_account_member', { p_user_id: first.employees[0].id }))
  assert.deepEqual(await visible(employee), [])
  assert.equal((await simulate(employee, first.accountId, assigned, false)).error?.code, '42501')
  assert.equal((await checked(owner.from('messages').select('sender_id').eq('id', reply.id).single())).sender_id, first.employees[0].id)
  const events = await checked(owner.from('workspace_audit_log').select('action').eq('target_id', first.employees[0].id))
  assert.ok(events.some(event => event.action === 'member_departed'))
  console.log('PASS existing authenticated session loses access; history and audit preserved')
}
