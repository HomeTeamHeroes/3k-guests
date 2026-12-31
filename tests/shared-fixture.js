import assert from 'node:assert/strict'
import { request } from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'

// Prove the wait in PostgreSQL. Starting two HTTP calls together alone cannot establish their order.
export async function blockedBy(db, pid, lock, request) {
  const early = request.then(() => assert.fail('Request finished before the ' + lock + ' wait'))
  const deadline = Date.now() + 10000
  do {
    const { rows } = await Promise.race([
      early,
      db.query(
        'SELECT pid FROM pg_locks WHERE NOT granted AND locktype=$2 AND $1=ANY(pg_blocking_pids(pid))',
        [pid, lock],
      ),
    ])
    if (rows.length) return rows[0].pid
    await delay(20)
  } while (Date.now() < deadline)
  assert.fail('Expected a blocked ' + lock + ' request')
}

// Hold the first request until PostgreSQL shows that it in turn blocks the second.
export async function queued(db, lock, start, follow, wait = 'transactionid') {
  let first, second
  await db.query('BEGIN')
  try {
    await db.query("SET LOCAL lock_timeout='5s'")
    await db.query(lock)
    first = start()
    const pid = await blockedBy(db, db.processID, 'relation', first)
    second = follow()
    await blockedBy(db, pid, wait, second)
  } finally {
    await db.query('ROLLBACK')
    await Promise.allSettled([first, second])
  }
  return Promise.all([first, second])
}

// Each guest device and staff browser has its own cookies, even on the same host.
export function sharedBrowser(server, host, origin, campus, peer = '192.0.2.1') {
  const cookies = new Map()
  const api = async (path, data, status = 200, override, signal) => {
    const timeout = AbortSignal.timeout(20000)
    const result = await new Promise((ok, fail) => {
      const req = request(
        {
          hostname: '127.0.0.1',
          port: server.address().port,
          signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
          path: '/api/' + path,
          method: data ? 'POST' : 'GET',
          headers: {
            host,
            origin,
            'x-guide': 'staff',
            'x-vercel-forwarded-for': peer,
            'x-forwarded-proto': 'https',
            'content-type': 'application/json',
            cookie: override ?? Array.from(cookies.values()).join('; '),
          },
        },
        (res) => {
          let body = ''
          res.setEncoding('utf8')
          res.on('data', (chunk) => {
            body += chunk
          })
          res.on('error', fail)
          res.on('end', () => {
            for (const c of res.headers['set-cookie'] ?? []) cookies.set(c.split('=')[0], c.split(';')[0])
            ok({ status: res.statusCode, body })
          })
        },
      )
      req.on('error', fail)
      req.end(data ? JSON.stringify(data) : undefined)
    })
    assert.equal(
      result.status,
      status,
      path + ' ' + result.status + ' ' + (result.status === status ? '' : result.body.slice(0, 80)),
    )
    return result.body.startsWith('{') ? JSON.parse(result.body) : {}
  }
  const offers = 'offers/' + campus,
    admin = 'surveys/' + campus + '/klubi/'
  async function issue(email, intent = 'login') {
    await api(offers + '/code', { email, intent, lang: 'en' })
    const { code } = await api(offers + '/test-inbox', {})
    return { email, intent, code, remember: false }
  }
  const sign = async (email) => api(offers + '/verify', await issue(email))
  return { api, offers, admin, sign, issue, cookies, campus }
}
