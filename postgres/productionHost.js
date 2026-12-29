import { postgresConfig } from './store.js'
import { productionRole } from './productionStore.js'
import { productionCampus } from './productionCampus.js'

// Each Vercel package pins its own service. No deployment variable selects
// a service, a customer alias or a different region.
export function productionOrigin(env, service) {
  const domain = productionCampus + '-' + service + '-production.vercel.app'
  if (
    env.VERCEL !== '1' ||
    env.VERCEL_ENV !== 'production' ||
    env.VERCEL_REGION !== 'fra1' ||
    env.VERCEL_PROJECT_PRODUCTION_URL !== domain ||
    !/^prj_[A-Za-z0-9]+$/.test(env.GUIDE_PRODUCTION_PROJECT_ID) ||
    env.VERCEL_PROJECT_ID !== env.GUIDE_PRODUCTION_PROJECT_ID ||
    env.GUIDE_PG_ENV !== 'production'
  )
    throw Error('Unexpected production project')
  return 'https://' + domain
}

export function pooledLogin(env, purpose) {
  postgresConfig(env.GUIDE_PG_URL)
  const url = new URL(env.GUIDE_PG_URL)
  if (
    !/^ep-[a-z0-9-]+-pooler\.(?:[a-z0-9-]+\.)?eu-central-1\.aws\.neon\.tech$/.test(url.hostname) ||
    url.username !== productionRole(env.GUIDE_PG_ID, purpose) ||
    !url.password ||
    url.port ||
    url.hash ||
    url.pathname !== '/neondb'
  )
    throw Error('Unexpected production database login')
}
