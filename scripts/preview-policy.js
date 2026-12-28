// Only the protected guide has a routine publishing path. No project override.
export const project = 'pajulahti-guide-stg-1228'
export const scope = 'jussi-saarinens-projects'
export const host = project + '.vercel.app'
const allowed = new Set([
  'GUIDE_STAGING_ORIGIN',
  'GUIDE_STAGING_PROJECT_ID',
  'GUIDE_PG_ENV',
  'GUIDE_PG_ID',
  'GUIDE_PG_URL',
  'GUIDE_STAFF_MFA_KEY',
  'GUIDE_BLOB_READ_WRITE_TOKEN',
  'SURVEY_QUEUE_PAUSED',
])

export function previewTarget(p, domains, envs) {
  const active = p.targets?.production
  if (
    p.name !== project ||
    !/^prj_[a-zA-Z0-9]+$/.test(p.id) ||
    !/^team_[a-zA-Z0-9]+$/.test(p.accountId) ||
    p.link ||
    p.ssoProtection?.deploymentType !== 'all' ||
    Object.keys(p.protectionBypass ?? {}).length ||
    p.resourceConfig?.functionDefaultRegions?.join() !== 'fra1' ||
    p.nodeVersion !== '24.x' ||
    p.crons?.definitions?.length ||
    domains.length !== 1 ||
    domains[0].name !== host ||
    domains[0].redirect ||
    !active?.id ||
    !/^[a-f0-9]{40}$/.test(active.meta?.rehearsalSha) ||
    envs.length !== allowed.size ||
    new Set(envs.map((e) => e.key)).size !== allowed.size ||
    envs.some((e) => !allowed.has(e.key) || e.target?.join() !== 'production' || e.gitBranch)
  )
    throw Error('Check the protected preview project, domain and environment scopes')
  return { id: p.id, team: p.accountId, active: active.id, sha: active.meta.rehearsalSha }
}

export function testedRevision(pr, sha, parents) {
  const required = new Set([
    'Guestbook tests',
    'PostgreSQL guide workflows',
    'Vercel',
    'Vercel Preview Comments',
  ])
  for (const check of pr.statusCheckRollup) {
    if ((check.conclusion ?? check.state) !== 'SUCCESS') throw Error('PR checks incomplete')
    required.delete(check.name ?? check.context)
  }
  const matches =
    pr.state === 'OPEN'
      ? pr.headRefOid === sha && pr.mergeStateStatus === 'CLEAN'
      : pr.state === 'MERGED' && pr.mergeCommit?.oid === sha && parents[1] === pr.headRefOid
  if (
    !matches ||
    required.size ||
    pr.isDraft !== false ||
    pr.isCrossRepository !== false ||
    pr.headRefName !== 'review' ||
    pr.baseRefName !== 'main'
  )
    throw Error('Use a checked review PR or its exact merge')
}

export function previewCandidate(d, target, sha) {
  if (
    d.projectId !== target.id ||
    d.ownerId !== target.team ||
    d.name !== project ||
    d.readyState !== 'READY' ||
    d.target !== 'production' ||
    d.regions?.join() !== 'fra1' ||
    d.meta?.rehearsalSha !== sha ||
    d.alias?.length ||
    d.crons?.length ||
    !/^dpl_[a-zA-Z0-9]+$/.test(d.id) ||
    !d.url?.startsWith(project + '-') ||
    !/^[a-z0-9-]+\.vercel\.app$/.test(d.url)
  )
    throw Error('Check the staged preview before assigning its address')
}

export function appOnly(changes) {
  const coordinated = new Set([
    'postgres/migrate.js',
    'postgres/store.js',
    'postgres/outbox.js',
    'postgres/scheduled.js',
    'scripts/build-worker.js',
    'scripts/cron.js',
    'src/guestDay.js',
  ])
  if (changes.some((s) => coordinated.has(s) || /^postgres\/.*\.sql$/.test(s)))
    throw Error('Coordinate database and worker changes with the recovery operator')
}
