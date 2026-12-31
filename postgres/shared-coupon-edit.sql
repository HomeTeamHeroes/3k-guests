-- Operator-only extension of the shared staff grants. Installation grants no access.
ALTER TABLE klubi.staff_grants ADD COLUMN coupon_editor boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX one_coupon_admin_per_campus ON klubi.staff_grants(campus) WHERE coupon_editor;
CREATE FUNCTION klubi.clear_coupon_edit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  IF NEW.staff_role <> 'staging-admin' OR (TG_OP='UPDATE' AND
      (OLD.username,OLD.campus,OLD.staff_role) IS DISTINCT FROM
      (NEW.username,NEW.campus,NEW.staff_role)) THEN
    NEW.coupon_editor := false;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER clear_coupon_edit BEFORE INSERT OR UPDATE ON klubi.staff_grants
  FOR EACH ROW EXECUTE FUNCTION klubi.clear_coupon_edit();
