-- Start with no staff credentials. Never carry the shared SQLite password or sessions over.
CREATE TABLE guide.auth (
  username text PRIMARY KEY,
  campus text NOT NULL CHECK (campus='pajulahti'),
  publish boolean NOT NULL,
  surveys boolean NOT NULL,
  setup text,
  setup_expires bigint,
  hash text,
  salt text,
  disabled boolean NOT NULL DEFAULT false,
  CHECK (
    (disabled AND setup IS NULL AND setup_expires IS NULL AND hash IS NULL AND salt IS NULL)
    OR (NOT disabled AND setup IS NOT NULL AND setup_expires IS NOT NULL AND hash IS NULL AND salt IS NULL)
    OR (NOT disabled AND setup IS NULL AND setup_expires IS NULL AND hash IS NOT NULL AND salt IS NOT NULL)
  )
);
CREATE TABLE guide.sessions (
  key text PRIMARY KEY,
  username text NOT NULL REFERENCES guide.auth(username) ON DELETE CASCADE,
  expires bigint NOT NULL
);
CREATE INDEX sessions_username ON guide.sessions(username);
CREATE INDEX sessions_expires ON guide.sessions(expires);
CREATE TABLE guide.login_limits (
  bucket text PRIMARY KEY,
  attempts integer NOT NULL,
  expires bigint NOT NULL
);
CREATE INDEX login_limits_expires ON guide.login_limits(expires);
UPDATE guide.identity SET schema_version=2 WHERE schema_version=1;
