import { timingSafeEqual } from 'node:crypto'
import { postgresStore } from '../postgres/store.js'
import { privateImages } from '../imageStorage.js'
import { euArchive } from '../postgres/archive.js'
import { backup } from '../postgres/recovery.js'
import { scheduledBackup } from '../postgres/backupSchedule.js'

export async function run(env) {
  const {
    GUIDE_PG_ID: source,
    GUIDE_BACKUP_URL: url,
    GUIDE_RELEASE: release,
    GUIDE_BACKUP_RECIPIENT: recipient,
    GUIDE_BACKUP_PROJECT_ID: project,
    GUIDE_BACKUP_SIGNING_KEY: key,
    GUIDE_BLOB_READ_WRITE_TOKEN: token,
  } = env
  const start = Date.parse(env.GUIDE_BACKUP_START)
  const end = Date.parse(env.GUIDE_BACKUP_STOP)
  if (
    !project ||
    env.VERCEL_PROJECT_ID !== project ||
    env.VERCEL_ENV !== 'production' ||
    env.VERCEL_REGION !== 'fra1' ||
    env.GUIDE_PG_ENV !== 'staging' ||
    !source ||
    !url ||
    !recipient ||
    !token ||
    !key ||
    !release ||
    env.GUIDE_RECOVERY_KEY_FILE ||
    env.GUIDE_RESTORE_URL ||
    env.GUIDE_PG_URL ||
    env.GUIDE_MIGRATION_URL ||
    env.GUIDE_OPERATOR_URL ||
    env.SURVEY_SMTP_HOST ||
    env.GUIDE_STAFF_MFA_KEY ||
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    end <= start ||
    end - start > 7 * 86400000
  )
    throw Error('Unexpected backup environment')
  if (Date.now() < start || Date.now() >= end) return { status: 'stopped' }
  const db = new URL(url)
  if (
    !db.hostname.endsWith('.eu-central-1.aws.neon.tech') ||
    db.hostname.includes('-pooler.') ||
    db.username !== 'guide_stage_backup'
  )
    throw Error('Use the direct staging backup login')
  const archive = euArchive(env)
  let store
  try {
    store = postgresStore({ url, id: source, environment: 'staging', operator: true })
    const images = privateImages(token, source)
    const result = await scheduledBackup({
      store,
      archive,
      source,
      release,
      key,
      start,
      end,
      clock: Date.now,
      capture: () => backup({ store, archive, images, recipient, release }),
    })
    return {
      status: result.status,
      snapshot: result.point?.snapshot,
      tables: result.point?.tables,
      images: result.point?.images,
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
