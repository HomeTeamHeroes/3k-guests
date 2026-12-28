import { createHash, randomUUID } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import express from 'express'
import sharp from 'sharp'
import * as blob from '@vercel/blob'
import { generateClientTokenFromReadWriteToken } from '@vercel/blob/client'

const formats = new Map([
  ['image/png', 'png'],
  ['image/jpeg', 'jpeg'],
  ['image/webp', 'webp'],
  ['image/avif', 'heif'],
])
const limit = 16 * 1024 * 1024
const validSize = (size) => Number.isInteger(size) && size > 0 && size <= limit
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/

async function processImage(bytes, type) {
  if (!validSize(bytes?.length) || !formats.has(type)) throw new Error('Invalid image')
  const image = sharp(bytes, { limitInputPixels: 50000000 })
  const meta = await image.metadata()
  if (meta.format !== formats.get(type) || (meta.format === 'heif' && meta.compression !== 'av1'))
    throw new Error('Unexpected image format')
  return image
    .rotate()
    .resize({ width: 4096, height: 4096, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 90 })
    .toBuffer()
}

async function sourceBytes(source) {
  const { size, contentType } = source.blob
  if (!validSize(size) || !formats.has(contentType)) {
    await source.stream.cancel()
    throw new Error('Invalid upload metadata')
  }
  const bytes = Buffer.alloc(size)
  let length = 0
  for await (const chunk of source.stream) {
    if (length + chunk.length > size) throw new Error('Upload too large')
    bytes.set(chunk, length)
    length += chunk.length
  }
  if (length !== size) throw new Error('Truncated upload')
  return bytes
}

// The browser can write only temporary objects. Never accept a URL, object key or filename from it.
export function privateImages(token, namespace, sdk = blob) {
  const root = 'guide/' + namespace + '/'
  const options = { access: 'private', token }
  const temporary = (username, id) =>
    root + 'incoming/' + createHash('sha256').update(username).digest('hex') + '/' + id
  const stored = (name) => root + 'images/' + name
  const save = (name, bytes) =>
    sdk.put(stored(name), bytes, {
      ...options,
      contentType: 'image/webp',
      addRandomSuffix: false,
      allowOverwrite: false,
    })
  async function begin(username, { type, size }) {
    if (!formats.has(type) || !validSize(size)) return null
    const id = randomUUID()
    const pathname = temporary(username, id)
    const clientToken = await generateClientTokenFromReadWriteToken({
      token,
      pathname,
      allowedContentTypes: [type],
      maximumSizeInBytes: size,
      validUntil: Date.now() + 600000,
      addRandomSuffix: false,
      allowOverwrite: false,
      ttlDays: 1,
    })
    return { id, pathname, token: clientToken }
  }
  async function finish(username, id) {
    if (typeof id !== 'string' || !uuid.test(id)) return null
    const path = temporary(username, id)
    const source = await sdk.get(path, { ...options, useCache: false })
    if (!source || source.statusCode !== 200) return null
    try {
      const converted = await processImage(await sourceBytes(source), source.blob.contentType)
      const name = id + '.webp'
      await save(name, converted)
      return { src: '/uploads/' + name }
    } finally {
      // Abandoned originals also have a one-day expiry. Never expire the historical WebP.
      try {
        await sdk.del(path, { token })
      } catch {
        console.warn('Temporary image cleanup failed')
      }
    }
  }
  const read = (name) => sdk.get(stored(name), { ...options, useCache: false })
  return { begin, finish, read, save }
}

export function installUploads(app, { images, dir, fail }) {
  if (images) {
    app.post('/api/upload/start', async (req, res) => {
      const result = await images.begin(req.staff.username, req.body || {})
      if (!result) return fail(res, 400, 'image')
      res.json(result)
    })
    app.post('/api/upload/finish', async (req, res) => {
      try {
        const result = await images.finish(req.staff.username, req.body?.id)
        if (!result) return fail(res, 404, 'missing')
        res.json(result)
      } catch {
        return fail(res, 400, 'image')
      }
    })
    return
  }
  app.post('/api/upload', express.raw({ type: [...formats.keys()], limit }), async (req, res) => {
    if (!Buffer.isBuffer(req.body)) return fail(res, 415, 'image')
    try {
      const name = randomUUID() + '.webp'
      const converted = await processImage(req.body, req.is([...formats.keys()]))
      await writeFile(join(dir, name), converted, { flag: 'wx' })
      res.json({ src: '/uploads/' + name })
    } catch {
      return fail(res, 400, 'image')
    }
  })
}

export function serveUpload({ images, dir, logged, documents }) {
  return async (req, res) => {
    const { name } = req.params
    res.set('Cache-Control', 'private, no-store')
    if (!/^[a-f0-9-]+\.webp$/.test(name)) return res.sendStatus(404)
    if (!logged(req) && !(await documents.publicUpload('/uploads/' + name))) return res.sendStatus(404)
    if (!images) return res.sendFile(join(dir, name))
    const result = await images.read(name)
    if (result?.statusCode !== 200 || result.blob.contentType !== 'image/webp') return res.sendStatus(404)
    res.type('image/webp')
    await pipeline(result.stream, res)
  }
}
