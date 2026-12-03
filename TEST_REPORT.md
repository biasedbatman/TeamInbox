# TeamInbox test report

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
