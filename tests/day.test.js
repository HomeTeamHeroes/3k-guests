import test from 'node:test'
import assert from 'node:assert/strict'
import { seed } from '../seed.js'
import { upgradeGuestbook } from '../guestbook.js'
import { validate, published } from '../model.js'
import { addSwedish } from '../scripts/localize.js'
import { dayHighlight, dayPlan, timeOnDay, weekFrom, weeklyHours } from '../src/guestDay.js'
import { searchGuide } from '../src/guideSearch.js'

const en = (v) => v?.en || ''
const home = (c, id) => c.pages.find((p) => p.id === 'home').sections.find((s) => s.id === id).items
function results(c, query, date, t = en) {
  const directory = c.pages.find((p) => p.id === 'services').sections.find((s) => s.layout === 'directory')
  return searchGuide(c, directory, query, date, t)
}

test('Common search terms lead to the relevant page or dated answer in all three languages', () => {
  for (const id of ['pajulahti', 'kisakallio']) {
    const c = published(seed(id))
    addSwedish(c)
    for (const [lang, parking, breakfast, reception, wifi, gym] of [
      ['fi', 'parkki', 'aamupala', 'respa', 'netti', 'sali'],
      ['en', 'car park', 'breakfast hours', 'front desk', 'guest network', 'fitness room'],
      ['sv', 'P-plats', 'frukosttid', 'receptionen', 'gästnät', 'gymmet'],
    ]) {
      const find = (q) => results(c, q, '2026-12-23', (v) => v?.[lang] || '')
      assert.equal(find(parking)[0].target, 'page:arrival')
      assert.deepEqual(find(breakfast), find('aamiainen'))
      assert.equal(find(breakfast)[0].target, 'page:dining')
      assert.equal(find(reception)[0].target, 'page:help')
      assert.equal(find(wifi)[0].target, 'page:wifi')
      assert.ok(find(gym).some((i) => i.target === 'topic:activities/gym'))
    }
  }
})

test('Today highlights ongoing events, then current or upcoming sessions, keeping restrictions', () => {
  const p = published(seed('pajulahti'))
  const k = published(seed('kisakallio'))
  const pick = (campus, date, clock) => dayHighlight(dayPlan(campus, date, en), date, clock, en)
  assert.equal(pick(p, '2026-12-25', '12:00').card.id, 'christmas')
  assert.equal(pick(k, '2026-12-25', '06:00').card.id, 'gym')
  assert.equal(pick(k, '2026-12-26', '14:45').card.id, 'winter')
  assert.equal(pick(k, '2026-12-26', '15:30').card.id, 'gym')
  assert.equal(pick(k, '2026-12-25', '21:00'), undefined)
  assert.equal(pick(p, '2026-12-31', '23:15').detail, '19:00–00:00 · overnight guests')
})

test('Weekly hours keep dated exceptions separate even when adjacent hours match', () => {
  const week = weekFrom('2027-01-01', 'fi')
  const row = { times: [{ en: '07:00' }], exceptions: { '2027-01-01': { en: '07:00' } } }
  assert.deepEqual(
    weeklyHours(row, week, en).map((g) => [g.date, g.exception]),
    [
      ['2026-12-28', false],
      ['2027-01-01', true],
      ['2027-01-02', false],
    ],
  )
})

test('Arrival upgrades change only the original labels and parking text', () => {
  for (const id of ['pajulahti', 'kisakallio']) {
    const c = seed(id)
    const tab = c.menu.find((i) => i.id === 'arrival')
    const tile = c.pages.find((p) => p.id === 'services').sections[0].items.find((i) => i.id === 'arrive')
    const parking = c.pages.find((p) => p.id === 'arrival').sections[0].items.find((i) => i.id === 'parking')
    const expected = structuredClone(c)
    tab.title = { fi: 'Osoite', en: 'Address' }
    tile.title = { fi: 'Saapuminen', en: 'Getting here' }
    parking.body = {
      fi: 'Kampuksella pysäköinti on maksutonta. Seuraa P-opasteita ja tarkista paikkakohtaiset rajoitukset.',
      en: 'Parking on campus is free. Follow the P signs and check local restrictions.',
    }
    assert.deepEqual(upgradeGuestbook(structuredClone(c)), expected)
    tab.title.en = 'Route'
    tile.title.fi = 'Ajo-ohje'
    parking.body.en = 'Ask reception'
    assert.deepEqual(upgradeGuestbook(structuredClone(c)), c)
  }
})

test('Only ongoing events appear today, independently of advance promotion', () => {
  const c = published(validate('pajulahti', seed('pajulahti')))
  const ids = (date) => dayPlan(c, date, en).events.map((i) => i.id)
  assert.deepEqual(ids('2026-12-22'), [])
  assert.deepEqual(ids('2026-12-23'), ['christmas'])
  assert.deepEqual(ids('2026-12-28'), ['christmas', 'volleyball'])
  assert.deepEqual(ids('2026-12-29'), ['volleyball'])
  assert.deepEqual(ids('2026-12-31'), [])
  const event = home(c, 'events')[0]
  event.until = '2026-12-22'
  assert.throws(() => validate('pajulahti', c), /Event start/)
  event.until = ''
  assert.deepEqual(ids('2026-12-24'), [])
  event.eventStart = ''
  assert.deepEqual(ids('2026-12-23'), [])
})

test('Activity times, holidays, closures and access restrictions agree in Today and search', () => {
  const p = published(seed('pajulahti'))
  const k = published(seed('kisakallio'))
  for (const [c, day, id, query, expected] of [
    [p, '2026-12-22', 'swim', 'pool', 'Closed for annual maintenance'],
    [p, '2027-01-05', 'swim', 'yleisöuinti', '18:00–21:00'],
    [p, '2026-12-31', 'saunas', 'sauna', '19:00–00:00 · overnight guests'],
    [k, '2026-12-21', 'winter', 'avanto', '07:00–09:00 · changing rooms only'],
    [k, '2026-12-26', 'winter', 'sauna', '14:00–15:30 · heated sauna'],
    [k, '2026-12-26', 'hire', 'välinevuokraus', '10:00–18:00 · confirm availability'],
  ]) {
    const card = dayPlan(c, day, en).activities.find((i) => i.id === id)
    assert.equal(en(timeOnDay(card, day)), expected)
    const result = results(c, query, day).find((i) => i.id === 'activities/' + id)
    assert.equal(result.answer, 'Today · ' + expected)
    assert.equal(result.target, 'topic:activities/' + id)
  }
  assert.ok(!results(k, 'avanto', '2027-03-29').some((i) => i.id === 'activities/winter'))
  addSwedish(k)
  assert.match(results(k, 'vinterbad', '2026-12-21', (v) => v?.sv || '')[0].answer, /endast omklädningsrum/)
})

test('Published daily rows respect staff edits, date limits and hidden cards', () => {
  const c = seed('pajulahti')
  const activities = home(c, 'activities')
  const gym = activities.find((i) => i.id === 'gym')
  const hire = activities.find((i) => i.id === 'hire')
  delete gym.times
  delete hire.times
  hire.body.en = 'Ask the coach'
  upgradeGuestbook(c)
  assert.ok(gym.times.length)
  assert.equal(hire.times, undefined)
  gym.times = []
  upgradeGuestbook(c)
  assert.deepEqual(gym.times, [])
  activities.find((i) => i.id === 'swim').hidden = true
  activities.find((i) => i.id === 'lake').from = '2027-01-01'
  const live = published(validate('pajulahti', c))
  assert.deepEqual(
    dayPlan(live, '2026-12-22', en).activities.map((i) => i.id),
    ['saunas'],
  )
  assert.ok(!results(live, 'swimming', '2026-12-22').some((i) => i.id === 'activities/swim'))
  assert.match(results(live, 'equipment rental', '2026-12-22')[0].answer, /Ask the coach/)
})
