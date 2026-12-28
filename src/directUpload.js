import { put } from '@vercel/blob/client'

export async function uploadImage(file, request) {
  const { type, size } = file
  const { id, pathname, token } = await request('upload/start', { type, size })
  await put(pathname, file, { token, access: 'private', contentType: type })
  return request('upload/finish', { id })
}
