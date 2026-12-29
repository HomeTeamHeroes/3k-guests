import { upgradeGuestbook } from './guestbook.js'
import { guideContent, published, ready, validate, validEventLinks } from './model.js'
import { addSwedish } from './scripts/localize.js'
import { applyDraftChanges, checkDraft, draftCopies, draftField } from './draftChanges.js'
import { draftBatch } from './contentSchema.js'
import { createDraftSnapshots } from './draftSnapshots.js'
import { isDeepStrictEqual } from 'node:util'
import { createHash } from 'node:crypto'

export const staffBodyLimit = 3 * 1024 * 1024

// Only the guest view gets Swedish fallback text and public photo restrictions.
function guestDocument(raw, preview, showStarterPhotos) {
  const record = upgradeGuestbook(guideContent(JSON.parse(raw)))
  if (!showStarterPhotos && record.media)
    record.media = record.media.filter((m) => !m.src.startsWith('/images/'))
  const result = preview || !showStarterPhotos ? published(record) : record
  addSwedish(result)
  return result
}

// Project only after upgrading legacy documents. Never rewrite a backup or snapshot on read.
function withoutMap(doc) {
  if (doc.ui) {
    for (const key of [
      'places',
      'map',
      'legend',
      'zoomIn',
      'zoomOut',
      'reset',
      'original',
      'unavailable',
      'directions',
      'pin',
    ])
      delete doc.ui[key]
    return doc
  }
  const links = (items) =>
    items
      .filter((i) => i.icon !== 'Map' && !/^page:map$/i.test(i.target))
      .map((i) => (/^(place|category):/i.test(i.target) ? { ...i, target: '' } : i))
  delete doc.map
  delete doc.places
  delete doc.categories
  doc.menu = links(doc.menu)
  doc.pages = doc.pages.filter((p) => p.id.toLowerCase() !== 'map')
  for (const page of doc.pages) {
    page.sections = page.sections.filter((s) => s.layout !== 'map' && s.id.toLowerCase() !== 'map')
    for (const section of page.sections) section.items = links(section.items)
  }
  return doc
}

export function createGuideDocuments(store, demo = false, pilot = false) {
  const campus = store.campus ?? 'pajulahti'
  const view = (doc) => (pilot ? withoutMap(doc) : doc)
  // Only live content enters this cache. All three languages travel together so
  // switching language remains instant. Keep starter-photo permissions separate.
  const cache = new Map()
  const waiting = new Map()
  async function publishedCopy(photos) {
    const previous = cache.get(photos)
    const known = previous?.revisions ?? {}
    const rows = store.publications
      ? await store.publications(known)
      : await store.read((sql) => sql.all('SELECT id,live AS doc FROM docs ORDER BY id'))
    if (previous && rows.every((row) => row.doc === null)) return previous
    const revisions = {},
      parts = {},
      uploads = new Set()
    for (const { id, doc, rev } of rows) {
      revisions[id] = rev
      const part = doc === null ? previous.parts[id] : view(guestDocument(doc, false, photos))
      parts[id] = part
      if (part.map?.src) uploads.add(part.map.src)
      for (const image of part.media ?? []) uploads.add(image.src)
    }
    const body = JSON.stringify(parts)
    const etag = '"' + createHash('sha256').update(body).digest('base64url') + '"'
    const entry = { body, etag, parts, revisions, uploads }
    if (store.publications) cache.set(photos, entry)
    return entry
  }
  function publicGuide(photos) {
    // Coalesce only readers already waiting before starting the database query.
    // A request arriving after a publish must never join an older in-flight read.
    if (!waiting.has(photos))
      waiting.set(
        photos,
        new Promise((resolve, reject) => {
          setImmediate(() => {
            waiting.delete(photos)
            publishedCopy(photos).then(resolve, reject)
          })
        }),
      )
    return waiting.get(photos)
  }
  const snapshots = (sql) => (demo ? null : createDraftSnapshots(sql, staffBodyLimit, campus))
  const storedDraft = (sql, id, lock = false) =>
    sql.get('SELECT draft,version FROM docs WHERE id=?' + (lock ? sql.lock : ''), id)

  async function readGuide(preview, showStarterPhotos) {
    const rows = await store.read((sql) =>
      sql.all(preview ? 'SELECT id,draft AS doc FROM docs' : 'SELECT id,live AS doc FROM docs'),
    )
    return Object.fromEntries(
      rows.map(({ id, doc }) => [id, view(guestDocument(doc, preview, showStarterPhotos))]),
    )
  }

  async function readLive(id, showStarterPhotos) {
    const row = await store.read((sql) => sql.get('SELECT live FROM docs WHERE id=?', id))
    return view(guestDocument(row.live, false, showStarterPhotos))
  }

  async function readDraft(sql, id) {
    const { draft, version } = await storedDraft(sql, id)
    return { draft: view(upgradeGuestbook(JSON.parse(draft))), version }
  }

  async function editDraft(id, input, save, key) {
    const batch = draftBatch.parse(input)
    const transaction = save ? store.write : store.read
    return transaction(async (sql) => {
      const { draft: original, version } = await storedDraft(sql, id, save)
      // A competing editor can keep us waiting after HTTP authentication.
      const active = await sql.get(
        `SELECT 1 FROM content_keys WHERE id=? AND scope=? AND "draftWrite"=1
        AND revoked IS NULL AND expires>?`,
        key.id,
        id,
        Date.now(),
      )
      if (!active) return { status: 401, error: 'unauthorized' }
      if (batch.version !== version) return { status: 409, error: 'conflict', version }
      const draft = draftCopies(original)
      if (pilot) {
        const projected = view(structuredClone(draft.visible))
        for (const [index, change] of batch.changes.entries()) {
          if (change.pageId === 'map') return { status: 422, error: 'invalidField', index }
          const field = draftField(projected, change)
          if (field.error && !draftField(draft.visible, change).error) return { ...field, index }
        }
      }
      const result = applyDraftChanges(draft, batch.changes)
      if (result.error) return result
      const checked = checkDraft(id, draft, version + 1, staffBodyLimit)
      if (checked.error) return checked
      if (!save || !result.changes.length) return { ...result, version, saved: false }
      await sql.run('UPDATE docs SET draft=?,version=version+1 WHERE id=?', checked.json, id)
      await snapshots(sql).record(id, version + 1, key, original, draft.visible, result.changes)
      return { ...result, version: version + 1, saved: true }
    })
  }

  async function staffState(sql, id) {
    const base = id !== 'shared' && (await storedDraft(sql, 'shared'))
    const translationBase = base && JSON.parse(base.draft).translationProfile
    return {
      ...(await readDraft(sql, id)),
      ...(translationBase ? { translationBase } : {}),
      ...(!demo && id === campus ? { reviewEnabled: true } : {}),
      history: await sql.all('SELECT rev,created FROM history WHERE doc=? ORDER BY rev DESC', id),
    }
  }

  function staffEdit(id, action, { version, rev, draft }, authorize) {
    if (!['save', 'publish', 'restore'].includes(action)) return { status: 404, error: 'missing' }
    // All writers take the same document lock before checking the version.
    return store.write(async (sql) => {
      const current = await storedDraft(sql, id, true)
      const denied = await authorize?.(sql)
      if (denied) return denied
      if (version !== current.version) return { status: 409, error: 'conflict' }
      if (action === 'restore') {
        if (!Number.isSafeInteger(rev)) return { status: 404, error: 'missing' }
        const row = await sql.get('SELECT content FROM history WHERE doc=? AND rev=?', id, rev)
        if (!row) return { status: 404, error: 'missing' }
        draft = JSON.parse(row.content)
      }
      if (pilot) {
        if (action === 'publish') {
          // A publisher may approve the exact version reviewed. Never trust a replacement payload.
          const saved = view(upgradeGuestbook(JSON.parse(current.draft)))
          if (draft !== undefined && !isDeepStrictEqual(draft, saved))
            return { status: 403, error: 'forbidden' }
          draft = saved
        } else if (action === 'restore') draft = view(upgradeGuestbook(draft))
        else if (
          !draft ||
          (id !== 'shared' && (!Array.isArray(draft.pages) || !Array.isArray(draft.menu))) ||
          !isDeepStrictEqual(draft, view(structuredClone(draft)))
        )
          return { status: 422, error: 'validation' }
        // The shared document schema also reads historical, map-enabled SQLite guides.
        if (id !== 'shared') draft = { ...draft, map: { src: '', pdf: '' }, places: [], categories: [] }
      }
      const parsed = validate(id, draft)
      if (action === 'publish' && !validEventLinks(parsed)) return { status: 422, error: 'eventLink' }
      if (action === 'publish' && !ready(parsed)) return { status: 422, error: 'structure' }
      const json = JSON.stringify(parsed)
      await sql.run('UPDATE docs SET draft=?,version=version+1 WHERE id=?', json, id)
      await snapshots(sql)?.close(id, action, version + 1)
      if (action === 'publish') {
        await sql.run('UPDATE docs SET live=? WHERE id=?', JSON.stringify(published(parsed)), id)
        await sql.run(
          'INSERT INTO history(doc,created,content) VALUES(?,?,?)',
          id,
          new Date().toISOString(),
          json,
        )
      }
      return { state: await staffState(sql, id) }
    })
  }

  const reviews = !demo && {
    list: () => store.read((sql) => snapshots(sql).list()),
    compare: (id) =>
      store.read(async (sql) => {
        const result = await snapshots(sql).inspect(id, await storedDraft(sql, campus))
        return result?.review
      }),
    undo: (id, body, authorize) =>
      store.write(async (sql) => {
        const current = await storedDraft(sql, campus, true)
        const denied = await authorize?.(sql)
        if (denied) return denied
        const failure = await snapshots(sql).undo(id, body, current)
        return failure || { state: await staffState(sql, campus) }
      }),
  }
  async function publicUpload(path) {
    if (store.publications) return (await publicGuide(false)).uploads.has(path)
    const rows = await store.read((sql) => sql.all('SELECT live FROM docs'))
    return rows.some(({ live }) => {
      const doc = JSON.parse(live)
      return doc.map?.src === path || doc.media?.some(({ src }) => src === path)
    })
  }
  return {
    readGuide,
    publicGuide,
    readLive,
    readDraft: (id) =>
      store.read(async (sql) => {
        const { draft, version } = await readDraft(sql, id)
        return { draft: guideContent(draft), version }
      }),
    editDraft,
    staffState: (id) => store.read((sql) => staffState(sql, id)),
    staffEdit,
    reviews,
    publicUpload,
  }
}
