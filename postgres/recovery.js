import { createHash, randomUUID } from 'node:crypto'
import { gzipSync, gunzipSync } from 'node:zlib'
import { Encrypter, Decrypter } from 'age-encryption'
import sharp from 'sharp'
import { collectMedia, mediaNames } from './media.js'

// Foreign-key order. The new project supplies its own identity, database roles and grants.
// Use PostgreSQL's column list on recovery. Never interpolate names from a backup.
const tables = [
  'docs',
  'history',
  'content_keys',
  'draft_snapshots',
  'auth',
  'sessions',
  'login_limits',
  'programmes',
  'stays',
  'visit_sessions',
  'activity_plans',
  'campaigns',
  'invitations',
  'klubi_members',
  'klubi_sessions',
  'stay_tags',
  'coupons',
  'coupon_uses',
]
const sequences = {
  history: 'rev',
  content_keys: 'id',
  draft_snapshots: 'id',
  stays: 'id',
  campaigns: 'id',
  invitations: 'id',
  klubi_members: 'id',
  coupons: 'id',
}
const references = { docs: ['draft', 'live'], history: ['content'], draft_snapshots: ['original'] }
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const utf8 = (value) => Buffer.from(JSON.stringify(value))
const parse = (bytes) => JSON.parse(Buffer.from(bytes).toString('utf8'))
const hex = /^[a-f0-9]{64}$/
function verify(value) {
  if (!value) throw new Error('Recovery verification failed')
}

async function capture(store) {
  return store.read(async (sql) => {
    const source = await sql.get('SELECT id,environment,schema_version FROM identity')
    if (source.environment === 'production') {
      Object.assign(source, await sql.get('SELECT neon_project,neon_branch FROM identity'))
      // The production installer requires both publications. Check this in the
      // export transaction before writing any part of an unusable recovery set.
      const docs = await sql.all(
        'SELECT id FROM docs d WHERE EXISTS (SELECT FROM history h WHERE h.doc=d.id) ORDER BY id',
      )
      verify(docs.length === 2 && docs[0].id === store.campus && docs[1].id === 'shared')
    }
    const { snapshot } = await sql.get('SELECT transaction_timestamp() AS snapshot')
    const schema = await sql.all("SELECT tablename FROM pg_catalog.pg_tables WHERE schemaname='guide'")
    verify(
      schema.length === tables.length + 1 &&
        schema.every((row) => row.tablename === 'identity' || tables.includes(row.tablename)),
    )
    const names = new Set()
    const files = {}
    for (const table of tables) {
      const chunks = []
      let count = 0
      await sql.run('DECLARE backup_rows NO SCROLL CURSOR FOR SELECT * FROM guide.' + table)
      for (;;) {
        const rows = await sql.all('FETCH FORWARD 64 FROM backup_rows')
        if (!rows.length) break
        count += rows.length
        for (const row of rows)
          for (const field of references[table] ?? []) collectMedia(names, row[field])
        const compressed = gzipSync(utf8(rows))
        chunks.push(compressed)
      }
      await sql.run('CLOSE backup_rows')
      const column = sequences[table]
      const sequence =
        column &&
        (await sql.get('SELECT last_value,is_called FROM guide.' + table + '_' + column + '_seq'))
      files[table] = { chunks, count, sequence }
    }
    return { snapshot, source, files, names: [...names].sort() }
  })
}

async function imageBytes(images, name) {
  const file = await images.read(name)
  verify(
    file?.statusCode === 200 &&
      file.blob.contentType === 'image/webp' &&
      file.blob.size > 0 &&
      file.blob.size <= 64 * 1024 * 1024,
  )
  const bytes = Buffer.from(await new Response(file.stream).arrayBuffer())
  verify(bytes.length === file.blob.size)
  const image = sharp(bytes, { limitInputPixels: 4096 * 4096 })
  verify((await image.metadata()).format === 'webp')
  await image.stats()
  return bytes
}

async function checked(archive, path, checksum) {
  const data = await archive.get(path)
  verify(data && digest(data) === checksum)
  return data
}

async function verifiedPut(archive, path, data) {
  const checksum = digest(data)
  await archive.put(path, data)
  await checked(archive, path, checksum)
  return checksum
}

// The backup host holds a public recipient only. A complete set is identified
// by the encrypted manifest's digest in the operator's separate job log.
export async function backup({ store, images, archive, recipient, release, selfContained = false }) {
  verify(/^[a-f0-9]{40}$/.test(release))
  const encrypt = async (bytes) => {
    const e = new Encrypter()
    e.addRecipient(recipient)
    return Buffer.from(await e.encrypt(bytes))
  }
  const { snapshot, source, files, names } = await capture(store)
  const tier = snapshot.getUTCHours() === 0 && snapshot.getUTCMinutes() < 30 ? 'daily' : 'frequent'
  const root = tier + '/' + randomUUID()
  if (selfContained) verify(source.environment !== 'production')
  const manifest = { format: 1, release, source, snapshot, tables: {}, media: [] }
  for (const [table, { chunks, count, sequence }] of Object.entries(files)) {
    const parts = []
    for (const data of chunks) {
      const path = root + '/' + table + '-' + parts.length + '.age'
      const checksum = await verifiedPut(archive, path, await encrypt(data))
      parts.push({ checksum, sha256: digest(data) })
    }
    manifest.tables[table] = { count, sequence, parts }
  }
  for (const name of names) {
    // Published, draft and historical paths are immutable. Reuse an existing
    // encrypted object only after reading it back and verifying its receipt.
    const path = (selfContained ? root + '/' : '') + 'media/' + digest(utf8([source.id, recipient, name]))
    const receipt = selfContained ? null : await archive.get(path + '.json')
    let hashes
    if (receipt) {
      hashes = parse(receipt)
      verify(hex.test(hashes.checksum) && hex.test(hashes.sha256))
      await checked(archive, path + '/' + hashes.checksum + '.age', hashes.checksum)
    } else {
      const data = await imageBytes(images, name)
      const encrypted = await encrypt(data)
      const checksum = await verifiedPut(archive, path + '/' + digest(encrypted) + '.age', encrypted)
      hashes = { checksum, sha256: digest(data) }
      if (!selfContained) await verifiedPut(archive, path + '.json', utf8(hashes))
    }
    manifest.media.push({ name, path, ...hashes })
  }
  const encrypted = await encrypt(utf8(manifest))
  const set = root + '/' + digest(encrypted)
  await verifiedPut(archive, set + '.age', encrypted)
  return { set, snapshot, release, images: names.length, tables: tables.length }
}

export async function recovery({ set, archive, identity, release, imagesFor, expected }) {
  verify(/^(daily|frequent)\/[a-f0-9-]{36}\/[a-f0-9]{64}$/.test(set))
  const root = set.slice(0, set.lastIndexOf('/'))
  const decrypt = async (path, checksum, sha256) => {
    const encrypted = await checked(archive, path, checksum)
    const d = new Decrypter()
    d.addIdentity(identity)
    const data = Buffer.from(await d.decrypt(encrypted))
    if (sha256) verify(digest(data) === sha256)
    return data
  }
  const manifest = parse(await decrypt(set + '.age', set.split('/').at(-1)))
  verify(manifest.format === 1 && manifest.release === release && manifest.source.schema_version === 8)
  if (expected || manifest.source.environment === 'production') {
    verify(
      expected &&
        manifest.source.environment === 'production' &&
        manifest.source.id === expected.source &&
        manifest.source.neon_project === expected.project &&
        manifest.source.neon_branch === expected.branch &&
        manifest.snapshot === expected.snapshot &&
        manifest.media.length === expected.images &&
        Object.keys(manifest.tables).length === expected.tables &&
        expected.tables === tables.length,
    )
  }
  // Verify every database part before asking the migrator to create a fresh schema.
  const chunks = {}
  for (const table of tables) {
    const { parts } = manifest.tables[table]
    chunks[table] = []
    for (const [i, { checksum, sha256 }] of parts.entries())
      chunks[table].push(await decrypt(root + '/' + table + '-' + i + '.age', checksum, sha256))
  }

  return async (sql, id, environment) => {
    verify(id !== manifest.source.id && environment === manifest.source.environment)
    for (const table of tables) {
      const { count, sequence } = manifest.tables[table]
      const columns = (
        await sql.all(
          `SELECT column_name FROM information_schema.columns
        WHERE table_schema='guide' AND table_name=? ORDER BY ordinal_position`,
          table,
        )
      ).map((r) => r.column_name)
      verify(columns.length)
      for (const chunk of chunks[table]) {
        const rows = parse(gunzipSync(chunk))
        const parameters = rows.map(() => '(' + columns.map(() => '?').join(',') + ')')
        const values = rows.flatMap((row) => {
          // A pre-extension rehearsal snapshot has exactly the five original fields.
          if (
            table === 'klubi_members' &&
            columns.includes('profile') &&
            columns.includes('external_id') &&
            !Object.hasOwn(row, 'profile') &&
            !Object.hasOwn(row, 'external_id')
          ) {
            row.profile = {}
            row.external_id = null
          }
          verify(Object.keys(row).length === columns.length && columns.every((c) => Object.hasOwn(row, c)))
          return columns.map((c) => row[c])
        })
        await sql.run(
          'INSERT INTO guide.' +
            table +
            ' (' +
            columns.map((c) => '"' + c + '"').join(',') +
            ') VALUES ' +
            parameters.join(','),
          ...values,
        )
      }
      verify((await sql.get('SELECT count(*) AS n FROM guide.' + table)).n === count)
      if (sequences[table]) {
        await sql.get(
          'SELECT setval(pg_get_serial_sequence(?,?),?,?)',
          'guide.' + table,
          sequences[table],
          sequence.last_value,
          sequence.is_called,
        )
      }
    }
    // Never revive login sessions, staff credentials, key access or worker leases.
    for (const table of ['sessions', 'visit_sessions', 'klubi_sessions', 'login_limits'])
      await sql.run('DELETE FROM guide.' + table)
    await sql.run(
      'UPDATE guide.auth SET disabled=true,hash=NULL,salt=NULL,setup=NULL,setup_expires=NULL,mfa_secret=NULL,mfa_step=NULL',
    )
    await sql.run('UPDATE guide.content_keys SET revoked=? WHERE revoked IS NULL', Date.now())
    await sql.run('UPDATE guide.invitations SET claim_id=NULL,claim_until=NULL')
    // Never re-enable a link that might have been used after this snapshot.
    if (environment === 'production') await sql.run('UPDATE guide.invitations SET token=NULL')
    const names = await mediaNames(sql)
    verify(names.length === manifest.media.length)
    const images = imagesFor(id)
    for (const [i, name] of names.entries()) {
      const file = manifest.media[i]
      // Old sets share immutable objects. New staff sets expire with their own images.
      const local = environment !== 'production' && file.path.startsWith(root + '/')
      const path = local ? file.path.slice(root.length + 1) : file.path
      verify(file.name === name && /^media\/[a-f0-9]{64}$/.test(path))
      const data = await decrypt(file.path + '/' + file.checksum + '.age', file.checksum, file.sha256)
      await images.save(name, data)
      verify(digest(await imageBytes(images, name)) === file.sha256)
    }
  }
}
