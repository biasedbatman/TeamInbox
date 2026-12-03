# TeamInbox requirements

The release target is a hosted, zero-cost, synthetic-data demo for two independent enterprises. Each needs an administrator, five employees, and one simulated company number. The release must prove tenant isolation under simultaneous use and after restarts.

- **Branding** uses the TeamInbox landing page and app title. The landing page switches between English and Tamil. Auth and CRM catalogues still need Tamil.
- **CRM** retains the upstream shared inbox, contacts, assignment, notes, tags, quick replies, pipeline and analytics. Their behaviour in a hosted TeamInbox workspace requires acceptance tests.
- **Tenant roles** use the existing account owner, admin, agent and viewer roles. Platform administration, suspension, plans, departments and per-conversation permission design are pending.
- **Authentication** uses existing Supabase email/password signup, invitations and login. Mobile-number/password login, verification state and revocation acceptance tests are pending.
- **Messaging** supports opt-in inbound and outbound text simulation. The Twilio trial adapter and company number settings are pending. Direct Meta integration is outside the demo scope.
- **Locale** includes INR in the currency picker and Indian digit grouping in the shared formatter. Phone presentation across CRM surfaces still needs verification.
- **Deployment** has a local production build. The dedicated hosted environment and two populated workspaces are pending.
