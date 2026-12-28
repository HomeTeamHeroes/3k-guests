-- Version 6 is reserved for the separate coupon receipt rehearsal.
-- Keep existing guide access. A legacy survey grant never implies a new guest role.
ALTER TABLE guide.auth ADD COLUMN staff_role text
  CHECK (staff_role IN ('editor','publisher','marketing','reception','export-lead'));
UPDATE guide.auth SET staff_role = CASE WHEN publish THEN 'publisher' ELSE 'editor' END;
ALTER TABLE guide.auth ALTER COLUMN staff_role SET NOT NULL, DROP COLUMN publish, DROP COLUMN surveys;
DELETE FROM guide.sessions;
UPDATE guide.identity SET schema_version=8 WHERE schema_version=6;
