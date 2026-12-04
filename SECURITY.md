# Security status

Use synthetic data in the simulation environment. Live database and browser verification is required before onboarding enterprises.

- The simulation route derives the active workspace and user from Supabase auth. Admins can record customer simulations and agents can record their own replies. With migration 062, the database function runs with elevated privileges and checks current membership, role and thread assignment before it writes. It derives agent attribution from `auth.uid()`.
- The application gates the simulator with `NEXT_PUBLIC_TEAMINBOX_SIMULATION`. The Supabase RPC is separately executable by authenticated users subject to its database role and tenant checks. A project used for live traffic needs a database-side simulation enablement policy before sharing the schema with this demo.
- Simulation mode blocks the legacy WhatsApp, AI, automation, flow and public v1 HTTP paths. Some legacy controls are still visible. Leave external credentials and scheduled jobs out of the dedicated demo project.
- Migration 062 narrows upstream conversation access. Department-specific permissions, platform administration and workspace suspension remain pending.
- Upstream CSP is report-only. Upstream rate limits are process-local. Review auth throttling, invite origin handling, service-role handlers, account removal, database grants and attachment policies before public onboarding. Test former members with existing tokens, live subscriptions and issued file URLs.
- Review inherited avatar and flow Storage policies separately. The TeamInbox demo blocks private chat attachments at the Storage policy.

Keep service-role credentials server-side. Configure the site URL and invitation hostname to the actual demo origin. Report sensitive issues privately to the TeamInbox repository owner.

## Milestone 2 controls

- Migration 062 restricts conversation access to administrators within their own workspace and employees assigned to each thread. Message reads inherit the conversation policy.
- Authenticated message writes go through a checked simulation RPC. The RPC locks the actor's membership during a write and checks assignment and role. Member removal changes the live membership checked by RLS even for an already-issued access token.
- The simulation schema disables chat attachments and restricts the inherited aggregate dashboard RPC. Hosted media access and the broader inherited Supabase grants require verification on the dedicated service.
- Audit rows are written by database triggers for membership moves, role changes and assignment changes. Administrators can read their workspace events. An audit row carries stable user and workspace identifiers and excludes message content.
- The demo presents fictional phone numbers as password-login identifiers. Supabase Auth stores reserved email aliases. Provide generated passwords through an owner-controlled password manager. Existing exposed credentials require rotation before reuse. The fixture generator creates fresh credentials and keeps them outside the source tree.

The dedicated local stack passed SQL and API authorization checks, including an existing authenticated session after an employee's removal. Removal revoked access to the old workspace and preserved the historical reply. The operator restored the disposable fixture by invitation after verifying revocation. [Test evidence](TEST_REPORT.md)

Local Supabase Security Advisor initially reported four mutable utility function search paths and the upstream `vector` extension in `public`. Migration 064 fixed the four search paths. Migration 065 addresses the extension placement as part of the hosted review below.

## Hosted demo advisor review

On 4 December 2026, the dedicated TeamInbox project reported 25 warnings and two informational findings. Migration 065 cleared 14 warnings. A before-and-after comparison confirmed preservation of user, workspace, conversation, message and audit IDs.

- Removed direct anonymous and employee execution grants from `handle_new_user`, `notify_conversation_assigned`, `broadcast_recipient_aggregate_trigger`, and the hosted `rls_auto_enable` event trigger. They continue to run through their database triggers.
- Removed anonymous execution of `touch_presence` and employee execution of both broadcast lease functions and both flow graph replacement functions. The hosted demo disables broadcasts and flows. Logged-in users retain caller-scoped presence.
- Moved `vector` to `extensions` and updated the inherited semantic search function's search path.
- Kept ten warnings for intentional RPC access. `is_account_member` supports RLS and checks the current caller's membership. `peek_invitation` supports signed-out invitation previews using a token hash and expiry checks. Each accounts for one anonymous and one authenticated warning. Six authenticated-only functions are needed for simulated messaging, invitation redemption, member removal, role changes, presence and ownership transfer. These functions enforce caller identity and workflow-specific authorization. Review the public invitation preview and privileged RPC interfaces before production.
- Kept the leaked-password warning on Free. Public registration and anonymous sign-in are disabled. The synthetic demo accounts use individually generated random passwords. Leaked-password screening requires Pro or above. [Supabase password security](https://supabase.com/docs/guides/auth/password-security)
- Kept the two informational findings for `automation_pending_executions` and `pending_message_statuses`. RLS is enabled with no public policy because these are server-only queues.
