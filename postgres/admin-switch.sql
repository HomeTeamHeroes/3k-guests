-- Apply once to the shared Klubi database after binding the two campus logins.
-- No campus runtime gets access to the other campus's session or grant rows.
CREATE TABLE klubi.admin_switch (
  source_key text PRIMARY KEY REFERENCES klubi.sessions(key) ON DELETE CASCADE,
  proof text UNIQUE NOT NULL,
  deadline timestamptz NOT NULL
);
REVOKE ALL ON klubi.admin_switch FROM PUBLIC;

-- Only the dedicated login for a bound campus can use this function.
-- The original session survives an interrupted switch. The destination
-- rotates the key and consumes the source session in the same transaction.
CREATE FUNCTION klubi.switch_admin(op text, session_hash text, proof_hash text)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  here text;
  other text;
  origin text;
  old_key text;
  actor text;
  expiry bigint;
BEGIN
  SELECT b.campus, peer.campus INTO here, other FROM klubi.binding b
    JOIN klubi.binding peer ON peer.campus<>b.campus AND peer.environment=b.environment
    WHERE b.runtime_role=session_user AND b.enabled AND peer.enabled AND b.environment='staging';
  IF here IS NULL OR op IS NULL OR op NOT IN ('check','offer','accept')
    OR session_hash IS NULL OR session_hash !~ '^[a-f0-9]{64}$'
    OR (op<>'check' AND (proof_hash IS NULL OR proof_hash !~ '^[a-f0-9]{64}$'))
  THEN RETURN NULL; END IF;
  origin := CASE WHEN op='accept' THEN other ELSE here END;
  IF op='accept' THEN
    SELECT source_key INTO old_key FROM klubi.admin_switch
      WHERE proof=proof_hash AND deadline>clock_timestamp();
  ELSE
    old_key := session_hash;
  END IF;
  IF op<>'check' THEN
    PERFORM 1 FROM klubi.sessions WHERE key=old_key AND campus=origin FOR UPDATE;
    IF NOT FOUND THEN RETURN NULL; END IF;
  END IF;
  SELECT s.username,s.expires INTO actor,expiry FROM klubi.sessions s
    JOIN klubi.auth a ON a.username=s.username
    JOIN klubi.staff_grants g ON g.username=s.username AND g.campus=here
    JOIN klubi.staff_grants h ON h.username=s.username AND h.campus=other
    WHERE s.key=old_key AND s.campus=origin AND NOT a.disabled
      AND a.hash IS NOT NULL AND a.mfa_step IS NOT NULL
      AND g.staff_role='staging-admin' AND h.staff_role='staging-admin';
  IF actor IS NULL OR expiry<=extract(epoch FROM clock_timestamp())*1000 THEN RETURN NULL; END IF;
  IF op='check' THEN RETURN expiry; END IF;
  IF op='offer' THEN
    INSERT INTO klubi.admin_switch VALUES(old_key,proof_hash,clock_timestamp()+interval '60 seconds')
      ON CONFLICT(source_key) DO UPDATE SET proof=excluded.proof, deadline=excluded.deadline;
  ELSE
    DELETE FROM klubi.sessions s WHERE s.key=old_key AND s.campus=origin AND s.username=actor
      AND EXISTS(SELECT FROM klubi.admin_switch WHERE source_key=s.key AND proof=proof_hash
        AND deadline>clock_timestamp());
    IF NOT FOUND THEN RETURN NULL; END IF;
    INSERT INTO klubi.sessions(key,username,campus,expires) VALUES(session_hash,actor,here,expiry);
    INSERT INTO klubi.activity(actor,campus,action,subject) VALUES(actor,here,'admin-switch',origin);
  END IF;
  RETURN expiry;
END $$;
REVOKE ALL ON FUNCTION klubi.switch_admin(text,text,text) FROM PUBLIC;
DO $$
DECLARE binding record;
BEGIN
  FOR binding IN SELECT runtime_role FROM klubi.binding WHERE environment='staging' LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION klubi.switch_admin(text,text,text) TO %I',binding.runtime_role);
  END LOOP;
END $$;
