import { createHash, randomBytes } from 'node:crypto'

// Each pilot key belongs to one campus. Only reading published content is implicit.
const hash = (token) => createHash('sha256').update(token).digest('hex')
function grants({ scope, draftRead, draftWrite }) {
  const permissions = ['content:read']
  if (draftRead === 1) {
    permissions.push('draft:read')
    if (draftWrite === 1) permissions.push('draft:write')
  }
  return { scope, permissions }
}

export function installContentKeys(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS content_keys (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      label TEXT NOT NULL, tokenHash TEXT NOT NULL UNIQUE,
      scope TEXT NOT NULL CHECK(scope='pajulahti'),
      draftRead INTEGER NOT NULL CHECK(draftRead IN (0,1)),
      created INTEGER NOT NULL, expires INTEGER NOT NULL, revoked INTEGER
    );
  `)
  // Existing draft readers keep their original permissions when this version starts.
  if (
    !db
      .prepare('PRAGMA table_info(content_keys)')
      .all()
      .some((column) => column.name === 'draftWrite')
  )
    db.exec(`ALTER TABLE content_keys ADD COLUMN draftWrite INTEGER NOT NULL DEFAULT 0
      CHECK(draftWrite IN (0,1) AND draftWrite <= draftRead)`)
}

export async function authenticateContentKey(store, authorization) {
  const token = /^Bearer +(3k_content_[a-f0-9]{64})$/i.exec(authorization)?.[1]
  if (!token) return null
  const row = await store.read((sql) =>
    sql.get(
      'SELECT id,label,scope,"draftRead","draftWrite" FROM content_keys WHERE "tokenHash"=? AND scope=? AND revoked IS NULL AND expires>?',
      hash(token),
      store.campus ?? 'pajulahti',
      Date.now(),
    ),
  )
  return row ? { ...grants(row), id: row.id, label: row.label } : null
}

// Provisioning is local to the server. No HTTP handler can create or recover a key.
function describe(row) {
  return {
    id: row.id,
    label: row.label,
    ...grants(row),
    created: new Date(row.created).toISOString(),
    expires: new Date(row.expires).toISOString(),
    revoked: row.revoked === null ? null : new Date(row.revoked).toISOString(),
  }
}

export async function createContentKey(store, label, { draft = false, draftWrite = false, days = 30 } = {}) {
  if (typeof label !== 'string' || !label.trim() || label.length > 80 || /[\x00-\x1f\x7f]/.test(label))
    throw new Error('Provide a connection name of 1–80 characters.')
  if (
    typeof draft !== 'boolean' ||
    typeof draftWrite !== 'boolean' ||
    !Number.isInteger(days) ||
    days < 1 ||
    days > 90
  )
    throw new Error('Use --draft or --draft-write and a lifetime of 1–90 days.')
  const token = '3k_content_' + randomBytes(32).toString('hex')
  const created = Date.now()
  const row = await store.write((sql) =>
    sql.get(
      `INSERT INTO content_keys(label,"tokenHash",scope,"draftRead","draftWrite",created,expires) VALUES(?,?,?,?,?,?,?)
       RETURNING id,label,scope,"draftRead","draftWrite",created,expires,revoked`,
      label.trim(),
      hash(token),
      store.campus ?? 'pajulahti',
      Number(draft || draftWrite),
      Number(draftWrite),
      created,
      created + days * 86400000,
    ),
  )
  return { ...describe(row), token }
}

export async function listContentKeys(store) {
  return (
    await store.read((sql) =>
      sql.all(
        'SELECT id,label,scope,"draftRead","draftWrite",created,expires,revoked FROM content_keys ORDER BY id',
      ),
    )
  ).map(describe)
}

export async function revokeContentKey(store, id) {
  const result = await store.write((sql) =>
    sql.run('UPDATE content_keys SET revoked=? WHERE id=? AND revoked IS NULL', Date.now(), id),
  )
  if (!result) throw new Error('Key not found or already revoked.')
  return { id, revoked: true }
}
