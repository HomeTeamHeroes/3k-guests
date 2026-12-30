// Copied to deployment.js only inside the protected production package.
import { productionStore } from './postgres/productionStore.js'
import { pooledLogin, productionOrigin } from './postgres/productionHost.js'

export const sessionPrefix = '__Host-guide-production-'
export const assetsDirectory = 'private-assets'
// Live transactional delivery requires separate approval and configuration.
export const klubiMail = () => null
const settings = new Set([
  'GUIDE_PRODUCTION_PROJECT_ID',
  'GUIDE_PG_ENV',
  'GUIDE_PG_ID',
  'GUIDE_PG_URL',
  'GUIDE_STAFF_MFA_KEY',
  'GUIDE_BLOB_READ_WRITE_TOKEN',
  'GUIDE_BLOB_ORIGIN',
  'SURVEY_QUEUE_PAUSED',
])

export function platformOrigin(env) {
  const unexpected = Object.keys(env).some(
    (key) =>
      /^(GUIDE_|SURVEY_|CRON_SECRET$|DATA_DIR$|PHOTO_REUSE_CONFIRMED$|DATABASE_URL$|POSTGRES_|BLOB_)/.test(
        key,
      ) && !settings.has(key),
  )
  if (
    unexpected ||
    env.SURVEY_QUEUE_PAUSED !== '1' ||
    !env.GUIDE_STAFF_MFA_KEY ||
    !env.GUIDE_BLOB_ORIGIN ||
    !env.GUIDE_BLOB_READ_WRITE_TOKEN
  )
    throw Error('Unexpected closed production environment')
  pooledLogin(env, 'app')
  return productionOrigin(env, 'guide')
}

export function platformStore({ url, id, environment }) {
  if (environment !== 'production') throw Error('Expected production identity')
  return productionStore({ url, id, purpose: 'app' })
}
