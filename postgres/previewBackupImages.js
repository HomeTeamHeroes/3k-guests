import { get, list } from '@vercel/blob'

// Only the preview writer needs these reads. The Blob SDK uses Vercel's
// request-scoped OIDC credential for storeId, unless a static token is passed.
export async function previewBackupImages(env, source, sdk = { get, list }) {
  const storeId = env.GUIDE_BLOB_STORE_ID
  const token = env.GUIDE_BLOB_READ_WRITE_TOKEN
  // An implicit SDK token could make a static read look like an OIDC success.
  if (env.BLOB_READ_WRITE_TOKEN || !/^(?:store_)?[a-zA-Z0-9]+$/.test(storeId || '') || !source)
    throw Error('Check the preview Blob connection')

  const prefix = 'guide/' + source + '/images/'
  let auth = 'oidc'
  async function request(operation) {
    if (auth === 'oidc') {
      try {
        return await operation({ storeId })
      } catch {
        if (!token) throw Error('Preview Blob OIDC read failed')
        auth = 'fallback'
      }
    }
    return operation({ token })
  }

  // Existing images can be reused from the encrypted archive. Prove access
  // even when nothing needs fetching or the campus has no images yet.
  const { blobs } = await request((credentials) =>
    sdk.list({ prefix, limit: 1, ...credentials, abortSignal: AbortSignal.timeout(15000) }),
  )
  if (!Array.isArray(blobs) || blobs.some((item) => !item.pathname.startsWith(prefix)))
    throw Error('Unexpected preview image namespace')

  return {
    get auth() {
      return auth
    },
    read: (name) =>
      request((credentials) =>
        sdk.get(prefix + name, { access: 'private', useCache: false, ...credentials }),
      ),
  }
}
