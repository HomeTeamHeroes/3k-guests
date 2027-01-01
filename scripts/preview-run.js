import { setTimeout as delay } from 'node:timers/promises'
import { appOnly, testedRevision } from './preview-policy.js'

export const repository = 'HomeTeamHeroes/3k-guests'

// Only the approved publisher on main can exchange a GitHub identity for
// staging access. Never take a deployment target or a command from a PR.
export function reviewRun({ repository: source, workflow_run: run }) {
  if (
    source?.full_name !== repository ||
    !source.id || !source.owner?.id ||
    run?.head_repository?.id !== source.id ||
    run.actor?.id !== source.owner.id ||
    run.triggering_actor?.id !== source.owner.id ||
    run.name !== 'Guestbook review' ||
    run.path !== '.github/workflows/review.yml' ||
    run.event !== 'pull_request' ||
    run.conclusion !== 'success' ||
    run.head_branch !== 'review' ||
    !Number.isSafeInteger(run.id) ||
    !/^[a-f0-9]{40}$/.test(run.head_sha)
  ) throw Error('Expected the owner’s successful review run in the same repository')
  return run.head_sha
}

export function automaticRevision(pr, run, base) {
  if (pr.state !== 'OPEN' || pr.autoMergeRequest || pr.baseRefOid !== base)
    throw Error('Expected an open review PR against the current main revision')
  testedRevision(pr, run.head_sha, [])
  const jobs = 'https://github.com/' + repository + '/actions/runs/' + run.id + '/job/'
  for (const name of ['Guestbook tests', 'PostgreSQL guide workflows']) {
    if (!pr.statusCheckRollup.some((check) => check.name === name && check.detailsUrl?.startsWith(jobs)))
      throw Error('Review checks do not match the triggering workflow run')
  }
}

// Guestbook review can finish before the independent Vercel checks. Only
// the initial plan may wait. Never wait through a changed head or failed job.
export async function awaitChecks(read, run, base, pause = delay) {
  for (let attempt = 0; ; attempt++) {
    const pr = read()
    const checks = pr.statusCheckRollup
    const state = (c) => c.conclusion || c.state
    const waiting = checks.some((c) => !state(c) || state(c) === 'PENDING') ||
      !checks.some((c) => c.context === 'Vercel') ||
      !checks.some((c) => c.name === 'Vercel Preview Comments') ||
      pr.mergeStateStatus === 'UNKNOWN'
    if (
      !waiting || attempt === 24 ||
      pr.state !== 'OPEN' || pr.isDraft || pr.isCrossRepository || pr.autoMergeRequest ||
      pr.baseRefOid !== base || pr.headRefOid !== run.head_sha ||
      checks.some((c) => state(c) && !['SUCCESS', 'PENDING'].includes(state(c)))
    ) return automaticRevision(pr, run, base)
    await pause(5000)
  }
}

export function applicationChange(paths) {
  appOnly(paths)
  const protectedFiles = [
    'package.json', 'package-lock.json', 'vercel.json', 'vite.config.js', 'deployment.js', 'staging.js',
    'scripts/build-staging.js', 'scripts/package-campus.js', 'postgres/productionCampus.js',
  ]
  if (paths.some((p) => protectedFiles.includes(p) || p.startsWith('.github/') || p.startsWith('scripts/preview')))
    throw Error('Inspect packaging, deployment or workflow changes separately before publishing')
  return paths.some((p) => !p.startsWith('tests/') && !p.endsWith('.md'))
}
