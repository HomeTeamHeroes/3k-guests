import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { createServer, request } from 'node:http'
import { once } from 'node:events'
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { URI } from 'otpauth'
import { freshPostgres } from './guide-fixture.js'
import { staffFactor } from '../postgres/mfa.js'
import { provisionStaff } from '../postgres/staff.js'
import { createContentKey } from '../contentKeys.js'
import { postgresStore, previewCampus } from '../postgres/store.js'
import { stagingOrigin } from '../staging.js'
import { deliver } from '../scripts/klubi-mail.js'
import { klubiMail } from '../deployment.js'
import { klubiMessage, transactionalKlubiMail } from '../klubiEmail.js'
import { createTransport } from 'nodemailer'

test('Transactional codes go only to the intended inbox using an offline mail transport', async () => {
  const mail = transactionalKlubiMail(createTransport({ jsonTransport: true }), 'klubi@example.org')
  assert.equal(mail.inbox, undefined)
  assert.equal(mail.accepts('test@klubi.example.invalid'), false)
  const email = 'reader@example.org'
  assert.ok(mail.accepts(email))
  for (const lang of ['fi', 'en', 'sv']) {
    const delivery = await mail.send(klubiMessage({ lang, campus: 'kisakallio', email, code: '012345' }))
    assert.deepEqual(delivery.envelope.to, [email])
    const message = JSON.parse(delivery.message)
    assert.match(message.subject, /^Kisakallio/)
    assert.doesNotMatch(message.subject, /012345/)
    assert.match(message.text, /012345/)
  }
})

const host = 'fictional-guide-stage.vercel.app'
const origin = 'https://' + host
const config = {
  NODE_ENV: 'production',
  VERCEL: '1',
  VERCEL_ENV: 'production',
  VERCEL_PROJECT_ID: 'prj_Fictional',
  VERCEL_PROJECT_PRODUCTION_URL: host,
  GUIDE_STAGING_ORIGIN: origin,
  GUIDE_STAGING_PROJECT_ID: 'prj_Fictional',
  GUIDE_PG_ENV: 'staging',
  GUIDE_PG_ID: randomUUID(),
  GUIDE_PG_URL: 'postgres://sample@127.0.0.1/placeholder',
  GUIDE_STAFF_MFA_KEY: randomBytes(32).toString('base64url'),
  GUIDE_BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_fictional_' + randomUUID(),
}
test('Only the configured staging project and alias can use the rehearsal package', () => {
  assert.equal(stagingOrigin(config), origin)
  for (const override of [
    { VERCEL_PROJECT_ID: 'prj_Demo' },
    { VERCEL_ENV: 'preview' },
    { GUIDE_PG_ENV: 'test' },
    {
      GUIDE_STAGING_ORIGIN: 'https://opas.kolmekampusta.fi',
      VERCEL_PROJECT_PRODUCTION_URL: 'opas.kolmekampusta.fi',
    },
    { GUIDE_BLOB_READ_WRITE_TOKEN: '' },
    { GUIDE_STAFF_MFA_KEY: '' },
    { GUIDE_PG_URL: '' },
    { GUIDE_PG_ID: '' },
    { GUIDE_BACKUP_URL: 'forbidden' },
    { SURVEY_SMTP_HOST: 'forbidden' },
    { PHOTO_REUSE_CONFIRMED: '1' },
    { DATA_DIR: 'data' },
  ])
    assert.throws(() => stagingOrigin({ ...config, ...override }), /staging/)
})

test('Guides reject direct Brevo configuration and never enable email in production', () => {
  assert.equal(klubiMail(config).real, null)
  assert.equal(klubiMail({ ...config, GUIDE_PG_ENV: 'production' }), null)
  for (const key of ['GUIDE_KLUBI_BREVO_API', 'GUIDE_KLUBI_BREVO_KEY', 'GUIDE_KLUBI_FROM', 'GUIDE_KLUBI_RECIPIENT'])
    assert.throws(() => klubiMail({ ...config, [key]: randomUUID() }), /Remove direct/)
})

test('Unknown preview campuses fail closed', () => {
  for (const value of ['', 'shared', 'Kisakallio', "kisakallio' OR true"])
    assert.throws(() => previewCampus(value))
})

for (const campus of ['pajulahti', 'kisakallio'])
  test('Packaged Express app isolates ' + campus + ' in staging', (t) => checkCampus(t, campus))

async function checkCampus(t, campus) {
  const host = campus + '-guide-stg-1228.vercel.app'
  const origin = 'https://' + host
  const recipient = 'approved@example.org'
  const sender = 'verified@example.org'
  const mailKey = randomUUID()
  const messages = []
  let outage = false
  const identity = randomUUID()
  const provider = async (url, opts) => {
    assert.equal(url, 'https://api.brevo.com/v3/smtp/email')
    assert.equal(opts.headers['api-key'], mailKey)
    assert.equal(opts.redirect, 'error')
    const message = JSON.parse(opts.body)
    assert.deepEqual(message.to, [{ email: recipient }])
    assert.equal(message.sender.email, sender)
    assert.ok(message.subject.toLowerCase().includes(campus))
    if (outage) return new Response('private failure', { status: 401 })
    messages.push(message)
    return Response.json({ messageId: randomUUID() }, { status: 201 })
  }
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.equal(url, 'https://klubi-mail-stg-1228.vercel.app/api/klubi')
    assert.equal(opts.headers.authorization, 'Bearer ' + identity)
    assert.equal(opts.headers['x-vercel-trusted-oidc-idp-token'], identity)
    assert.equal(opts.redirect, 'error')
    assert.ok(!opts.body.includes(recipient) && !opts.body.includes(sender))
    const result = await deliver(JSON.parse(opts.body), campus, {
      GUIDE_KLUBI_BREVO_API: mailKey, GUIDE_KLUBI_FROM: sender, GUIDE_KLUBI_RECIPIENT: recipient,
    }, provider)
    return Response.json(result)
  })
  const other = campus === 'kisakallio' ? 'pajulahti' : 'kisakallio'
  const target = await freshPostgres(null, false, undefined, 'staging', campus)
  const before = { ...process.env }
  t.after(() => {
    for (const key of Object.keys(process.env)) if (!(key in before)) delete process.env[key]
    Object.assign(process.env, before)
  })
  let listener, app
  t.after(async () => {
    listener?.close()
    listener?.closeAllConnections()
    await app?.guideStore.close()
    await target.close()
  })
  for (const key of Object.keys(process.env))
    if (
      key.startsWith('GUIDE_') ||
      key.startsWith('SURVEY_') ||
      ['HOST', 'DATA_DIR', 'PHOTO_REUSE_CONFIRMED', 'VERCEL_OIDC_TOKEN'].includes(key)
    )
      delete process.env[key]
  Object.assign(process.env, config, {
    GUIDE_STAGING_ORIGIN: origin,
    VERCEL_PROJECT_PRODUCTION_URL: host,
    GUIDE_PREVIEW_CAMPUS: campus,
    GUIDE_PG_URL: target.runtime,
    GUIDE_PG_ID: target.id,
  })
  const wrong = postgresStore({ url: target.runtime, id: target.id, environment: 'staging', campus: other })
  try {
    await assert.rejects(
      wrong.read(() => {}),
      /identity/,
    )
    await assert.rejects(wrong.publications({}), /identity/)
  } finally {
    await wrong.close()
  }
  await assert.rejects(
    target.owner.write((sql) => sql.run('UPDATE docs SET id=? WHERE id=?', other, campus)),
    { code: '23514' },
  )
  const root = execFileSync(process.execPath, ['scripts/build-staging.js'], { encoding: 'utf8' }).trim()
  const files = readdirSync(root, { recursive: true }).map((name) => name.replaceAll('\\', '/'))
  assert.ok(
    files.every(
      (file) =>
        !/(?:\.env|\.sqlite|\.webp|^data|uploads|migrate|privacy|recovery|^ops|^tests|^poc|^demo|^mcp)/i.test(
          file,
        ),
    ),
  )
  const read = (file) => readFileSync(resolve(root, file), 'utf8')
  const manifest = JSON.parse(read('vercel.json'))
  assert.deepEqual(manifest.regions, ['fra1'])
  assert.equal(manifest.git.deploymentEnabled, false)
  assert.ok(!manifest.crons)
  assert.ok(!JSON.parse(read('package.json')).dependencies.vite)
  const html = read('dist/index.html')
  for (const ref of html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g))
    assert.ok(files.includes('public' + ref[1]))
  for (const file of files.filter((f) => f.startsWith('public/') && f.endsWith('.js'))) {
    const text = read(file)
    assert.doesNotMatch(text, /map-board|Map points|Map legend|Campus map|Map artwork|\/map\//)
    for (const secret of [config.GUIDE_STAFF_MFA_KEY, config.GUIDE_BLOB_READ_WRITE_TOKEN, target.runtime, mailKey, recipient, sender])
      assert.ok(!text.includes(secret))
  }
  app = await import(pathToFileURL(resolve(root, 'server.js')))
  assert.equal(app.server.listening, false)
  assert.equal(app.db, null)
  listener = createServer(app.default).listen(0, '127.0.0.1')
  await once(listener, 'listening')
  const call = (path, data, headers = {}) =>
    new Promise((resolve, reject) => {
      const req = request(
        {
          hostname: '127.0.0.1',
          port: listener.address().port,
          path,
          method: data ? 'POST' : 'GET',
          headers: {
            host,
            'x-forwarded-proto': 'https',
            'x-vercel-forwarded-for': '192.0.2.1',
            'x-guide': 'staff',
            ...(data && { origin, 'content-type': 'application/json' }),
            ...headers,
          },
        },
        async (res) => {
          const buffers = []
          for await (const chunk of res) buffers.push(chunk)
          resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(buffers).toString() })
        },
      )
      req.on('error', reject)
      req.end(data && JSON.stringify(data))
    })
  assert.equal((await call('/readyz')).status, 200)
  process.env.VERCEL_OIDC_TOKEN = identity
  try {
    await checkKlubi(call, campus, other, target.owner)
    assert.equal(messages.length, 0)
    await checkDelivery(call, campus, recipient, messages, () => { outage = true })
  } finally {
    delete process.env.VERCEL_OIDC_TOKEN
  }
  assert.equal((await call('/readyz', undefined, { host: 'other.vercel.app' })).status, 403)
  assert.equal((await call('/admin', undefined, { 'x-forwarded-proto': 'http' })).status, 403)
  for (const path of [
    '/',
    '/' + campus,
    '/' + campus + '/arrival',
    '/survey',
    '/admin',
    '/preview/' + campus,
  ]) {
    const response = await call(path)
    assert.equal(response.text, html)
    assert.equal(response.headers['cache-control'], 'no-store')
    assert.match(response.headers['x-robots-tag'], /noindex/)
  }
  for (const path of [
    '/' + other,
    '/preview/' + other,
    '/' + campus + '/map',
    '/pajulahti/map',
    '/pajulahti/map/hall',
    '/preview/pajulahti/map',
    '/pajulahti/%6dap',
    '/admin/map',
    '/images/pajulahti.svg',
    '/images/22.webp',
    '/data/guide.sqlite',
    '/scripts/staff.js',
    '/server.js',
  ])
    assert.equal((await call(path)).status, 404)
  const guide = JSON.parse((await call('/api/public/guide')).text)
  assert.deepEqual(Object.keys(guide).sort(), [campus, 'shared'])
  assert.equal(guide[campus].media.length, 0)
  assert.doesNotMatch(
    JSON.stringify(guide),
    /page:map|place:|category:|\"map\"|\"places\"|\"categories\"|opaskartta/,
  )
  assert.equal((await call('/api/guide?preview=1')).status, 401)
  const translation = '/api/docs/' + campus + '/translate'
  const copy = { texts: ['Aamiainen'] }
  assert.equal((await call(translation, copy)).status, 401)
  const { username, code, uri } = await provisionStaff(
    target.owner,
    'add',
    'test.publisher',
    'publisher',
    staffFactor(process.env),
  )
  const credentials = { username, code, password: randomUUID(), otp: URI.parse(uri).generate() }
  assert.equal((await call('/api/login', credentials, { origin: 'https://other.invalid' })).status, 403)
  const login = await call('/api/login', credentials)
  assert.equal(login.status, 200)
  const cookie = login.headers['set-cookie'][0]
  assert.match(cookie, /^__Host-guide-staging-guide=/)
  for (const part of ['Secure', 'HttpOnly', 'SameSite=Strict', 'Path=/']) assert.ok(cookie.includes(part))
  const staff = { cookie: cookie.split(';')[0] }
  assert.equal((await call(translation, copy, staff)).status, 403)
  await checkImport(call, campus, target.owner, staff)
  const editor = await provisionStaff(
    target.owner,
    'add',
    'test.translation',
    'editor',
    staffFactor(process.env),
  )
  const session = await call('/api/login', {
    username: editor.username,
    code: editor.code,
    password: randomUUID(),
    otp: URI.parse(editor.uri).generate(),
  })
  const edit = { cookie: session.headers['set-cookie'][0].split(';')[0] }
  assert.equal((await call('/api/docs/' + other + '/translate', copy, edit)).status, 404)
  assert.equal((await call(translation, copy, { ...edit, origin: 'https://other.invalid' })).status, 403)
  assert.equal((await call(translation, { texts: ['guest@example.invalid'] }, edit)).status, 422)
  assert.equal((await call(translation, copy, edit)).status, 503)
  const previous = globalThis.fetch
  try {
    globalThis.fetch = async (url, options) => {
      assert.equal(url, 'https://ai-gateway.vercel.sh/v1/chat/completions')
      assert.equal(options.headers.Authorization, 'Bearer fictional-oidc')
      return Response.json({
        choices: [
          {
            finish_reason: 'stop',
            message: {
              content: JSON.stringify({ translations: [{ index: 0, en: 'Breakfast', sv: 'Frukost' }] }),
            },
          },
        ],
      })
    }
    const translated = await call(translation, copy, { ...edit, 'x-vercel-oidc-token': 'fictional-oidc' })
    assert.equal(translated.status, 200)
    assert.equal(translated.headers['cache-control'], 'no-store')
    assert.deepEqual(JSON.parse(translated.text), { suggestions: [{ en: 'Breakfast', sv: 'Frukost' }] })
  } finally {
    globalThis.fetch = previous
  }
  assert.equal((await call('/api/docs/' + campus, undefined, staff)).status, 200)
  assert.equal((await call('/api/surveys/' + campus, undefined, staff)).status, 403)
  assert.equal((await call('/api/docs/' + campus + '/snapshots', undefined, staff)).status, 200)
  assert.equal((await call('/api/docs/' + other, undefined, staff)).status, 404)
  const key = await createContentKey(target.owner, 'Fictional staging', { draftWrite: true })
  const token = { authorization: 'Bearer ' + key.token }
  const path = '/api/docs/' + campus
  const original = JSON.parse((await call(path, undefined, edit)).text)
  const privateDraft = structuredClone(original.draft)
  privateDraft.translationProfile = {
    organisation: 'Fictional organisation',
    campus: 'Test grounds',
    english: 'Short headings',
    swedish: 'Finland Swedish',
    names: [{ fi: 'Koivu', en: 'Birch Hall', sv: 'Björkhallen' }],
    terms: [],
  }
  privateDraft.translationMemory = [{ key: 'example', fi: 'Tervetuloa', en: 'Welcome', sv: 'Välkommen' }]
  const update = { version: original.version, draft: privateDraft }
  assert.equal((await call(path + '/save', update, staff)).status, 403)
  assert.equal((await call(path + '/publish', update, staff)).status, 403)
  assert.equal((await call(path + '/save', update, edit)).status, 200)
  assert.equal((await call(path + '/save', update, edit)).status, 409)
  const reviewed = JSON.parse((await call(path, undefined, staff)).text)
  assert.deepEqual(reviewed.draft.translationProfile, privateDraft.translationProfile)
  assert.deepEqual(reviewed.draft.translationMemory, privateDraft.translationMemory)
  assert.equal((await call(path + '/publish', { version: reviewed.version }, staff)).status, 200)
  for (const [uri, auth] of [
    ['/api/public/guide', {}],
    ['/api/guide?preview=1', staff],
    ['/api/content/v1/' + campus + '/draft', token],
  ]) {
    const r = await call(uri, undefined, auth)
    assert.equal(r.status, 200)
    assert.doesNotMatch(r.text, /translationProfile|translationMemory|Fictional organisation|Birch Hall/)
  }
  assert.equal((await call('/api/content/v1/' + other + '/draft', undefined, token)).status, 403)
  assert.equal((await call('/api/content/v1/' + campus + '/draft', undefined, token)).status, 200)
  assert.equal((await call('/api/docs/' + campus + '/publish', {}, { ...staff, ...token })).status, 403)
}

async function checkImport(call, campus, owner, publisher) {
  const account = await provisionStaff(owner, 'add', 'test.desk', 'reception', staffFactor(process.env))
  const login = await call('/api/login', {
    username: account.username,
    password: randomUUID(),
    code: account.code,
    otp: URI.parse(account.uri).generate(),
  })
  const staff = { cookie: login.headers['set-cookie'][0].split(';')[0] }
  const path = '/api/surveys/' + campus + '/klubi/'
  const offers = '/api/offers/' + campus
  const post = async (route, body, expected = 200, headers = staff) => {
    const res = await call(path + route, body, headers)
    assert.equal(res.status, expected, route + ' status ' + res.status)
    return JSON.parse(res.text)
  }
  const address = () => 'test-' + randomBytes(12).toString('hex') + '@klubi.example.invalid'
  const email = address(),
    next = address(),
    backup = address()
  const row = {
    email,
    firstName: 'Test',
    lastName: 'Lind',
    externalId: 'example-1',
    marketing: 'granted',
    marketingAt: '2025-01-01T10:00:00Z',
    wording: 'sample',
  }
  const batch = { rows: [row] }
  await post('import', batch, 403, publisher)
  await post('lookup', { email }, 403, publisher)
  const bad = await post('import', { rows: [row, row, { ...row, email: 'real@example.com' }] })
  assert.equal(bad.errors.length, 2)
  assert.equal(bad.version, undefined)
  const preview = await post('import', batch)
  const lookup = async (query) => (await post('lookup', query)).members[0]
  assert.equal(await lookup({ email }), undefined)
  await post('import', { rows: [{ ...row, email: next }], confirm: preview.version }, 409)
  assert.equal((await post('import', { ...batch, confirm: preview.version })).add, 1)
  assert.equal((await post('import', batch)).skipped, 1)
  const csv = 'externalId,email,firstName,lastName\nexample-2,' + backup + ',Test,Two'
  assert.equal((await post('import', { csv, confirm: (await post('import', { csv })).version })).add, 1)
  const { id, profile } = await lookup({ email })
  assert.equal(profile.marketing, true)
  const issue = async (email, change) => {
    const sent = await call(
      change ? path + 'change-email' : offers + '/code',
      change ?? { email, lang: 'en', intent: 'login' },
      staff,
    )
    assert.equal(sent.status, 200)
    const cookie = [staff.cookie, ...sent.headers['set-cookie'].map((s) => s.split(';')[0])].join('; ')
    const { code } = JSON.parse((await call(offers + '/test-inbox', {}, { cookie })).text)
    return { cookie, code }
  }
  async function signIn(email) {
    const { cookie, code } = await issue(email)
    const result = await call(
      offers + '/verify',
      { email, intent: 'login', remember: false, code },
      { cookie },
    )
    assert.equal(result.status, 200)
    return { cookie: result.headers['set-cookie'].find((s) => s.includes('klubi=')).split(';')[0] }
  }
  const session = await signIn(email)
  const wallet = async (headers) => JSON.parse((await call(offers, undefined, headers)).text)
  assert.equal((await wallet(session)).account.id, id)
  const removal = await call('/api/surveys/' + campus + '/remove-member/' + id, {}, staff)
  assert.equal(removal.status, 409)
  assert.deepEqual(JSON.parse(removal.text), { error: 'changed' })
  assert.equal((await call(offers + '/marketing', { marketing: false, lang: 'fi' }, session)).status, 200)
  assert.equal((await post('import', batch)).skipped, 1)
  const updated = await lookup({ id })
  assert.equal(updated.profile.marketing, false)
  assert.equal(updated.profile.consents.length, 2)
  await post('edit', { id, revision: profile.revision, suspended: true }, 409)
  await post('edit', { id, revision: updated.profile.revision, firstName: 'Anna', lastName: 'Lind' })
  await owner.write((sql) =>
    sql.run(
      `INSERT INTO coupon_uses(campus,coupon,member,used_at,title,benefit) VALUES(?,1234,?,?,?,?)`,
      campus,
      id,
      Date.now(),
      JSON.stringify({ en: 'Test' }),
      'Test',
    ),
  )
  const change = {
    id,
    revision: (await lookup({ id })).profile.revision,
    checked: true,
    lang: 'en',
    email: next,
  }
  await post('change-email', { ...change, email: backup }, 409)
  await post('change-email', { ...change, checked: false }, 422)
  const { cookie, code } = await issue(next, change)
  await post('change-email', { ...change, code }, 403)
  await post('change-email', { ...change, code }, 200, { cookie })
  assert.equal((await wallet(session)).member, null)
  assert.equal(await lookup({ email }), undefined)
  assert.equal((await post('import', batch)).errors[0].reason, 'conflict')
  const after = await lookup({ email: next })
  assert.equal(after.id, id)
  assert.equal(after.profile.firstName, 'Anna')
  assert.equal(after.profile.audit.at(-1).actor, 'test.desk')
  assert.equal(after.receipts.length, 1)
  const fresh = await signIn(next)
  assert.equal((await wallet(fresh)).used[0].id, 1234)
  await post('edit', { id, revision: after.profile.revision, suspended: true })
  assert.equal((await wallet(fresh)).member, null)
  await post('edit', { id, revision: (await lookup({ id })).profile.revision, suspended: false })
}

async function checkDelivery(call, campus, email, messages, disconnect) {
  const path = '/api/offers/' + campus
  const submit = { email, lang: 'fi', intent: 'login' }
  const browser = (response) => ({
    cookie: response.headers['set-cookie'].map((c) => c.split(';')[0]).join('; '),
  })
  for (const intent of ['join', 'login', 'recover']) {
    const issued = await call(path + '/code', { ...submit, email: email.toUpperCase(), intent })
    assert.deepEqual(JSON.parse(issued.text), { ok: true, delivery: 'email' })
    assert.equal((await call(path + '/test-inbox', {}, browser(issued))).status, 403)
    assert.equal(messages.length, 1)
    const message = messages.shift()
    const code = message.textContent.match(/\n\n(\d{6})\n\n/)[1]
    const heading = { join: 'Vahvista sähköpostisi', login: 'Kirjaudu Klubiin', recover: 'Palauta tilisi käyttö' }[intent]
    assert.ok(message.subject.includes(heading))
    assert.ok(message.htmlContent.includes(heading))
    assert.ok(message.htmlContent.includes('>' + code + '<'))
    assert.ok(!message.htmlContent.includes(email))
    const challenge = browser(issued)
    assert.doesNotMatch(challenge.cookie, /-mail=[^;]/)
    const body = { email, intent, code, remember: true }
    let response = await call(path + '/verify', body, challenge)
    assert.equal(response.status, 200)
    assert.equal((await call(path + '/verify', body, challenge)).status, 403)
    if (intent === 'join') {
      assert.equal(JSON.parse(response.text).register, true)
      response = await call(path + '/register', {
        email, firstName:'Test', lastName:'Example', lang:'en', remember:true, terms:true, marketing:true,
      }, browser(response))
    }
    assert.equal(response.status, 200)
    const w = JSON.parse((await call(path, undefined, browser(response))).text)
    assert.equal(w.account.firstName, 'Test')
    assert.equal(w.account.marketing, false)
    assert.equal(w.testAddress, undefined)
    assert.equal((await call(path + '/marketing', { lang:'en', marketing:true }, browser(response))).status, 401)
  }
  disconnect()
  const failed = await call(path + '/code', submit)
  assert.equal(failed.status, 503)
  assert.deepEqual(JSON.parse(failed.text), { error: 'delivery' })
  assert.equal(failed.headers['set-cookie'], undefined)
}

async function checkKlubi(call, campus, other, owner) {
  const path = '/api/offers/' + campus
  const email = 'test-' + randomBytes(12).toString('hex') + '@klubi.example.invalid'
  const request = { email, lang: 'sv', intent: 'join' }
  const wallet = async (headers) => JSON.parse((await call(path, undefined, headers)).text)
  assert.equal((await wallet()).klubiMail, 'pilot')
  assert.equal((await call(path + '/code', { ...request, email: 'member@example.org' })).status, 400)
  assert.equal((await call('/api/offers/' + other + '/code', request)).status, 404)
  async function issue(intent, address = email) {
    const sent = await call(path + '/code', { ...request, email: address, intent })
    assert.equal(sent.status, 200)
    assert.ok(sent.headers['set-cookie'].every((cookie) => cookie.length < 4096))
    assert.deepEqual(JSON.parse(sent.text), { ok: true })
    const browser = { cookie: sent.headers['set-cookie'].map((c) => c.split(';')[0]).join('; ') }
    const inbox = JSON.parse((await call(path + '/test-inbox', {}, browser)).text)
    assert.match(inbox.text, /Klubbkod/)
    assert.match(inbox.code, /^\d{6}$/)
    const submit = { email: address, intent, code: inbox.code, remember: false }
    return {
      submit,
      verify: (overrides = {}) => call(path + '/verify', { ...submit, ...overrides }, browser),
    }
  }
  const first = await issue('join')
  assert.equal((await call(path + '/code', request)).status, 429)
  assert.equal((await call(path + '/test-inbox', {})).status, 403)
  assert.equal((await call(path + '/verify', first.submit)).status, 403)
  assert.equal((await first.verify({ intent: 'recover' })).status, 403)
  const memberCount = () =>
    owner.read((sql) => sql.get('SELECT count(*) AS n FROM klubi_members WHERE email=?', email))
  assert.equal((await memberCount()).n, 0)
  async function complete(attempt, remember = false) {
    let response = await attempt.verify({ remember })
    if (JSON.parse(response.text).register) {
      const browser = {
        cookie: response.headers['set-cookie'].find((c) => c.includes('klubi-challenge=')).split(';')[0],
      }
      const registration = { email, remember, lang: 'sv', firstName: 'Test', lastName: 'Lind', terms: true }
      assert.equal((await call(path + '/register', { ...registration, terms: false }, browser)).status, 422)
      const numericName = { ...registration, firstName: '123456' }
      assert.equal((await call(path + '/register', numericName, browser)).status, 422)
      response = await call(path + '/register', registration, browser)
      assert.equal((await call(path + '/register', registration, browser)).status, 403)
    }
    assert.equal(response.status, 200)
    const token = response.headers['set-cookie'].find((s) => s.startsWith('__Host-guide-staging-klubi='))
    for (const part of ['Secure', 'HttpOnly', 'SameSite=Strict', 'Path=/']) assert.ok(token.includes(part))
    if (remember) assert.match(token, /Max-Age=7776000;/)
    else assert.doesNotMatch(token, /Max-Age|Expires/)
    const session = { cookie: token.split(';')[0] }
    assert.equal((await wallet(session)).testAddress, email)
    return session
  }
  const phone = await complete(first, true)
  assert.equal((await first.verify()).status, 403)
  const tablet = await complete(await issue('login'))
  assert.ok((await wallet(phone)).member)
  const replacement = await complete(await issue('recover'))
  for (const old of [phone, tablet]) assert.equal((await wallet(old)).member, null)
  const extra = await complete(await issue('join'))
  assert.equal((await memberCount()).n, 1)
  assert.equal((await call(path + '/logout-all', {}, replacement)).status, 200)
  for (const old of [extra, replacement]) assert.equal((await wallet(old)).member, null)
  assert.equal((await call(path + '/code', request)).status, 429)
  const blocked = await issue('join', 'test-' + '0'.repeat(24) + '@klubi.example.invalid')
  const wrong = blocked.submit.code === '000000' ? '111111' : '000000'
  for (let i = 0; i < 5; i++) assert.equal((await blocked.verify({ code: wrong })).status, 403)
  assert.equal((await blocked.verify()).status, 403)
  const expired = await issue('join', 'test-' + '1'.repeat(24) + '@klubi.example.invalid')
  await owner.write((sql) => sql.run("UPDATE login_limits SET expires=0 WHERE bucket LIKE 'klubi:%'"))
  assert.equal((await expired.verify()).status, 403)
  const legacy = 'test-' + '2'.repeat(24) + '@klubi.example.invalid'
  await owner.write((sql) =>
    sql.run(`INSERT INTO klubi_members(name,email,tags,"accessHash") VALUES('',?,'[]','reception')`, legacy),
  )
  assert.equal((await (await issue('recover', legacy)).verify()).status, 403)
}
