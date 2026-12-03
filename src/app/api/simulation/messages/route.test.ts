import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ForbiddenError, requireRole, UnauthorizedError } from '@/lib/auth/account'
import { POST } from './route'

vi.mock('@/lib/auth/account', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth/account')>()),
  requireRole: vi.fn(),
}))

const conversationId = '07933ec1-a944-4b64-977e-84b163ed8085'
const rpc = vi.fn()
const role = vi.mocked(requireRole)

function request(body: unknown) {
  return new Request('https://demo.test/api/simulation/messages', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

describe('simulation message route', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.stubEnv('NEXT_PUBLIC_TEAMINBOX_SIMULATION', 'true')
    role.mockResolvedValue({
      accountId: 'authenticated-workspace',
      userId: 'agent',
      supabase: { rpc },
    } as unknown as Awaited<ReturnType<typeof requireRole>>)
    rpc.mockResolvedValue({ data: { message_id: 'simulation:123' }, error: null })
  })

  afterEach(() => vi.unstubAllEnvs())

  it('is disabled outside simulation deployments', async () => {
    vi.stubEnv('NEXT_PUBLIC_TEAMINBOX_SIMULATION', '')
    expect((await POST(request({}))).status).toBe(404)
    expect(role).not.toHaveBeenCalled()
  })

  it('uses the authenticated workspace and delegates to the simulator', async () => {
    const response = await POST(request({
      conversationId, text: ' Hello ', incoming: false, accountId: 'other-workspace',
    }))
    expect(response.status).toBe(201)
    expect(role).toHaveBeenCalledWith('agent')
    expect(rpc).toHaveBeenCalledWith('record_simulated_message', {
      workspace_id: 'authenticated-workspace',
      thread_id: conversationId,
      body: 'Hello',
      incoming: false,
    })
  })

  it('requires an administrator for customer impersonation in simulation', async () => {
    role.mockRejectedValue(new ForbiddenError())
    const response = await POST(request({ conversationId, text: 'Hello', incoming: true }))
    expect(response.status).toBe(403)
    expect(role).toHaveBeenCalledWith('admin')
    expect(rpc).not.toHaveBeenCalled()
  })

  it('rejects unauthenticated sends', async () => {
    role.mockRejectedValue(new UnauthorizedError())
    expect((await POST(request({ conversationId, text: 'Hello', incoming: false }))).status).toBe(401)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('returns the same response for inaccessible and missing thread IDs', async () => {
    rpc.mockResolvedValue({ error: { code: 'P0002' } })
    const response = await POST(request({ conversationId, text: 'Hello', incoming: false }))
    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: 'Conversation unavailable' })
  })
})
