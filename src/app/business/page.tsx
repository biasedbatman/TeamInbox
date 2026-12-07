import { OperatorContact, PublicInformation } from '@/components/public-information'

export const metadata = { title: 'Business & Contact' }

export default function BusinessPage() {
  return <PublicInformation title="Business & Contact">
    <p>TeamInbox is a shared inbox and CRM for approved enterprise workspaces, with customer history and staff assignments.</p>
    <OperatorContact />
    <h2>Current service status</h2>
    <p>This is a demonstration and restricted test deployment. Meta business verification remains under review as of 7 December 2026, and the WhatsApp account remains restricted. No claim of Meta business verification or production messaging availability is made.</p>
    <p>For support, privacy or data-deletion requests, use the private contact above. Never include customer records, passwords or integration credentials in public issues.</p>
  </PublicInformation>
}
