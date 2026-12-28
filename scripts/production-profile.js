// Copied to deployment.js only inside the protected production package.
import { productionStore, productionRole } from './postgres/productionStore.js'

export const sessionPrefix = '__Host-guide-production-'
export const assetsDirectory = 'private-assets'
const domain = 'pajulahti-guide-production.vercel.app'
const settings = new Set([
  'GUIDE_PRODUCTION_PROJECT_ID',
  'GUIDE_PG_ENV',
  'GUIDE_PG_ID',
  'GUIDE_PG_URL',
  'GUIDE_STAFF_MFA_KEY',
  'GUIDE_BLOB_READ_WRITE_TOKEN',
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
    env.VERCEL !== '1' ||
    env.VERCEL_ENV !== 'production' ||
    env.VERCEL_REGION !== 'fra1' ||
    env.VERCEL_PROJECT_PRODUCTION_URL !== domain ||
    !/^prj_[A-Za-z0-9]+$/.test(env.GUIDE_PRODUCTION_PROJECT_ID) ||
    env.VERCEL_PROJECT_ID !== env.GUIDE_PRODUCTION_PROJECT_ID ||
    env.GUIDE_PG_ENV !== 'production' ||
    env.SURVEY_QUEUE_PAUSED !== '1' ||
    !env.GUIDE_STAFF_MFA_KEY ||
    !env.GUIDE_BLOB_READ_WRITE_TOKEN
  )
    throw Error('Unexpected closed production environment')
  const url = new URL(env.GUIDE_PG_URL)
  if (
    !/^ep-[a-z0-9-]+-pooler\.(?:[a-z0-9-]+\.)?eu-central-1\.aws\.neon\.tech$/.test(url.hostname) ||
    url.username !== productionRole(env.GUIDE_PG_ID, 'app') ||
    !url.password ||
    url.port ||
    url.hash ||
    url.pathname !== '/neondb'
  )
    throw Error('Expected the pooled Frankfurt production application login')
  return 'https://' + domain
}

export function platformStore({ url, id, environment }) {
  if (environment !== 'production') throw Error('Expected production identity')
  return productionStore({ url, id, purpose: 'app' })
}
