import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import pg from 'pg'
import { installProduction } from '../postgres/production.js'
import { productionRole } from '../postgres/productionStore.js'
import { postgresConfig, statements } from '../postgres/store.js'
import { provisionStaff } from '../postgres/staff.js'
import { staffFactor } from '../postgres/mfa.js'
import { seed } from '../seed.js'
import { published, validate } from '../model.js'

const token = () => randomBytes(32).toString('base64url')

// Use the installed permissions. The app gets no owner, backup or worker connection.
export async function customerFixture(t, campus) {
  const local = new URL(process.env.GUIDE_TEST_POSTGRES)
  assert.equal(local.hostname, '127.0.0.1')
  assert.equal(local.pathname, '/postgres')
  const root = new pg.Client(postgresConfig(local.href))
  await root.connect()
  const suffix = randomBytes(12).toString('hex')
  const db = 'guide_test_' + suffix
  const project = 'fictional-' + suffix
  const branch = 'br-' + suffix
  await root.query('CREATE DATABASE ' + db)
  let id, owner
  const pools = []
  const original = process.env
  t.after(async () => {
    process.env = original
    await Promise.all(pools.map((p) => p.end()))
    await owner?.end()
    await root.query('DROP DATABASE ' + db)
    if (id)
      for (const purpose of ['app', 'worker', 'backup'])
        await root.query('DROP ROLE ' + productionRole(id, purpose, campus))
    await root.end()
  })
  await root.query(`ALTER DATABASE ${db} SET "neon.project_id"='${project}'`)
  await root.query(`ALTER DATABASE ${db} SET "neon.branch_id"='${branch}'`)
  local.pathname = '/' + db
  id = await installProduction({ url: local.href, project, branch, campus })
  owner = new pg.Client(postgresConfig(local.href))
  await owner.connect()
  await owner.query('SET search_path = pg_catalog, guide')
  for (const name of ['shared', campus]) {
    const draft = validate(name, seed(name))
    await owner.query('INSERT INTO guide.docs(id,draft,live) VALUES ($1,$2,$3)', [
      name,
      draft,
      published(draft),
    ])
    await owner.query('INSERT INTO guide.history(doc,created,content) VALUES ($1,$2,$3)', [
      name,
      new Date().toISOString(),
      draft,
    ])
  }
  local.username = productionRole(id, 'app', campus)
  local.password = token()
  await root.query(`ALTER ROLE ${local.username} LOGIN PASSWORD '${local.password}'`)

  // Simulate only the provider connection. Validate the package's original pool
  // request, then create a real pool for the disposable database on loopback.
  const Pool = pg.Pool
  const remote =
    'postgresql://' + local.username + ':fictional@ep-fixture-pooler.c-1.eu-central-1.aws.neon.tech/neondb'
  t.mock.method(pg, 'Pool', function (options) {
    assert.equal(options.connectionString, remote)
    assert.equal(options.ssl.rejectUnauthorized, true)
    const pool = new Pool({ ...options, ...postgresConfig(local.href) })
    pools.push(pool)
    return pool
  })
  const host = campus + '-guide-production.vercel.app'
  const origin = 'https://fixture.private.blob.vercel-storage.com'
  const blob = { available: true, files: new Map() }
  const access = token()
  t.mock.module('@vercel/blob', {
    exports: {
      async head(path, opts) {
        assert.equal(opts.token, access)
        assert.equal(path, 'guide/' + id + '/identity')
        return {
          pathname: path,
          url: (blob.available ? origin : 'https://wrong.invalid') + '/' + path,
        }
      },
      async get(path, opts) {
        assert.equal(opts.token, access)
        assert.equal(opts.access, 'private')
        const data = blob.files.get(path)
        return data
          ? {
              statusCode: 200,
              blob: { contentType: 'image/webp' },
              stream: new Response(data).body,
            }
          : null
      },
    },
  })
  process.env = {
    VERCEL: '1',
    VERCEL_ENV: 'production',
    VERCEL_REGION: 'fra1',
    VERCEL_PROJECT_ID: 'prj_fixture',
    VERCEL_PROJECT_PRODUCTION_URL: host,
    GUIDE_PRODUCTION_PROJECT_ID: 'prj_fixture',
    GUIDE_PG_ID: id,
    GUIDE_PG_ENV: 'production',
    GUIDE_PG_URL: remote + '?sslmode=verify-full',
    GUIDE_BLOB_ORIGIN: origin,
    GUIDE_BLOB_READ_WRITE_TOKEN: access,
    GUIDE_STAFF_MFA_KEY: token(),
    SURVEY_QUEUE_PAUSED: '1',
  }
  const operator = { campus, write: (work) => work(statements(owner)) }
  const enroll = (role) =>
    provisionStaff(operator, 'add', 'fictional.' + role, role, staffFactor(process.env))
  return { host, id, blob, enroll, owner }
}
