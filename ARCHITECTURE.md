# TeamInbox architecture

The foundation is [ArnasDon/wacrm](https://github.com/ArnasDon/wacrm) at commit `6dbeb5bf94d4cf01be351272d0d45b64b1a684d4`. The checkout contains Next.js 16.3.8, React 19, next-intl and Supabase, plus a separate upstream MCP server. The MIT notice is in [LICENSE](LICENSE).

- `src/app` contains the App Router UI, auth callback, account and invitation routes, CRM APIs, Meta webhook handlers and the external API.
- `src/lib/auth` resolves authenticated account context and role. Migrations establish account membership and RLS for CRM data. Profile identity and the tenant relationship are central to the upstream design.
- `supabase/migrations` contains sequential schema changes for account roles, contacts, conversations, messages, pipelines, Storage, Realtime, invitations, webhook delivery, automation and AI. The upstream migration workflow replays SQL and checks the resulting schema.
- Browser subscriptions hydrate shared inbox state from Supabase. Customer and assignment events can feed automation, flows, notifications and external webhooks in the upstream application. Automation and flow cron routes are separate from the UI.
- Upstream send, webhook, status, media and template code depends on Meta. AI providers need operator-supplied model credentials. The existing WhatsApp config is one row per account. The simulator introduces a text-provider contract and calls a Supabase RPC with the authenticated session. The RPC records a message and updates the thread atomically.
- Each simulated message carries a `simulation:` identifier. The inbox labels these rows. The simulator has no network integration and supports text. Company number management, Twilio, provider-specific callbacks and multiple numbers are future work. Model connected numbers as tenant-owned records and uniquely scope provider identifiers before adding another production transport.

See [SECURITY.md](SECURITY.md) for the current isolation review and [TEST_REPORT.md](TEST_REPORT.md) for validation evidence.
