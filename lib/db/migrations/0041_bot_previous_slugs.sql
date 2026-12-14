ALTER TABLE "bots" ADD COLUMN IF NOT EXISTS "previous_slugs" text[] DEFAULT ARRAY[]::text[] NOT NULL;
