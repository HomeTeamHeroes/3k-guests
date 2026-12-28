ALTER TABLE guide.auth ADD COLUMN mfa_secret text, ADD COLUMN mfa_step bigint;
-- Existing sessions were created without the new second factor.
DELETE FROM guide.sessions;
UPDATE guide.identity SET schema_version=5 WHERE schema_version=4;
