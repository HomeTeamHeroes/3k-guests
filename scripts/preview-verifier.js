import { timingSafeEqual } from 'node:crypto'
import { euArchive } from '../postgres/archive.js'
import { backupWindow, checkDailySchedule } from '../postgres/backupSchedule.js'

const allowed = new Set([
  'GUIDE_PREVIEW_CAMPUS',
  'GUIDE_VERIFIER_PROJECT_ID',
  'GUIDE_PG_ENV',
  'GUIDE_PG_ID',
  'GUIDE_R2_ACCOUNT',
  'GUIDE_R2_BUCKET',
  'GUIDE_R2_KEY',
  'GUIDE_R2_SECRET',
  'GUIDE_BACKUP_SIGNING_KEY',
  'GUIDE_BACKUP_START',
  'GUIDE_BACKUP_STOP',
  'GUIDE_RELEASE',
  'GUIDE_PREVIOUS_RELEASE',
  'GUIDE_RELEASE_FROM',
  'GUIDE_RELEASE_HISTORY',
])

export async function verifyPreview(env, now = Date.now(), connect = euArchive) {
  const campus = env.GUIDE_PREVIEW_CAMPUS
  const window = backupWindow(env)
  if (
    !['pajulahti', 'kisakallio'].includes(campus) ||
    env.GUIDE_PG_ENV !== 'staging' ||
    env.VERCEL_ENV !== 'production' || // Stable cron slot of this isolated preview project.
    env.VERCEL_REGION !== 'fra1' ||
    !env.GUIDE_VERIFIER_PROJECT_ID ||
    env.VERCEL_PROJECT_ID !== env.GUIDE_VERIFIER_PROJECT_ID ||
    env.GUIDE_R2_BUCKET !== campus + '-recovery-stg-1228' ||
    env.GUIDE_BACKUP_STOP !== 'continuous' ||
    Object.keys(env).some(
      (k) =>
        (k.startsWith('GUIDE_') && !allowed.has(k)) ||
        /^(DATABASE_URL|POSTGRES_URL|BLOB_READ_WRITE_TOKEN|SURVEY_SMTP_HOST)$/.test(k),
    )
  )
    throw Error('Invalid verifier scope')

  const archive = connect(env)
  try {
    const { due } = await checkDailySchedule({
      ...window,
      source: env.GUIDE_PG_ID,
      key: env.GUIDE_BACKUP_SIGNING_KEY,
      archive,
      clock: () => now,
    })
    return new Date(due).toISOString()
  } finally {
    archive.close()
  }
}

export async function handleVerifier(req, res, env, verify = verifyPreview) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method !== 'GET') return res.writeHead(405, { Allow: 'GET' }).end()
  const secret = env.CRON_SECRET
  const expected = Buffer.from('Bearer ' + secret)
  const actual = Buffer.from(req.headers.authorization || '')
  if (
    !secret ||
    secret.length < 32 ||
    actual.length !== expected.length ||
    !timingSafeEqual(actual, expected)
  )
    return res.writeHead(401).end()
  try {
    const slot = await verify(env)
    console.log('Verified preview backup', slot)
    return res.writeHead(204).end()
  } catch {
    // Provider errors can contain private paths, credentials and response bodies.
    console.error('Preview backup verification failed')
    return res.writeHead(503).end()
  }
}

export default function handle(req, res) {
  return handleVerifier(req, res, process.env)
}
