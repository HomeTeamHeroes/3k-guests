import test from 'node:test'
import assert from 'node:assert/strict'
import {
  appOnly,
  checkCampusPair,
  host,
  guides,
  promotePair,
  project,
  previewCandidate,
  previewTarget,
  testedRevision,
} from '../scripts/preview-policy.js'

const sha = 'a'.repeat(40)
const merge = 'b'.repeat(40)
const p = {
  name: project,
  id: 'prj_example',
  accountId: 'team_example',
  ssoProtection: { deploymentType: 'all' },
  resourceConfig: { functionDefaultRegions: ['fra1'] },
  nodeVersion: '24.x',
  targets: { production: { id: 'dpl_old', meta: { rehearsalSha: sha } } },
}
const variables = [
  'GUIDE_STAGING_ORIGIN',
  'GUIDE_STAGING_PROJECT_ID',
  'GUIDE_PG_ENV',
  'GUIDE_PG_ID',
  'GUIDE_PG_URL',
  'GUIDE_STAFF_MFA_KEY',
  'GUIDE_BLOB_READ_WRITE_TOKEN',
  'SURVEY_QUEUE_PAUSED',
  'GUIDE_KLUBI_URL',
  'GUIDE_KLUBI_MFA_KEY',
].map((key) => ({ key, type: 'sensitive', target: ['production'] }))
const domains = [{ name: host }]

test('the adopted guides cannot both drop shared accounts and still pass the publication checks', () => {
  const pair = (env) => guides.map((name, i) => ({
    ...p, name,
    targets: { production: { readyState: 'READY', meta: { rehearsalSha: sha } } },
    env: i ? [...env, { key: 'GUIDE_PREVIEW_CAMPUS', type: 'sensitive', target: ['production'] }] : env,
  }))
  assert.deepEqual(checkCampusPair('guide', ...pair(variables)), [sha, sha])
  for (const invalid of [
    variables.slice(0, -2), variables.slice(0, -1),
    variables.with(-1, { ...variables.at(-1), type: 'encrypted' }),
  ]) {
    assert.throws(() => checkCampusPair('guide', ...pair(invalid)), /shared Klubi/)
    assert.throws(() => previewTarget(p, domains, invalid), /shared Klubi/)
  }
})

test('both outboxes run once each morning, separately from backups and verification', () => {
  const job = { path: '/api/cron', schedule: '0 7 * * *' }
  const pair = ['pajulahti', 'kisakallio'].map((campus) => ({
    ...p,
    name: campus + '-outbox-stg-1228',
    crons: { definitions: [job] },
    targets: { production: { readyState: 'READY', meta: { rehearsalSha: sha } } },
    env: ['GUIDE_PREVIEW_CAMPUS', 'GUIDE_PG_URL', 'CRON_SECRET', 'SURVEY_QUEUE_PAUSED'].map((key) => ({
      key, type: 'encrypted', target: ['production'],
    })),
  }))
  assert.deepEqual(checkCampusPair('outbox', ...pair), [sha, sha])
  for (const definitions of [
    [], [job, job], [{ ...job, schedule: '0,30 * * * *' }], [{ ...job, schedule: '0 0 * * *' }],
    [{ ...job, schedule: '10 0 * * *' }], [{ ...job, path: '/api/backup' }],
  ]) {
    for (const campus of [0, 1]) {
      const changed = pair.with(campus, { ...pair[campus], crons: { definitions } })
      assert.throws(() => checkCampusPair('outbox', ...changed), /schedule/)
    }
  }
})

test('both verifiers must have one daily check after the midnight writer', () => {
  const job = { path: '/api/verify', schedule: '10 0 * * *' }
  const pair = ['pajulahti', 'kisakallio'].map((campus) => ({
    ...p,
    name: campus + '-verify-stg-1228',
    crons: { definitions: [job] },
    targets: { production: { readyState: 'READY', meta: { rehearsalSha: sha } } },
    env: ['GUIDE_PREVIEW_CAMPUS', 'GUIDE_VERIFIER_PROJECT_ID', 'CRON_SECRET'].map((key) => ({
      key, type: 'sensitive', target: ['production'],
    })),
  }))
  assert.deepEqual(checkCampusPair('verify', ...pair), [sha, sha])
  for (const definitions of [
    [], [job, job], [{ ...job, schedule: '*/5 * * * *' }], [{ ...job, schedule: '0 0 * * *' }],
    [{ ...job, path: '/api/backup' }],
  ]) {
    for (const campus of [0, 1]) {
      const changed = pair.with(campus, { ...pair[campus], crons: { definitions } })
      assert.throws(() => checkCampusPair('verify', ...changed), /schedule/)
    }
  }
  const unsafe = pair.map((target) => ({
    ...target,
    env: [...target.env, { key: 'GUIDE_PG_URL', type: 'sensitive', target: ['production'] }],
  }))
  assert.throws(() => checkCampusPair('verify', ...unsafe), /credentials/)
})

test('Campus checks distinguish isolated backup history from operational drift', () => {
  const backup = {
    ...p,
    name: 'pajulahti-backup-stg-1228',
    crons: { definitions: [{ path: '/api/backup', schedule: '0 0 * * *' }] },
    targets: { production: { readyState: 'READY', meta: { rehearsalSha: sha } } },
    env: ['CRON_SECRET', 'GUIDE_RELEASE', 'GUIDE_PREVIOUS_RELEASE', 'GUIDE_RELEASE_FROM'].map(
      (key) => ({ key, type: 'sensitive', target: ['production'], value: 'private-a' }),
    ),
  }
  const other = {
    ...backup,
    name: 'kisakallio-backup-stg-1228',
    targets: { production: { readyState: 'READY', meta: { rehearsalSha: merge } } },
    env: ['GUIDE_PREVIEW_CAMPUS', 'GUIDE_RELEASE', 'CRON_SECRET'].map((key) => ({
      key,
      type: 'sensitive',
      target: ['production'],
      value: 'private-b',
    })),
  }
  assert.deepEqual(checkCampusPair('backup', backup, other), [sha, merge])
  for (const change of [
    { name: 'kisakallio-backup-production' },
    { crons: {} },
    { crons: { definitions: [{ path: '/api/backup', schedule: '0 * * * *' }] } },
    { crons: { definitions: [{ path: '/api/backup', schedule: '0,30 * * * *' }] } },
    { crons: { ...other.crons, disabled: true } },
    { ssoProtection: { deploymentType: 'preview' } },
    { resourceConfig: { ...p.resourceConfig, functionDefaultTimeout: 45 } },
    { env: other.env.slice(1) },
    { env: other.env.slice(0, 2) },
    { env: [...other.env, backup.env[2]] },
    { env: other.env.map((entry) => (entry.key === 'CRON_SECRET' ? { ...entry, type: 'encrypted' } : entry)) },
    { env: [{ ...other.env[0], target: ['preview'] }, ...other.env.slice(1)] },
  ])
    assert.throws(
      () => checkCampusPair('backup', backup, { ...other, ...change }),
      /^Error: (Check|Campus mismatch)[^\n]*$/,
    )
})

test('Preview publication is restricted to the protected guide and its isolated environment', () => {
  assert.equal(previewTarget(p, domains, variables).id, p.id)
  const mail = ['GUIDE_KLUBI_BREVO_API', 'GUIDE_KLUBI_BREVO_KEY', 'GUIDE_KLUBI_FROM', 'GUIDE_KLUBI_RECIPIENT'].map(
    (key) => ({ key, target: ['production'], type: 'sensitive' }),
  )
  assert.throws(() => previewTarget(p, domains, [...variables, ...mail]), /mail project/)
  assert.throws(() => previewTarget(p, domains, [...variables, mail[0]]))
  assert.throws(() => previewTarget(p, domains, [...variables, ...mail.map((e) => ({ ...e, type: 'plain' }))]))
  for (const change of [
    { name: 'pajulahti-guide-production' },
    { name: 'pajulahti-backup-stg-1228' },
    { name: '3k-guests' },
    { link: { type: 'github' } },
    { ssoProtection: { deploymentType: 'preview' } },
    { protectionBypass: { example: {} } },
    { resourceConfig: { functionDefaultRegions: ['iad1'] } },
    { crons: { definitions: [{ path: '/api/cron' }] } },
    { targets: {} },
  ])
    assert.throws(() => previewTarget({ ...p, ...change }, domains, variables))
  for (const list of [
    [],
    [...domains, { name: 'example.org' }],
    [{ name: host, redirect: 'example.org' }],
  ])
    assert.throws(() => previewTarget(p, list, variables))
  for (const extra of [
    { key: 'SURVEY_SMTP_HOST' },
    { key: 'GUIDE_OPERATOR_URL' },
    { key: 'GUIDE_BACKUP_URL' },
    { ...variables[0], target: ['production', 'preview'] },
    { ...variables[0], gitBranch: 'review' },
    variables[1],
  ])
    assert.throws(() => previewTarget(p, domains, [extra, ...variables.slice(1)]))
})

test('both staff addresses require their own project, domain and campus scope', () => {
  const name = 'kisakallio-guide-stg-1228'
  const second = { ...p, name, id: 'prj_second' }
  const address = [{ name: name + '.vercel.app' }]
  const keys = [...variables, { key: 'GUIDE_PREVIEW_CAMPUS', target: ['production'] }]
  const target = previewTarget(second, address, keys, name)
  assert.equal(target.host, address[0].name)
  assert.throws(() => previewTarget(second, domains, keys, name))
  assert.throws(() => previewTarget(second, address, variables, name))
  assert.throws(() => previewTarget(p, address, keys, name))
  assert.throws(() => previewTarget(p, domains, keys, project))
  const d = {
    name, projectId: target.id, ownerId: target.team, readyState: 'READY', regions: ['fra1'],
    target: 'production', meta: { rehearsalSha: merge }, id: 'dpl_second', url: name + '-123.vercel.app',
  }
  previewCandidate(d, target, merge)
  assert.throws(() => previewCandidate(d, previewTarget(p, domains, variables), merge))
  assert.throws(() => previewCandidate({ ...d, url: project + '-123.vercel.app' }, target, merge))
  assert.throws(() => appOnly(['scripts/backup-cron.js']))
})

test('paired promotion rolls back a partial switch and preserves concurrent releases', async () => {
  for (const mode of ['success', 'failure', 'concurrent', 'stale-first', 'stale-second', 'stale-final']) {
    const candidates = guides.map((name, i) => ({
      target: { name, active: 'old' + i, sha, team: p.accountId }, id: 'new' + i,
    }))
    const active = new Map(candidates.map(({ target }) => [target.name, target]))
    let guard = 0
    const promotions = []
    const run = promotePair(candidates, merge, {
      current: () => mode !== ['stale-first', 'stale-second', 'stale-final'][guard++],
      inspect: (name) => active.get(name),
      promote: (target, id) => {
        promotions.push(id)
        if (id === 'new1' && (mode === 'failure' || mode === 'concurrent')) {
          if (mode === 'concurrent') active.set(guides[0], { active: 'other' })
          throw Error('promotion failed')
        }
        active.set(target.name, id === target.active ? target : { ...target, active: id, sha: merge })
      },
      protectedUrl: async () => {},
      check: () => {},
    })
    if (mode === 'success') await run
    else if (mode.startsWith('stale')) {
      await assert.rejects(run, /changed/)
      assert.deepEqual(promotions, {
        'stale-first': [],
        'stale-second': ['new0', 'old0'],
        'stale-final': ['new0', 'new1', 'old1', 'old0'],
      }[mode])
    } else await assert.rejects(run, mode === 'failure' ? /promotion failed/ : /Rollback/)
    const expected = mode === 'success' ? ['new0', 'new1'] : [mode === 'concurrent' ? 'other' : 'old0', 'old1']
    assert.deepEqual(guides.map((name) => active.get(name).active), expected)
  }
})

test('Only the latest checked review revision or its matching merge is eligible', () => {
  const checks = [
    { name: 'Guestbook tests', conclusion: 'SUCCESS' },
    { name: 'PostgreSQL guide workflows', conclusion: 'SUCCESS' },
    { context: 'Vercel', state: 'SUCCESS' },
    { name: 'Vercel Preview Comments', conclusion: 'SUCCESS' },
  ]
  const pr = {
    headRefName: 'review',
    headRefOid: sha,
    baseRefName: 'main',
    state: 'OPEN',
    isDraft: false,
    isCrossRepository: false,
    mergeStateStatus: 'CLEAN',
    statusCheckRollup: checks,
  }
  testedRevision(pr, sha, [])
  const done = { ...pr, state: 'MERGED', mergeCommit: { oid: merge } }
  testedRevision(done, merge, ['base', sha])
  assert.throws(() => testedRevision(done, merge, ['base', merge]))
  assert.throws(() => testedRevision(pr, merge, []))
  for (const bad of [
    { state: 'CLOSED' },
    { isDraft: true },
    { isCrossRepository: true },
    { headRefName: 'main' },
    { mergeStateStatus: 'BLOCKED' },
    { statusCheckRollup: checks.slice(1) },
    { statusCheckRollup: [...checks, { name: 'other', conclusion: 'FAILURE' }] },
    { statusCheckRollup: [...checks, { name: 'other', conclusion: '' }] },
  ])
    assert.throws(() => testedRevision({ ...pr, ...bad }, sha, []))
})

test('Reject a substituted candidate and keep coordinated upgrades out of app-only releases', () => {
  const target = previewTarget(p, domains, variables)
  const d = {
    name: project,
    projectId: target.id,
    ownerId: target.team,
    readyState: 'READY',
    regions: ['fra1'],
    target: 'production',
    meta: { rehearsalSha: merge },
    id: 'dpl_new',
    url: project + '-123.vercel.app',
  }
  previewCandidate(d, target, merge)
  for (const change of [
    { projectId: 'prj_other' },
    { ownerId: 'team_other' },
    { readyState: 'ERROR' },
    { target: 'preview' },
    { regions: ['iad1'] },
    { alias: ['example.org'] },
    { meta: { rehearsalSha: sha } },
    { url: d.url + '.example.org' },
    { crons: [{ path: '/api/backup' }] },
  ])
    assert.throws(() => previewCandidate({ ...d, ...change }, target, merge))
  appOnly(['src/main.jsx', 'ops/STAGING.md'])
  for (const path of [
    'postgres/schema.sql',
    'postgres/store.js',
    'postgres/migrate.js',
    'postgres/outbox.js',
    'scripts/cron.js',
    'src/guestDay.js',
  ])
    assert.throws(() => appOnly(['src/main.jsx', path]))
})
