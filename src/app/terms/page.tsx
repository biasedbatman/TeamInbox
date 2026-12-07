import { OperatorContact, PublicInformation } from '@/components/public-information'

export const metadata = { title: 'Terms of Service' }

export default function TermsPage() {
  return <PublicInformation title="Terms of Service">
    <OperatorContact />
    <h2>Service and access</h2>
    <p>TeamInbox provides shared inbox and customer-management features for approved enterprise workspaces. This deployment is a demonstration and restricted testing service. Requesting a workspace does not guarantee approval. Only authorized members may access workspace information.</p>
    <h2>Your responsibilities</h2>
    <p>Keep sign-in information private, use accurate registration details and process only information you are authorized to handle. Workspace administrators are responsible for staff access and customer-data permissions. Do not use the service for spam, unlawful activity, unauthorized access or attempts to cross workspace boundaries.</p>
    <h2>Integration restrictions</h2>
    <p>WhatsApp functionality depends on Meta approval and account restrictions. Outbound messaging, automated replies and Twilio are disabled during this preparation phase. Do not bypass those controls. TeamInbox is an independent application and is not a Meta or WhatsApp product.</p>
    <h2>Cost and availability</h2>
    <p>No payment or billing activation is requested for this demonstration. Access depends on hosting capacity and may pause or be interrupted. There is no uptime commitment. Any future paid service would require a separate explicit agreement; use of this demonstration does not authorize purchases.</p>
    <h2>Content and changes</h2>
    <p>You retain your rights in content you provide and authorize its processing to operate the service. Authorized access may be restricted to protect security or address misuse. Contact the operator about account access, data requests or concerns. These terms describe the current service and do not remove rights provided by applicable law.</p>
  </PublicInformation>
}
