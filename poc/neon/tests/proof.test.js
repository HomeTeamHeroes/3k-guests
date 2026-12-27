import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { sqliteFixture, sampleSql } from '../scripts/fixture.js'
import { changeHours, readGuide, rehearse, undo } from '../lib/guide.js'
import { createHandler } from '../lib/handler.js'
import { previewPool } from '../api/proof.js'

const db = new PGlite()
const sql = (name) => readFile(new URL('../sql/' + name + '.sql', import.meta.url), 'utf8')
const fixture = sqliteFixture()

before(async () => {
  await db.exec(await sql('schema'))
  await db.exec(sampleSql())
  await db.exec('CREATE ROLE pajulahti_demo')
  await db.exec(await sql('grants'))
  await db.exec('SET ROLE pajulahti_demo')
})

after(() => db.close())

test('SQLite text, Finnish characters, versions and publication history survive the import', async () => {
  const guide = await readGuide(db)
  assert.equal(guide.draft, fixture.doc.draft)
  assert.equal(guide.live, fixture.doc.live)
  assert.equal(guide.version, fixture.doc.version)
  assert.equal(guide.snapshots, 0)
  assert.equal(guide.revision, fixture.publication.rev)
  const { rows } = await db.query('SELECT doc, created, content::text FROM pajulahti_poc.history')
  assert.equal(rows[0].doc, fixture.doc.id)
  assert.equal(rows[0].content, fixture.publication.content)
  assert.equal(+rows[0].created, Date.parse(fixture.publication.created))
})

test('the preview login cannot publish, rewrite history, remove a guide or add a campus', async () => {
  for (const statement of [
    'UPDATE pajulahti_poc.docs SET live = draft',
    'INSERT INTO pajulahti_poc.history SELECT * FROM pajulahti_poc.history',
    'DELETE FROM pajulahti_poc.history',
    'DELETE FROM pajulahti_poc.docs',
    'INSERT INTO pajulahti_poc.docs SELECT * FROM pajulahti_poc.docs',
    'UPDATE pajulahti_poc.draft_snapshots SET original = NULL',
  ]) await assert.rejects(db.query(statement), { code: '42501' })
})

test('only the requested slot changes, stale saves and late or repeated undos fail', async () => {
  await db.query('BEGIN')
  try {
    const original = await readGuide(db)
    const expected = JSON.parse(original.draft)
    expected.pages[0].sections[0].items[0].times[0] = '08:00–09:00'
    assert.equal(await changeHours(db, original, '08:00–09:00'), 8)
    assert.equal(await changeHours(db, original, '09:00–10:00'), null)
    const edited = await readGuide(db)
    assert.deepEqual(JSON.parse(edited.draft), expected)
    assert.equal(edited.live, original.live)
    assert.equal(edited.snapshots, 1)
    assert.equal(await changeHours(db, edited, '08:15–09:00'), 9)
    assert.equal(await undo(db, 8), null)
    assert.equal(await undo(db, 9), 10)
    assert.equal(await undo(db, 9), null)
    assert.equal((await readGuide(db)).draft, edited.draft)
    const { rows } = await db.query('SELECT closed_version FROM pajulahti_poc.draft_snapshots WHERE version = 9')
    assert.equal(rows[0].closed_version, 10)
  } finally {
    await db.query('ROLLBACK')
  }
})

test('snapshot insert failure leaves no untracked draft edit', async () => {
  const original = await readGuide(db)
  await db.query('BEGIN')
  try {
    await db.query('INSERT INTO pajulahti_poc.draft_snapshots (doc, version, original) SELECT id, version + 1, draft FROM pajulahti_poc.docs')
    await db.query('SAVEPOINT before_edit')
    await assert.rejects(changeHours(db, original, '09:00–10:00'), { code: '23505' })
    await db.query('ROLLBACK TO before_edit')
    assert.deepEqual(await readGuide(db), { ...original, snapshots: 1 })
  } finally {
    await db.query('ROLLBACK')
  }
})

test('successful rehearsals undo byte-for-byte, roll back and can repeat', async () => {
  const original = await readGuide(db)
  const first = await rehearse(db)
  assert.equal(first.result.restoredBytes, Buffer.byteLength(fixture.doc.draft))
  assert.equal(first.result.editedVersion, 8)
  assert.equal(first.result.restoredVersion, 9)
  assert.equal(first.result.staleRejected, true)
  assert.equal(first.result.publishedUnchanged, true)
  assert.equal(first.result.rolledBack, true)
  assert.deepEqual(await rehearse(db), first)
  assert.deepEqual(await readGuide(db), original)
})

test('a database owner cannot accidentally run the proof', async () => {
  await db.query('RESET ROLE')
  try {
    await assert.rejects(rehearse(db), /wrong database role/)
  } finally {
    await db.query('SET ROLE pajulahti_demo')
  }
})

function request(method, header, query = db.query.bind(db)) {
  const headers = {}
  const released = []
  const handler = createHandler(() => ({
    connect: async () => ({ query, release: (discard) => released.push(discard) }),
  }))
  return handler({ method, headers: { 'x-pajulahti-proof': header } }, {
    setHeader: (name, value) => { headers[name] = value },
    status: (status) => ({ json: (body) => ({ status, body, headers, released }) }),
  })
}

test('GET returns only a small uncached summary and POST only runs a fixed rehearsal', async () => {
  const read = await request('GET')
  assert.equal(read.status, 200)
  assert.equal(read.headers['Cache-Control'], 'private, no-store')
  assert.deepEqual(read.released, [false])
  assert.deepEqual(read.body, {
    guide: { title: 'Breakfast at Birch Lodge', published: '07:00–09:00', draft: '07:30–09:30', version: 7, revision: 4 },
  })
  assert.equal((await request('POST')).status, 403)
  assert.equal((await request('POST', 'publish')).status, 403)
  assert.equal((await request('DELETE')).status, 405)
  const run = await request('POST', 'rehearse')
  assert.equal(run.status, 200)
  assert.deepEqual(run.released, [false])
  assert.deepEqual(run.body.guide, read.body.guide)
  assert.equal(run.body.result.attempted, '08:00–10:00')
})

test('a mid-run failure rolls back, discards the connection and hides driver details', async () => {
  const original = await readGuide(db)
  const response = await request('POST', 'rehearse', async (text, params) => {
    if (text.includes('WITH restored')) throw new Error('confidential diagnostic')
    return db.query(text, params)
  })
  assert.equal(response.status, 503)
  assert.deepEqual(response.released, [true])
  assert.doesNotMatch(JSON.stringify(response.body), /confidential/)
  assert.deepEqual(await readGuide(db), original)
})

test('no production connection or fallback to the normal DATABASE_URL', (t) => {
  const original = { ...process.env }
  t.after(() => { process.env = original })
  process.env = { VERCEL_ENV: 'production', PAJULAHTI_POC_DATABASE_URL: 'unused' }
  assert.throws(previewPool, /configured previews/)
  process.env = { VERCEL_ENV: 'preview', DATABASE_URL: 'unused' }
  assert.throws(previewPool, /configured previews/)
})

test('the static build also fails closed outside a configured preview', () => {
  const build = (env) => execFileSync(process.execPath, ['scripts/check-preview.js'], {
    cwd: new URL('../', import.meta.url), env, stdio: 'pipe',
  })
  const configured = { VERCEL_ENV: 'preview', PAJULAHTI_POC_DATABASE_URL: 'unused' }
  assert.doesNotThrow(() => build(configured))
  assert.throws(() => build({ ...configured, VERCEL_ENV: 'production' }), /only build/)
  assert.throws(() => build({ VERCEL_ENV: 'preview' }), /only build/)
})
