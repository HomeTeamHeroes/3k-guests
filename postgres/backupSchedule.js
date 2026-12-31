import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

const halfHour = 1800000
const day = 86400000
const slot = (ms) => Math.floor(ms / halfHour) * halfHour
const tier = (ms) => (slot(ms) % day === 0 ? 'daily' : 'frequent')
const commit = /^[a-f0-9]{40}$/

// Both writer and monitor must agree on the time window and the release for each
// UTC slot. Only an explicit opt-in can extend a rehearsal indefinitely.
export function backupWindow(env) {
  const start = Date.parse(env.GUIDE_BACKUP_START)
  const continuous = env.GUIDE_BACKUP_STOP === 'continuous'
  const end = continuous ? Number.MAX_SAFE_INTEGER : Date.parse(env.GUIDE_BACKUP_STOP)
  const release = env.GUIDE_RELEASE
  const previousRelease = env.GUIDE_PREVIOUS_RELEASE
  const from = env.GUIDE_RELEASE_FROM
  const history = env.GUIDE_RELEASE_HISTORY
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    end <= start ||
    (!continuous && end - start > 7 * day) ||
    !commit.test(release)
  )
    throw Error('Unexpected backup environment')
  if (previousRelease === undefined && from === undefined && history === undefined)
    return { start, end, release }
  const releaseFrom = Date.parse(from)
  if (
    !commit.test(previousRelease) ||
    previousRelease === release ||
    !from?.endsWith('Z') ||
    releaseFrom !== slot(releaseFrom) ||
    releaseFrom <= start ||
    releaseFrom >= end
  )
    throw Error('Unexpected backup environment')
  const window = { start, end, release, previousRelease, releaseFrom }
  if (history === undefined) return window
  // Earlier pins come only from the operator, never from a received manifest.
  // Each boundary is exclusive and is followed by exactly one other release.
  const earlier = JSON.parse(history)
  if (!Array.isArray(earlier) || !earlier.length) throw Error('Invalid backup release history')
  let last = start
  window.history = earlier.map((pin, index) => {
    const until = Date.parse(pin?.until)
    if (
      typeof pin?.release !== 'string' ||
      !commit.test(pin.release) ||
      pin.release === (index + 1 < earlier.length ? earlier[index + 1]?.release : previousRelease) ||
      typeof pin.until !== 'string' ||
      !pin.until.endsWith('Z') ||
      until !== slot(until) ||
      until <= last ||
      until >= releaseFrom
    )
      throw Error('Invalid backup release history')
    last = until
    return { until, release: pin.release }
  })
  return window
}

function slotRelease(opts, ms) {
  const earlier = opts.history?.find((pin) => ms < pin.until)
  if (earlier) return earlier.release
  return ms < opts.releaseFrom ? opts.previousRelease : opts.release
}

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
    point.release === slotRelease(opts, ms) &&
      commit.test(point.release) &&
      slot(time) === slot(ms) &&
      time >= opts.start &&
      time < opts.end &&
      Number.isSafeInteger(point.tables) &&
      point.tables > 0 &&
      Number.isSafeInteger(point.images) &&
      point.images >= 0 &&
      (point.blobAuth === undefined || ['oidc', 'fallback'].includes(point.blobAuth)) &&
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
    // A replacement may verify a completed slot, never write for its predecessor.
    requirePoint(slotRelease(opts, now) === opts.release)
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

// The staff app writes once at midnight UTC. During the writer's five-minute
// budget the prior day remains due. Never depend on a set already aging out.
export async function checkDailySchedule(opts) {
  const now = opts.clock()
  const midnight = Math.floor(now / day) * day
  const due = now < midnight + 300000 ? midnight - day : midnight
  requirePoint(due >= opts.start && now < opts.end)
  let latest
  const seen = new Set()
  for (let ms = due; ms >= midnight - 6 * day && ms >= opts.start; ms -= day) {
    const point = await readPoint(opts, ms)
    // Both independently pinned 29 December receipts predate the auth field.
    const legacy = ms === Date.UTC(2026, 11, 29) && ms < due && point?.blobAuth === undefined
    requirePoint(
      point &&
        Date.parse(point.snapshot) <= now &&
        point.tables === 18 &&
        (point.blobAuth === 'oidc' || legacy) &&
        !seen.has(point.set),
    )
    latest ??= point
    seen.add(point.set)
  }
  return { latest, ageMinutes: Math.floor((now - Date.parse(latest.snapshot)) / 60000), due }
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
