import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { resolve } from 'node:path'
import pg from 'pg'
import { postgresConfig, statements } from './store.js'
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

// Source opened read-only. Copy one consistent SQLite snapshot, never sessions or credentials for staff.
async function copyGuide(sql, source) {
  source.exec('BEGIN')
  try {
    for (const [table, columns, scope, identity] of tables) {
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
    }
  } finally {
    source.exec('ROLLBACK')
  }
}

async function installStaff(client, role) {
  const login = pg.escapeIdentifier(role)
  await client.query(readFileSync(new URL('./staff.sql', import.meta.url), 'utf8'))
  await client.query(`GRANT SELECT, UPDATE(hash,salt,setup,setup_expires) ON guide.auth TO ${login};
    GRANT SELECT,INSERT,DELETE ON guide.sessions TO ${login};
    GRANT SELECT,INSERT,UPDATE,DELETE ON guide.login_limits TO ${login}`)
}

export async function migrateGuide({ url, environment, role, source, upgrade }) {
  if (!['staging', 'test'].includes(environment) || !/^[a-z][a-z0-9_]{0,62}$/.test(role ?? ''))
    throw new Error('Expected private environment and restricted runtime login')
  const client = new pg.Client(postgresConfig(url))
  await client.connect()
  try {
    await client.query('BEGIN')
    const sql = statements(client)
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
        'SELECT 1 FROM guide.identity WHERE environment=? AND id=? AND runtime_role=? AND schema_version=1 FOR UPDATE',
        environment,
        upgrade,
        role,
      )
      if (!current) throw new Error('Unexpected identity or schema')
      await installStaff(client, role)
      await client.query('COMMIT')
      return upgrade
    }
    await client.query(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'))
    const id = randomUUID()
    await sql.run(
      'INSERT INTO guide.identity(id,environment,schema_version,runtime_role) VALUES(?,?,1,?)',
      id,
      environment,
      role,
    )
    if (source) await copyGuide(sql, source)
    else
      for (const scope of ['shared', 'pajulahti']) {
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
      GRANT SELECT ON ALL TABLES IN SCHEMA guide TO ${login};
      GRANT UPDATE(draft,live,version) ON guide.docs TO ${login};
      GRANT INSERT(doc,created,content) ON guide.history TO ${login};
      GRANT INSERT(doc,version,created,"keyId",author,original,changes,"changeCount"),
        UPDATE(status,"closedAt","closedVersion") ON guide.draft_snapshots TO ${login}`)
    await installStaff(client, role)
    await client.query('COMMIT')
    return id
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    await client.end()
  }
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  let source
  try {
    const { GUIDE_MIGRATION_URL: url, GUIDE_RUNTIME_ROLE: role } = process.env
    if (!url || process.argv.length !== 3) throw new Error('Expected --sample or a frozen SQLite file')
    const upgrade = process.argv[2] === '--upgrade' && process.env.GUIDE_PG_ID
    if (process.argv[2] === '--upgrade' && !upgrade) throw new Error('Missing database identity')
    if (!upgrade && process.argv[2] !== '--sample')
      source = new DatabaseSync(process.argv[2], { readOnly: true })
    const id = await migrateGuide({ url, environment: 'staging', role, source, upgrade })
    console.log('Set GUIDE_PG_ID=' + id)
  } catch {
    console.error('Guide migration failed. Check source, empty target, environment and runtime role.')
    process.exitCode = 1
  } finally {
    source?.close()
  }
}
