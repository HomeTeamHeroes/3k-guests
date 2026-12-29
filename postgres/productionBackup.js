import { postgresConfig } from './store.js'
import { productionRole, productionStore } from './productionStore.js'
import { backupWindow, scheduledBackup } from './backupSchedule.js'
import { backup } from './recovery.js'
import { privateImages } from '../imageStorage.js'
import { verifyProductionImages } from './productionImages.js'
import { productionCampus } from './productionCampus.js'

const fields = {
  writer: ['GUIDE_BACKUP_URL', 'GUIDE_BACKUP_RECIPIENT', 'GUIDE_BLOB_READ_WRITE_TOKEN', 'GUIDE_BLOB_ORIGIN'],
  verify: ['GUIDE_RECEIPTS'],
  restore: [
    'GUIDE_RECEIPTS',
    'GUIDE_RESTORE_URL',
    'GUIDE_RESTORE_PROJECT',
    'GUIDE_RESTORE_BRANCH',
    'GUIDE_SOURCE_BLOB_ORIGIN',
    'GUIDE_RESTORE_BLOB_ORIGIN',
    'GUIDE_RESTORE_BLOB_TOKEN',
    'GUIDE_RECOVERY_KEY_FILE',
  ],
}
const common = [
  'GUIDE_PG_ENV',
  'GUIDE_PG_ID',
  'GUIDE_SOURCE_PROJECT',
  'GUIDE_SOURCE_BRANCH',
  'GUIDE_RELEASE',
  'GUIDE_BACKUP_START',
  'GUIDE_BACKUP_STOP',
  'GUIDE_BACKUP_SIGNING_KEY',
  'GUIDE_R2_ACCOUNT',
  'GUIDE_R2_BUCKET',
  'GUIDE_R2_KEY',
  'GUIDE_R2_SECRET',
  'SURVEY_QUEUE_PAUSED',
]

export function requireScope(ok) {
  if (!ok) throw Error('Unexpected production recovery scope')
}

export function recoveryConfig(env, action, campus = productionCampus) {
  requireScope(Object.hasOwn(fields, action))
  const required = [...common, ...fields[action]]
  const allowed = new Set([
    ...required,
    'GUIDE_PREVIOUS_RELEASE',
    'GUIDE_RELEASE_FROM',
    'GUIDE_RELEASE_HISTORY',
  ])
  requireScope(
    required.every((k) => env[k]) &&
      !Object.keys(env).some(
        (k) =>
          /^(GUIDE_|VERCEL|DATA_DIR$|DATABASE_URL$|POSTGRES_|SURVEY_|CRON_SECRET|BLOB_)/.test(k) &&
          !allowed.has(k),
      ),
  )
  const { GUIDE_PG_ID: source, GUIDE_SOURCE_PROJECT: project, GUIDE_SOURCE_BRANCH: branch } = env
  const reader = productionRole(source, 'backup', campus)
  requireScope(
    env.GUIDE_PG_ENV === 'production' &&
      env.SURVEY_QUEUE_PAUSED === '1' &&
      env.GUIDE_R2_BUCKET === campus + '-recovery-production' &&
      /^[a-z0-9-]{5,80}$/.test(project) &&
      /^br-[a-z0-9-]{5,80}$/.test(branch),
  )
  if (action !== 'verify') {
    const url = new URL(action === 'writer' ? env.GUIDE_BACKUP_URL : env.GUIDE_RESTORE_URL)
    postgresConfig(url.href)
    requireScope(
      /^ep-[a-z0-9-]+\.(?:[a-z0-9-]+\.)?eu-central-1\.aws\.neon\.tech$/.test(url.hostname) &&
        !url.hostname.includes('-pooler.') &&
        url.pathname === '/neondb' &&
        url.password &&
        !url.port &&
        !url.hash,
    )
    if (action === 'writer') requireScope(url.username === reader)
    else
      requireScope(
        url.username === 'neondb_owner' &&
          env.GUIDE_SOURCE_BLOB_ORIGIN !== env.GUIDE_RESTORE_BLOB_ORIGIN &&
          [env.GUIDE_SOURCE_BLOB_ORIGIN, env.GUIDE_RESTORE_BLOB_ORIGIN].every((origin) =>
            /^https:\/\/[a-z0-9]+\.private\.blob\.vercel-storage\.com$/.test(origin),
          ) &&
          /^[a-z0-9-]{5,80}$/.test(env.GUIDE_RESTORE_PROJECT) &&
          /^br-[a-z0-9-]{5,80}$/.test(env.GUIDE_RESTORE_BRANCH) &&
          env.GUIDE_RESTORE_PROJECT !== project &&
          env.GUIDE_RESTORE_BRANCH !== branch,
      )
  }
  return { ...backupWindow(env), campus, source, project, branch, key: env.GUIDE_BACKUP_SIGNING_KEY }
}

export async function writePoint(env, opts, lookup) {
  const store = productionStore({
    url: env.GUIDE_BACKUP_URL,
    id: opts.source,
    purpose: 'backup',
    campus: opts.campus,
  })
  try {
    const source = await store.read((sql) => sql.get('SELECT neon_project,neon_branch FROM identity'))
    requireScope(source.neon_project === opts.project && source.neon_branch === opts.branch)
    await verifyProductionImages(env, lookup)
    return await scheduledBackup({
      ...opts,
      store,
      capture: () =>
        backup({
          store,
          archive: opts.archive,
          recipient: env.GUIDE_BACKUP_RECIPIENT,
          release: opts.release,
          images: privateImages(env.GUIDE_BLOB_READ_WRITE_TOKEN, opts.source),
        }),
    })
  } finally {
    await store.close()
  }
}
