import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { postgresConfig, statements } from './store.js'
import { productionRole } from './productionStore.js'
import { checkProductionCampus, productionCampus } from './productionCampus.js'

// Use the same ordered table definitions as a fresh rehearsal, with no
// SQLite copy, guest fixtures, initial staff, sample guide or preview keys.
const definitions = ['schema', 'staff', 'guests', 'worker', 'security', 'coupon-uses', 'roles']

export function productionPlan({ id, project, branch, campus = productionCampus }) {
  const [app, worker, reader] = ['app', 'worker', 'backup'].map((role) => productionRole(id, role, campus))
  if (!/^[a-z0-9-]{5,80}$/.test(project ?? '') || !/^br-[a-z0-9-]{5,80}$/.test(branch ?? ''))
    throw Error('Pin the intended Neon project and branch')
  const schema = definitions
    .map((name) => readFileSync(new URL('./' + name + '.sql', import.meta.url), 'utf8'))
    .join('\n')
    .replaceAll("'pajulahti'", pg.escapeLiteral(checkProductionCampus(campus)))
  // One PostgreSQL statement, including role creation. Dynamic identifiers
  // above come only from the validated UUID and fixed service names.
  return `DO $install$
  BEGIN
    PERFORM pg_advisory_xact_lock(301, 31);
    IF current_setting('neon.project_id',true) IS DISTINCT FROM '${project}'
      OR current_setting('neon.branch_id',true) IS DISTINCT FROM '${branch}'
      OR NOT EXISTS (SELECT FROM pg_database WHERE datname=current_database()
        AND pg_get_userbyid(datdba)=current_user)
      OR EXISTS (SELECT FROM pg_namespace WHERE nspname='guide')
      OR EXISTS (SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname NOT IN ('information_schema','neon','neon_utils')
        AND c.relkind IN ('r','p','m','v','S','f'))
    THEN RAISE EXCEPTION 'Expected the pinned empty production database'; END IF;

    ${schema}
    -- Keep legacy names empty. Guest login and activity planning need
    -- permission to lock a stay, which requires one updatable column.
    ALTER TABLE guide.stays ADD CONSTRAINT empty_stay_name CHECK (name='');
    ALTER TABLE guide.klubi_members ADD CONSTRAINT empty_member_name CHECK (name='');
    ALTER TABLE guide.invitations ADD CONSTRAINT local_delivery_only CHECK (mode='local');
    ALTER TABLE guide.identity DROP CONSTRAINT identity_environment_check,
      ADD COLUMN neon_project text NOT NULL, ADD COLUMN neon_branch text NOT NULL,
      ADD CONSTRAINT production_only CHECK(environment='production' AND runtime_role='${app}');
    INSERT INTO guide.identity(id,environment,schema_version,runtime_role,neon_project,neon_branch)
      VALUES ('${id}','production',8,'${app}','${project}','${branch}');

    ${[app, worker, reader]
      .map((role) => 'CREATE ROLE ' + role + ' NOLOGIN NOINHERIT NOCREATEDB NOCREATEROLE;')
      .join('\n    ')}
    EXECUTE format('REVOKE ALL ON DATABASE %I FROM PUBLIC',current_database());
    EXECUTE format('GRANT CONNECT ON DATABASE %I TO ${app},${worker},${reader}',current_database());
    REVOKE CREATE ON SCHEMA public FROM PUBLIC;
    REVOKE ALL ON SCHEMA guide FROM PUBLIC;
    REVOKE ALL ON ALL TABLES IN SCHEMA guide FROM PUBLIC;
    REVOKE ALL ON ALL SEQUENCES IN SCHEMA guide FROM PUBLIC;
    GRANT USAGE ON SCHEMA guide TO ${app},${worker},${reader};
    GRANT SELECT ON ALL TABLES IN SCHEMA guide TO ${reader};
    GRANT SELECT ON ALL SEQUENCES IN SCHEMA guide TO ${reader};

    GRANT SELECT ON guide.identity TO ${worker};
    -- The worker cannot see bearer tokens or delete live sessions. Only this
    -- fixed, parameterless routine is allowed to perform expiration.
    CREATE FUNCTION guide.expire_sessions() RETURNS void
      LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
      AS $sweep$
        DECLARE cutoff bigint := floor(extract(epoch FROM statement_timestamp())*1000);
        BEGIN
          DELETE FROM guide.visit_sessions WHERE expires<=cutoff;
          DELETE FROM guide.klubi_sessions WHERE expires<=cutoff;
          DELETE FROM guide.sessions WHERE expires<=cutoff;
          DELETE FROM guide.login_limits WHERE expires<=cutoff;
          UPDATE guide.invitations SET token=NULL WHERE token IS NOT NULL AND expires<=cutoff;
        END
      $sweep$;
    REVOKE ALL ON FUNCTION guide.expire_sessions() FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION guide.expire_sessions() TO ${worker};
    GRANT SELECT(id,status,mode,due,stay,responded,campaign,claim_until,claim_id),
      UPDATE(claim_id,claim_until,status,token,expires,processed) ON guide.invitations TO ${worker};

    GRANT SELECT ON ALL TABLES IN SCHEMA guide TO ${app};
    GRANT UPDATE(draft,live,version) ON guide.docs TO ${app};
    GRANT INSERT(doc,created,content) ON guide.history TO ${app};
    GRANT INSERT(doc,version,created,"keyId",author,original,changes,"changeCount"),
      UPDATE(status,"closedAt","closedVersion") ON guide.draft_snapshots TO ${app};
    GRANT UPDATE(hash,salt,setup,setup_expires,mfa_step) ON guide.auth TO ${app};
    GRANT INSERT,DELETE ON guide.sessions,guide.visit_sessions,guide.klubi_sessions TO ${app};
    GRANT INSERT,UPDATE,DELETE ON guide.login_limits TO ${app};
    GRANT INSERT,UPDATE ON guide.programmes,guide.activity_plans,guide.stay_tags TO ${app};
    GRANT INSERT,UPDATE(name),DELETE ON guide.stays TO ${app};
    GRANT INSERT ON guide.campaigns,guide.coupon_uses TO ${app};
    GRANT INSERT,UPDATE(status,token,expires,processed,answers,responded,claim_id,claim_until)
      ON guide.invitations TO ${app};
    GRANT INSERT,UPDATE(tags,"accessHash"),DELETE ON guide.klubi_members TO ${app};
    GRANT INSERT,UPDATE(rule),DELETE ON guide.coupons TO ${app};
  END $install$;`
}

// The caller supplies the target project and branch from the independent
// recovery inventory. Never infer them from an unverified connection string.
export async function installProduction({ url, project, branch, campus = productionCampus, restore }) {
  const id = randomUUID()
  const client = new pg.Client(postgresConfig(url))
  await client.connect()
  try {
    await client.query('BEGIN')
    await client.query(productionPlan({ id, project, branch, campus }))
    const sql = statements(client)
    if (restore) {
      await restore(sql, id, 'production')
      const { ready } = await sql.get(`SELECT
        (SELECT count(*) FROM guide.docs d WHERE EXISTS (SELECT FROM guide.history WHERE doc=d.id))=2
        AND NOT EXISTS (SELECT FROM guide.auth WHERE NOT disabled)
        AND NOT EXISTS (SELECT FROM guide.sessions)
        AND NOT EXISTS (SELECT FROM guide.visit_sessions)
        AND NOT EXISTS (SELECT FROM guide.klubi_sessions)
        AND NOT EXISTS (SELECT FROM guide.content_keys WHERE revoked IS NULL)
        AND NOT EXISTS (SELECT FROM guide.invitations WHERE claim_id IS NOT NULL) AS ready`)
      if (!ready) throw Error('Unsafe or incomplete restore')
    }
    await client.query('COMMIT')
    return id
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    await client.end()
  }
}
