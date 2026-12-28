import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { postgresConfig } from './store.js'
import { productionRole, productionStore } from './productionStore.js'
import { installProduction } from './production.js'
import { backupWindow, scheduledBackup, readPoint, checkSchedule } from './backupSchedule.js'
import { backup, recovery } from './recovery.js'
import { privateImages } from '../imageStorage.js'

const half = 1800000
const fields = {
  writer: ['GUIDE_BACKUP_URL', 'GUIDE_BACKUP_RECIPIENT', 'GUIDE_BLOB_READ_WRITE_TOKEN'],
  verify: ['GUIDE_RECEIPTS'],
  restore: [
    'GUIDE_RECEIPTS',
    'GUIDE_RESTORE_URL',
    'GUIDE_RESTORE_PROJECT',
    'GUIDE_RESTORE_BRANCH',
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

function requireScope(ok) {
  if (!ok) throw Error('Unexpected production recovery scope')
}

export function recoveryConfig(env, action) {
  requireScope(Object.hasOwn(fields, action))
  const required = [...common, ...fields[action]]
  const allowed = new Set([...required, 'GUIDE_PREVIOUS_RELEASE', 'GUIDE_RELEASE_FROM'])
  requireScope(
    required.every((k) => env[k]) &&
      !Object.keys(env).some(
        (k) =>
          /^(GUIDE_|VERCEL|DATA_DIR$|DATABASE_URL$|POSTGRES_|SURVEY_|CRON_SECRET|BLOB_)/.test(k) &&
          !allowed.has(k),
      ),
  )
  const { GUIDE_PG_ID: source, GUIDE_SOURCE_PROJECT: project, GUIDE_SOURCE_BRANCH: branch } = env
  const reader = productionRole(source, 'backup')
  requireScope(
    env.GUIDE_PG_ENV === 'production' &&
      env.SURVEY_QUEUE_PAUSED === '1' &&
      env.GUIDE_R2_BUCKET === 'pajulahti-recovery-production' &&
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
          env.GUIDE_RESTORE_PROJECT !== project &&
          env.GUIDE_RESTORE_BRANCH !== branch,
      )
  }
  return { ...backupWindow(env), source, project, branch, key: env.GUIDE_BACKUP_SIGNING_KEY }
}

// The monitor's private disk holds the independent copy used for selection.
// Never choose a restore set from an object listing or accept a stale fallback.
function receiptPath(dir, ms) {
  requireScope(Number.isSafeInteger(ms) && ms > 0 && ms % half === 0)
  return join(dir, String(ms) + '.json')
}
export async function recordPoint(opts, dir) {
  const { latest, ageMinutes } = await checkSchedule(opts)
  const ms = Math.floor(Date.parse(latest.snapshot) / half) * half
  const path = receiptPath(dir, ms)
  const data = JSON.stringify(latest)
  try {
    await writeFile(path, data, { flag: 'wx', mode: 0o600 })
  } catch (error) {
    if (error.code !== 'EEXIST' || (await readFile(path, 'utf8')) !== data) throw error
  }
  return { slot: new Date(ms).toISOString(), ageMinutes }
}

export async function restorePoint({ opts, dir, slot, target, identity, imagesFor }) {
  requireScope(target.project !== opts.project && target.branch !== opts.branch)
  const ms = Date.parse(slot)
  requireScope(typeof slot === 'string' && slot.endsWith('Z') && ms <= Date.now())
  const trusted = await readFile(receiptPath(dir, ms), 'utf8')
  const point = await readPoint(opts, ms)
  requireScope(point && trusted === JSON.stringify(point))
  const restore = await recovery({
    archive: opts.archive,
    set: point.set,
    release: point.release,
    identity,
    imagesFor,
    expected: {
      source: opts.source,
      project: opts.project,
      branch: opts.branch,
      snapshot: point.snapshot,
      images: point.images,
      tables: point.tables,
    },
  })
  return installProduction({ ...target, restore })
}

export async function writePoint(env, opts) {
  const store = productionStore({ url: env.GUIDE_BACKUP_URL, id: opts.source, purpose: 'backup' })
  try {
    const source = await store.read((sql) => sql.get('SELECT neon_project,neon_branch FROM identity'))
    requireScope(source.neon_project === opts.project && source.neon_branch === opts.branch)
    return await scheduledBackup({
      ...opts,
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
