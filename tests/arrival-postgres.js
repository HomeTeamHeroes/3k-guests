// Run only with an isolated, disposable GUIDE_TEST_POSTGRES cluster.
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { freshPostgres } from './guide-fixture.js'
import { guestDate } from '../src/guestDay.js'
import { runOutbox } from '../postgres/outbox.js'

async function wave(n, parallel, action) {
  const durations = []
  let next = 0
  const start = performance.now()
  await Promise.all(
    Array.from({ length: parallel }, async () => {
      while (next < n) {
        const i = next++,
          before = performance.now()
        await action(i)
        durations.push(performance.now() - before)
      }
    }),
  )
  durations.sort((a, b) => a - b)
  const pct = (q) => Math.round(durations[Math.ceil(q * n) - 1])
  return {
    requests: durations.length,
    parallel,
    p50: pct(0.5),
    p95: pct(0.95),
    elapsed: Math.round(performance.now() - start),
  }
}

for (const campus of ['pajulahti', 'kisakallio']) {
  test(campus + ' simultaneous arrivals, shared connections and mixed local campaigns', async (t) => {
    const db = await freshPostgres(null, false, undefined, 'test', campus)
    const dir = await mkdtemp(join(tmpdir(), 'arrival-'))
    const env = process.env
    let app
    t.after(async () => {
      process.env = env
      app?.server.close()
      app?.server.closeAllConnections()
      await app?.guideStore.close()
      await db.close()
      await rm(dir, { recursive: true, force: true })
    })
    process.env = {
      ...Object.fromEntries(
        Object.entries(env).filter(([k]) => !/^(GUIDE_|VERCEL|SURVEY_|PHOTO_REUSE)/.test(k)),
      ),
      HOST: '127.0.0.1',
      PORT: '0',
      DATA_DIR: dir,
      SECURE_COOKIE: '0',
      GUIDE_PG_ENV: 'test',
      GUIDE_PG_ID: db.id,
      GUIDE_PG_URL: db.runtime,
      GUIDE_PREVIEW_CAMPUS: campus,
      GUIDE_STAFF_MFA_KEY: randomBytes(32).toString('base64url'),
      SURVEY_QUEUE_PAUSED: '1',
    }
    app = await import('../server.js?arrival=' + campus)
    if (!app.server.listening) await once(app.server, 'listening')
    const host = 'http://127.0.0.1:' + app.server.address().port
    const visit = host + '/api/visit/' + campus
    const store = app.guideStore,
      day = guestDate()
    const n = 120
    const guests = Array.from({ length: n }, (_, i) => ({
      email: 'guest' + i + '@example.org',
      access: randomBytes(6).toString('hex'),
    }))
    await store.write(async (sql) => {
      for (const code of ['A', 'B', 'C']) {
        await sql.run(
          "INSERT INTO programmes(campus,code,title,body,url,visible) VALUES(?,?,?,?,'',1)",
          campus,
          code,
          code,
          JSON.stringify({ fi: code, en: code }),
        )
      }
      await sql.run(
        `INSERT INTO stays(campus,name,email,"checkIn","checkOut",code,access)
    SELECT ?, 'Fictional', g.email,?,?,g.code,g.access FROM json_to_recordset(?::json) as g(email text,access text,code text)`,
        campus,
        day,
        day,
        JSON.stringify(guests.map((v, i) => ({ ...v, code: 'ABC'[i % 3] }))),
      )
    })
    const guide = host + '/api/public/guide'
    const headers = { 'X-Forwarded-Host': 'fictional.example.org' }
    const read = await fetch(guide, { headers })
    const etag = read.headers.get('etag')
    assert(etag)
    const data = await read.json()
    assert(data[campus] && !data[campus === 'pajulahti' ? 'kisakallio' : 'pajulahti'])
    const publicStats = await wave(120, 12, async (i) => {
      const r = await fetch(guide, { headers: i % 2 ? headers : { ...headers, 'If-None-Match': etag } })
      assert.equal(r.status, i % 2 ? 200 : 304)
      assert(!r.headers.has('set-cookie'))
      if (i % 2) assert((await r.json())[campus])
    })
    const post = (path, body, cookie) =>
      fetch(path, {
        method: 'POST',
        headers: { 'X-Guide': 'staff', 'Content-Type': 'application/json', ...(cookie && { cookie }) },
        body: JSON.stringify(body),
      })
    const arrivals = await wave(n, 10, async (i) => {
      const r = await post(visit, guests[i])
      assert.equal(r.status, 200)
      const cookie = r.headers.get('set-cookie').split(';')[0]
      await r.json()
      const get = async () => await (await fetch(visit, { headers: { cookie } })).json()
      assert.equal((await get()).programme.body.fi, 'ABC'[i % 3])
      const closed = await post(visit + '/close', {}, cookie)
      assert.equal(closed.status, 200)
      await closed.json()
      assert.equal((await get()).programme, undefined)
    })
    t.diagnostic(JSON.stringify({ campus, publicStats, arrivals }))
    await store.write(async (sql) => {
      for (const code of ['A', 'B', 'C']) {
        const { id } = await sql.get(
          "INSERT INTO campaigns(campus,settings,created) VALUES(?,'{}',0) RETURNING id",
          campus,
        )
        await sql.run(
          `INSERT INTO invitations(campaign,stay,code,"checkOut",mode,due,status,title)
       SELECT ?,id,code,"checkOut",'local',case when code='C' then '2100-01-01T00:00' else '2020-01-01T00:00' end,case when code='B' and id%2=0 then 'cancelled' else 'scheduled' end,'Test' FROM stays WHERE code=?`,
          id,
          code,
        )
      }
    })
    const runs = await Promise.all([runOutbox(store), runOutbox(store), runOutbox(store)])
    assert.equal(
      runs.reduce((n, r) => n + r.released, 0),
      60,
    )
    assert.equal((await runOutbox(store)).released, 0)
    const counts = await store.read((sql) =>
      sql.get(
        `SELECT count(distinct token) AS tokens,count(*) FILTER (WHERE status='ready') AS ready,count(*) FILTER (WHERE status='cancelled' AND token IS NULL) AS cancelled,count(*) FILTER (WHERE status='scheduled' AND token IS NULL) AS future,count(claim_id) AS claimed FROM invitations`,
      ),
    )
    assert.deepEqual(counts, { tokens: 60, ready: 60, cancelled: 20, future: 40, claimed: 0 })
    t.diagnostic(JSON.stringify(counts))
  })
}
