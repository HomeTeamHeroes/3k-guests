import { lstat, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import sharp from 'sharp'
import { privateImages } from '../imageStorage.js'
import { postgresStore } from './store.js'

export function collectMedia(names, record) {
  const doc = JSON.parse(record)
  for (const item of [...(doc.media || []), doc.map]) {
    if (!item?.src?.startsWith('/uploads/')) continue
    if (!/^\/uploads\/[a-f0-9-]+\.webp$/.test(item.src)) throw new Error('Invalid image reference')
    names.add(item.src.slice(9))
  }
}

export async function mediaNames(sql) {
  const names = new Set()
  const records = await sql.all(`SELECT draft AS record FROM docs UNION ALL SELECT live FROM docs
    UNION ALL SELECT content FROM history UNION ALL SELECT original FROM draft_snapshots`)
  for (const { record } of records) collectMedia(names, record)
  return [...names].sort()
}

// Run against a frozen, private guide. A retry can fill gaps but cannot replace an existing object.
export async function importMedia(store, images, dir) {
  const manifest = []
  for (const name of await store.read(mediaNames)) {
    const path = join(dir, name)
    const stat = await lstat(path)
    if (!stat.isFile() || stat.size > 64 * 1024 * 1024) throw new Error('Invalid image file')
    const bytes = await readFile(path)
    const image = sharp(bytes, { limitInputPixels: 4096 * 4096 })
    const meta = await image.metadata()
    if (
      meta.format !== 'webp' ||
      meta.width > 4096 ||
      meta.height > 4096 ||
      meta.exif ||
      meta.xmp ||
      meta.iptc ||
      meta.pages > 1
    )
      throw new Error('Expected processed WebP from the guide')
    await image.stats()
    let result = await images.read(name)
    if (!result) {
      await images.save(name, bytes)
      result = await images.read(name)
    }
    if (
      result?.statusCode !== 200 ||
      result.blob.contentType !== 'image/webp' ||
      result.blob.size !== bytes.length ||
      !bytes.equals(Buffer.from(await new Response(result.stream).arrayBuffer()))
    )
      throw new Error('Stored image differs from the frozen source')
    manifest.push({ name, sha256: createHash('sha256').update(bytes).digest('hex') })
  }
  return manifest
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const {
    GUIDE_PG_ID: id,
    GUIDE_PG_ENV: environment,
    GUIDE_OPERATOR_URL: url,
    GUIDE_BLOB_READ_WRITE_TOKEN: token,
  } = process.env
  if (!token || process.argv.length !== 3)
    throw new Error('Provide staging Blob credentials and a frozen uploads directory')
  const store = postgresStore({ url, id, environment, operator: true })
  try {
    const files = await importMedia(store, privateImages(token, id), resolve(process.argv[2]))
    console.log('Verified private guide images', files.length)
  } catch {
    console.error('Image migration incomplete. Check source, permissions and destination before resuming.')
    process.exitCode = 1
  } finally {
    await store.close()
  }
}
