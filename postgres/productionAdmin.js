// Private DBA procedure only. Never include this module in an application or job build.
import { createHash, randomBytes } from 'node:crypto'
import { z } from 'zod'
import { productionRole } from './productionStore.js'
import { staffFactor } from './mfa.js'

const username = z.string().regex(/^[a-z0-9][a-z0-9._-]{1,63}$/)
const request = z.strictObject({
  ticket: z.uuid(),
  campus: z.enum(['pajulahti', 'kisakallio']),
  id: z.uuid(),
  project: z.string().regex(/^[a-z0-9-]{5,80}$/),
  branch: z.string().regex(/^br-[a-z0-9-]{5,80}$/),
  operation: z.union([
    z.strictObject({
      action: z.enum(['add', 'reset']),
      username,
      role: z.enum(['editor', 'publisher', 'marketing', 'reception', 'export-lead']),
    }),
    z.strictObject({ action: z.literal('disable'), username }),
    z.strictObject({
      action: z.literal('erase'),
      scope: z.enum(['stay', 'survey', 'member']),
      record: z.string().regex(/^[1-9][0-9]{0,15}$/),
      queuePaused: z.literal(true),
      holdsCleared: z.literal(true),
    }),
  ]),
})

// All dynamic identifiers are fixed vocabulary or derived from a validated UUID.
// Data and enrolment material only travel as bound parameters.
function job(input) {
  const spec = request.parse(input)
  const name = 'guide_case_' + spec.ticket.replaceAll('-', '')
  const app = productionRole(spec.id, 'app', spec.campus)
  return { spec, name, app }
}

const binding = `EXISTS (
  SELECT FROM guide.identity i
  WHERE i.environment='production' AND i.schema_version=8
    AND i.id::text=pin->>'id' AND i.runtime_role=pin->>'app'
    AND i.neon_project=pin->>'project' AND i.neon_branch=pin->>'branch'
    AND i.neon_project=current_setting('neon.project_id',true)
    AND i.neon_branch=current_setting('neon.branch_id',true)
    AND (SELECT count(*) FROM guide.docs WHERE id IN ('shared',pin->>'campus'))=2
)`

// The caller supplies an already authenticated, dedicated owner connection.
// No URL lookup, automatic login activation, CLI arguments or production default.
async function ownerTransaction(owner, input, work, readOnly = false) {
  const task = job(input)
  const pin = { ...task.spec, app: task.app }
  await owner.query(readOnly ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : 'BEGIN')
  try {
    await owner.query("SET LOCAL search_path = pg_catalog, pg_temp; SET LOCAL lock_timeout='3s'")
    const ok = await owner.query(
      `SELECT 1 FROM pg_database, (SELECT $1::jsonb AS pin) p
       WHERE datname=current_database() AND pg_get_userbyid(datdba)=session_user
         AND current_user=session_user AND ${binding}`,
      [pin],
    )
    if (ok.rowCount !== 1) throw Error('Wrong production owner or target')
    const result = await work(task, pin)
    await owner.query('COMMIT')
    return result
  } catch (error) {
    await owner.query('ROLLBACK')
    throw error
  }
}

// Track row versions, including every dependent row erased by a cascade.
// Only counts and a digest leave the review. No emails, tokens or answers.
function selection({ action, scope }) {
  const person = "pin->'operation'->>'username'"
  const id = "(pin->'operation'->>'record')::bigint"
  const rows =
    action !== 'erase'
      ? { auth: 'username=' + person, sessions: 'username=' + person }
      : scope === 'stay'
        ? {
            stays: 'id=' + id,
            invitations: 'stay=' + id,
            visit_sessions: 'stay=' + id,
            activity_plans: 'stay=' + id,
            stay_tags: 'stay=' + id,
            coupon_uses: 'stay=' + id,
          }
        : scope === 'member'
          ? { klubi_members: 'id=' + id, klubi_sessions: 'member=' + id, coupon_uses: 'member=' + id }
          : { invitations: 'id=' + id }
  const tables = Object.keys(rows)
  const pending = rows.invitations
    ? `EXISTS(SELECT FROM guide.invitations WHERE ${rows.invitations}
        AND (status='sending' OR claim_id IS NOT NULL))`
    : 'false'
  const state = tables
    .map(
      (table) =>
        `'${table}',(SELECT coalesce(jsonb_agg(ARRAY[ctid::text,xmin::text] ORDER BY ctid),'[]'::jsonb)
                 FROM guide.${table} WHERE ${rows[table]})`,
    )
    .join(',')
  return {
    lock: 'LOCK TABLE ' + tables.map((t) => 'guide.' + t).join(',') + ' IN SHARE ROW EXCLUSIVE MODE NOWAIT',
    query: `SELECT jsonb_build_object(
      'fingerprint',encode(sha256(convert_to(jsonb_build_array(pin, versions)::text,'UTF8')),'hex'),
      'counts',(SELECT jsonb_object_agg(key,jsonb_array_length(value)) FROM jsonb_each(versions))
    ) FROM (SELECT jsonb_build_object(${state}) AS versions) v
    WHERE jsonb_array_length(versions->'${tables[0]}')=${action === 'add' ? 0 : 1}
      AND NOT ${pending}`,
  }
}

async function inspect(owner, pin) {
  const { query } = selection(pin.operation)
  const { rows } = await owner.query(`SELECT (${query}) AS review FROM (SELECT $1::jsonb AS pin) p`, [pin])
  if (!rows[0].review) throw Error('Missing, conflicting or claimed record')
  return rows[0].review
}

export function reviewAdmin(owner, input) {
  return ownerTransaction(owner, input, (_, pin) => inspect(owner, pin), true)
}

function change({ action, scope }) {
  if (action === 'erase') {
    const table = { stay: 'stays', survey: 'invitations', member: 'klubi_members' }[scope]
    const id = "(pin->'operation'->>'record')::bigint"
    return `
      ${scope === 'stay' ? 'DELETE FROM guide.invitations WHERE stay=' + id + ';' : ''}
      DELETE FROM guide.${table} WHERE id=${id};`
  }
  const user = "pin->'operation'->>'username'"
  const role = "pin->'operation'->>'role'"
  if (action === 'add')
    return `
    INSERT INTO guide.auth(campus,username,staff_role,setup,setup_expires,mfa_secret)
    VALUES(pin->>'campus',${user},${role},task.setup,task.setup_expires,task.factor);`
  return `
    DELETE FROM guide.sessions WHERE username=${user};
    UPDATE guide.auth SET disabled=${action === 'disable'},hash=NULL,salt=NULL,mfa_step=NULL,
      ${action === 'reset' ? 'staff_role=' + role + ',' : ''}
      setup=task.setup,setup_expires=task.setup_expires,mfa_secret=task.factor
    WHERE username=${user};`
}

// No operator-provided arguments, SQL, target selection or underlying table grants.
function routine({ name, spec }) {
  const { query, lock } = selection(spec.operation)
  return `CREATE FUNCTION ${name}.apply_case() RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $case$
    DECLARE task ${name}.approval%ROWTYPE; pin jsonb; actual jsonb;
    BEGIN
      IF session_user <> '${name}' OR NOT EXISTS (
        SELECT FROM pg_roles r WHERE rolname=session_user AND rolcanlogin AND NOT
          (rolsuper OR rolcreatedb OR rolcreaterole OR rolinherit OR rolreplication OR rolbypassrls)
          AND rolvaliduntil > clock_timestamp()
          AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member=r.oid)
      ) OR current_setting('transaction_isolation') <> 'read committed'
      THEN RAISE EXCEPTION 'Invalid operator'; END IF;
      SELECT * INTO STRICT task FROM ${name}.approval FOR UPDATE NOWAIT;
      pin := task.request;
      IF task.sealed OR task.applied IS NOT NULL OR clock_timestamp() >= task.deadline OR NOT ${binding}
        THEN RAISE EXCEPTION 'Expired, consumed or mismatched approval'; END IF;
      IF NOT pg_try_advisory_xact_lock(301,1) THEN RAISE EXCEPTION 'Busy'; END IF;
      ${lock};
      actual := (${query});
      IF actual IS DISTINCT FROM task.review OR clock_timestamp() >= task.deadline
        THEN RAISE EXCEPTION 'Review changed'; END IF;
      ${change(spec.operation)}
      IF NOT FOUND THEN RAISE EXCEPTION 'No target'; END IF;
      UPDATE ${name}.approval SET applied=clock_timestamp(),setup=NULL,factor=NULL;
    END $case$;
    REVOKE ALL ON FUNCTION ${name}.apply_case() FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION ${name}.apply_case() TO ${name};`
}

// Call only after the owner has independently approved this exact review.
// The temporary role starts NOLOGIN. DBA login release is a separate decision.
export function issueAdmin(owner, input, fingerprint, mfaKey) {
  return ownerTransaction(owner, input, async (task, pin) => {
    const { name, spec } = task
    const review = await inspect(owner, pin)
    if (fingerprint !== review.fingerprint) throw Error('Review changed')
    let enrollment, setup, factor
    if (['add', 'reset'].includes(spec.operation.action)) {
      const mfa = staffFactor({ GUIDE_PG_ID: spec.id, GUIDE_STAFF_MFA_KEY: mfaKey })
      const { uri, encrypted } = mfa.enroll(spec.operation.username)
      const code = randomBytes(32).toString('hex')
      setup = createHash('sha256').update(code).digest('hex')
      factor = encrypted
      enrollment = { code, uri }
    } else if (mfaKey !== undefined) throw Error('Unnecessary MFA key')
    await owner.query(`CREATE ROLE ${name} NOLOGIN NOINHERIT CONNECTION LIMIT 1;
      CREATE SCHEMA ${name};
      REVOKE ALL ON SCHEMA ${name} FROM PUBLIC;
      GRANT USAGE ON SCHEMA ${name} TO ${name};
      DO $grant$ BEGIN
        EXECUTE format('GRANT CONNECT ON DATABASE %I TO ${name}',current_database());
      END $grant$;
      CREATE TABLE ${name}.approval(
        request jsonb NOT NULL, review jsonb NOT NULL, deadline timestamptz NOT NULL,
        applied timestamptz, sealed boolean NOT NULL DEFAULT false, setup text, setup_expires bigint, factor text
      );
      REVOKE ALL ON TABLE ${name}.approval FROM PUBLIC, ${name};
      ${routine(task)}`)
    const {
      rows: [receipt],
    } = await owner.query(
      `INSERT INTO ${name}.approval(request,review,deadline,setup,setup_expires,factor)
       VALUES($1,$2,clock_timestamp()+interval '15 minutes',$3,
         CASE WHEN $3::text IS NOT NULL THEN floor(extract(epoch FROM clock_timestamp())*1000)::bigint+3600000 END,$4)
       RETURNING deadline, setup_expires AS expires`,
      [pin, review, setup, factor],
    )
    await owner.query(`DO $expiry$ BEGIN
      EXECUTE format('ALTER ROLE ${name} VALID UNTIL %L', (SELECT deadline FROM ${name}.approval));
    END $expiry$`)
    // Keep credentials out of ordinary JSON, object spreads and console inspection.
    const issued = { login: name, deadline: receipt.deadline }
    if (enrollment)
      Object.defineProperty(issued, 'enrollment', {
        value: { ...enrollment, expires: new Date(receipt.expires).toISOString() },
      })
    return issued
  })
}

// Seal separately so a cleanup failure cannot roll back revocation.
// The owner retrieves a minimal receipt, even if the operator lost the response.
export function sealAdmin(owner, input) {
  return ownerTransaction(owner, input, async ({ name }, pin) => {
    const { rows } = await owner.query(
      `SELECT deadline,applied,review->'counts' AS counts FROM ${name}.approval
       WHERE request=$1::jsonb FOR UPDATE`,
      [pin],
    )
    if (rows.length !== 1) throw Error('Wrong case')
    await owner.query(`ALTER ROLE ${name} NOLOGIN PASSWORD NULL;
      REVOKE EXECUTE ON FUNCTION ${name}.apply_case() FROM ${name};
      REVOKE USAGE ON SCHEMA ${name} FROM ${name};
      UPDATE ${name}.approval SET sealed=true,setup=NULL,factor=NULL`)
    return { ticket: pin.ticket, campus: pin.campus, action: pin.operation.action, ...rows[0] }
  })
}

export function retireAdmin(owner, input) {
  return ownerTransaction(owner, input, async ({ name }, pin) => {
    const { rowCount } = await owner.query(
      `SELECT 1 FROM ${name}.approval a, pg_roles r
       WHERE request=$1::jsonb AND a.sealed AND r.rolname=$2 AND NOT r.rolcanlogin
         AND NOT has_schema_privilege(r.oid,'${name}','USAGE')
         AND NOT EXISTS (SELECT FROM pg_stat_activity WHERE usesysid=r.oid)`,
      [pin, name],
    )
    if (rowCount !== 1) throw Error('Seal the case and disconnect first')
    await owner.query(`DROP FUNCTION ${name}.apply_case();
      DROP TABLE ${name}.approval;
      DROP SCHEMA ${name};
      DO $grant$ BEGIN
        EXECUTE format('REVOKE CONNECT ON DATABASE %I FROM ${name}',current_database());
      END $grant$;
      DROP ROLE ${name}`)
  })
}
