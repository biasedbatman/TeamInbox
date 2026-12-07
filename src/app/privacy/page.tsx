import { OperatorContact, PublicInformation } from '@/components/public-information'

export const metadata = { title: 'Privacy Policy' }

export default function PrivacyPage() {
  return <PublicInformation title="Privacy Policy">
    <p>This notice applies to the TeamInbox service at teaminbox.onrender.com. TeamInbox is a shared customer-conversation and team-management application. It is currently a restricted demonstration and testing deployment; production WhatsApp messaging is not available.</p>
    <h2>Who operates this service</h2><OperatorContact />
    <h2>Information handled</h2>
    <ul>
      <li>Workspace registration requests: enterprise name, administrator name, mobile number and email, review decisions and invitation records.</li>
      <li>Account and team information: sign-in identifiers, authentication records, workspace membership, roles and assignments.</li>
      <li>Workspace content: customer contact details, conversation content, message identifiers and status, notes and CRM records. Demonstration content may be synthetic. Approved test callbacks can contain real test-participant information.</li>
      <li>Integration credentials, configuration, approval records and operational or audit records needed to secure and run the service.</li>
    </ul>
    <h2>How information is used</h2>
    <p>We use information to review workspace requests, authenticate users, operate the shared inbox, maintain customer history and assignments, troubleshoot failures and protect workspace boundaries. Access is limited through account membership and role checks. Integration secrets are stored encrypted; this does not mean all conversation content is end-to-end encrypted within TeamInbox.</p>
    <h2>Service providers and enabled integrations</h2>
    <p>The hosted application uses Render for hosting and Supabase for authentication and data storage. Meta processes information for the approved WhatsApp test integration. Outbound delivery, automated replies and Twilio must remain disabled in this preparation deployment. The underlying software supports additional integrations, but their presence in the code does not mean they are enabled here. Provider infrastructure may process information outside your country.</p>
    <h2>Browser storage</h2>
    <p>Sign-in uses session cookies. Browser storage also remembers interface preferences such as theme. Do not use a shared browser session for confidential workspace information.</p>
    <h2>Retention and requests</h2>
    <p>Workspace records remain available until removed through an authorized process; this deployment does not promise an automatic deletion period. Security records and provider backups may remain subject to operational needs and provider retention. Contact us to request access, correction or deletion. We verify identity and scope before acting, and explain any information that must be retained.</p>
    <p>If your information was supplied by an enterprise using TeamInbox, contact that enterprise first so it can identify the relevant workspace. See the Data Deletion Instructions linked below. Do not post personal information or credentials in public repository issues.</p>
  </PublicInformation>
}
