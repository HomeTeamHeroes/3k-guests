import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { installProduction } from './production.js'
import { readPoint, checkSchedule } from './backupSchedule.js'
import { recovery } from './recovery.js'
import { requireScope } from './productionBackup.js'
import { productionCampus } from './productionCampus.js'
import { verifyPrivateMarker } from './productionImages.js'

// Use a target-specific marker before opening the offline key. The restored
// database will receive a new UUID, so its normal runtime marker comes later.
export async function verifyRestoreImages(env, campus, lookup) {
  const { GUIDE_RESTORE_PROJECT: project, GUIDE_RESTORE_BRANCH: branch } = env
  const path = ['restore', campus, project, branch, 'identity'].join('/')
  await verifyPrivateMarker(env.GUIDE_RESTORE_BLOB_ORIGIN, env.GUIDE_RESTORE_BLOB_TOKEN, path, lookup)
}

const half = 1800000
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
  const campus = opts.campus ?? productionCampus
  requireScope(target.campus === undefined || target.campus === campus)
  requireScope(target.project !== opts.project && target.branch !== opts.branch)
  const ms = Date.parse(slot)
  requireScope(
    typeof slot === 'string' &&
      Number.isFinite(ms) &&
      ms <= Date.now() &&
      [new Date(ms).toISOString(), new Date(ms).toISOString().replace('.000Z', 'Z')].includes(slot),
  )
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
  return installProduction({ ...target, campus, restore })
}
