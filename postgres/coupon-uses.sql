-- Historical receipts survive changes to the offer. Deleting the owner erases their receipts.
CREATE TABLE guide.coupon_uses (
  campus text NOT NULL CHECK(campus='pajulahti'), coupon bigint NOT NULL,
  member bigint REFERENCES guide.klubi_members(id) ON DELETE CASCADE,
  stay bigint REFERENCES guide.stays(id) ON DELETE CASCADE,
  used_at bigint NOT NULL, title json NOT NULL, benefit text NOT NULL,
  CHECK ((member IS NULL) <> (stay IS NULL)),
  UNIQUE(member,coupon), UNIQUE(stay,coupon)
);
UPDATE guide.identity SET schema_version=6 WHERE schema_version=5;
