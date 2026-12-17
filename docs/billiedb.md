# BillieDB integration

This branch is for preview validation. Production rollout is a separate operation.

The hosted app uses a dedicated PostgreSQL schema, Supabase Auth and a private Storage bucket. Configure SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY and BILLIEDB_CONNECTION together in a server-side secret store. The connection JSON contains host, fingerprint, privateKey (base64), user and password. Never commit credentials or use a setup account for the app.

Provision the private transport, restricted roles and schemas separately. The SQL files under scripts supplement the versioned Drizzle migrations. They require a database administrator and are not a standalone installer. The hosted build verifies the target identity and migration history. It does not import customer records.

Keep public registration disabled. Configure the approved login and password recovery redirects and verify email delivery before release. Use only disposable local databases for automated tests. Never set TEST_DATABASE_URL or E2E_DATABASE_URL to a hosted database.

Operational reports, workstation-only transfer tools, data exports and backups are intentionally excluded from this public branch.
