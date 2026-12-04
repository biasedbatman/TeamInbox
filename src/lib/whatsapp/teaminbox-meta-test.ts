import { supabaseAdmin } from '@/lib/flows/admin-client'

export const isMetaTestPreview = () => process.env.NEXT_PUBLIC_TEAMINBOX_SIMULATION === 'true'

export function previewMetaStoresReady() {
  return Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY &&
    /^[a-f0-9]{64}$/i.test(process.env.ENCRYPTION_KEY ?? ''))
}

export function getMetaTestApproval(accountId: string) {
  return supabaseAdmin().from('teaminbox_meta_test_approvals')
    .select('phone_number_id,waba_id,recipient').eq('account_id', accountId).maybeSingle()
}
