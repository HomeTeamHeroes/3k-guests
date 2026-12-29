import { head } from '@vercel/blob'

// The operator places this marker once, in the intended private store.
// Check the SDK's actual destination without listing or reading guest files.
export async function verifyProductionImages(env, lookup = head) {
  const path = 'guide/' + env.GUIDE_PG_ID + '/identity'
  await verifyPrivateMarker(env.GUIDE_BLOB_ORIGIN, env.GUIDE_BLOB_READ_WRITE_TOKEN, path, lookup)
}

export async function verifyPrivateMarker(origin, token, path, lookup = head) {
  if (!token || !/^https:\/\/[a-z0-9]+\.private\.blob\.vercel-storage\.com$/.test(origin))
    throw Error('Missing private production image store')
  const info = await lookup(path, { token })
  if (info.pathname !== path || info.url !== origin + '/' + path)
    throw Error('Unexpected production image store')
}
