import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { resolve } from 'node:path'
import pg from 'pg'
import { postgresConfig, statements, previewCampus } from './store.js'
import { seed } from '../seed.js'
import { validate, published } from '../model.js'

const tables = [
  ['docs', 'id,draft,live,version', 'id'],
  ['history', 'rev,doc,created,content', 'doc', 'rev'],
  [
    'content_keys',
    'id,label,"tokenHash",scope,"draftRead","draftWrite",created,expires,revoked',
    'scope',
    'id',
  ],
  [
    'draft_snapshots',
    'id,doc,version,created,"keyId",author,original,changes,"changeCount",status,"closedAt","closedVersion"',
    'doc',
    'id',
  ],
]

// Explicit opt-in for a fictional, single-campus rehearsal. Never copy active login sessions.
const guests = [
  ['programmes', 'campus,code,title,body,url,visible,planner', 'campus'],
  ['stays', 'id,campus,name,email,"checkIn","checkOut",code,access', 'campus', 'id'],
  ['activity_plans', 'stay,entries', '(SELECT campus FROM stays WHERE id=stay)'],
  ['stay_tags', 'stay,tags', '(SELECT campus FROM stays WHERE id=stay)'],
  ['campaigns', 'id,campus,settings,created', 'campus', 'id'],
  [
    'invitations',
    'id,campaign,stay,code,"checkOut",mode,due,status,title,token,expires,processed,answers,responded',
    '(SELECT campus FROM campaigns WHERE id=campaign)',
    'id',
  ],
  ['klubi_members', 'id,name,email,tags,"accessHash"', "'pajulahti'", 'id'],
  ['coupons', 'id,campus,rule', 'campus', 'id'],
  ['coupon_uses', 'campus,coupon,member,stay,used_at,title,benefit', 'campus'],
]

// Keep the single-campus CHECK constraints, including on recovered databases.
// Only replace the exact quoted literal in our own schema files.
function campusSchema(file, campus) {
  return readFileSync(new URL(file, import.meta.url), 'utf8').replaceAll(
    "'pajulahti'",
    pg.escapeLiteral(previewCampus(campus)),
  )
}

async function installGuests(client, role, campus) {
  await client.query(campusSchema('./guests.sql', campus))
  await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON guide.programmes,guide.stays,guide.visit_sessions,
    guide.activity_plans,guide.campaigns,guide.invitations,guide.klubi_members,guide.klubi_sessions,
    guide.stay_tags,guide.coupons TO ${pg.escapeIdentifier(role)}`)
}

// Source opened read-only. Copy one consistent SQLite snapshot, never sessions or credentials for staff.
async function copyGuide(sql, source, includeGuests) {
  source.exec('BEGIN')
  try {
    for (const [table, columns, scope, identity] of includeGuests ? [...tables, ...guests] : tables) {
      if (
        table === 'coupon_uses' &&
        !source.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='coupon_uses'").get()
      )
        continue
      const rows = source.prepare(`SELECT ${columns} FROM ${table} WHERE ${scope} IN ('shared','pajulahti')`)
      const placeholders = columns
        .split(',')
        .map(() => '?')
        .join(',')
      for (const row of rows.iterate()) {
        // Keep authorship and past revocation times. Old tokens never activate in a new environment.
        if (table === 'content_keys') row.revoked ??= Date.now()
        await sql.run(`INSERT INTO guide.${table}(${columns}) VALUES(${placeholders})`, ...Object.values(row))
      }
      if (identity)
        await sql.get(`SELECT setval(pg_get_serial_sequence('guide.${table}','${identity}'),
        coalesce(max(${identity}),1),count(*)>0) FROM guide.${table}`)
      // A receipt can outlive the coupon. Never give its number to a new offer after import.
      if (table === 'coupon_uses')
        await sql.get(`SELECT setval(pg_get_serial_sequence('guide.coupons','id'),
          coalesce(max(id),1),count(*)>0)
          FROM (SELECT id FROM guide.coupons UNION ALL SELECT coupon FROM guide.coupon_uses) previous`)
    }
  } finally {
    source.exec('ROLLBACK')
  }
}

async function installStaff(client, role, campus) {
  const login = pg.escapeIdentifier(role)
  await client.query(campusSchema('./staff.sql', campus))
  await client.query(`GRANT SELECT, UPDATE(hash,salt,setup,setup_expires) ON guide.auth TO ${login};
    GRANT SELECT,INSERT,DELETE ON guide.sessions TO ${login};
    GRANT SELECT,INSERT,UPDATE,DELETE ON guide.login_limits TO ${login}`)
}

export async function migrateGuide({
  url,
  environment,
  role,
  source,
  upgrade,
  includeGuests = false,
  restore,
  campus: selected,
}) {
  const campus = previewCampus(selected)
  if (campus !== 'pajulahti' && (source || includeGuests || upgrade))
    throw Error('Kisakallio requires a fresh sample or an isolated restore')
  if (restore && (source || upgrade || includeGuests)) throw new Error('Recovery requires a fresh database')
  if (!['staging', 'test'].includes(environment) || !/^[a-z][a-z0-9_]{0,62}$/.test(role ?? ''))
    throw new Error('Expected private environment and restricted runtime login')
  const client = new pg.Client(postgresConfig(url))
  await client.connect()
  try {
    await client.query('BEGIN')
    const sql = statements(client)
    if (
      restore &&
      (await sql.get(`SELECT 1 FROM pg_catalog.pg_tables
      WHERE schemaname NOT IN ('pg_catalog','information_schema') LIMIT 1`))
    )
      throw new Error('Recovery requires a new empty database')
    if (
      !(await sql.get(
        `SELECT 1 FROM pg_roles WHERE rolname=? AND rolcanlogin AND NOT rolsuper
      AND NOT rolcreaterole AND NOT rolcreatedb AND rolname<>current_user`,
        role,
      ))
    )
      throw new Error('Use a separate restricted runtime login')
    if (upgrade) {
      const current = await sql.get(
        'SELECT schema_version FROM guide.identity WHERE environment=? AND id=? AND runtime_role=? AND schema_version IN (1,2,3,4,5,6,7) FOR UPDATE',
        environment,
        upgrade,
        role,
      )
      if (!current) throw new Error('Unexpected identity or schema')
      if (current.schema_version === 1) await installStaff(client, role, campus)
      if (current.schema_version <= 2) await installGuests(client, role, campus)
      if (current.schema_version <= 3)
        await client.query(readFileSync(new URL('./worker.sql', import.meta.url), 'utf8'))
      if (current.schema_version <= 4) await installSecurity(client, role)
      if (current.schema_version !== 6) await installCouponUses(client, role, campus)
      if (current.schema_version !== 7) await installRoles(client)
      else await client.query('UPDATE guide.identity SET schema_version=8 WHERE schema_version=7')
      await client.query(campusSchema('./klubi-preview.sql', campus))
      await client.query('COMMIT')
      return upgrade
    }
    await client.query(campusSchema('./schema.sql', campus))
    const id = randomUUID()
    await sql.run(
      'INSERT INTO guide.identity(id,environment,schema_version,runtime_role) VALUES(?,?,1,?)',
      id,
      environment,
      role,
    )
    await installStaff(client, role, campus)
    await installGuests(client, role, campus)
    await client.query(readFileSync(new URL('./worker.sql', import.meta.url), 'utf8'))
    await installSecurity(client, role)
    await installCouponUses(client, role, campus)
    await installRoles(client)
    await client.query(campusSchema('./klubi-preview.sql', campus))
    if (restore) await restore(sql, id, environment)
    else if (source) await copyGuide(sql, source, includeGuests)
    else
      for (const scope of ['shared', campus]) {
        const doc = validate(scope, seed(scope))
        const raw = JSON.stringify(doc)
        await sql.run(
          'INSERT INTO guide.docs(id,draft,live) VALUES(?,?,?)',
          scope,
          raw,
          JSON.stringify(published(doc)),
        )
        await sql.run(
          'INSERT INTO guide.history(doc,created,content) VALUES(?,?,?)',
          scope,
          new Date().toISOString(),
          raw,
        )
      }
    const rows = await sql.all(
      'SELECT id FROM guide.docs WHERE EXISTS (SELECT 1 FROM guide.history WHERE doc=docs.id)',
    )
    if (rows.length !== 2) throw new Error('Missing guide or publication history')
    const login = pg.escapeIdentifier(role)
    await client.query(`GRANT USAGE ON SCHEMA guide TO ${login};
      GRANT SELECT ON guide.identity,guide.docs,guide.content_keys,guide.history,guide.draft_snapshots TO ${login};
      GRANT UPDATE(draft,live,version) ON guide.docs TO ${login};
      GRANT INSERT(doc,created,content) ON guide.history TO ${login};
      GRANT INSERT(doc,version,created,"keyId",author,original,changes,"changeCount"),
        UPDATE(status,"closedAt","closedVersion") ON guide.draft_snapshots TO ${login}`)
    await client.query('COMMIT')
    return id
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    await client.end()
  }
}

async function installRoles(client) {
  await client.query(readFileSync(new URL('./roles.sql', import.meta.url), 'utf8'))
}

async function installSecurity(client, role) {
  await client.query(readFileSync(new URL('./security.sql', import.meta.url), 'utf8'))
  await client.query('GRANT UPDATE(mfa_step) ON guide.auth TO ' + pg.escapeIdentifier(role))
}

async function installCouponUses(client, role, campus) {
  await client.query(campusSchema('./coupon-uses.sql', campus))
  await client.query('GRANT SELECT, INSERT ON guide.coupon_uses TO ' + pg.escapeIdentifier(role))
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  let source
  try {
    const { GUIDE_MIGRATION_URL: url, GUIDE_RUNTIME_ROLE: role } = process.env
    const includeGuests = process.argv[3] === '--fictional-guests'
    if (!url || process.argv.length !== (includeGuests ? 4 : 3))
      throw new Error('Expected --sample or a frozen SQLite file')
    const upgrade = process.argv[2] === '--upgrade' && process.env.GUIDE_PG_ID
    if (process.argv[2] === '--upgrade' && !upgrade) throw new Error('Missing database identity')
    if (!upgrade && process.argv[2] !== '--sample')
      source = new DatabaseSync(process.argv[2], { readOnly: true })
    const id = await migrateGuide({ url, environment: 'staging', role, source, upgrade, includeGuests })
    console.log('Set GUIDE_PG_ID=' + id)
  } catch {
    console.error('Guide migration failed. Check source, empty target, environment and runtime role.')
    process.exitCode = 1
  } finally {
    source?.close()
  }
}
