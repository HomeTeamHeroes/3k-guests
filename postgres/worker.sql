ALTER TABLE guide.invitations
  ADD COLUMN delivery_key uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  ADD COLUMN claim_id uuid,
  ADD COLUMN claim_until bigint,
  ADD CONSTRAINT complete_claim CHECK ((claim_id IS NULL) = (claim_until IS NULL));
CREATE INDEX pending_outbox ON guide.invitations(due,id)
  WHERE status='scheduled' AND mode='local';
UPDATE guide.identity SET schema_version=4 WHERE schema_version=3;
