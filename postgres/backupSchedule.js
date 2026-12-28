import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

const halfHour = 1800000
const day = 86400000
const slot = (ms) => Math.floor(ms / halfHour) * halfHour
const tier = (ms) => (slot(ms) % day === 0 ? 'daily' : 'frequent')

function requirePoint(ok) {
  if (!ok) throw Error('Invalid or unavailable recovery point')
}

// UTC only. Keep the receipt on the same lifecycle prefix as its encrypted set.
// Use a stable slot so a provider retry can verify the first completed run.
export function pointKey({ source }, ms) {
  requirePoint(/^[a-f0-9-]{36}$/.test(source))
  return tier(ms) + '/receipts/' + source + '/' + slot(ms) + '.json'
}
function sign(key, path, body) {
  const raw = Buffer.from(key, 'base64url')
  requirePoint(raw.length === 32 && raw.toString('base64url') === key)
  return createHmac('sha256', raw)
    .update(path + '\n')
    .update(body)
    .digest()
}
function validate(point, opts, ms) {
  const time = Date.parse(point.snapshot)
  requirePoint(
    point.release === opts.release &&
      /^[a-f0-9]{40}$/.test(point.release) &&
      slot(time) === slot(ms) &&
      time >= opts.start &&
      time < opts.end &&
      Number.isSafeInteger(point.tables) &&
      point.tables > 0 &&
      Number.isSafeInteger(point.images) &&
      point.images >= 0 &&
      /^(daily|frequent)\/[a-f0-9-]{36}\/[a-f0-9]{64}$/.test(point.set) &&
      point.set.startsWith(tier(ms) + '/'),
  )
}
export async function readPoint(opts, ms) {
  const path = pointKey(opts, ms)
  const data = await opts.archive.get(path)
  if (data === null) return null
  requirePoint(data.length < 2048)
  const { body, signature } = JSON.parse(data.toString('utf8'))
  requirePoint(typeof body === 'string' && /^[a-f0-9]{64}$/.test(signature))
  requirePoint(timingSafeEqual(Buffer.from(signature, 'hex'), sign(opts.key, path, body)))
  const point = JSON.parse(body)
  validate(point, opts, ms)
  const manifest = await opts.archive.get(point.set + '.age')
  requirePoint(
    manifest && createHash('sha256').update(manifest).digest('hex') === point.set.split('/').at(-1),
  )
  return point
}

export async function scheduledBackup(opts) {
  const now = opts.clock()
  requirePoint(Number.isFinite(opts.start) && Number.isFinite(opts.end) && opts.end > opts.start)
  if (now < opts.start || now >= opts.end) return { status: 'stopped' }
  return opts.store.read(async (sql) => {
    // A transaction on the direct reader holds the lock across upload and readback.
    // The export itself uses a second connection for its consistent snapshot.
    const { locked } = await sql.get('SELECT pg_try_advisory_xact_lock(301,2) AS locked')
    requirePoint(locked)
    const previous = await readPoint(opts, now)
    if (previous) return { status: 'verified', point: previous }
    const path = pointKey(opts, now)
    sign(opts.key, path, '')
    const body = JSON.stringify(await opts.capture())
    const point = JSON.parse(body)
    validate(point, opts, now)
    const signature = sign(opts.key, path, body).toString('hex')
    await opts.archive.put(path, Buffer.from(JSON.stringify({ body, signature })))
    const verified = await readPoint(opts, now)
    requirePoint(verified?.set === point.set)
    return { status: 'written', point: verified }
  })
}

// Fail closed on a malformed receipt. A missing current slot can mean the job is in progress.
export async function checkSchedule(opts) {
  const now = opts.clock()
  let latest
  for (let i = 0; i < 3; i++) {
    const ms = slot(now) - i * halfHour
    if (ms + halfHour <= opts.start) break
    latest = await readPoint(opts, ms)
    if (latest) break
  }
  const elapsed = now - Date.parse(latest?.snapshot)
  requirePoint(elapsed >= 0 && elapsed < 2 * halfHour)
  // Allow the midnight job its full half hour, including on the first day.
  const midnight = Math.floor((now - halfHour) / day) * day
  if (midnight >= opts.start) requirePoint(await readPoint(opts, midnight))
  return { latest, ageMinutes: Math.floor(elapsed / 60000) }
}
