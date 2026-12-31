import { postgresStore } from './store.js'
import { runOutbox } from './outbox.js'

export async function scheduled(env) {
  if (env.SURVEY_QUEUE_PAUSED === '1') return { paused: true }
  if (
    !['0', undefined].includes(env.SURVEY_QUEUE_PAUSED) ||
    env.SURVEY_SMTP_HOST ||
    env.GUIDE_OPERATOR_URL ||
    env.GUIDE_MIGRATION_URL
  )
    throw new Error('Invalid worker environment')
  const store = postgresStore({
    url: env.GUIDE_PG_URL,
    id: env.GUIDE_PG_ID,
    environment: env.GUIDE_PG_ENV,
    dailyWorker: true,
  })
  try {
    return await runOutbox(store)
  } finally {
    await store.close()
  }
}
