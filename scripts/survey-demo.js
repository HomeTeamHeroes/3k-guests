import express from 'express'
import { fileURLToPath } from 'node:url'
import { guestDate } from '../src/guestDay.js'
import { event, samples } from './surveySamples.js'
import { sampleMember, sampleCoupons, guestTags } from './couponSamples.js'
import { digest } from '../surveyQueue.js'

export async function installDemo({ app, db, queue, transaction, startSession }) {
  // Never register the demo shortcuts or reset fixtures on a persistent database.
  if (db.prepare('PRAGMA database_list').get().file !== '')
    throw new Error('Demo requires an in-memory database')
  const sampleIds = new Set()
  async function reset() {
    const { start, stays, campaigns, responses } = samples()
    transaction(() => {
      db.exec('DELETE FROM invitations; DELETE FROM campaigns; DELETE FROM stays; DELETE FROM programmes;')
      db.exec('DELETE FROM coupons; DELETE FROM klubi_members;')
      db.prepare('INSERT INTO klubi_members(name,email,tags,accessHash) VALUES (?,?,?,?)').run(
        sampleMember.name,
        sampleMember.email,
        JSON.stringify(sampleMember.tags),
        digest(sampleMember.access),
      )
      for (const rule of sampleCoupons())
        db.prepare("INSERT INTO coupons(campus,rule) VALUES ('pajulahti',?)").run(JSON.stringify(rule))
      db.prepare(
        "INSERT INTO programmes(campus,code,title,body,url,visible,planner) VALUES ('pajulahti',?,?,?,?,1,?)",
      ).run(event.code, event.title, JSON.stringify(event.body), event.url, JSON.stringify(event.planner))
      const add = db.prepare(`INSERT INTO stays(campus,name,email,checkIn,checkOut,code,access)
        VALUES('pajulahti',?,?,?,?,?,?)`)
      sampleIds.clear()
      for (const p of stays)
        sampleIds.add(add.run(p.name, p.email, p.checkIn, p.checkOut, p.code, p.access).lastInsertRowid)
      Array.from(sampleIds).forEach((id, i) => {
        const values = guestTags(i)
        if (values.length) db.prepare('INSERT INTO stay_tags VALUES(?,?)').run(id, JSON.stringify(values))
      })
    })
    for (const settings of campaigns) {
      const preview = await queue.schedule('pajulahti', settings, undefined, start)
      await queue.schedule('pajulahti', settings, preview.fingerprint, start)
    }
    await queue.tick(start)
    const invites = db.prepare("SELECT id FROM invitations WHERE status='ready' ORDER BY id").all()
    const save = db.prepare('UPDATE invitations SET answers=?, responded=? WHERE id=?')
    responses.forEach(({ answers, responded }, i) =>
      save.run(JSON.stringify(answers), responded, invites[i + 5].id),
    )
  }
  await reset()
  const directory = fileURLToPath(new URL('./survey-demo/', import.meta.url))
  // The local launcher runs without Vite. Serve just the two white originals it references.
  for (const file of ['kolmen-kampuksen-urheiluopisto-logo-valkoinen.svg', 'three-campus-sports-institute-logo-white.svg']) {
    const path = '/assets/brand/logos/' + file
    app.get(path, (req, res) => res.sendFile(fileURLToPath(new URL('..' + path, import.meta.url))))
  }
  app.get('/demo', (req, res) => res.sendFile('index.html', { root: directory }))
  app.use('/demo', express.static(directory))
  app.post('/api/demo/admin', startSession)
  app.post('/api/demo/reset', async (req, res) => {
    await reset()
    res.json({ ok: true })
  })
  app.get('/api/demo', (req, res) => {
    const active = db
      .prepare(
        `SELECT s.id,s.name,s.email,s.access,i.id AS invite FROM stays s
      LEFT JOIN invitations i ON s.id=i.stay AND i.status='ready' AND i.responded IS NULL AND i.expires>?
      WHERE s.campus='pajulahti' AND s.code=? AND ? BETWEEN s.checkIn AND s.checkOut
      ORDER BY s.id`,
      )
      .all(Date.now(), event.code, guestDate())
      .filter((p) => sampleIds.has(p.id))
    const counts = db
      .prepare(
        `SELECT count(*) AS invited,count(responded) AS responses FROM invitations
      WHERE status='ready' AND code=?`,
      )
      .get(event.code)
    res.json({
      ...counts,
      active: active.map(({ invite, ...person }) => ({
        ...person,
        survey: invite ? queue.message(invite).path : null,
      })),
    })
  })
}
