-- Additive extension to schema 8 for simulated mail only. Previous guides
-- can still read these rows. No production migration or new job permissions.
DO $preview$
BEGIN
  IF NOT EXISTS (SELECT FROM guide.identity WHERE environment IN ('test','staging') AND schema_version=8)
    THEN RAISE EXCEPTION 'Expected a preview database'; END IF;
  ALTER TABLE guide.klubi_members
    ADD COLUMN IF NOT EXISTS external_id text,
    ADD COLUMN IF NOT EXISTS profile jsonb NOT NULL DEFAULT '{}'::jsonb;
  CREATE UNIQUE INDEX IF NOT EXISTS klubi_external_id ON guide.klubi_members(external_id);
END $preview$;
