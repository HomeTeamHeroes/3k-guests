import { readFile } from 'node:fs/promises'
import { euArchive } from '../postgres/archive.js'
import { privateImages } from '../imageStorage.js'
import { recoveryConfig, writePoint } from '../postgres/productionBackup.js'
import { recordPoint, restorePoint, verifyRestoreImages } from '../postgres/productionRecovery.js'

const env = process.env
const args = process.argv.slice(2)
const campus = args[0] === '--campus' ? args.splice(0, 2)[1] || '' : 'pajulahti'
const [action, slot, ...extra] = args
let archive
try {
  const config = recoveryConfig(env, action, campus)
  if (extra.length || (action === 'restore') !== (slot !== undefined)) throw Error('Invalid arguments')
  archive = euArchive(env)
  const opts = { ...config, archive, clock: Date.now }
  const dir = env.GUIDE_RECEIPTS
  if (action === 'writer') {
    const { status, point } = await writePoint(env, opts)
    if (!point) throw Error('No recovery point')
    console.log(status, point.snapshot, point.tables, point.images)
  } else if (action === 'verify') {
    console.log(await recordPoint(opts, dir))
  } else {
    await verifyRestoreImages(env, campus)
    const identity = (await readFile(env.GUIDE_RECOVERY_KEY_FILE, 'utf8'))
      .split(/\r?\n/)
      .find((s) => s.startsWith('AGE-SECRET-KEY-'))
    if (!identity) throw Error('Missing recovery identity')
    const id = await restorePoint({
      opts,
      dir,
      slot,
      identity,
      target: {
        url: env.GUIDE_RESTORE_URL,
        project: env.GUIDE_RESTORE_PROJECT,
        branch: env.GUIDE_RESTORE_BRANCH,
      },
      imagesFor: (id) => privateImages(env.GUIDE_RESTORE_BLOB_TOKEN, id),
    })
    console.log('Restored to a closed target. Record the new GUIDE_PG_ID privately.', id)
  }
} catch {
  console.error(
    'Production recovery failed. Keep access closed and inspect the pinned scope and verified receipts.',
  )
  process.exitCode = 1
} finally {
  archive?.close()
}
