import { sqliteStore } from './guideStore.js'
import { randomBytes, createHash } from 'node:crypto'
import nodemailer from 'nodemailer'
import { z } from 'zod'
import { address, campaignPlan, localMinute, renderMail } from './surveyModel.js'

export const campuses = { pajulahti: 'Pajulahti', kisakallio: 'Kisakallio' }
export const digest = (s) => createHash('sha256').update(s).digest('hex')
export const secret = () => randomBytes(32).toString('hex')
const lifetime = 30 * 86400000

// Only new campaigns explicitly scheduled for SMTP may leave the server.
export function smtp(env) {
  if (!env.SURVEY_SMTP_HOST) return null
  const origin = z.url({ protocol: /^https$/ }).parse(env.SURVEY_ORIGIN)
  if (new URL(origin).origin !== origin)
    throw new Error('SURVEY_ORIGIN must be an HTTPS origin without a trailing slash')
  const from = address.parse(env.SURVEY_FROM)
  const port = z.coerce
    .number()
    .int()
    .min(1)
    .max(65535)
    .parse(env.SURVEY_SMTP_PORT || 465)
  const transport = nodemailer.createTransport({
    host: env.SURVEY_SMTP_HOST,
    port,
    secure: port === 465,
    requireTLS: true,
    auth: env.SURVEY_SMTP_USER ? { user: env.SURVEY_SMTP_USER, pass: env.SURVEY_SMTP_PASS } : undefined,
    disableFileAccess: true,
    disableUrlAccess: true,
  })
  return ({ email, subject, body, path }) =>
    transport.sendMail({ from, to: email, subject, text: body + origin + path })
}

export const messageQuery = `SELECT c.campus,c.settings,s.name,s.email,s."checkIn",s."checkOut",s.code,i.title,i.token
      FROM invitations i JOIN campaigns c ON c.id=i.campaign JOIN stays s ON s.id=i.stay WHERE i.id=?`

export function invitationMessage(row) {
  const settings = JSON.parse(row.settings)
  return {
    email: row.email,
    ...renderMail(settings, row, campuses[row.campus], row.title),
    path: '/survey?lang=' + settings.lang + '#' + row.token,
  }
}

// Caller serializes campaign confirmation with imports, edits and cancellations.
export async function scheduleInvitations(sql, campus, settings, confirmation, now = new Date()) {
  const { code, from, until, mode } = settings
  const people = await sql.all(
    `SELECT s.*,p.title,i.id AS previous FROM stays s
        LEFT JOIN programmes p ON p.campus=s.campus AND p.code=s.code
        LEFT JOIN invitations i ON i.stay=s.id AND i.mode=? AND i.status<>'cancelled'
        WHERE s.campus=? AND (?='*' OR s.code=?) AND s."checkOut">=? AND (?='' OR s."checkOut"<=?)
        ORDER BY s."checkOut",s.id`,
    mode,
    campus,
    code,
    code,
    from,
    until,
    until,
  )
  const { audience, preview } = campaignPlan(people, settings, now, campus, campuses[campus], digest)
  if (!confirmation) return preview
  if (!audience.length || confirmation !== preview.fingerprint) return null
  const { id } = await sql.get(
    'INSERT INTO campaigns(campus,settings,created) VALUES(?,?,?) RETURNING id',
    campus,
    JSON.stringify(settings),
    now.getTime(),
  )
  for (let offset = 0; offset < audience.length; offset += 250) {
    const group = audience.slice(offset, offset + 250)
    await sql.run(
      `INSERT INTO invitations(campaign,stay,code,"checkOut",mode,due,status,title) VALUES ${group.map(() => "(?,?,?,?,?,?,'scheduled',?)").join(',')}`,
      ...group.flatMap((p) => [id, p.id, p.code, p.checkOut, mode, p.due, p.title || p.code]),
    )
  }
  return { id }
}

export function createQueue(db, transaction, send, { paused = false, campus = null } = {}) {
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS programmes (
      campus TEXT, code TEXT, title TEXT, body TEXT, url TEXT, visible INTEGER,
      PRIMARY KEY(campus,code)
    );
    CREATE TABLE IF NOT EXISTS stays (
      id INTEGER PRIMARY KEY AUTOINCREMENT, campus TEXT, name TEXT, email TEXT,
      checkIn TEXT, checkOut TEXT, code TEXT, access TEXT UNIQUE,
      UNIQUE(campus,email,checkIn,checkOut,code)
    );
    CREATE TABLE IF NOT EXISTS visit_sessions (
      key TEXT PRIMARY KEY, stay INTEGER REFERENCES stays(id) ON DELETE CASCADE, expires INTEGER
    );
    CREATE TABLE IF NOT EXISTS activity_plans (
      stay INTEGER PRIMARY KEY REFERENCES stays(id) ON DELETE CASCADE, entries TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS campaigns (
      id INTEGER PRIMARY KEY, campus TEXT, settings TEXT, created INTEGER
    );
    CREATE TABLE IF NOT EXISTS invitations (
      id INTEGER PRIMARY KEY, campaign INTEGER REFERENCES campaigns(id),
      stay INTEGER REFERENCES stays(id) ON DELETE SET NULL, code TEXT, checkOut TEXT, mode TEXT,
      due TEXT, status TEXT, title TEXT, token TEXT UNIQUE, expires INTEGER, processed INTEGER,
      answers TEXT, responded INTEGER
    );
    CREATE INDEX IF NOT EXISTS pending_mail ON invitations(status, due);
    CREATE UNIQUE INDEX IF NOT EXISTS one_invite ON invitations(stay,mode) WHERE status <> 'cancelled';
    CREATE INDEX IF NOT EXISTS campaign_mail ON invitations(campaign);
  `)
  if (!paused)
    db.prepare(
      `UPDATE invitations SET status='failed' WHERE status='sending'
      AND (? IS NULL OR campaign IN (SELECT id FROM campaigns WHERE campus=?))`,
    ).run(campus, campus)
  if (
    !db
      .prepare('PRAGMA table_info(programmes)')
      .all()
      .some((column) => column.name === 'planner')
  )
    db.exec('ALTER TABLE programmes ADD COLUMN planner TEXT')
  const all = (q, ...args) => db.prepare(q).all(...args)
  const get = (q, ...args) => db.prepare(q).get(...args)
  const run = (q, ...args) => db.prepare(q).run(...args)
  const store = sqliteStore(db)
  const schedule = (...args) => store.write((sql) => scheduleInvitations(sql, ...args))
  const message = (id) => invitationMessage(get(messageQuery, id))
  let running
  let stopped = paused
  async function processBatch(now) {
    const time = now.getTime()
    run('DELETE FROM visit_sessions WHERE expires<=?', time)
    run('UPDATE invitations SET token=NULL WHERE token IS NOT NULL AND expires<=?', time)
    // No automatic resend after a network error or interruption with uncertain acceptance.
    const due = all(
      `SELECT id,mode FROM invitations WHERE status='scheduled' AND due<=?
        AND (? IS NULL OR campaign IN (SELECT id FROM campaigns WHERE campus=?))
        AND (mode='local' OR ?=1) ORDER BY mode,due,id LIMIT 500`,
      localMinute(now),
      campus,
      campus,
      Number(!!send),
    )
    for (const { id, mode } of due) {
      if (stopped) break
      const local = mode === 'local'
      const claimed = run(
        `UPDATE invitations SET status=?, token=?, expires=?, processed=?
          WHERE id=? AND status='scheduled'`,
        local ? 'ready' : 'sending',
        secret(),
        time + lifetime,
        time,
        id,
      )
      if (!claimed.changes || local) continue
      try {
        await send(message(id))
      } catch {
        run("UPDATE invitations SET status='failed' WHERE id=?", id)
        continue
      }
      run("UPDATE invitations SET status='sent' WHERE id=?", id)
    }
  }
  function tick(now = new Date()) {
    if (stopped) return Promise.resolve()
    running ??= processBatch(now).finally(() => {
      running = undefined
    })
    return running
  }
  function stop() {
    stopped = true
    return running
  }
  return { schedule, tick, message, stop }
}
