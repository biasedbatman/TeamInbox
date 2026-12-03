import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { simulationProvider } from '@/lib/messaging/provider'

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i

export async function POST(request: Request) {
  if (process.env.NEXT_PUBLIC_TEAMINBOX_SIMULATION !== 'true') {
    return NextResponse.json({ error: 'Simulation is unavailable' }, { status: 404 })
  }

  try {
    const body = await request.json().catch(() => null)
    const text = typeof body?.text === 'string' ? body.text.trim() : ''
    if (
      typeof body?.conversationId !== 'string' ||
      !UUID.test(body.conversationId) ||
      typeof body.incoming !== 'boolean' ||
      !text ||
      text.length > 4096
    ) {
      return NextResponse.json({ error: 'Invalid simulation message' }, { status: 400 })
    }

    const { supabase, accountId, userId } = await requireRole(body.incoming ? 'admin' : 'agent')
    const limit = checkRateLimit(`simulation:${userId}`, RATE_LIMITS.send)
    if (!limit.success) return rateLimitResponse(limit)

    const { data, error } = await simulationProvider(supabase).recordText({
      accountId,
      conversationId: body.conversationId,
      text,
      incoming: body.incoming,
    })

    if (error) {
      if (error.code === 'P0002') return NextResponse.json({ error: 'Conversation unavailable' }, { status: 404 })
      if (error.code === '42501') return NextResponse.json({ error: 'Workspace permission required' }, { status: 403 })
      return NextResponse.json({ error: 'Could not record the simulated message' }, { status: 500 })
    }

    return NextResponse.json({ message: data }, { status: 201 })
  } catch (error) {
    return toErrorResponse(error)
  }
}
