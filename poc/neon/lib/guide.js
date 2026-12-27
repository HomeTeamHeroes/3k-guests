import { isDeepStrictEqual } from 'node:util'

const doc = 'pajulahti'
const schema = 'pajulahti_poc'

// Read json as text. Both node-postgres and PGlite otherwise parse and normalize it.
export async function readGuide(db) {
  const { rows } = await db.query(
    `SELECT draft::text, live::text, version,
            (SELECT max(rev) FROM ${schema}.history WHERE doc = d.id) AS revision,
            (SELECT count(*)::int FROM ${schema}.draft_snapshots WHERE doc = d.id) AS snapshots,
            current_user = 'pajulahti_demo' AND
              NOT has_column_privilege('${schema}.docs', 'live', 'UPDATE') AS restricted
       FROM ${schema}.docs d WHERE id = $1`, [doc],
  )
  const row = rows[0]
  if (!row?.restricted) throw new Error('Missing fixture or wrong database role')
  return row
}

function breakfast(guide) {
  if (guide.fixture !== 'fictional-pajulahti-v1') throw new Error('Unexpected guide')
  const page = guide.pages.find((p) => p.id === 'welcome')
  const section = page.sections.find((s) => s.id === 'meals')
  return section.items.find((i) => i.id === 'sunrise')
}

export function summary(row) {
  const live = breakfast(JSON.parse(row.live))
  const draft = breakfast(JSON.parse(row.draft))
  return {
    title: draft.title.en,
    published: live.times[0],
    draft: draft.times[0],
    version: row.version,
    revision: row.revision,
  }
}

// A concurrent winner makes the UPDATE return no rows, so no snapshot is written.
// An INSERT failure also aborts the UPDATE, even outside a surrounding transaction.
export async function changeHours(db, before, hours) {
  const draft = JSON.parse(before.draft)
  breakfast(draft).times[0] = hours
  const { rows } = await db.query(
    `WITH changed AS (
       UPDATE ${schema}.docs SET draft = $1::json, version = version + 1
        WHERE id = $2 AND version = $3
        RETURNING id, version
     )
     INSERT INTO ${schema}.draft_snapshots (doc, version, original)
       SELECT id, version, $4::json FROM changed
       RETURNING version`, [JSON.stringify(draft), doc, before.version, before.draft],
  )
  return rows[0]?.version ?? null
}

// This small proof only permits an immediate undo. A later edit must never be lost.
export async function undo(db, version) {
  const { rows } = await db.query(
    `WITH restored AS (
       UPDATE ${schema}.docs d SET draft = s.original, version = d.version + 1
         FROM ${schema}.draft_snapshots s
        WHERE d.id = $1 AND d.version = $2 AND s.doc = d.id
          AND s.version = d.version AND s.closed_version IS NULL
        RETURNING d.id, d.version
     )
     UPDATE ${schema}.draft_snapshots s SET closed_version = r.version
       FROM restored r WHERE s.doc = r.id AND s.version = $2
       RETURNING s.closed_version`, [doc, version],
  )
  return rows[0]?.closed_version ?? null
}

export async function rehearse(db) {
  let before, edited, restored
  await db.query('BEGIN')
  try {
    await db.query("SET LOCAL lock_timeout = '2s'")
    await db.query("SET LOCAL statement_timeout = '5s'")
    before = await readGuide(db)
    const next = await changeHours(db, before, '08:00–10:00')
    if (next !== before.version + 1) throw new Error('Edit failed')

    const second = await changeHours(db, before, '08:30–10:30')
    if (second !== null) throw new Error('Stale edit accepted')
    edited = await readGuide(db)
    if (edited.version !== next || edited.snapshots !== before.snapshots + 1 ||
        edited.live !== before.live || summary(edited).draft !== '08:00–10:00' ||
        edited.draft === before.draft) throw new Error('Incorrect edit')

    if (await undo(db, next) !== next + 1) throw new Error('Undo failed')
    restored = await readGuide(db)
    if (restored.draft !== before.draft || restored.live !== before.live ||
        restored.version !== next + 1) throw new Error('Restoration mismatch')
  } finally {
    // Successful runs also roll back, including version increments and the snapshot.
    await db.query('ROLLBACK')
  }
  const after = await readGuide(db)
  if (!isDeepStrictEqual(after, before)) throw new Error('Rollback mismatch')
  return {
    guide: summary(after),
    result: {
      attempted: summary(edited).draft,
      editedVersion: edited.version,
      restoredVersion: restored.version,
      restoredBytes: Buffer.byteLength(restored.draft),
      staleRejected: true,
      publishedUnchanged: true,
      rolledBack: true,
    },
  }
}
