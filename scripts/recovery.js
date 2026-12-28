import { readFile, writeFile, rename } from 'node:fs/promises'
import { join } from 'node:path'
import { postgresStore } from '../postgres/store.js'
import { privateImages } from '../imageStorage.js'
import { backup, recovery } from '../postgres/recovery.js'
import { euArchive } from '../postgres/archive.js'
import { migrateGuide } from '../postgres/migrate.js'

const env = process.env
function required(key) {
  if (!env[key]) throw Error('Missing configuration')
  return env[key]
}

async function run() {
  const [action, set] = process.argv.slice(2)
  if (action === 'check') {
    const receipt = JSON.parse(await readFile(join(required('GUIDE_RECEIPTS'), 'latest.json'), 'utf8'))
    const elapsed = Date.now() - Date.parse(receipt.snapshot)
    if (!(elapsed >= 0 && elapsed < 3600000)) throw Error('Stale recovery point')
    console.log('Verified backup age in minutes', Math.floor(elapsed / 60000))
    return
  }
  const release = required('GUIDE_RELEASE')
  if (env.GUIDE_PG_ENV !== 'staging' || env.SURVEY_SMTP_HOST || env.GUIDE_PG_URL)
    throw Error('Use an isolated operator environment')
  const archive = euArchive(env)
  let store
  try {
    if (action === 'backup' && !set && !env.GUIDE_RECOVERY_KEY_FILE && !env.GUIDE_RESTORE_URL) {
      const id = required('GUIDE_PG_ID')
      const url = required('GUIDE_BACKUP_URL')
      const dir = required('GUIDE_RECEIPTS')
      if (new URL(url).hostname.includes('-pooler.')) throw Error('Use a direct connection')
      store = postgresStore({ url, id, environment: 'staging', operator: true })
      const receipt = await backup({
        store,
        archive,
        release,
        recipient: required('GUIDE_BACKUP_RECIPIENT'),
        images: privateImages(required('GUIDE_BLOB_READ_WRITE_TOKEN'), id),
      })
      const data = JSON.stringify(receipt)
      await writeFile(join(dir, receipt.set.split('/').at(-1) + '.json'), data, { mode: 0o600, flag: 'wx' })
      const temp = join(dir, 'latest.tmp')
      await writeFile(temp, data, { mode: 0o600 })
      await rename(temp, join(dir, 'latest.json'))
      console.log(data)
      return
    }
    if (
      action === 'restore' &&
      set &&
      env.SURVEY_QUEUE_PAUSED === '1' &&
      !env.GUIDE_BACKUP_URL &&
      !env.GUIDE_BLOB_READ_WRITE_TOKEN
    ) {
      const token = required('GUIDE_RESTORE_BLOB_TOKEN')
      const identity = (await readFile(required('GUIDE_RECOVERY_KEY_FILE'), 'utf8'))
        .split(/\r?\n/)
        .find((line) => line.startsWith('AGE-SECRET-KEY-'))
      const restore = await recovery({
        release,
        identity,
        archive,
        set,
        imagesFor: (id) => privateImages(token, id),
      })
      const id = await migrateGuide({
        url: required('GUIDE_RESTORE_URL'),
        environment: 'staging',
        role: required('GUIDE_RESTORE_ROLE'),
        restore,
      })
      console.log('Restored private guide with staff disabled. Keep the queue paused. GUIDE_PG_ID=' + id)
      return
    }
    throw Error('Invalid operation')
  } finally {
    archive.close()
    await store?.close()
  }
}
try {
  await run()
} catch {
  console.error(
    'Recovery job failed. Check set integrity, permissions, environment and last verified backup time.',
  )
  process.exitCode = 1
}
