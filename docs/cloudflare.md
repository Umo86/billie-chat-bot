# Billie on Cloudflare: going live

Billie runs as one Cloudflare Worker called `billie`, built from the Next.js
app by OpenNext. Its address is **https://billie.billiechatbot.workers.dev**
(Worker name, then the account's workers.dev subdomain).

Everything Cloudflare needs already exists in the account
(`2b4f45a3a87d13e3edf302d8b9002263`) and is named in `wrangler.jsonc`:

| What            | Cloudflare                                                 | Binding      |
| --------------- | ---------------------------------------------------------- | ------------ |
| Database        | Hyperdrive `billie-db` → Neon (eu-west-2), caching off     | `HYPERDRIVE` |
| Uploaded files  | R2 bucket `billie-files`, EU jurisdiction, private         | `FILES`      |
| Background work | Queue `billie-jobs` (this Worker sends and receives)       | `JOBS`       |
| Scheduled work  | Cron Triggers: `*/15 * * * *` (sweep), `0 5 * * *` (daily) | –            |
| Settings        | `BILLIE_ENV=production`, `NEXT_PUBLIC_APP_URL`             | vars         |

Secrets are never in `wrangler.jsonc` or git. They're Worker secrets, added
with `wrangler secret put` (step 4). A secret is kept from deploy to deploy
and takes effect as soon as it's added.

## 1. Before you start

- Node 24 (the version in `package.json`) and pnpm 10. In the project: `pnpm install`.
- Sign wrangler in to the Cloudflare account: `pnpm exec wrangler login`.
- Have Neon's **direct** connection string to hand (Neon Console → Connect,
  "Connection pooling" off: the host has no `-pooler`). It's only used to
  migrate the database, from your computer or GitHub Actions. Never add it
  to the Worker.
- Work from a folder with **no `.env`, `.env.local`, `.env.production` or
  `.env.production.local`**. OpenNext builds those into the Worker, so
  `pnpm run deploy` refuses to go while one is there. Move yours somewhere
  else for the deploy, or use a fresh clone.

## 2. Copy the files from Vercel Blob (once)

Files uploaded on Vercel are in Vercel Blob. Billie reads them from R2 under
the same name, so copy them across before switching over:

```bash
BLOB_READ_WRITE_TOKEN='…' pnpm exec tsx scripts/copy-blob-to-r2.ts
```

The token is `BLOB_READ_WRITE_TOKEN` in the Vercel project's environment
variables (or Vercel → Storage → the Blob store). The script prints each file it copies and stops with an error if any didn't
copy (run it again: it copies over). Once the switch-over is done, delete
`scripts/copy-blob-to-r2.ts` and the `@vercel/blob` dev dependency.

## 3. Migrate and deploy (first time)

```bash
DIRECT_DATABASE_URL='postgres://…' pnpm run deploy
```

(`pnpm run deploy`, not `pnpm deploy`, which is a different pnpm command.)
This refuses local env files, applies any migrations the database hasn't
had (the Neon database Vercel used is already up to date, so usually
nothing), builds with OpenNext and deploys. The first deploy also attaches
the Worker to the `billie-jobs` queue as its consumer and turns on the two
Cron Triggers.

To only migrate: `DIRECT_DATABASE_URL='postgres://…' pnpm db:migrate`.

## 4. Add the secrets

For each line, run `pnpm exec wrangler secret put NAME` and paste the value
when asked (it isn't shown or saved anywhere else). Use the values Vercel
has today (Vercel → Project → Settings → Environment Variables), where you
can still read them.

Vercel variables marked **Sensitive** can't be read back, not even by you.
For those, make a new value (a long random one, for example
`openssl rand -base64 48`) or, for an API key, create a new key at its
provider. Two to take care over:

- `NEON_AUTH_COOKIE_SECRET`: a new value signs everyone out. They sign in
  again and nothing else is lost.
- `CRON_SECRET`: it is also the set-up code the first admin is asked for, so
  keep the new value somewhere safe. A new value also changes what upload
  tickets are signed with, so any upload in progress has to start again.

Needed:

| Secret                    | What                                                                |
| ------------------------- | ------------------------------------------------------------------- |
| `CRON_SECRET`             | Long random value. Cron and queue runs, upload tickets, set-up code |
| `NEON_AUTH_BASE_URL`      | Neon Console → Auth → Configuration → Auth URL                      |
| `NEON_AUTH_COOKIE_SECRET` | 32+ random characters, its own value                                |
| `FIRST_ADMIN_EMAIL`       | Who may create the first admin                                      |
| `ANTHROPIC_API_KEY`       | Claude                                                              |

Optional, as on Vercel (only those you use):

| Secret                                                                                                               | For                   |
| -------------------------------------------------------------------------------------------------------------------- | --------------------- |
| `ANTHROPIC_MODEL_FAST`, `ANTHROPIC_MODEL_SMART`                                                                      | Model overrides       |
| `VOYAGE_API_KEY`, `VOYAGE_MODEL`                                                                                     | Meaning search        |
| `RESEND_API_KEY`, `EMAIL_FROM`                                                                                       | Email out             |
| `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET`                                                                   | Event mailboxes       |
| `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_API_VERSION` | WhatsApp              |
| `TEAMS_WEBHOOK_URL`                                                                                                  | Company Teams channel |
| `SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET`                                                                            | Slack                 |
| `TWENTY_API_KEY`, `TWENTY_API_URL`, `TWENTY_APP_URL`, `TWENTY_LEAD_STAGE`                                            | Twenty CRM            |

Not on the Worker: `DATABASE_URL` (Hyperdrive replaces it),
`DIRECT_DATABASE_URL` (migrations only), `BLOB_READ_WRITE_TOKEN` (the copy
only), and the test switches `AI_PROVIDER`, `EMBEDDINGS_PROVIDER`,
`BILLIE_LOCAL_AUTH`, `RATE_LIMIT` (production refuses them anyway).

Check the list: `pnpm exec wrangler secret list`.

## 5. Point Neon Auth at the new address

Neon Console → the Billie project → **Auth** → **Configuration** →
**Domains** → add `https://billie.billiechatbot.workers.dev`. Keep the
Vercel address until the switch-over is finished, then remove it.

If the sign-up check webhook is on (`user.before_create`), change its
address to `https://billie.billiechatbot.workers.dev/api/webhooks/neon-auth`.

## 6. Move everything else that points at the Vercel address

The old address (`billie-teal.vercel.app`) is in places outside Billie.
Change each to `https://billie.billiechatbot.workers.dev`:

- **Show websites**: the widget's `<script src=…/widget.js>` (each bot's
  Look step shows the new embed code).
- **WhatsApp** (Meta → the app → WhatsApp → Configuration): callback URL
  `…/api/webhooks/whatsapp`.
- **Slack** (api.slack.com → the Billie app): Event Subscriptions and
  Interactivity request URLs (Settings → Connections → Slack shows them).
- **BluePrint**: the Billie address it calls (`docs/blueprint.md`).
- **QR codes** printed for the chat page: print new ones from the bot page.
- `docs/slack.md` and `docs/blueprint.md` already use the new address.

Keeping the Vercel deployment up for a while, redirecting to the new
address, saves anything missed. A custom domain on the Worker (Cloudflare
→ Workers → billie → Domains) means the address never has to change again;
if you add one, change `NEXT_PUBLIC_APP_URL` in `wrangler.jsonc` and the
Neon Auth domain to match.

## 7. Check it works

1. `https://billie.billiechatbot.workers.dev/api/health` says
   `{"ok":true,"database":"up"}`.
2. Sign in. Settings → Connections shows what's connected; File storage
   (Cloudflare R2) should say Connected.
3. Upload a file on a bot's Knowledge step (try one over 4 MB: it goes up
   in parts) and watch "Billie is learning" finish.
4. Cloudflare → Workers → billie → Logs: the cron runs every 15 minutes
   (`*/15 * * * *`) and `QUEUE billie-jobs` runs after work is queued.

## Deploying from GitHub Actions

`.github/workflows/deploy.yml` runs `pnpm run deploy` after CI passes on
`main`, or by hand (Actions → Deploy → Run workflow). In GitHub → Settings
→ Environments, make an environment called `production` with two secrets:

- `CLOUDFLARE_API_TOKEN`: Cloudflare → My Profile → API Tokens → Create
  Token → "Edit Cloudflare Workers" template, for this account only. Add
  Account → Queues → Edit and Account → Hyperdrive → Read if a deploy says
  it isn't allowed to change them.
- `DIRECT_DATABASE_URL`: Neon's direct connection string.

Add required reviewers to the environment if deploys should wait for a yes.

## Going back

- A bad deploy: `pnpm exec wrangler rollback` (Cloudflare keeps earlier
  versions). Migrations only add, so the older version still works with
  the database (DECISIONS.md, "Deploys overlap").
- Back to Vercel: the Vercel project still works with the same Neon
  database until it's deleted. Files uploaded on Cloudflare are only in R2.

## Trying the Worker on your computer

`pnpm preview` builds and runs the Worker locally in workerd, with local
stand-ins for R2 and the queue. It needs a local Postgres for Hyperdrive and
a `.dev.vars` file (git-ignored) with `CRON_SECRET=anything-local`:

```bash
CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE=postgres://postgres:postgres@localhost:5432/billie_dev pnpm preview
```

`BILLIE_ENV` is `production` there too, so the local sign-in stand-in is
refused: use a Neon Auth branch to sign in, or `pnpm dev` for everyday
work. To try the Cron Triggers, run `pnpm cf-build`, then
`pnpm exec wrangler dev --test-scheduled` (same environment variable) and
`curl "http://localhost:8787/__scheduled?cron=*/15+*+*+*+*"`.

## Limits worth knowing

- **Memory: 128 MB per Worker.** Requests are read into memory whole, which
  is why big uploads go in 8 MiB parts. Reading a very large PDF or
  spreadsheet (the limit is 50 MB) happens in a job and could run out of
  memory; the job then fails with its reason on the source. Split such a
  file if it happens.
- **CPU: up to 5 minutes per request, cron run or queue run**
  (`limits.cpu_ms`). Waiting for Claude or the database doesn't count.
- **Work after a response gets 30 seconds**, so jobs run in the queue
  handler (15 minutes) instead.
- **6 open connections at once per request**: the database pool is capped
  at 4 and the job runner takes 3 jobs at a time.
- **Startup**: the Worker is large (about 6.8 MB compressed of 10 MB
  allowed). Cloudflare refuses a deploy whose startup takes over a second;
  locally it measured about 0.6 s (`pnpm exec wrangler check startup`). CI fails if startup passes 800 ms.
- **Unfinished big uploads** (a browser closed part way) leave their parts
  in R2. Billie doesn't clear them up; R2 deletes incomplete multipart
  uploads after 7 days.
- **No automated test runs the real Worker.** CI builds it, dry-runs the
  upload and checks its startup time, but the tests run on Node. Check a new
  deploy by hand (step 7).
- `proxy.ts` (sign-in refresh, the chat frame's CSP) runs as Node.js
  middleware, which OpenNext supports on Cloudflare as experimental.
