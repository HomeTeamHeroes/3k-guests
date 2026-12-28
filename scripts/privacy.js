import { deletion } from '../postgres/privacy.js'
import { postgresStore } from '../postgres/store.js'

let store
try {
  const {
    GUIDE_OPERATOR_URL: url,
    GUIDE_PG_ID: id,
    GUIDE_PG_ENV: environment,
    SURVEY_QUEUE_PAUSED: paused,
  } = process.env
  const [scope, value, flag, key, ...extra] = process.argv.slice(2)
  if (
    environment !== 'staging' ||
    extra.length ||
    (flag !== undefined && (flag !== '--apply' || !key || paused !== '1'))
  )
    throw Error('Review scope or pause processing first')
  store = postgresStore({ url, id, environment, operator: true })
  console.log(await deletion(store, scope, value, key))
} catch {
  console.error('Privacy operation failed. Check operator scope, queue status and reviewed records.')
  process.exitCode = 1
} finally {
  await store?.close()
}
