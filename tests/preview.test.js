import test from 'node:test'
import assert from 'node:assert/strict'
import {
  appOnly,
  host,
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
].map((key) => ({ key, target: ['production'] }))
const domains = [{ name: host }]

test('Preview publication is restricted to the protected guide and its isolated environment', () => {
  assert.equal(previewTarget(p, domains, variables).id, p.id)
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
