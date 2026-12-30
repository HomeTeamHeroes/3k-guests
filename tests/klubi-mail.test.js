import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPair, SignJWT } from 'jose'
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { identify, deliver } from '../scripts/klubi-mail.js'
import { klubiMail } from '../deployment.js'

const settings = {
  GUIDE_KLUBI_RECIPIENT: 'approved@example.org',
  GUIDE_KLUBI_FROM: 'sender@example.org',
  GUIDE_KLUBI_BREVO_API: randomUUID(),
}
const campuses = ['pajulahti', 'kisakallio']

test('Only the two signed staging workloads select the campus, even behind SSO', async () => {
  const keys = await generateKeyPair('RS256')
  const team = 'jussi-saarinens-projects'
  const allowed = { owner: 'team_test', pajulahti: 'prj_p', kisakallio: 'prj_k' }
  assert.equal(await identify('', allowed), undefined)
  for (const campus of campuses) {
    const claims = {
      owner_id: allowed.owner,
      project_id: allowed[campus],
      deployment_id: 'dpl_test',
      environment: 'production',
      sub: 'owner:' + team + ':project:' + campus + '-guide-stg-1228:environment:production',
      iss: 'https://oidc.vercel.com/' + team,
      aud: 'https://vercel.com/' + team,
    }
    async function authenticate(overrides) {
      const jwt = await new SignJWT({ ...claims, ...overrides })
        .setProtectedHeader({ alg: 'RS256' })
        .setIssuedAt()
        .setExpirationTime('1m')
        .sign(keys.privateKey)
      return identify('Bearer ' + jwt, allowed, keys.publicKey)
    }
    assert.equal(await authenticate({}), campus)
    for (const override of [
      { environment: 'preview' },
      { owner_id: 'team_other' },
      { project_id: 'prj_other' },
      { sub: 'customer' },
    ])
      assert.equal(await authenticate(override), undefined)
    for (const override of [{ aud: 'other' }, { iss: 'other' }, { deployment_id: undefined }])
      await assert.rejects(authenticate(override))
  }
})

test('One transactional key, one mailbox and fixed message fields for both guides', async () => {
  for (const campus of campuses) {
    const { recipientHash } = await deliver({ action: 'status' }, campus, settings)
    const input = { action: 'send', recipientHash, lang: 'sv', intent: 'recover', code: '001234' }
    let calls = 0
    const provider = async (url, request) => {
      calls++
      assert.equal(url, 'https://api.brevo.com/v3/smtp/email')
      assert.equal(request.headers['api-key'], settings.GUIDE_KLUBI_BREVO_API)
      assert.equal(request.redirect, 'error')
      const body = JSON.parse(request.body)
      assert.deepEqual(body.to, [{ email: settings.GUIDE_KLUBI_RECIPIENT }])
      assert.equal(body.sender.email, settings.GUIDE_KLUBI_FROM)
      assert.ok(body.sender.name.toLowerCase().startsWith(campus))
      assert.ok(body.htmlContent.includes(input.code))
      assert.ok(!body.subject.includes(input.code))
      assert.deepEqual(body.headers, calls === 1 ? { 'X-Sib-Sandbox': 'drop' } : undefined)
      return Response.json({ messageId: 'test' }, { status: 201 })
    }
    for (const override of [
      { code: '12345' },
      { recipientHash: '0'.repeat(64) },
      { intent: 'change' },
      { lang: 'de' },
      { campus },
      { html: 'hello' },
      { to: 'other@example.org' },
      { sandbox: true },
    ])
      await assert.rejects(deliver({ ...input, ...override }, campus, settings, provider))
    assert.equal(calls, 0)
    await deliver(input, campus, settings, provider, true)
    assert.deepEqual(await deliver(input, campus, settings, provider), { campus, sent: true })
    assert.equal(calls, 2)
    const disabled = { ...settings, GUIDE_KLUBI_BREVO_API: undefined }
    assert.deepEqual(await deliver({ action: 'status' }, campus, disabled), { campus, ready: false })
    await assert.rejects(deliver(input, campus, disabled, provider))
    await assert.rejects(deliver(input, campus, settings, async () => Response.json({}, { status: 201 })))
  }
})

test('A missing or mismatched service cannot enable real mail or reveal a real code', async (t) => {
  const host = 'pajulahti-guide-stg-1228.vercel.app'
  const env = {
    VERCEL: '1',
    VERCEL_ENV: 'production',
    VERCEL_PROJECT_ID: 'prj_demo',
    GUIDE_STAGING_PROJECT_ID: 'prj_demo',
    VERCEL_PROJECT_PRODUCTION_URL: host,
    GUIDE_STAGING_ORIGIN: 'https://' + host,
    GUIDE_PG_ENV: 'staging',
    GUIDE_PG_ID: 'id',
    GUIDE_PG_URL: 'db',
    GUIDE_STAFF_MFA_KEY: 'mfa',
    GUIDE_BLOB_READ_WRITE_TOKEN: 'blob',
  }
  const before = process.env.VERCEL_OIDC_TOKEN
  process.env.VERCEL_OIDC_TOKEN = randomUUID()
  t.after(() => {
    if (before === undefined) delete process.env.VERCEL_OIDC_TOKEN
    else process.env.VERCEL_OIDC_TOKEN = before
  })
  let status
  t.mock.method(globalThis, 'fetch', async () => Response.json(status))
  for (status of [
    { campus: 'kisakallio', ready: true, recipientHash: '0'.repeat(64) },
    { campus: 'pajulahti', ready: false },
    { campus: 'pajulahti', ready: true },
  ]) {
    const mail = klubiMail(env)
    await mail.refresh()
    assert.equal(mail.real, null)
    assert.equal(mail.accepts(settings.GUIDE_KLUBI_RECIPIENT), false)
    assert.equal(mail.service, status.ready ? 'unavailable' : 'pending')
  }
})

test('Service package excludes guide, database, administration and recovery code', () => {
  const path = execFileSync(process.execPath, ['scripts/build-klubi-mail.js'], { encoding: 'utf8' }).trim()
  const files = readdirSync(path, { recursive: true })
    .map((f) => f.replaceAll('\\', '/'))
    .sort()
  assert.deepEqual(files, [
    'api',
    'api/klubi.js',
    'check.js',
    'klubiTemplates.js',
    'package-lock.json',
    'package.json',
    'vercel.json',
  ])
  const read = (f) => JSON.parse(readFileSync(path + '/' + f))
  assert.deepEqual(Object.keys(read('package.json').dependencies).sort(), ['jose', 'zod'])
  const cfg = read('vercel.json')
  assert.deepEqual(cfg.regions, ['fra1'])
  assert.equal(cfg.buildCommand, 'node check.js')
  assert.equal(cfg.git.deploymentEnabled, false)
})
