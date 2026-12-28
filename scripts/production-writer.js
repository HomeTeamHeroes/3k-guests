import { productionJob } from '../postgres/productionJob.js'
import { recoveryConfig, writePoint } from '../postgres/productionBackup.js'
import { euArchive } from '../postgres/archive.js'

export async function capture(env) {
  const config = recoveryConfig(env, 'writer')
  const now = Date.now()
  if (now < config.start || now >= config.end) return { status: 'stopped' }
  const archive = euArchive(env)
  try {
    const { status, point } = await writePoint(env, { ...config, archive, clock: Date.now })
    if (!point) throw Error('No verified recovery point')
    return { status, snapshot: point.snapshot, tables: point.tables, images: point.images }
  } finally {
    archive.close()
  }
}

export default productionJob('backup', capture)
