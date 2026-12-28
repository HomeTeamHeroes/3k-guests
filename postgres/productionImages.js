import { head } from '@vercel/blob'

// The operator places this marker once, in the intended private store.
// Check the SDK's actual destination without listing or reading guest files.
export async function verifyProductionImages(env, lookup = head) {
  const origin = env.GUIDE_BLOB_ORIGIN
  const token = env.GUIDE_BLOB_READ_WRITE_TOKEN
  if (!token || !/^https:\/\/[a-z0-9]+\.private\.blob\.vercel-storage\.com$/.test(origin))
    throw Error('Missing private production image store')
  const path = 'guide/' + env.GUIDE_PG_ID + '/identity'
  const info = await lookup(path, { token })
  if (info.pathname !== path || info.url !== origin + '/' + path)
    throw Error('Unexpected production image store')
}
