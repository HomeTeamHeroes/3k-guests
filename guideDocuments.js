import { upgradeGuestbook } from './guestbook.js'
import { published, ready, validate, validEventLinks } from './model.js'
import { addSwedish } from './scripts/localize.js'
import { applyDraftChanges, checkDraft, draftCopies } from './draftChanges.js'
import { draftBatch } from './contentSchema.js'
import { createDraftSnapshots } from './draftSnapshots.js'

export const staffBodyLimit = 3 * 1024 * 1024

// Only the guest view gets Swedish fallback text and public photo restrictions.
function guestDocument(raw, preview, showStarterPhotos) {
  const record = upgradeGuestbook(JSON.parse(raw))
  if (!showStarterPhotos && record.media)
    record.media = record.media.filter((m) => !m.src.startsWith('/images/'))
  const result = preview || !showStarterPhotos ? published(record) : record
  addSwedish(result)
  return result
}

export function createGuideDocuments(db, transaction, demo = false) {
  const get = (q, ...args) => db.prepare(q).get(...args)
  const snapshots = demo ? null : createDraftSnapshots(db, staffBodyLimit)

  function readGuide(preview, showStarterPhotos) {
    const rows = db.prepare(preview ? 'SELECT id,draft AS doc FROM docs' : 'SELECT id,live AS doc FROM docs')
    return Object.fromEntries(
      rows.all().map(({ id, doc }) => [id, guestDocument(doc, preview, showStarterPhotos)]),
    )
  }

  // Integration reads select just the requested document and representation.
  function readLive(id, showStarterPhotos) {
    const row = get('SELECT live FROM docs WHERE id=?', id)
    return guestDocument(row.live, false, showStarterPhotos)
  }

  function storedDraft(id) {
    return get('SELECT draft,version FROM docs WHERE id=?', id)
  }

  function readDraft(id) {
    const { draft, version } = storedDraft(id)
    return { draft: upgradeGuestbook(JSON.parse(draft)), version }
  }

  function editDraft(id, input, save, key) {
    const batch = draftBatch.parse(input)
    const { draft: original, version } = storedDraft(id)
    if (batch.version !== version) return { status: 409, error: 'conflict', version }
    const draft = draftCopies(original)
    const result = applyDraftChanges(draft, batch.changes)
    if (result.error) return result
    const checked = checkDraft(id, draft, version + 1, staffBodyLimit)
    if (checked.error) return checked
    if (!save || !result.changes.length) return { ...result, version, saved: false }

    // Never commit an assistant edit without its recovery record. The version
    // predicate also protects against a different writer committing after the read.
    return transaction(() => {
      const updated = get(
        'UPDATE docs SET draft=?,version=version+1 WHERE id=? AND version=? RETURNING version',
        checked.json,
        id,
        version,
      )
      if (!updated)
        return {
          status: 409,
          error: 'conflict',
          version: get('SELECT version FROM docs WHERE id=?', id).version,
        }
      snapshots.record(id, updated.version, key, original, draft.visible, result.changes)
      return { ...result, version: updated.version, saved: true }
    })
  }

  function staffState(id) {
    return {
      ...readDraft(id),
      ...(snapshots && id === 'pajulahti' ? { reviewEnabled: true } : {}),
      history: db.prepare('SELECT rev,created FROM history WHERE doc=? ORDER BY rev DESC').all(id),
    }
  }

  function staffEdit(id, action, { version, rev, draft }) {
    if (!['save', 'publish', 'restore'].includes(action)) return { status: 404, error: 'missing' }
    // BEGIN IMMEDIATE holds the write lock from the version check through the update.
    return transaction(() => {
      const current = get('SELECT version FROM docs WHERE id=?', id)
      if (version !== current.version) return { status: 409, error: 'conflict' }
      if (action === 'restore') {
        const row = get('SELECT content FROM history WHERE doc=? AND rev=?', id, rev)
        if (!row) return { status: 404, error: 'missing' }
        draft = JSON.parse(row.content)
      }
      const parsed = validate(id, draft)
      if (action === 'publish' && !validEventLinks(parsed)) return { status: 422, error: 'eventLink' }
      if (action === 'publish' && !ready(parsed)) return { status: 422, error: 'structure' }
      const json = JSON.stringify(parsed)
      db.prepare('UPDATE docs SET draft=?,version=version+1 WHERE id=?').run(json, id)
      snapshots?.close(id, action, version + 1)
      if (action === 'publish') {
        db.prepare('UPDATE docs SET live=? WHERE id=?').run(JSON.stringify(published(parsed)), id)
        db.prepare('INSERT INTO history(doc,created,content) VALUES(?,?,?)').run(
          id,
          new Date().toISOString(),
          json,
        )
      }
      return { state: staffState(id) }
    })
  }

  const reviews = snapshots && {
    list: snapshots.list,
    compare: (id) => snapshots.inspect(id, storedDraft('pajulahti'))?.review,
    undo: (id, body) =>
      transaction(() => {
        const failure = snapshots.undo(id, body, storedDraft('pajulahti'))
        return failure || { state: staffState('pajulahti') }
      }),
  }
  return { readGuide, readLive, readDraft, editDraft, staffState, staffEdit, reviews }
}
