-- Owner-only, one-time migration. Drop the function before enabling either guide.
CREATE FUNCTION klubi.import_roster(site text, source uuid, people jsonb, receipts jsonb)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,klubi AS $$
DECLARE item jsonb; target bigint;
BEGIN
  LOCK TABLE binding IN SHARE ROW EXCLUSIVE MODE;
  IF EXISTS(SELECT FROM binding WHERE enabled) OR NOT EXISTS(
    SELECT FROM binding WHERE campus=site AND source_id=source
  ) THEN RAISE EXCEPTION 'Invalid migration source or state'; END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(people) LOOP
    SELECT member INTO target FROM legacy WHERE campus=site AND old_id=(item->>'id')::bigint;
    IF target IS NULL THEN
      INSERT INTO klubi_members(name,email,tags,"accessHash",external_id,profile)
      VALUES(item->>'name', lower(trim(item->>'email')),item->'tags',item->>'accessHash',
             item->>'external_id',item->'profile') RETURNING id INTO target;
      INSERT INTO legacy VALUES(site,(item->>'id')::bigint,target);
    ELSIF NOT EXISTS (
      SELECT FROM klubi_members m WHERE m.id=target AND to_jsonb(m)-'id'=item-'id'
    ) THEN RAISE EXCEPTION 'Changed member in repeated migration'; END IF;
  END LOOP;
  FOR item IN SELECT value FROM jsonb_array_elements(receipts) LOOP
    SELECT member INTO STRICT target FROM legacy WHERE campus=site AND old_id=(item->>'member')::bigint;
    IF item->>'campus' IS DISTINCT FROM site OR item->>'stay' IS NOT NULL THEN
      RAISE EXCEPTION 'Invalid receipt source';
    END IF;
    INSERT INTO coupon_uses(campus,coupon,member,used_at,title,benefit)
      VALUES(site,(item->>'coupon')::bigint,target,(item->>'used_at')::bigint,item->'title',item->>'benefit')
      ON CONFLICT DO NOTHING;
    IF NOT EXISTS(SELECT FROM coupon_uses r WHERE r.campus=site AND r.member=target
                  AND to_jsonb(r)-'member'=item-'member') THEN RAISE EXCEPTION 'Receipt mismatch'; END IF;
  END LOOP;
  IF (SELECT count(*) FROM legacy WHERE campus=site)<>jsonb_array_length(people)
     OR (SELECT count(*) FROM coupon_uses WHERE campus=site)<>jsonb_array_length(receipts)
  THEN RAISE EXCEPTION 'Count mismatch'; END IF;
END $$;
REVOKE ALL ON FUNCTION klubi.import_roster(text,uuid,jsonb,jsonb) FROM PUBLIC;
