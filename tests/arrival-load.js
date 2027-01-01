// Run in review CI or locally on disposable PostgreSQL. See ops/ARRIVAL_LOAD.md.
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
import { customerFixture } from './customer-fixture.js'
import { customerHttp } from './customer-http.js'
import { guestDate } from '../src/guestDay.js'

const arrivals = 120
const parallel = 12

async function seedStays(owner, campus) {
  const guests = Array.from({ length: arrivals }, (_, i) => ({
    email: 'arrival' + i + '@example.invalid',
    access: randomBytes(6).toString('hex'),
    code: 'ABC'[i % 3],
  }))
  for (const code of 'ABC') {
    await owner.query(
      `INSERT INTO guide.programmes(campus,code,title,body,url,visible)
       VALUES ($1,$2,$2,$3,'',1)`,
      [campus, code, JSON.stringify({ fi: code, en: code, sv: code })],
    )
  }
  await owner.query(
    `INSERT INTO guide.stays(campus,name,email,"checkIn","checkOut",code,access)
     SELECT $1,'',email,$2,$3,code,access
     FROM json_to_recordset($4::json) AS g(email text,access text,code text)`,
    [campus, guestDate(), guestDate(new Date(Date.now() + 86400000)), JSON.stringify(guests)],
  )
  return guests
}

function latency(samples) {
  samples.sort((a, b) => a - b)
  const percentile = (q) => Math.round(samples[Math.ceil(q * samples.length) - 1])
  return { count: samples.length, p50ms: percentile(0.5), p95ms: percentile(0.95) }
}

for (const campus of ['pajulahti', 'kisakallio']) {
  test(campus + ' candidate handles mixed arrivals and recovers from a storage mismatch', async (t) => {
    const dir = execFileSync(
      process.execPath,
      ['scripts/build-staging.js', '--production-candidate', campus],
      {
        encoding: 'utf8',
      },
    ).trim()
    assert.match(dir, /^tmp[/\\]guide-candidate-[\w-]+$/)
    const { host, owner, blob } = await customerFixture(t, campus)
    const app = await import(pathToFileURL(join(dir, 'server.js')).href)
    const { api, send } = await customerHttp(t, host, app.default)
    const guests = await seedStays(owner, campus)
    const guide = '/api/public/guide'
    const visit = 'visit/' + campus
    const warm = await send(guide)
    assert.equal(warm.status, 200)
    const etag = warm.headers.etag
    assert.ok(etag)
    const sessionCount = async () => (await owner.query('SELECT 1 FROM guide.visit_sessions')).rowCount
    async function stay({ email, access, code }) {
      const login = await api(visit, 200, { email, access })
      const cookie = login.headers['set-cookie'][0].split(';')[0]
      const read = async () => (await api(visit, 200, undefined, cookie)).json().programme
      assert.equal((await read()).body.fi, code)
      await api(visit + '/close', 200, {}, cookie)
      assert.equal(await read(), undefined)
    }

    const publicTimes = []
    const visitTimes = []
    let peak = process.memoryUsage.rss()
    const cpu = process.cpuUsage()
    const start = performance.now()
    // One network address, twelve clients. Each alternates full reads and revalidation.
    await Promise.all(
      Array.from({ length: parallel }, async (_, client) => {
        for (let i = client; i < guests.length; i += parallel) {
          const cached = Math.floor(i / parallel) % 2 === 1
          const before = performance.now()
          const result = await send(guide, cached ? { headers: { 'if-none-match': etag } } : {})
          publicTimes.push(performance.now() - before)
          assert.equal(result.status, cached ? 304 : 200)
          assert.equal(result.headers['set-cookie'], undefined)
          if (cached) assert.equal(result.body.length, 0)
          else assert.deepEqual(Object.keys(result.json()).sort(), [campus, 'shared'].sort())
          const loginStart = performance.now()
          await stay(guests[i])
          visitTimes.push(performance.now() - loginStart)
          peak = Math.max(peak, process.memoryUsage.rss())
        }
      }),
    )
    const elapsed = performance.now() - start
    const usage = process.cpuUsage(cpu)
    assert.equal(await sessionCount(), 0)
    t.diagnostic(
      JSON.stringify({
        campus,
        parallel,
        guide: latency(publicTimes),
        stay: latency(visitTimes),
        elapsedMs: Math.round(elapsed),
        arrivalsPerSecond: Number(((arrivals * 1000) / elapsed).toFixed(2)),
        nodeCpuMs: Math.round((usage.user + usage.system) / 1000),
        sampledRssMiB: Math.round(peak / 1024 ** 2),
      }),
    )

    // A cached publication must never mask a private store mismatch.
    blob.available = false
    const burst = guests.slice(0, parallel)
    await Promise.all(
      burst.map(async ({ email, access }) => {
        for (const r of [
          await send(guide, { headers: { 'if-none-match': etag } }),
          await api(visit, 503, { email, access }),
        ]) {
          assert.equal(r.status, 503)
          assert.equal(r.headers['set-cookie'], undefined)
          assert.deepEqual(r.json(), { status: 'closed' })
        }
      }),
    )
    assert.equal(await sessionCount(), 0)
    blob.available = true
    assert.equal((await send('/readyz')).status, 200)
    assert.deepEqual((await send(guide)).json(), warm.json())
    await Promise.all(burst.map(stay))
    assert.equal(await sessionCount(), 0)
  })
}
