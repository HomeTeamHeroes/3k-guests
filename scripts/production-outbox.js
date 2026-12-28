import { productionJob } from '../postgres/productionJob.js'
import { pooledLogin } from '../postgres/productionHost.js'
import { productionStore } from '../postgres/productionStore.js'
import { runProductionOutbox } from '../postgres/productionWorker.js'

const allowed = new Set(['GUIDE_PG_ENV', 'GUIDE_PG_ID', 'GUIDE_PG_URL', 'SURVEY_QUEUE_PAUSED'])

export async function maintain(env) {
  if (
    env.GUIDE_PG_ENV !== 'production' ||
    !['0', '1'].includes(env.SURVEY_QUEUE_PAUSED) ||
    Object.keys(env).some(
      (key) =>
        /^(GUIDE_|SURVEY_|DATA_DIR$|DATABASE_URL$|POSTGRES_|BLOB_|CRON_SECRET)/.test(key) &&
        !allowed.has(key),
    )
  )
    throw Error('Unexpected outbox settings')
  const paused = env.SURVEY_QUEUE_PAUSED === '1'
  if (!paused || env.GUIDE_PG_URL || env.GUIDE_PG_ID) pooledLogin(env, 'worker')
  if (paused) return { paused: true }
  const store = productionStore({ url: env.GUIDE_PG_URL, id: env.GUIDE_PG_ID, purpose: 'worker' })
  try {
    return await runProductionOutbox(store)
  } finally {
    await store.close()
  }
}

export default productionJob('outbox', maintain)
