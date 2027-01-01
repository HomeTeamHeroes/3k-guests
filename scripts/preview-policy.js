// Only the protected guide has a routine publishing path. No project override.
export const project = 'pajulahti-guide-stg-1228'
export const scope = 'jussi-saarinens-projects'
export const host = project + '.vercel.app'
export const guides = [project, 'kisakallio-guide-stg-1228']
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

const cronJobs = {
  guide: null,
  outbox: { path: '/api/cron', schedule: '0 7 * * *' },
  backup: { path: '/api/backup', schedule: '0 0 * * *' },
  verify: { path: '/api/verify', schedule: '10 0 * * *' },
}
const sharedKeys = ['GUIDE_KLUBI_URL', 'GUIDE_KLUBI_MFA_KEY']
function sharedSettings(envs, service) {
  const values = envs.filter((e) => sharedKeys.includes(e.key))
  if (!values.length && service !== 'guide') return []
  if (
    service !== 'guide' ||
    new Set(values.map((e) => e.key)).size !== sharedKeys.length ||
    values.some((e) => e.type !== 'sensitive' || e.customEnvironmentIds?.length)
  )
    throw Error('Check shared Klubi settings')
  return sharedKeys
}
function rejectMailSettings(envs) {
  if (envs.some(e => /BREVO|^GUIDE_KLUBI_(FROM|RECIPIENT)$|^KLUBI_MAIL_/.test(e.key)))
    throw Error('Keep delivery credentials in the protected mail project')
}

export function checkCampusPair(service, pajulahti, kisakallio) {
  const job = cronJobs[service]
  const settings = [pajulahti, kisakallio].map((p, index) => {
    const campus = index ? 'kisakallio' : 'pajulahti'
    const name = campus + '-' + service + '-stg-1228'
    const config = p.resourceConfig
    const active = p.targets?.production
    const jobs = p.crons?.definitions ?? []
    if (
      !Object.hasOwn(cronJobs, service) ||
      p.name !== name ||
      p.link ||
      p.ssoProtection?.deploymentType !== 'all' ||
      Object.keys(p.protectionBypass ?? {}).length ||
      config?.functionDefaultRegions?.join() !== 'fra1' ||
      p.nodeVersion !== '24.x' ||
      active?.readyState !== 'READY' ||
      !/^[a-f0-9]{40}$/.test(active.meta?.rehearsalSha) ||
      jobs.length !== (job ? 1 : 0) ||
      (job &&
        (jobs[0].path !== job.path ||
          jobs[0].schedule !== job.schedule ||
          p.crons.disabled ||
          p.crons.enabled === false))
    )
      throw Error('Check runtime, protection and schedule for ' + name)

    // Validate scopes before excluding the campus selector and historical receipt metadata.
    const keys = new Set(p.env?.map((e) => e.key))
    rejectMailSettings(p.env ?? [])
    sharedSettings(p.env ?? [], service)
    if (
      !keys.size ||
      keys.size !== p.env.length ||
      p.env.some((e) => e.target?.join() !== 'production' || e.gitBranch || e.customEnvironmentIds?.length) ||
      ((index || service === 'verify') && !keys.has('GUIDE_PREVIEW_CAMPUS'))
    )
      throw Error('Check environment scopes for ' + name)
    if (service === 'verify' && (
      !keys.has('GUIDE_VERIFIER_PROJECT_ID') ||
      p.env.some((e) => e.type !== 'sensitive' || /BLOB|URL|RECOVERY_KEY/.test(e.key))
    ))
      throw Error('Check verifier credentials for ' + name)
    keys.delete('GUIDE_PREVIEW_CAMPUS')
    if (service === 'backup') {
      const previous = keys.delete('GUIDE_PREVIOUS_RELEASE')
      const transition = keys.delete('GUIDE_RELEASE_FROM')
      if (previous !== transition) throw Error('Check backup release history for ' + name)
    }
    return {
      team: p.accountId,
      framework: p.framework,
      fluid: config.fluid,
      memory: config.functionDefaultMemoryType,
      timeout: config.functionDefaultTimeout,
      environment: p.env
        .filter((entry) => keys.has(entry.key))
        .map(({ key, type }) => key + ':' + type)
        .sort()
        .join(','),
    }
  })
  for (const key of Object.keys(settings[0])) {
    if (settings[0][key] !== settings[1][key]) throw Error('Campus mismatch for ' + service + ' ' + key)
  }
  return [pajulahti, kisakallio].map((p) => p.targets.production.meta.rehearsalSha)
}

export function previewTarget(p, domains, envs, name = project) {
  const active = p.targets?.production
  rejectMailSettings(envs)
  const expected = new Set([...allowed, ...sharedSettings(envs, 'guide')])
  if (name === guides[1]) expected.add('GUIDE_PREVIEW_CAMPUS')
  if (
    !guides.includes(name) ||
    p.name !== name ||
    !/^prj_[a-zA-Z0-9]+$/.test(p.id) ||
    !/^team_[a-zA-Z0-9]+$/.test(p.accountId) ||
    p.link ||
    p.ssoProtection?.deploymentType !== 'all' ||
    Object.keys(p.protectionBypass ?? {}).length ||
    p.resourceConfig?.functionDefaultRegions?.join() !== 'fra1' ||
    p.nodeVersion !== '24.x' ||
    p.crons?.definitions?.length ||
    domains.length !== 1 ||
    domains[0].name !== name + '.vercel.app' ||
    domains[0].redirect ||
    !active?.id ||
    !/^[a-f0-9]{40}$/.test(active.meta?.rehearsalSha) ||
    envs.length !== expected.size ||
    new Set(envs.map((e) => e.key)).size !== expected.size ||
    envs.some((e) => !expected.has(e.key) || e.target?.join() !== 'production' || e.gitBranch)
  )
    throw Error('Check the protected preview project, domain and environment scopes')
  return { name, host: domains[0].name, id: p.id, team: p.accountId, active: active.id, sha: active.meta.rehearsalSha }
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
    !guides.includes(target.name) ||
    d.name !== target.name ||
    d.readyState !== 'READY' ||
    d.target !== 'production' ||
    d.regions?.join() !== 'fra1' ||
    d.meta?.rehearsalSha !== sha ||
    d.alias?.length ||
    d.crons?.length ||
    !/^dpl_[a-zA-Z0-9]+$/.test(d.id) ||
    !d.url?.startsWith(target.name + '-') ||
    !/^[a-z0-9-]+\.vercel\.app$/.test(d.url)
  )
    throw Error('Check the staged preview before assigning its address')
}

export async function promotePair(candidates, sha, { inspect, promote, protectedUrl, check, current }) {
  if (
    candidates.length !== guides.length ||
    candidates.some(({ target }, i) => target.name !== guides[i]) ||
    candidates[0].target.team !== candidates[1].target.team
  ) throw Error('Expected both protected guides')
  const unchanged = (t) => JSON.stringify(inspect(t.name)) === JSON.stringify(t)
  const attempted = []
  try {
    for (const { target, id } of candidates) {
      if (!unchanged(target) || !current()) throw Error('Preview changed before promotion')
      attempted.push({ target, id })
      await promote(target, id)
      const active = inspect(target.name)
      if (active.active !== id || active.sha !== sha) throw Error('Check active preview')
      await protectedUrl(target.host)
    }
    check()
    if (!current() || candidates.some(({ target, id }) => inspect(target.name).active !== id))
      throw Error('Staff deployment changed during promotion')
  } catch (error) {
    // Restore only candidates promoted by this run. Never replace a concurrent release.
    let restored = true
    for (const { target, id } of attempted.reverse()) {
      try {
        if (inspect(target.name).active === id) await promote(target, target.active)
        if (!unchanged(target)) restored = false
      } catch {
        restored = false
      }
    }
    if (!restored) throw Error('Check both staff addresses immediately. Rollback could not be verified.')
    throw error
  }
}

export function appOnly(changes) {
  const coordinated = new Set([
    'postgres/migrate.js',
    'postgres/store.js',
    'postgres/outbox.js',
    'postgres/scheduled.js',
    'scripts/build-worker.js',
    'scripts/cron.js',
    'scripts/backup-cron.js',
    'scripts/build-backup.js',
    'scripts/build-preview-verifier.js',
    'scripts/preview-verifier.js',
    'scripts/build-klubi-mail.js',
    'scripts/klubi-mail.js',
    'scripts/klubi-mail-check.js',
    'klubiTemplates.js',
    'imageStorage.js',
    'postgres/archive.js',
    'postgres/media.js',
    'postgres/previewBackupImages.js',
    'postgres/backupSchedule.js',
    'postgres/recovery.js',
    'src/guestDay.js',
  ])
  if (changes.some((s) => coordinated.has(s) || /^postgres\/.*\.sql$/.test(s)))
    throw Error('Coordinate database and worker changes with the recovery operator')
}
