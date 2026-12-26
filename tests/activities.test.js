import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { createQueue } from '../surveyQueue.js'
import { guestPlanner, validEntries } from '../activityPlan.js'
import { calendarText } from '../src/activityCalendar.js'
import { event } from '../scripts/surveySamples.js'

test('Existing events migrate without exposing a planner and retain their content', () => {
  const db = new DatabaseSync(':memory:')
  try {
    db.exec(
      "CREATE TABLE programmes(campus TEXT, code TEXT, title TEXT, body TEXT, url TEXT, visible INTEGER, PRIMARY KEY(campus,code)); INSERT INTO programmes VALUES('pajulahti','OLD','Weekend','{}','',1)",
    )
    createQueue(db)
    createQueue(db)
    const row = db.prepare('SELECT * FROM programmes').get()
    assert.equal(row.planner, null)
    assert.equal(row.title, 'Weekend')
  } finally {
    db.close()
  }
})

test('Two guests have different plan versions and see only activities on their stay dates', () => {
  const stay = { id: 1, checkIn: '2026-12-24', checkOut: '2026-12-25' }
  const config = {
    enabled: true,
    activities: event.planner.activities.map((a) => ({ ...a, date: '2026-12-24' })),
  }
  const version = (s) => s
  assert.equal(guestPlanner({ ...config, enabled: false }, stay, [], version), undefined)
  assert.equal(guestPlanner(config, { ...stay, checkIn: stay.checkOut }, [], version), undefined)
  assert.notEqual(
    guestPlanner(config, stay, [], version).version,
    guestPlanner(config, { ...stay, id: 2 }, [], version).version,
  )
  const day = stay.checkIn
  const walk = { day, id: 'walk', time: '09:30' }
  const swim = { day, id: 'swim', time: '10:30' }
  const entries = [
    swim,
    walk,
    { ...walk, day: stay.checkOut },
    { ...swim, time: '23:55' },
    { day, time: '15:00', id: 'unknown' },
  ]
  assert.deepEqual(validEntries(entries, config.activities, stay), [walk, swim])
  assert.deepEqual(validEntries([swim, { ...walk, time: '09:00' }], config.activities, stay), [swim])
  assert.deepEqual(validEntries([walk, { ...swim, time: '10:29' }], config.activities, stay), [walk])
})

test('Calendar export contains only chosen activities with local times, folded and escaped text', () => {
  const activity = {
    ...event.planner.activities[1],
    title: { fi: 'Uintia, ilta; ' + 'ä'.repeat(65) },
    detail: { fi: 'Ranta\nTesti' },
  }
  const plan = { activities: [activity], entries: [{ day: '2026-12-31', time: '23:15', id: 'swim' }] }
  const cal = calendarText(plan, (t) => t.fi, 'Talvi')
  for (const line of cal.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75)
  const unfolded = cal.replaceAll('\r\n ', '')
  assert.ok(unfolded.includes('SUMMARY:Uintia\\, ilta\\; ' + 'ä'.repeat(65)))
  assert.ok(unfolded.includes('DESCRIPTION:Talvi\\nRanta\\nTesti'))
  assert.ok(cal.includes('DTSTART;TZID=Europe/Helsinki:20261231T231500'))
  assert.ok(cal.includes('DTEND;TZID=Europe/Helsinki:20270101T000000'))
  assert.equal(cal.split('BEGIN:VEVENT').length, 2)
})
