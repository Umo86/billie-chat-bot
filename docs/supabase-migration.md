# Moving Billie to a self-hosted Supabase (one-off runbook)

Billie was on Neon (Postgres + Neon Auth). This moves both the database
and sign-in to Umit's own self-hosted Supabase on his VPS
(`supabase.umitbozdag.co.uk`). It's a one-time cutover, done outside a
normal deploy, because it touches data that already exists.

## What changes in the code (already done, on the `supabase` branch)

- `lib/auth/supabase.ts` — a new `AuthProvider` for Supabase Auth (GoTrue),
  alongside the existing Neon one. `authMode()` (`lib/auth/config.ts`)
  picks Supabase whenever `SUPABASE_URL` and `SUPABASE_ANON_KEY` are both
  set, ahead of Neon, so setting them is what flips Billie over — no
  further code change needed on the day.
- `proxy.ts` — refreshes the Supabase session cookie on every staff page,
  the way it did for Neon Auth.
- The database itself (`lib/db/client.ts`, Drizzle) didn't need to change:
  it already talks to whatever `DATABASE_URL` points at, which can just as
  well be the Supabase project's Postgres as Neon's.
- `lib/db/urls.ts` no longer forces `sslmode=verify-full` on a non-Neon
  host, since a self-hosted database's certificate may not verify against
  a public CA.
- `scripts/migrate-auth-to-supabase.ts` — see below.

## Before the cutover (on the VPS, done by Umit)

1. **Open the pooler to Vercel.** Supabase's Postgres pooler (Supavisor,
   port **6543**) needs to accept connections from the internet (Vercel
   has no fixed IP range to allow-list). In the self-hosted repo's
   `docker-compose.yml`, the `supavisor` (or `pooler`) service's ports
   mapping should publish `6543` on all interfaces, e.g. `"6543:6543"`,
   not `"127.0.0.1:6543:6543"`. Then open the firewall:
   ```
   sudo ufw allow 6543/tcp
   ```
   Use the pooler (6543), not the raw Postgres port (5432): Vercel's
   serverless functions open many short-lived connections, which the
   pooler is built for.
2. **Turn off email confirmation.** Supabase Studio → Authentication →
   Sign In / Providers → Email → turn off "Confirm email". Billie expects
   `signUp` to return a session straight away (Neon Auth worked the same
   way); with confirmation on, nobody could sign in until they clicked an
   emailed link, which isn't how Billie's invite/set-up flow is built.
3. **Check outgoing email works.** Supabase Studio → Authentication →
   Email Templates / SMTP settings: a working SMTP sender is needed for
   password-reset emails from then on (not for the cutover itself — see
   the script below, which doesn't need email).
4. **Point the "Reset password" email template at Billie.** Its link must
   land on `{{ .SiteURL }}/reset-password` and carry `token_hash` and
   `type=recovery` as query parameters (Supabase's default template
   already does this) — Billie's reset page reads `token_hash` (and the
   older `token`, from Neon Auth) itself.
5. **Share the Postgres connection strings** (pooled, port 6543, for
   `DATABASE_URL`; direct, port 5432, for `DIRECT_DATABASE_URL`) and the
   **Project URL** and **anon key** (Project Settings → API) — never the
   `service_role` key, Billie doesn't use it.

## The cutover itself

1. **Dump Neon's data** (schema `public` only — Billie's own tables; never
   `neon_auth`, which isn't coming across):
   ```
   pg_dump "$NEON_DIRECT_DATABASE_URL" --schema=public --no-owner --no-privileges -Fc -f billie.dump
   ```
2. **Restore into the new database** (its `public` schema starts empty;
   Supabase's own `auth`, `storage`, `realtime` schemas are untouched):
   ```
   pg_restore --no-owner --no-privileges -d "$SUPABASE_DIRECT_DATABASE_URL" --clean --if-exists billie.dump
   ```
3. **Re-bootstrap sign-in.** Every account's old `authUserId` pointed at a
   Neon Auth user that no longer exists, and nobody has a Supabase Auth
   account yet, so there's nothing for "Forgot password" to reset. Run,
   with `DATABASE_URL` set to the new (Supabase) connection string:
   ```
   DATABASE_URL="$SUPABASE_DATABASE_URL" pnpm migrate-auth-to-supabase
   ```
   For each active person not yet in Supabase's `auth.users`, it clears
   the stale link and prints a fresh sign-in link (the same kind an
   admin's "re-invite" sends) — send each one to that person. Using it
   lets them choose a password, which creates their Supabase Auth account
   and re-links it to their existing Billie account (same role, same
   bots). It sends no email itself, so it works whether or not SMTP is
   set up yet. It refuses to run against a database without
   `auth.users`, and it's safe to run again: people already on Supabase,
   or with an open link, are left alone (re-invite them from Team for a
   new link).
4. **Update Vercel's environment variables** (Production): set
   `DATABASE_URL`, `DIRECT_DATABASE_URL`, `SUPABASE_URL`,
   `SUPABASE_ANON_KEY`. Leave `NEON_AUTH_BASE_URL` in place or remove it —
   `authMode()` picks Supabase either way once its two variables are set.
5. **Redeploy**, then check:
   - `/api/health` reports the database up.
   - Settings → Connections shows "Supabase Postgres" and "Supabase Auth".
   - Sign in with one of the fresh links from step 3.
   - A bot still answers from its knowledge (proves the data came across).

## Rolling back

Nothing on Neon is touched until step 4. Before that, reverting is just
not changing the Vercel environment variables — Billie keeps running on
Neon exactly as before. After step 4, rolling back means setting
`DATABASE_URL`/`DIRECT_DATABASE_URL` back to Neon's values and redeploying
(Neon's data is read-only safe throughout; nothing in this runbook writes
to it).
