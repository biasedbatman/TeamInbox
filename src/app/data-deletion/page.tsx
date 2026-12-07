import { OperatorContact, PublicInformation } from '@/components/public-information'

export const metadata = { title: 'Data Deletion Instructions' }

export default function DeletionPage() {
  return <PublicInformation title="Data Deletion Instructions">
    <OperatorContact />
    <h2>Request deletion</h2>
    <p>Email the contact above with the subject “TeamInbox data deletion”. Include your workspace or enterprise name, the email or mobile number associated with your record, and whether you want particular records or your account reviewed for deletion. Provide only the identifiers needed to locate the records. Never send passwords, access tokens or verification tokens.</p>
    <p>If you are a customer of an enterprise using TeamInbox, you can instead ask that enterprise&apos;s workspace administrator to coordinate your request. A staff member cannot authorize deletion of another enterprise&apos;s records.</p>
    <h2>What happens next</h2>
    <p>The operator verifies the requester&apos;s identity, authority and workspace scope before reviewing or deleting anything. You will receive a response explaining completion or any information that must be retained for security, operational or legal reasons. Deletion is a manual reviewed process; this page does not automatically erase records.</p>
    <h2>Scope and copies</h2>
    <p>Removing an integration or revoking a Meta token does not by itself delete stored conversation history. A request must identify the TeamInbox data to remove. Provider backups may take additional time to expire. TeamInbox cannot erase copies held independently in WhatsApp, Meta, another recipient&apos;s device or an enterprise&apos;s separate systems; contact those parties for their processes.</p>
  </PublicInformation>
}
