# TeamInbox test report

## Hosted sponsor demo checklist

- [x] Render Free shows the TeamInbox service live. Its environment lists only the six demo variables and has no linked environment groups. Simulation mode was explicitly saved during deployment.
- [x] The dedicated Supabase database contains Marina Books and Kaveri Studio. All 12 logins, per-employee conversation assignments, simulated replies, tenant isolation and audit access were verified against hosted Supabase.
- [x] An existing employee session lost access immediately after removal. An explicit re-invite restored the test employee. A fresh session after a Render restart saw the same conversations, messages and audit history.
- [x] Reviewed all 25 original advisor warnings. Applied migration 065 and rechecked the database and hosted API. Eleven warnings and two informational findings remain documented in [SECURITY.md](SECURITY.md).
- [ ] Hosted browser sign-in, English/Tamil interface, desktop/mobile layout and end-to-end reply flow. The saved browser permission blocks `teaminbox.onrender.com`. Earlier local browser checks passed at mobile, tablet and desktop widths.

Before production, complete the hosted browser checks, verify the remaining privileged RPCs during a security review, and define production sign-in and account recovery, backup and restore, operational monitoring and alerting, supported messaging provider onboarding, and remaining CRM localization.

## Milestone 2 local acceptance

Tested 4 December 2026 on Windows with a dedicated Supabase CLI 2.113.0 stack, PostgreSQL 17 and Chrome through Playwright.

- A clean local Supabase startup applied 62 migrations through migration 064. Both the upstream schema assertions and the TeamInbox PostgreSQL authorization suite passed. The migration test covers a real authenticated database role, assignment-scoped reads and writes, cross-enterprise denials, employee removal, audit events and historical reply preservation.
- The seed created Marina Books and Kaveri Studio. Each workspace has one owner acting as administrator, five independent employees, one fictional business number and five assigned synthetic conversations.
- Supabase Auth, PostgREST and Storage integration checks passed. Tests covered anonymous access, workspace boundaries, assigned replies, authenticated direct-write rejection, employee attribution, audit visibility and denied downloads of an existing private test object. A previously authenticated employee lost workspace access immediately after removal. The same fixture account and assignment were restored by an explicit administrator invitation after assertions ran.
- Chromium passed the English/Tamil landing page, layouts at widths of 360, 768 and 1440 pixels, authenticated-route redirects, and live-send blocking. Concurrent browser contexts signed in using assigned phone identifiers and exercised workspace labels, Tamil dashboard text, administrator-only staff controls and a simulated inbox reply. The reply request returned HTTP 201. A fresh browser session displayed that reply after restarting the application process.
- The standalone production build with the dedicated local Supabase endpoint passed. Direct Node startup bound the preview to loopback without a Windows security policy change.
- The upstream suite passed 1,734 tests across 161 suites with a 15-second per-test allowance. The existing AI usage row-cap test had exceeded the default five-second allowance during the local run.
- Local security advisors reported one remaining warning for the inherited `vector` extension in `public`. Four mutable function search paths were corrected by migration 064. Hosted Security Advisor results and hosted acceptance tests are pending.

## Upstream baseline

Commit `6dbeb5bf94d4cf01be351272d0d45b64b1a684d4` on Windows with Node 22.13.0 and npm 10.9.2.

- `npm ci --no-audit --no-fund` installed the locked dependency set.
- `npm test` passed 1,728 tests across 160 suites.
- `npm run lint` exited successfully with 40 existing warnings.
- `npm run build` passed with dummy public Supabase values. The build also ran TypeScript. Next.js reported the upstream middleware and Edge Runtime deprecations.

## TeamInbox changes

- `npm test` passed 1,734 tests across 161 suites. The five new route tests cover disabled mode, the authenticated workspace, role checks, anonymous rejection and inaccessible conversations. These tests mock Supabase. A formatting test covers Indian rupee digit grouping.
- `npm run typecheck` passed. Targeted ESLint exited successfully with nine existing warnings in the files checked.
- A production build with simulation enabled passed using dummy public Supabase values.
- The execution environment blocked the local preview startup command. Browser tests remain pending. Docker's Linux engine was unavailable, so migration replay and database isolation tests remain pending.

## Acceptance checks still required

1. Replay all migrations and the upstream schema check on a new Supabase database.
2. Register two workspace owners and invite five employees to each workspace. Keep at least two employee sessions open at once.
3. Verify inbound simulation, employee-attributed replies, concurrent delivery, assignment, unread counts, notes, tags, quick replies and pipeline actions.
4. Verify that anonymous users, employees and cross-workspace IDs receive the intended authorization outcomes across the app, database RPC, Realtime and Storage.
5. Remove an employee during an active session. Verify loss of former workspace access and preservation of the employee's historic replies and assignment history.
6. Restart the app and check both workspaces, message records and assignments. Exercise landing, login and inbox interactions at mobile, tablet and desktop widths. Verify Tamil coverage for each supported surface.
