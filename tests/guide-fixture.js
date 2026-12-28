import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { provisionStaff } from '../postgres/staff.js'
import { randomBytes } from 'node:crypto'
import pg from 'pg'
import { migrateGuide } from '../postgres/migrate.js'
import { postgresConfig, postgresStore } from '../postgres/store.js'

// Each permission is exercised with a separate real named account and session.
export async function staffCookie(server, owner, role) {
  const account = await provisionStaff(owner, 'add', 'test.' + randomBytes(8).toString('hex'), role)
  const login = await fetch('http://127.0.0.1:' + server.address().port + '/api/login', {
    method: 'POST',
    headers: { 'X-Guide': 'staff', 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...account, password: randomBytes(20).toString('hex') }),
  })
  if (!login.ok) throw Error('Fixture login failed for ' + role)
  return login.headers.get('set-cookie').split(';')[0]
}

// Only create and drop our own randomly named resources on a loopback test server.
export async function freshPostgres(
  source,
  includeGuests = false,
  restore,
  environment = 'test',
  campus = 'pajulahti',
) {
  const admin = new URL(process.env.GUIDE_TEST_POSTGRES)
  if (admin.hostname !== '127.0.0.1' || admin.pathname !== '/postgres' || admin.search)
    throw new Error('Tests require a disposable loopback PostgreSQL cluster')
  const root = new pg.Client(postgresConfig(admin.href))
  await root.connect()
  const name = 'guide_test_' + randomBytes(10).toString('hex')
  const password = randomBytes(32).toString('hex')
  let createdRole = false,
    createdDatabase = false,
    owner
  async function close() {
    await owner?.close()
    try {
      if (createdDatabase) await root.query('DROP DATABASE ' + name)
      if (createdRole) await root.query('DROP ROLE ' + name)
    } finally {
      await root.end()
    }
  }
  try {
    await root.query(`CREATE ROLE ${name} LOGIN PASSWORD '${password}'`)
    createdRole = true
    await root.query('CREATE DATABASE ' + name)
    createdDatabase = true
    admin.pathname = '/' + name
    const url = admin.href
    const id = await migrateGuide({ url, role: name, environment, source, includeGuests, restore, campus })
    owner = postgresStore({ url, id, environment, operator: true, campus })
    admin.username = name
    admin.password = password
    return { owner, url, runtime: admin.href, id, close, name }
  } catch (error) {
    await close()
    throw error
  }
}

export async function guideFixture({ demo = false, blobToken, mfaKey } = {}) {
  const pg = process.env.GUIDE_TEST_POSTGRES ? await freshPostgres() : null
  for (const key of [
    'GUIDE_BLOB_READ_WRITE_TOKEN',
    'GUIDE_STAFF_MFA_KEY',
    'GUIDE_OPERATOR_URL',
    'GUIDE_MIGRATION_URL',
    'GUIDE_PG_URL',
    'GUIDE_PG_ENV',
    'GUIDE_PG_ID',
  ])
    delete process.env[key]
  if (pg) Object.assign(process.env, { GUIDE_PG_ENV: 'test', GUIDE_PG_URL: pg.runtime, GUIDE_PG_ID: pg.id })
  if (blobToken) process.env.GUIDE_BLOB_READ_WRITE_TOKEN = blobToken
  if (mfaKey) process.env.GUIDE_STAFF_MFA_KEY = mfaKey
  const { server, db, guideStore } = await import('../server.js')
  const owner = pg?.owner ?? guideStore
  async function close() {
    server.close()
    server.closeAllConnections()
    await guideStore.close?.()
    db?.close()
    await pg?.close()
  }
  const credentials = demo
    ? null
    : pg
      ? await provisionStaff(
          owner,
          'add',
          'test.editor',
          'editor',
          mfaKey ? (await import('../postgres/mfa.js')).staffFactor(process.env) : null,
        )
      : { code: readFileSync(join(process.env.DATA_DIR, 'admin-setup.txt'), 'utf8').trim() }
  return { server, db, guideStore, owner, pg, close, credentials }
}
