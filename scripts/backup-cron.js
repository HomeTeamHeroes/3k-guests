import { timingSafeEqual } from 'node:crypto'
import { postgresStore } from '../postgres/store.js'
import { previewBackupImages } from '../postgres/previewBackupImages.js'
import { euArchive } from '../postgres/archive.js'
import { backup } from '../postgres/recovery.js'
import { backupWindow, scheduledBackup } from '../postgres/backupSchedule.js'

export async function run(env, clock = Date.now) {
  const {
    GUIDE_PG_ID: source,
    GUIDE_BACKUP_URL: url,
    GUIDE_BACKUP_RECIPIENT: recipient,
    GUIDE_BACKUP_PROJECT_ID: project,
    GUIDE_BACKUP_SIGNING_KEY: key,
    GUIDE_BLOB_STORE_ID: storeId,
  } = env
  const window = backupWindow(env)
  if (
    !project ||
    env.VERCEL_PROJECT_ID !== project ||
    env.VERCEL_ENV !== 'production' ||
    env.VERCEL_REGION !== 'fra1' ||
    env.GUIDE_PG_ENV !== 'staging' ||
    !source ||
    !url ||
    !recipient ||
    !storeId ||
    !key ||
    env.GUIDE_RECOVERY_KEY_FILE ||
    env.GUIDE_RESTORE_URL ||
    env.GUIDE_PG_URL ||
    env.GUIDE_MIGRATION_URL ||
    env.GUIDE_OPERATOR_URL ||
    env.SURVEY_SMTP_HOST ||
    env.GUIDE_STAFF_MFA_KEY
  )
    throw Error('Unexpected backup environment')
  const now = clock()
  if (now < window.start || now >= window.end) return { status: 'stopped' }
  const db = new URL(url)
  if (
    !db.hostname.endsWith('.eu-central-1.aws.neon.tech') ||
    db.hostname.includes('-pooler.') ||
    db.username !== 'guide_stage_backup'
  )
    throw Error('Use the direct staging backup login')
  if (now % 86400000 >= 1800000) throw Error('Outside the daily backup window')
  const archive = euArchive(env)
  let store
  try {
    store = postgresStore({ url, id: source, environment: 'staging', operator: true, backupReader: true })
    const result = await scheduledBackup({
      store,
      archive,
      source,
      ...window,
      key,
      clock: () => now,
      capture: async () => {
        const images = await previewBackupImages(env, source)
        const point = await backup({
          store, archive, images, recipient, release: window.release, selfContained: true,
        })
        return { ...point, blobAuth: images.auth }
      },
    })
    return {
      status: result.status,
      snapshot: result.point?.snapshot,
      tables: result.point?.tables,
      images: result.point?.images,
      blobAuth: result.point?.blobAuth,
    }
  } finally {
    archive.close()
    await store?.close()
  }
}
export default async function handle(req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method !== 'GET') return res.writeHead(405, { Allow: 'GET' }).end()
  const secret = process.env.CRON_SECRET
  const actual = Buffer.from(req.headers.authorization || '')
  const expected = Buffer.from('Bearer ' + secret)
  if (
    !secret ||
    secret.length < 32 ||
    actual.length !== expected.length ||
    !timingSafeEqual(expected, actual)
  )
    return res.writeHead(401).end()
  try {
    const result = await run(process.env)
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(result))
  } catch {
    res.writeHead(503).end()
  }
}
