import { FunctionsHttpError } from '@supabase/supabase-js'
import { createClient } from './client'

export type OnboardingResult = 'created' | 'invalid' | 'invite' | 'conflict' | 'forbidden' | 'unavailable'

export async function onboard(body: Record<string, string>): Promise<OnboardingResult> {
  const { data, error } = await createClient().functions.invoke('teaminbox-onboarding', { body })
  if (!error && data?.code === 'created') return 'created'
  if (error instanceof FunctionsHttpError) {
    const result = await error.context.json().catch(() => null)
    if (result?.code === 'invite' || result?.code === 'invalid' ||
        result?.code === 'conflict' || result?.code === 'forbidden') return result.code
  }
  return 'unavailable'
}
