import test from 'node:test'
import assert from 'node:assert/strict'
import { automaticRevision, applicationChange, awaitChecks, reviewRun } from '../scripts/preview-run.js'

const repo = 'HomeTeamHeroes/3k-guests'
const base = '1'.repeat(40)
const head = '2'.repeat(40)
const owner = { id: 17 }
const repository = { full_name: repo, id: 123, owner }
const run = {
  id: 1234,
  name: 'Guestbook review',
  path: '.github/workflows/review.yml',
  event: 'pull_request',
  conclusion: 'success',
  head_branch: 'review',
  head_sha: head,
  head_repository: repository,
  actor: owner,
  triggering_actor: owner,
}
const checks = ['Guestbook tests', 'PostgreSQL guide workflows'].map((name, i) => ({
  name, conclusion: 'SUCCESS', detailsUrl: 'https://github.com/' + repo + '/actions/runs/1234/job/' + (i + 1),
}))
const pr = {
  state: 'OPEN', headRefName: 'review', headRefOid: head, baseRefName: 'main', baseRefOid: base,
  mergeStateStatus: 'CLEAN', isDraft: false, isCrossRepository: false, autoMergeRequest: null,
  statusCheckRollup: [
    ...checks, { context: 'Vercel', state: 'SUCCESS' },
    { name: 'Vercel Preview Comments', conclusion: 'SUCCESS' },
  ],
}

test('only the owner’s successful same-repository review run selects the staging source', () => {
  const select = (workflow_run) => reviewRun({ repository, workflow_run })
  assert.equal(select(run), head)
  for (const change of [
    { event: 'push' }, { conclusion: 'failure' }, { conclusion: 'cancelled' },
    { head_branch: 'main' }, { head_sha: 'review' }, { actor: { id: 100 } },
    { triggering_actor: { id: 100 } }, { head_repository: { ...repository, id: 456 } },
    { actor: null }, { triggering_actor: null }, { head_repository: null },
    { path: '.github/workflows/unrelated.yml' }, { name: 'Other' }, { id: undefined },
  ]) assert.throws(() => select({ ...run, ...change }))
  assert.throws(() => reviewRun({ repository: { ...repository, full_name: 'other/repo' }, workflow_run: run }))
  assert.throws(() => reviewRun({ repository: { ...repository, owner: null }, workflow_run: run }))
})

test('both CI jobs must belong to this exact run, head and base, with all checks complete', () => {
  const verify = (change) => automaticRevision({ ...pr, ...change }, run, base)
  verify({})
  for (const change of [
    { state: 'MERGED' }, { headRefOid: base }, { baseRefOid: head }, { isDraft: true },
    { headRefName: 'other' }, { baseRefName: 'review' },
    { isCrossRepository: true }, { autoMergeRequest: {} }, { mergeStateStatus: 'BLOCKED' },
    { statusCheckRollup: checks },
    { statusCheckRollup: [...pr.statusCheckRollup, { conclusion: 'FAILURE' }] },
    { statusCheckRollup: [...pr.statusCheckRollup, { conclusion: 'CANCELLED' }] },
    { statusCheckRollup: pr.statusCheckRollup.with(0, { ...checks[0], detailsUrl: null }) },
    ...pr.statusCheckRollup.map((missing) => ({
      statusCheckRollup: pr.statusCheckRollup.filter((check) => check !== missing),
    })),
    ...checks.map((check, i) => ({
      statusCheckRollup: pr.statusCheckRollup.with(i, {
        ...check, detailsUrl: check.detailsUrl.replace('1234/', '12345/'),
      }),
    })),
  ]) assert.throws(() => verify(change))
})

test('a change of head or base ends the wait even if Vercel is still pending', async () => {
  for (const change of [{ headRefOid: '3'.repeat(40) }, { baseRefOid: '4'.repeat(40) }]) {
    const pending = { ...pr, statusCheckRollup: checks }
    const states = [pending, { ...pending, ...change }, pr]
    let pauses = 0
    await assert.rejects(
      awaitChecks(() => states.shift(), run, base, async () => { pauses++ }),
      /checked review PR|current main revision/,
    )
    assert.equal(pauses, 1)
  }
})

test('planning waits for pending Vercel results with a bound and stops on failure or a new head', async () => {
  const pending = { ...pr, statusCheckRollup: checks }
  const states = [pending, { ...pr, mergeStateStatus: 'UNKNOWN' }, pr]
  let pauses = 0
  const pause = async () => { pauses++ }
  await awaitChecks(() => states.shift(), run, base, pause)
  assert.equal(pauses, 2)
  await assert.rejects(awaitChecks(() => ({ ...pending, headRefOid: base }), run, base, pause))
  const failed = { ...pending, statusCheckRollup: [{ conclusion: 'FAILURE' }] }
  await assert.rejects(awaitChecks(() => failed, run, base, pause))
  assert.equal(pauses, 2)
  await assert.rejects(awaitChecks(() => pending, run, base, pause))
  assert.equal(pauses, 26)
})

test('the backup, verifier and mail packages require coordinated releases', () => {
  for (const path of [
    'imageStorage.js', 'postgres/archive.js', 'postgres/media.js', 'postgres/previewBackupImages.js',
    'scripts/build-preview-verifier.js', 'scripts/build-klubi-mail.js', 'scripts/klubi-mail.js',
    'scripts/klubi-mail-check.js', 'klubiTemplates.js',
  ]) assert.throws(() => applicationChange([path]), path)
})

test('skip documentation and tests alone, require coordination for sensitive changes', () => {
  const docsAndTests = ['tests/phone-demo.js', 'ops/STAGING.md', 'README.md']
  assert.equal(applicationChange(docsAndTests), false)
  for (const workflow of ['review', 'pages', 'neon-proof', 'paired-preview']) {
    assert.throws(
      () => applicationChange([...docsAndTests, '.github/workflows/' + workflow + '.yml']),
      /Inspect packaging, deployment or workflow changes separately/,
    )
  }
  assert.equal(applicationChange(['MODERNIZATION_PLAN.md', 'src/CouponWallet.jsx']), true)
  assert.equal(applicationChange(['src/Admin.jsx', 'postgres/staff.js']), true)
  for (const path of [
    'postgres/outbox.js', 'postgres/shared.sql', 'postgres/store.js', 'scripts/build-staging.js',
    'scripts/preview.js', 'scripts/preview-policy.js', '.github/workflows/review.yml', 'package.json',
    'package-lock.json', 'vercel.json', 'vite.config.js', 'deployment.js', 'staging.js',
    'scripts/build-worker.js', 'postgres/scheduled.js',
  ]) assert.throws(() => applicationChange(['src/Admin.jsx', path]), path)
})
