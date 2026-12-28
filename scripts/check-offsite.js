import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { euArchive } from '../postgres/archive.js'
import { checkSchedule } from '../postgres/backupSchedule.js'

// The monitor takes a separate, read-only bucket key. It never needs a database
// connection, an age identity, an image token or the cron bearer.
async function monitor(env) {
  const {
    GUIDE_PG_ID: source,
    GUIDE_RELEASE: release,
    GUIDE_BACKUP_SIGNING_KEY: key,
    GUIDE_RECEIPTS: dir,
  } = env
  const start = Date.parse(env.GUIDE_BACKUP_START)
  const end = Date.parse(env.GUIDE_BACKUP_STOP)
  if (
    !dir ||
    env.GUIDE_PG_ENV !== 'staging' ||
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    env.GUIDE_PG_URL ||
    env.GUIDE_OPERATOR_URL ||
    env.GUIDE_MIGRATION_URL ||
    env.GUIDE_RECOVERY_KEY_FILE ||
    env.GUIDE_RESTORE_URL ||
    env.GUIDE_BLOB_READ_WRITE_TOKEN ||
    env.GUIDE_BACKUP_URL ||
    env.CRON_SECRET
  )
    throw Error('Use an isolated monitor')
  const archive = euArchive(env)
  try {
    const { latest, ageMinutes } = await checkSchedule({
      source,
      release,
      key,
      start,
      end,
      archive,
      clock: Date.now,
    })
    const path = join(dir, latest.set.split('/')[1] + '.json')
    const data = JSON.stringify(latest)
    try {
      await writeFile(path, data, { mode: 0o600, flag: 'wx' })
    } catch (error) {
      if (error.code !== 'EEXIST' || (await readFile(path, 'utf8')) !== data) throw error
    }
    console.log('Verified off-site checkpoint age in minutes', ageMinutes)
  } finally {
    archive.close()
  }
}
try {
  await monitor(process.env)
} catch {
  console.error(
    'Off-site checkpoint verification failed. Check the scheduler, receipt store and daily archive.',
  )
  process.exitCode = 1
}
