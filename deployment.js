// Local and preview builds have no production profile. The closed production
// builder substitutes a different module at packaging time.
export { stagingOrigin as platformOrigin } from './staging.js'
export { postgresStore as platformStore } from './postgres/store.js'
export const sessionPrefix = '__Host-guide-staging-'
export const assetsDirectory = 'public'
