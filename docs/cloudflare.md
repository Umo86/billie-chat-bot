# Moving Billie to Cloudflare

Billie runs on Vercel today. This guide moves it to Cloudflare. The same
code runs on both, so Vercel keeps serving until the last step, and going
back is one step.

## What runs where

| Part                                                      | On Vercel        | On Cloudflare                                                          |
| --------------------------------------------------------- | ---------------- | ---------------------------------------------------------------------- |
| The app (pages, chat, API)                                | Vercel Functions | A Worker named `billie`, built by `@opennextjs/cloudflare`             |
| Database                                                  | Neon Postgres    | The same Neon database, reached through **Hyperdrive** (no data moves) |
| Staff sign-in                                             | Neon Auth        | Neon Auth, unchanged                                                   |
| Uploaded files                                            | Vercel Blob      | **R2** bucket `billie-files`                                           |
| The 15-minute sweep and daily jobs                        | Vercel Cron      | **Cron Triggers** on the Worker                                        |
| Deploys                                                   | Push to `main`   | **Workers Builds**: push to `main` (or the `cloudflare` branch first)  |
| Email, Claude, Voyage, Slack, WhatsApp, Microsoft, Twenty | Unchanged        | Unchanged                                                              |

The database stays Postgres because Billie's knowledge search uses the
pgvector extension, which Cloudflare's own database (D1) doesn't have.
PlanetScale Postgres, made and billed through Cloudflare, also works with
Hyperdrive: it would mean copying the data across and replacing Neon Auth,
so it's a separate project.

## Limits that differ

- **Files Billie reads: up to 10 MB** on Cloudflare (Workers have 128 MB of
  memory; a 15 MB PDF needed several hundred MB in testing). Bigger files
  are refused with a message saying to split them.
- **Work after a response: 30 seconds.** Quick jobs still run straight
  away; long ones (reading a whole website, the knowledge check) go on the
  `billie-jobs` queue, which starts them at once and gives them 15 minutes.
  Without the queue they'd wait for the 15-minute sweep.
- **Plan:** Workers Paid ($5 a month) is needed. The Worker is about 7.8 MB
  compressed; the free plan allows 3 MB.

## 1. In Cloudflare (once)

1. **Workers Paid:** Workers & Pages → Plans.
2. **R2 bucket:** R2 → Create bucket → `billie-files`, location hint
   **Western Europe** (closest to London). Leave public access off. The
   location can't be changed later, so check it before uploading anything.
   **Queue:** Queues → Create → `billie-jobs` (or
   `npx wrangler queues create billie-jobs`). Nothing else to set: the
   consumer is in `wrangler.jsonc`.
3. **Hyperdrive:** Workers & Pages → Hyperdrive → Create.
   - Connection: Neon's **direct** connection string (the host _without_
     `-pooler`), from Neon → Connect. Hyperdrive does the pooling.
   - **Turn caching off.** Chats and the Inbox must see new rows at once.
   - Copy the Hyperdrive id into `wrangler.jsonc` (`REPLACE_WITH_HYPERDRIVE_ID`).
4. **The address:** put it in `wrangler.jsonc` (`NEXT_PUBLIC_APP_URL`), for
   example `https://billie.example.com`. For a domain on Cloudflare, add it
   under the Worker → Settings → Domains & Routes → Custom domain.
5. **Workers Builds:** Workers & Pages → Create → Import a repository →
   `Umo86/billie-chat-bot`.
   - Build command: `pnpm install --frozen-lockfile && pnpm cf:build`
   - Deploy command: `pnpm exec opennextjs-cloudflare deploy`
     (Vercel's deploys run the database migrations while both are live; once
     Vercel is off, use `pnpm exec tsx lib/db/migrate.ts && pnpm exec opennextjs-cloudflare deploy`
     with `DIRECT_DATABASE_URL` as a build variable.)
   - Branch: `cloudflare` for the trial, `main` after the switch.
   - Build variables (Settings → Build → Variables): `DIRECT_DATABASE_URL`
     (Neon direct string, for migrations), `NEXT_PUBLIC_APP_URL`,
     `NEXT_PUBLIC_BRAND_NAME` if set, `NODE_VERSION=24`.
6. **Secrets** (Worker → Settings → Variables and Secrets, type _Secret_).
   Copy each from Vercel's Environment Variables, the person doing it, by
   hand:
   - Always: `CRON_SECRET` (it also guards first-run set-up and signs
     internal calls: without it the first admin account can't be made),
     `FIRST_ADMIN_EMAIL` until the first admin exists, sign-in
     (`SUPABASE_URL` and `SUPABASE_ANON_KEY`, or while still on Neon Auth
     `NEON_AUTH_BASE_URL` and `NEON_AUTH_COOKIE_SECRET`), `ANTHROPIC_API_KEY`, `VOYAGE_API_KEY`, `RESEND_API_KEY`, `EMAIL_FROM`.
   - If used: `ANTHROPIC_MODEL_FAST`, `ANTHROPIC_MODEL_SMART`,
     `VOYAGE_MODEL`, `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET`,
     `WHATSAPP_*`, `TEAMS_WEBHOOK_URL`, `SLACK_BOT_TOKEN`,
     `SLACK_SIGNING_SECRET`, `TWENTY_*`.
   - Not needed: `DATABASE_URL` (Hyperdrive replaces it),
     `BLOB_READ_WRITE_TOKEN` (except for the file copy below).
   - `APP_ENV=production` is already in `wrangler.jsonc`.

## 2. Try it on its own address (Vercel stays live)

Deploy the `cloudflare` branch. On its `*.workers.dev` address:

- `/api/health` says `{"ok":true,"database":"up"}`.
- Sign in, open a bot, ask Billie a question on its Test step.
- Upload a small PDF to a knowledge base; it's read within a minute.
- Worker → Logs: the 15-minute cron runs without errors.
- Add a whole website to a knowledge base: its card moves on from
  "finding its pages…" within a minute (the `billie-jobs` queue).
- A bot's chat button on one of its own websites opens the chat (the
  middleware asks the app for the frame's policy through the Worker's own
  `WORKER_SELF_REFERENCE` binding).

Both deployments share the database. Don't run them side by side for long:
both sweep the job queue (harmless, jobs are claimed once) and both send
reminders and Slack posts (also claimed once).

## 3. Move the files

Uploaded files are copied from Vercel Blob to R2 with the same names, and
Billie on Cloudflare reads old `blob:` files from R2, so the database
doesn't change. With the R2 bucket made, from a computer with the
Vercel Blob token and R2 credentials:

```sh
# 1. List and download everything in Vercel Blob (sources/...).
# 2. Upload each to R2 under the same pathname:
npx wrangler r2 object put billie-files/<pathname> --file <local file> --remote
```

(Billie can do this for you once it's on Cloudflare: ask.)

## 4. Switch over

1. Point the address at the Worker (custom domain), or if the address is
   new, change it everywhere it's used:
   - The widget snippet on each show website, and BluePrint's Billie
     address.
   - Slack app: Event Subscriptions and Interactivity request URLs.
   - WhatsApp (Meta): the webhook callback URL.
   - Microsoft 365 app registration: redirect URI, if any.
   - Neon Auth: add the new address to its trusted domains.
2. Workers Builds: deploy from `main`; merge `cloudflare` into `main`.
3. Vercel: remove its cron jobs (Settings → Cron Jobs → disable) so only
   Cloudflare sweeps, then pause the project once all is well for a week.

**Going back:** point the address at Vercel again and re-enable its crons.
Nothing in the database differs. Files uploaded on Cloudflare in the
meantime are in R2 only (`r2:` keys) and would need copying back.

## Running it locally the Cloudflare way

```sh
pnpm cf:build                      # Next.js build, then the Worker bundle
pnpm exec playwright test -c playwright.cloudflare.config.ts   # the e2e suite in workerd
```

`wrangler dev` uses the local Postgres (`localConnectionString` in
`wrangler.jsonc`) and keeps R2 and the queue on disk under `.wrangler/`.
The 15-minute cron can be fired by hand: `curl "http://localhost:3100/__scheduled?cron=*/15+*+*+*+*"`
with `wrangler dev --test-scheduled`.

## How the code tells the two apart

`lib/platform.ts`: `onCloudflare()` (workerd's user agent) and
`cloudflareContext()` (this request's bindings). It's used in four places:
the database client (a pool per request through Hyperdrive), file storage
(R2), job kicks after a response (shorter budget), and the web page
fetcher (plain `fetch`, since Workers can't reach private networks).
