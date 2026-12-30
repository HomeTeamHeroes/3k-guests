import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import pg from 'pg'
import { URI } from 'otpauth'
import { issueAdmin, retireAdmin, reviewAdmin, sealAdmin } from '../postgres/productionAdmin.js'
import { postgresConfig } from '../postgres/store.js'
import { staffAccounts } from '../postgres/staff.js'
import { staffFactor } from '../postgres/mfa.js'

// Called only with the production-postgres loopback fixture and its disposable logins.
export async function rehearseAdmin({ owner, config }, id, app) {
  const local = new URL(config.url)
  assert.equal(local.hostname, '127.0.0.1')
  assert.match(local.pathname, /^\/guide_test_[0-9a-f]+$/)
  const { campus, project, branch } = config
  const key = randomBytes(32).toString('base64url')
  const username = 'fictional.operator.test'
  const spec = (operation) => ({ campus, project, branch, id, ticket: randomUUID(), operation })
  const add = spec({ action: 'add', username, role: 'editor' })
  const other = campus === 'pajulahti' ? 'kisakallio' : 'pajulahti'
  for (const change of [
    { id: randomUUID() },
    { campus: other },
    { branch: 'br-other' },
    { project: 'wrong' },
  ])
    await assert.rejects(reviewAdmin(owner, { ...add, ...change }), /target/)
  const approval = await reviewAdmin(owner, add)
  await assert.rejects(issueAdmin(owner, add, approval.fingerprint), /MFA/)
  await assert.rejects(
    issueAdmin(
      owner,
      { ...add, operation: { ...add.operation, role: 'publisher' } },
      approval.fingerprint,
      key,
    ),
    /Review changed/,
  )

  async function run(input, exercise, expected = true) {
    const { fingerprint, counts } = await reviewAdmin(owner, input)
    const mfa = ['add', 'reset'].includes(input.operation.action) ? key : undefined
    const issued = await issueAdmin(owner, input, fingerprint, mfa)
    const { login, enrollment } = issued
    assert.deepEqual(Object.keys(JSON.parse(JSON.stringify(issued))).sort(), ['deadline', 'login'])
    assert.match(login, /^guide_case_[a-f0-9]{32}$/)
    const permission = (
      await owner.query(
        'SELECT rolcanlogin,rolinherit,rolcreaterole,rolcreatedb,rolsuper FROM pg_roles WHERE rolname=$1',
        [login],
      )
    ).rows[0]
    assert.deepEqual(Object.values(permission), Array(5).fill(false))
    const limit = await owner.query('SELECT rolconnlimit, rolvaliduntil FROM pg_roles WHERE rolname=$1', [
      login,
    ])
    assert.equal(limit.rows[0].rolconnlimit, 1)
    assert.deepEqual(limit.rows[0].rolvaliduntil, issued.deadline)
    const url = new URL(local)
    url.username = login
    url.password = randomBytes(24).toString('hex')
    // Only the disposable cluster receives a password or a login.
    await owner.query(`ALTER ROLE ${login} LOGIN PASSWORD '${url.password}'`)
    const operator = new pg.Client(postgresConfig(url.href))
    const apply = () => operator.query(`SELECT ${login}.apply_case()`)
    try {
      await operator.connect()
      await assert.rejects(operator.query('SELECT * FROM guide.auth'), { code: '42501' })
      await assert.rejects(operator.query('DELETE FROM guide.stays'), { code: '42501' })
      await assert.rejects(operator.query(`SELECT * FROM ${login}.approval`), { code: '42501' })
      await assert.rejects(
        operator.query(
          'SET ROLE ' + (await owner.query('SELECT runtime_role FROM guide.identity')).rows[0].runtime_role,
        ),
        { code: '42501' },
      )
      await assert.rejects(
        app.read((sql) => sql.get(`SELECT ${login}.apply_case()`)),
        { code: '42501' },
      )
      await assert.rejects(retireAdmin(owner, input), /disconnect/)
      if (exercise) await exercise({ apply, login, counts })
      else await apply()
      if (expected) await assert.rejects(apply(), /consumed/)
      const receipt = await sealAdmin(owner, input)
      assert.equal(!!receipt.applied, expected)
      assert.equal(receipt.ticket, input.ticket)
      assert.deepEqual(receipt.counts, counts)
      assert.deepEqual(Object.keys(receipt).sort(), [
        'action',
        'applied',
        'campus',
        'counts',
        'deadline',
        'ticket',
      ])
      await assert.rejects(apply(), { code: '42501' })
    } finally {
      await operator.end()
    }
    await retireAdmin(owner, input)
    assert.equal((await owner.query('SELECT FROM pg_roles WHERE rolname=$1', [login])).rowCount, 0)
    assert.equal((await owner.query('SELECT FROM pg_namespace WHERE nspname=$1', [login])).rowCount, 0)
    return enrollment
  }

  // Cancel an unissued login and ensure even an abandoned case can be retired.
  const cancelled = spec(add.operation)
  const check = await reviewAdmin(owner, cancelled)
  await issueAdmin(owner, cancelled, check.fingerprint, key)
  assert.equal((await sealAdmin(owner, cancelled)).applied, null)
  await retireAdmin(owner, cancelled)

  await run(
    spec(add.operation),
    async ({ login, apply }) => {
      await owner.query(`UPDATE ${login}.approval SET deadline=now()`)
      await assert.rejects(apply(), /Expired/)
    },
    false,
  )
  await run(
    spec(add.operation),
    async ({ apply }) => {
      await owner.query("UPDATE guide.identity SET neon_branch='br-other'")
      await assert.rejects(apply(), /mismatched/)
      await owner.query('UPDATE guide.identity SET neon_branch=$1', [branch])
    },
    false,
  )

  const accounts = staffAccounts(
    app,
    'staff',
    {},
    (_, status) => status,
    staffFactor({
      GUIDE_PG_ID: id,
      GUIDE_STAFF_MFA_KEY: key,
    }),
  )
  async function activate({ code, uri }) {
    let cookie
    const body = { username, code, password: randomUUID() }
    const req = { body, headers: {}, socket: { remoteAddress: '127.0.0.1' } }
    const res = {
      cookie(_, token) {
        cookie = 'staff=' + token
        return this
      },
      json() {},
    }
    assert.equal(await accounts.login(req, res), 401)
    body.otp = URI.parse(uri).generate()
    await accounts.login(req, res)
    assert.ok(cookie)
    return async () => {
      const session = { headers: { cookie } }
      await accounts.identify(session, {}, () => {})
      return session.staff?.role
    }
  }
  const first = await activate(await run(add))
  assert.equal(await first(), 'editor')
  const second = await activate(await run(spec({ action: 'reset', username, role: 'reception' })))
  assert.equal(await first(), undefined)
  assert.equal(await second(), 'reception')
  await run(spec({ action: 'disable', username }))
  assert.equal(await second(), undefined)
  assert.equal(
    (
      await owner.query(
        'SELECT FROM guide.auth WHERE disabled AND mfa_secret IS NULL AND hash IS NULL AND setup IS NULL',
      )
    ).rowCount,
    1,
  )

  // Leave one unrelated stay untouched. Include a detached survey and an active claim.
  await owner.query(
    `INSERT INTO guide.stays(campus,name,email,"checkIn","checkOut",code,access)
    VALUES ($1,'','one@example.invalid','2027-01-03','2027-01-04','A','one'),
           ($1,'','two@example.invalid','2027-01-03','2027-01-04','B','two')`,
    [campus],
  )
  await owner.query("INSERT INTO guide.campaigns(campus,settings,created) VALUES($1,'{}',0)", [campus])
  await owner.query(`INSERT INTO guide.invitations(campaign,stay,code,"checkOut",mode,due,status,title)
    VALUES (1,1,'A','2027-01-04','local','2027-01-04T10:00','scheduled','Test'),
           (1,NULL,'B','2027-01-04','local','2027-01-04T10:00','ready','Test')`)
  await owner.query(`INSERT INTO guide.klubi_members(name,email,tags,"accessHash")
    VALUES ('','member@example.invalid','[]','fictional')`)
  await owner.query(
    `INSERT INTO guide.coupon_uses VALUES
    ($1,1,1,NULL,0,'{}','Test'),($1,2,NULL,1,0,'{}','Test')`,
    [campus],
  )
  const erase = (scope, record) =>
    spec({ action: 'erase', scope, record, queuePaused: true, holdsCleared: true })
  const stay = erase('stay', '1')
  for (const change of [{ holdsCleared: false }, { queuePaused: false }, { scope: 'stays-before' }])
    await assert.rejects(reviewAdmin(owner, { ...stay, operation: { ...stay.operation, ...change } }), {
      name: 'ZodError',
    })
  const prior = await reviewAdmin(owner, stay)
  await owner.query('UPDATE guide.invitations SET claim_id=gen_random_uuid(),claim_until=1 WHERE id=1')
  await assert.rejects(reviewAdmin(owner, stay), /claimed/)
  await owner.query('UPDATE guide.invitations SET claim_id=NULL,claim_until=NULL WHERE id=1')
  await assert.rejects(issueAdmin(owner, stay, prior.fingerprint), /Review changed/)
  await run(
    erase('stay', '1'),
    async ({ apply }) => {
      await owner.query("INSERT INTO guide.activity_plans VALUES (1,'[]')")
      await assert.rejects(apply(), /Review changed/)
    },
    false,
  )
  assert.equal((await owner.query('SELECT FROM guide.stays')).rowCount, 2)
  await run(erase('stay', '1'), async ({ apply, counts }) => {
    assert.equal(counts.invitations, 1)
    assert.equal(counts.coupon_uses, 1)
    assert.equal(counts.activity_plans, 1)
    await apply()
  })
  assert.deepEqual((await owner.query('SELECT id FROM guide.stays')).rows, [{ id: 2 }])
  assert.deepEqual((await owner.query('SELECT id FROM guide.invitations')).rows, [{ id: 2 }])
  assert.equal((await owner.query('SELECT FROM guide.coupon_uses')).rowCount, 1)
  await run(erase('member', '1'))
  await run(erase('survey', '2'))
  for (const table of ['invitations', 'coupon_uses', 'activity_plans', 'klubi_members', 'sessions'])
    assert.equal((await owner.query('SELECT FROM guide.' + table)).rowCount, 0)
  assert.equal((await owner.query('SELECT FROM guide.stays')).rowCount, 1)
}
