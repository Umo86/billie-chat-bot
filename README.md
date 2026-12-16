# Billie

Chatbots, live handover and an email assistant for Media10 shows.

- **Two kinds of chatbot**, chosen first when a bot is made (and changeable
  on its Look step): an **exhibitor chatbot**, for BluePrint, the exhibitor
  manual, and a **visitor chatbot**, for the event website. Each answers only
  from its own knowledge (exhibitor manual, price lists, FAQs, web pages,
  typed answers), with sources under every answer. Bots never share
  knowledge: each bot's is managed in its Knowledge step, or on the
  Knowledge page.
- **A chat widget** for the show websites (one line of code), a chat page
  with a QR code, and **WhatsApp**.
- **Live handover** to the team, by the bot's working hours: during them,
  live (in Slack, or the Inbox); outside them, or when nobody answers in
  5 minutes, the person's details for a ticket (exhibitor bots: name,
  email and stand; visitor bots: name, email and phone). Replies go back by
  chat, WhatsApp or email.
- **Slack for the team** (docs/slack.md): a chat that needs a person is
  posted in the event's Slack channel with the chat so far, and the team
  answers in its thread, two ways. Tickets, email replies to check ("I've
  prepared these replies, please review and send"), the weekly and
  show-day posts and requests go there too, and messages to one person are
  Slack direct messages. Once Slack is connected, Billie stops using Teams.
- **Each bot has its own** look, personality, knowledge and rules. The
  chat window is branded per show: header and button colours, the show's
  logo, a picture, and the website's chat button: a round button (with
  optional words) or a bar along the bottom saying what to ask about. The personality
  starts from a ready-made chat style (Friendly, Professional, Calm expert,
  Short and sweet, Upbeat, Christmas as Santa) and can be changed: tone,
  answer length, a description in your own words, emoji, using people's
  names, words it never uses, and the email sign-off.
- **Event mailboxes**: each bot can have its event's Microsoft 365 mailbox.
  New emails get a reply from that bot's knowledge, saved in the mailbox's
  Drafts in the same thread, and a post in the event's Teams channel that
  @mentions whoever manages the mailbox. A person checks and sends every
  reply. Emails can also be pasted in.
- **Teams messages to people** (until Slack is connected): the mailbox
  manager when a reply is waiting in Drafts, and whoever is available when
  a visitor wants a person, get a Teams chat with an "Open in Billie"
  button (one company-wide workflow, set up in Settings → Connections).
- **Who handles what**: on a bot's People step, topics with their words
  and a person ("Electrics: electric, power, socket → Sam"). A chat passed
  to the team, or an email that needs a person, about that topic goes to
  them first (the Teams message, the chat if nobody has it, the nudges),
  then whoever is available.
- **Requests from chat**: a bot can take requests such as extra build-up
  hours as a short form in the chat. Each gets a reference (R-1001) and an
  owner, shows on the Requests page with a Teams message to whoever handles
  it, and the person follows it on a page of its own (and by email once
  email is set up).
- **Starter questions and nudges for some pages**: on the Look step, "the
  page address contains /travel" shows "Where can I park?" on the travel
  pages, instead of the bot's usual starters (up to 10 rules, 3 questions
  each). A page can also have a nudge ("Thinking of exhibiting? I can help."):
  after 8 seconds on that page the chat bar or button shows it once a visit,
  never while the chat is open.
- **Only the show, and a way out for trouble**: each bot helps only with
  its show and declines anything else politely. A message that tries to
  trick it, asks for other people's details, pretends to be staff, or is
  abusive or fraud gets a fixed reply pointing to the event team's email
  (set when the bot is made, and needed before it goes live); after two,
  the chat stops answering. Nothing Claude wrote for those is shown.
- **Links Billie can share** (Rules step): the team's own addresses, each
  with when to offer it, shown as buttons under an answer. Ready-made ones
  for visitors (Register to visit, the agenda, exhibiting) and exhibitors
  (badges in Visit Connect, their website listing in ASP.events, ordering
  stand services, the manual). Claude picks the link; it never writes an
  address, so none can be made up.
- **Sales leads to Twenty CRM** (`docs/twenty.md`): a visitor bot's
  _Interested in exhibiting_ form (or any form marked as a sales lead)
  sends the person to Twenty as a person at their company, with an
  opportunity for the show and a note of what they said. Found again by
  email, never made twice; tried again when Twenty is busy; the request's
  page shows how it went.
- **Knowledge gaps**: questions the bots couldn't answer, fixed in one click
  (the answer goes into the knowledge of the bot that was asked).
- **Answers people found unhelpful**: a thumbs down puts the question and
  Billie's answer on the Knowledge page (To improve), counted across chats.
  Fix it there and the better answer is saved as a typed answer in that
  bot's knowledge, or dismiss it.
- **Whole websites**: add a show's website once (Add knowledge → Whole
  website) and Billie reads every page in its sitemap (or linked from its
  home page), leaving out what the team says (/news, /press) and anything
  robots.txt keeps out, up to 500 pages. Every week it looks again: new
  pages are added, gone ones taken out, changed ones read again.
- **Knowledge you can change in place**: edit pasted text and typed answers,
  and find and replace across a bot's knowledge (a new email address, say),
  with every change shown before it's made.
- **Knowledge check**: one button and Claude reads all of a bot's knowledge,
  listing contradictions, dates that have passed and contact details that
  don't match, with Edit next to each pasted text or typed answer involved.
- **Learning from past emails**: on a bot's Email step, "Find the common
  questions" reads the replies the team sent from the event mailbox over
  the past 3, 6 or 12 months (up to 300) with the emails they answered,
  and offers the questions asked most, with the team's answers, on the
  Knowledge page (To improve) to check and save as typed answers. Read
  only, and the emails aren't kept. Needs Microsoft 365.
- **Learning from what the team sends**: when a draft in Outlook is sent,
  Billie counts it as sent unchanged or changed (Reports shows the share
  sent unchanged), and a fact the team corrected is offered on the
  Knowledge page as a typed answer to save.
- **A Monday post in each event's Teams channel**: last week's chats, the
  share Billie answered alone, emails drafted, the most asked questions,
  new questions it couldn't answer (each a link to answer it) and an
  estimate of the hours saved.
- **End-of-show report**: one page per bot for its show days (or any
  days): chats and emails, the share Billie answered alone, hours saved,
  what Claude cost a chat (admins), chats each day, the most asked
  questions, why chats went to the team, requests, and what to fix before
  the next show. Download it as a PDF to send round (bot page → Show
  report, or Reports).
- **A morning post during show week**: give a bot its show days (Look
  step, first day of build-up to last day of breakdown) and each of those
  mornings, and the day after the last, the event's Teams channel gets a
  7:30am post: yesterday's chats, how many went to the team and why,
  what's waiting right now (chats, emails, requests), and the questions
  Billie couldn't answer or got a thumbs down, each a link to fix it.
- **Nudges**: a chat passed to the team, or an email that needs a person,
  with no reply after 4 of the bot's working hours gets a Teams message to
  whoever handles it; after 8, admins get one too (Settings → General).
- **Suggested replies in the Inbox**: when a chat is handed to the team,
  Billie drafts a reply from the bot's knowledge (or a holding reply when
  it isn't covered) for the person to use, edit and send.
- **Copy a bot for the next show**: the look, personality, rules, requests,
  test questions, people and all the knowledge come across to a draft, with
  every date in it listed to check.
- **Manual tasks in the chat** (exhibitor chatbots): the electrics order
  for space only stands, the nameboard for shell scheme ones, and any other
  task the team sets up (Rules step), aimed at stands by a column of the
  exhibitor list. A signed-in exhibitor gets a button for each one still to
  do; orders show quantities and a total at the team's prices. BluePrint
  collects them and says how they're going (`docs/blueprint.md`).
- **Answers about their own stand**: an exhibitor bot can have the
  exhibitor list (a spreadsheet uploaded on its Exhibitors step). Exhibitors
  tap "Your stand" in the chat, get a six-digit code at the email they
  booked with, and Billie then answers from their own row: their stand,
  orders, stand plan and build-up times, never columns the team unticks
  (notes, credit status). A sign-in lasts a show day. The Inbox shows who
  is signed in. Needs email sending (Resend), or BluePrint.
- **Only signed-in exhibitors** (Exhibitors step, optional): an exhibitor
  bot can be closed to anyone not signed in. They're shown how to sign in
  (Your stand, or the exhibitor manual) instead of the message box,
  WhatsApp gets the same, and Claude isn't asked. The team can still try
  the bot.
- **BluePrint, the exhibitor manual**: an admin connects it on an exhibitor
  bot's Exhibitors step (a key, shown once). Exhibitors signed in to the
  manual are signed in to the chat too, with no code, and BluePrint keeps
  the exhibitor list up to date. The guide for BluePrint's side is
  `docs/blueprint.md`.
- **Deadline chasers**: on the Exhibitors step, each deadline (stand
  plan, nameboard, electrics, badges) is tied to a column of the exhibitor
  list that shows who has done it, and can have one of the bot's links for
  where it's done (Visit Connect for badges). A week before (or when
  asked), Billie writes one reminder from the bot's knowledge for everyone
  who hasn't, and tells whoever set it up. A person checks the email and
  who it goes to, then sends them all at once (replies go to the event
  mailbox). Needs email sending (Resend).
- **How often Billie reminds** (Exhibitors step): one round per deadline,
  or again every week or every 3 days until it's done or due; repeats
  checked first or sent automatically in the wording a person approved (no
  Claude call); never more than one reminder email to an exhibitor in 1, 2,
  3 or 7 days, across deadlines; weekdays only.
- **"Before the show" in the chat**: a signed-in exhibitor sees every
  deadline ticked off from their row, with the tasks as buttons and the
  team's links, each time they open the chat, until everything's done.
  Billie gets the same list, so "what do we still need to do?" is answered
  truly.
- **People on each bot**: admins choose who works on each bot. Editors run
  their bots; agents answer their bots' Inbox, requests and emails. Each
  person sees only their bots, with a filter for one bot's Inbox.
- **AI usage and models** (Settings → AI, admins): Claude's tokens and
  cost (Claude credits are US dollars) for today, the last 7 days, this
  month or last month, by model, by what it was for and by day. Costs are
  worked out for each request from Anthropic's list prices. Admins choose
  the model for Fast and Thorough work (Claude Haiku 5.5, Sonnet 5.5 or
  Opus 5.5).
- **Saving tokens** (Settings → AI, both on by default): Thorough bots try
  the Fast model first and ask the Thorough one only when it isn't sure,
  and a first question asked again the same day, with the knowledge
  unchanged, gets the same answer again without asking Claude.
- **A monthly budget for Claude** (Settings → AI): admins get a Teams
  message at 80% and at 100%. Optionally Billie stops using Claude at the
  budget: chats go to the team and email drafts wait until the month ends
  or the budget is raised.
- **Roles** (admin, editor, agent), an audit log, UK GDPR retention.

## How it's built

| Part            | Choice                                                                            |
| --------------- | --------------------------------------------------------------------------------- |
| App             | Next.js 16 (App Router, server actions), React 19, TypeScript, Tailwind 4         |
| Database        | Supabase Postgres + pgvector, Drizzle ORM, `pg` pool (Neon's guidance for Vercel) |
| Sign-in         | Neon Auth (managed Better Auth); roles and suspensions in Billie                  |
| AI              | Claude (Anthropic API), structured outputs, prompt caching, fallback model        |
| Search          | Hybrid: Postgres full-text + Voyage embeddings (HNSW), fused with RRF             |
| Background work | A job queue in Postgres, run straight after each request and by Vercel Cron       |
| Files           | Vercel Blob (private)                                                             |
| Channels        | WhatsApp Cloud API, Microsoft Graph (Outlook), Slack, Teams Workflows, Resend     |
| Hosting         | Vercel, London region (`lhr1`)                                                    |

## Run it on your computer

Needs Node 24 (Vercel runs 24.x, pinned in `package.json`; 22 also works on
your computer), pnpm 10 and Postgres 16+ with the `vector` extension.

```bash
pnpm install
cp .env.example .env      # then fill in DATABASE_URL and friends
pnpm db:migrate
pnpm dev                  # http://localhost:3000
```

Without API keys, set `AI_PROVIDER=fake`, `EMBEDDINGS_PROVIDER=fake` and
`BILLIE_LOCAL_AUTH=1` to use the built-in stand-ins (they're refused on
Vercel). For real sign-in locally, point `NEON_AUTH_BASE_URL` at a Neon
branch's Auth URL.

## Tests

```bash
pnpm lint && pnpm typecheck
pnpm test                 # unit + database tests (needs TEST_DATABASE_URL; it's wiped)
pnpm build && pnpm test:e2e   # browser tests against the production build (E2E_DATABASE_URL; wiped)
```

GitHub Actions runs all of these on every push (`.github/workflows/ci.yml`).

## Deploy (Vercel, self-hosted Supabase and Neon Auth)

1. Import the GitHub repo into Vercel. Region and cron jobs come from `vercel.json`.
2. Production uses the sensitive Vercel variable `BILLIE_ISOLATED_DB`. It contains
   JSON fields `host`, `fingerprint` (SSH host key SHA-256 in base64 without padding),
   `privateKey` (base64 encoded OpenSSH key), `user` (session pooler username)
   and `password`. Keep it out of previews, test environments and source control.
   The restricted SSH account connects only to the loopback session pooler.
   The runtime role uses the private `billie` schema in the dedicated `billie` database. Apply new migrations
   separately as the schema owner before deployment. Review explicit public
   schema references, grant the runtime role only necessary privileges, and
   record the original file hashes and timestamps in
   `billie_drizzle.__drizzle_migrations`. Production builds check this history
   and fail if the connection or version is missing. Previews and development
   use their own PostgreSQL URLs. Keep the Neon project active for staff login.
   After production writes, reconcile those writes before reverting to a Neon
   database deployment. Prefer a previous Supabase-backed build for rollback.
3. Add environment variables (Settings → Environment Variables):
   - `NEON_AUTH_BASE_URL`: Neon Console → Auth → Configuration.
   - `NEON_AUTH_COOKIE_SECRET`: 32+ random characters; signs session cookies.
   - `CRON_SECRET`: another long random value (`openssl rand -base64 32`).
   - `FIRST_ADMIN_EMAIL`: who may create the first admin account.
   - Set `OPENAI_API_KEY` for OpenAI or `ANTHROPIC_API_KEY` for Claude. Keep keys server-side. During migration only, `AI_PROVIDER=openai` accepts an OpenAI key saved under the legacy Anthropic variable. Use `OPENAI_API_KEY` for new keys. Optional `VOYAGE_API_KEY` enables vector search.
   - Add **Vercel Blob** storage to the project for file uploads.
   - Optional: Resend, Microsoft 365 (event mailboxes), WhatsApp and Teams;
     see `.env.example`. Settings → Connections has the IT steps for
     Microsoft 365: one app registration, limited to the event mailboxes
     with RBAC for Applications.
4. In Neon Auth, add the site's address as a trusted domain (Auth →
   Configuration → Domains). Optionally add the sign-up check webhook
   (`/api/webhooks/neon-auth`, event `user.before_create`) so only invited
   people can create a sign-in at all.
5. Scheduled work runs on Vercel Cron (`vercel.json`, Vercel Pro): every
   15 minutes it checks the event mailboxes and retries failed jobs (not
   every minute, so the Neon database can sleep when nobody is using Billie); once a day
   it runs retention, re-reads web pages and sends Monday's summary. Most
   work doesn't wait for either: it starts straight after the request that
   asked for it.
6. Open the site and create the first admin. The set-up page asks for a
   set-up code: the `CRON_SECRET` value, so only whoever deployed Billie can
   claim the first account. Then invite the team from Settings.

Settings → Connections shows what's connected, every event mailbox and its
status, and the webhook addresses to paste into Meta (WhatsApp) and Neon.
Each bot's mailbox, manager and Teams channel are set on its Email step
(admins only).

## Folders

```
app/            pages, server actions, API routes (public chat, webhooks, cron)
components/     UI (ui/ is the shared kit)
lib/            everything else: ai, auth, bots, chat, conversations, db,
                emails, jobs, knowledge, reports, team…
tests/          unit/ (Vitest), e2e/ (Playwright), fixtures/
docs/           guides for other systems (blueprint.md: the exhibitor manual; slack.md)
prototype/      the original clickable prototype (not part of the app)
```

`DECISIONS.md` explains the main choices; `CLAUDE.md` has the conventions
for anyone (or any AI assistant) changing the code.
