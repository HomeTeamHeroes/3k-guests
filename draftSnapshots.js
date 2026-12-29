import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { checkDraft, draftCopies, draftField } from './draftChanges.js'
import { targets } from './guideTranslations.js'

const metadata = 'id,version,created,author,"changeCount",status,"closedAt","closedVersion"'
const undoInput = z.strictObject({ version: z.number().int().positive() })

// Work on a private copy of the current draft. Later edits to other languages,
// dates, cards or sections survive even when staff have reordered the cards.
function reverseField(location, original, selector) {
  const { target, property, item } = location
  const before = original.target[original.property]
  if (selector.languages) {
    const restored = { ...target[property] }
    for (const lang of selector.languages) {
      if (lang === 'sv' && before?.sv === undefined) delete restored.sv
      else restored[lang] = before?.[lang] ?? ''
    }
    // Keep later work in other languages, including an explicit review.
    const changedSource = selector.languages.includes('fi')
    const flags = targets.filter((lang) => {
      if (changedSource && restored[lang] !== before?.[lang]) return !!restored[lang]
      if (changedSource || selector.languages.includes(lang))
        return restored.fi !== before?.fi ? !!restored[lang] : before?.needsReview?.includes(lang)
      return restored.needsReview?.includes(lang)
    })
    if (flags.length) restored.needsReview = flags
    else delete restored.needsReview
    if (before || restored.fi || restored.en || restored.sv) {
      target[property] = restored
      return
    }
  }
  if (before === undefined) delete target[property]
  else target[property] = before
  if (selector.field === 'exceptions' && !original.item.exceptions && !Object.keys(target).length)
    delete item.exceptions
}

function compare(original, draft, entries, pending) {
  return entries.map(({ after, ...selector }) => {
    const old = draftField(original.visible, selector)
    const before = old.target[old.property]
    const now = draftField(draft.visible, selector)
    const current = now.error ? undefined : now.target[now.property]
    const saved = draftField(draft.stored, selector)
    const previous = draftField(original.stored, selector)
    const values = (selector.languages || [null]).map((lang) => {
      const read = (value) => (lang ? value?.[lang] : value) ?? null
      const row = { lang, before: read(before), after: read(after) }
      if (pending && read(current) !== row.after) row.current = read(current)
      else if (pending && !saved.error && read(saved.target[saved.property]) !== row.after)
        row.current = read(saved.target[saved.property])
      return row
    })
    const conflict =
      pending && (Boolean(now.error || saved.error || previous.error) || values.some((v) => 'current' in v))
    if (pending && !conflict) {
      reverseField(now, old, selector)
      reverseField(saved, previous, selector)
    }
    const trail = old.trail.map(({ id, title }) => ({ id, title }))
    return { ...selector, trail, values, conflict }
  })
}

export function installDraftSnapshots(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS draft_snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      doc TEXT NOT NULL CHECK(doc='pajulahti'), version INTEGER NOT NULL,
      created TEXT NOT NULL, keyId INTEGER NOT NULL, author TEXT NOT NULL,
      original TEXT NOT NULL, changes TEXT NOT NULL, changeCount INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending', closedAt TEXT, closedVersion INTEGER,
      UNIQUE(doc,version)
    )
  `)
}

export function createDraftSnapshots(sql, staffBodyLimit, campus = 'pajulahti') {
  async function record(id, version, key, original, visible, changes) {
    const entries = changes.map((selector) => {
      const { target, property } = draftField(visible, selector)
      return { ...selector, after: target[property] }
    })
    await sql.run(
      `INSERT INTO draft_snapshots(doc,version,created,"keyId",author,original,changes,"changeCount")
      VALUES(?,?,?,?,?,?,?,?)`,

      id,
      version,
      new Date().toISOString(),
      key.id,
      key.label,
      original,
      JSON.stringify(entries),
      entries.length,
    )
  }

  async function list() {
    const { version } = await sql.get('SELECT version FROM docs WHERE id=?', campus)
    const snapshots = await sql.all(
      `SELECT ${metadata} FROM draft_snapshots WHERE doc=? ORDER BY version DESC`,
      campus,
    )
    return { version, snapshots }
  }

  // Both the staff comparison and the actual undo compute the same proposed result.
  // Neither the saved snapshot nor a client-supplied replacement draft goes to the browser.
  async function inspect(snapshotId, { draft: current, version }) {
    if (!/^[1-9]\d*$/.test(snapshotId) || !Number.isSafeInteger(Number(snapshotId))) return null
    const row = await sql.get(
      `SELECT ${metadata},original,changes FROM draft_snapshots WHERE doc=? AND id=?`,
      campus,
      Number(snapshotId),
    )
    if (!row) return null
    const { original, changes: raw, ...snapshot } = row
    const pending = snapshot.status === 'pending'
    const before = draftCopies(original)
    const draft = draftCopies(current)
    const changes = compare(before, draft, JSON.parse(raw), pending)
    let blocked = pending ? null : 'closed'
    if (changes.some((change) => change.conflict)) blocked = 'overlap'
    let restored
    if (!blocked) {
      try {
        const checked = checkDraft(campus, draft, version + 1, staffBodyLimit)
        if (checked.error) blocked = 'incompatible'
        // Use the original bytes only when doing so cannot overwrite a later edit.
        else restored = isDeepStrictEqual(draft.stored, before.stored) ? original : checked.json
      } catch (error) {
        if (!(error instanceof z.ZodError)) throw error
        blocked = 'incompatible'
      }
    }
    return { review: { snapshot, version, changes, blocked }, restored }
  }

  async function undo(snapshotId, body, current) {
    const { version } = undoInput.parse(body)
    if (version !== current.version) return { status: 409, error: 'conflict' }
    const result = await inspect(snapshotId, current)
    if (!result) return { status: 404, error: 'missing' }
    if (result.review.blocked) return { status: 409, error: 'undoBlocked' }
    await sql.run('UPDATE docs SET draft=?,version=version+1 WHERE id=?', result.restored, campus)
    await sql.run(
      `UPDATE draft_snapshots SET status='undone',"closedAt"=?,"closedVersion"=? WHERE doc=? AND id=?`,
      new Date().toISOString(),
      version + 1,
      campus,
      result.review.snapshot.id,
    )
  }

  async function close(id, action, version) {
    if (id !== campus || action === 'save') return
    await sql.run(
      `UPDATE draft_snapshots SET status=?,"closedAt"=?,"closedVersion"=? WHERE doc=? AND status='pending'`,
      action === 'publish' ? 'published' : 'restored',
      new Date().toISOString(),
      version,
      campus,
    )
  }

  return { record, list, inspect, undo, close }
}
