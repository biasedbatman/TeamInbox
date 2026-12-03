# Security status

Use synthetic data in the simulation environment. Live database and browser verification is required before onboarding enterprises.

- The simulation route derives the active workspace and user from Supabase auth. Admins can record customer simulations and agents can record their own replies. The database function uses caller permissions, checks membership and updates only the named thread in the caller's workspace. It derives agent attribution from `auth.uid()`.
- The application gates the simulator with `NEXT_PUBLIC_TEAMINBOX_SIMULATION`. The Supabase RPC is separately executable by authenticated users subject to its database role and tenant checks. A project used for live traffic needs a database-side simulation enablement policy before sharing the schema with this demo.
- Simulation mode blocks the legacy WhatsApp, AI, automation, flow and public v1 HTTP paths. Some legacy controls are still visible. Leave external credentials and scheduled jobs out of the dedicated demo project.
- Upstream roles grant workspace-wide operational access to agents. Assigned-thread and department access restrictions require policy changes. The platform admin role, audit log and workspace-wide suspension are pending.
- Upstream CSP is report-only. Upstream rate limits are process-local. Review auth throttling, invite origin handling, service-role handlers, account removal, database grants and attachment policies before public onboarding. Test former members with existing tokens, live subscriptions and issued file URLs.
- Upstream has public avatar assets and private CRM Storage policies. Independently test cross-tenant reads, signed URL lifetime and each media object type.

Keep service-role credentials server-side. Configure the site URL and invitation hostname to the actual demo origin. Report sensitive issues privately to the TeamInbox repository owner.

## Milestone 2 controls

- Migration 062 restricts conversation access to administrators within their own workspace and employees assigned to each thread. Message reads inherit the conversation policy.
- Authenticated message writes go through a checked simulation RPC. The RPC locks the actor's membership during a write and checks assignment and role. Member removal changes the live membership checked by RLS even for an already-issued access token.
- The simulation schema disables chat attachments and restricts the inherited aggregate dashboard RPC. Hosted media access and the broader inherited Supabase grants require verification on the dedicated service.
- Audit rows are written by database triggers for membership moves, role changes and assignment changes. Administrators can read their workspace events. An audit row carries stable user and workspace identifiers and excludes message content.
- The demo presents fictional phone numbers as password-login identifiers. Supabase Auth stores reserved email aliases. Provide generated passwords through an owner-controlled password manager. Existing exposed credentials require rotation before reuse. The fixture generator creates fresh credentials and keeps them outside the source tree.
