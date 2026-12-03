import type { SupabaseClient } from '@supabase/supabase-js'

interface TextMessage {
  accountId: string
  conversationId: string
  text: string
  incoming: boolean
}

export interface TextMessagingProvider {
  recordText(message: TextMessage): PromiseLike<{
    data: unknown
    error: { code: string } | null
  }>
}

export function simulationProvider(db: SupabaseClient): TextMessagingProvider {
  return {
    recordText({ accountId, conversationId, text, incoming }) {
      return db.rpc('record_simulated_message', {
        workspace_id: accountId,
        thread_id: conversationId,
        body: text,
        incoming,
      })
    },
  }
}
