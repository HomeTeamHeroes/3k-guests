import test from 'node:test'
import assert from 'node:assert/strict'
import { seed } from '../seed.js'
import { upgradeGuestbook } from '../guestbook.js'
import { validate, published } from '../model.js'
import { addSwedish } from '../scripts/localize.js'
import { dayHighlight, dayPlan, timeOnDay, weekFrom, weeklyHours } from '../src/guestDay.js'
import { searchGuide } from '../src/guideSearch.js'
import { guestDestination } from '../src/guestLinks.js'

const en = (v) => v?.en || ''
const home = (c, id) => c.pages.find((p) => p.id === 'home').sections.find((s) => s.id === id).items
function results(c, query, date, t = en) {
  const directory = c.pages.find((p) => p.id === 'services').sections.find((s) => s.layout === 'directory')
  return searchGuide(c, directory, query, date, t)
}

test('Reviewed links prefer the guest language and keep unrelated staff URLs intact', () => {
  const shop = 'https://kauppa.kolmekampusta.fi/'
  const site = 'https://www.kolmekampusta.fi/'
  const hire = (id) => home(seed(id), 'activities').find((row) => row.id === 'hire').target
  for (const [id, expected] of [
    ['pajulahti', shop + 'en/?campus=pajulahti'],
    ['kisakallio', site + 'en/leisure/activities/equipment-and-field-rental'],
  ]) {
    const url = hire(id)
    assert.equal(guestDestination(url, 'fi').target, url)
    for (const lang of ['en', 'sv'])
      assert.deepEqual(guestDestination(url, lang), { target: expected, hrefLang: 'en' })
  }
  const pdf = home(seed('pajulahti'), 'rooms').find((row) => row.id === 'extras').target
  assert.deepEqual(guestDestination(pdf, 'sv'), { target: pdf, hrefLang: 'fi' })
  for (const target of [
    'page:home',
    'tel:123',
    hire('pajulahti') + '&day=1',
    site + 'fi/kampukset/pajulahti#custom',
    'https://example.org/fi/sample',
  ])
    assert.deepEqual(guestDestination(target, 'sv'), { target })
})

test('Event descriptions refresh only on unchanged starter events', () => {
  for (const [campus, id, old, updated] of [
    ['pajulahti', 'aqua', '18–22 Jan 2027 · Pajulahti', /60\+/],
    ['kisakallio', 'camp', '22–24 Feb 2027 · Winter break camp', /one-on-one/],
  ]) {
    for (const change of ['none', 'text', 'date', 'link']) {
      const guide = seed(campus)
      const event = home(guide, 'events').find((row) => row.id === id)
      event.body.en = change === 'text' ? 'Staff guest programme' : old
      if (change === 'date') event.until = '2027-03-30'
      if (change === 'link') event.target = 'https://example.org/custom'
      const before = structuredClone(event)
      upgradeGuestbook(guide)
      if (change === 'none') {
        assert.match(event.body.en, updated)
        assert.equal(event.body.fi, before.body.fi)
      } else assert.deepEqual(event, before)
    }
  }
})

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

test('Search shows current stay times before notices and follows the published stay panel', () => {
  for (const id of ['pajulahti', 'kisakallio']) {
    const c = published(seed(id))
    addSwedish(c)
    for (const [lang, arrival, departure] of [
      ['fi', 'sisäänkirjautumisaika', 'uloskirjautuminen'],
      ['en', 'check in time', 'check-out'],
      ['sv', 'incheckning', 'checka ut'],
    ]) {
      const t = (v) => v?.[lang] || ''
      for (const day of ['2026-12-31', '2027-01-01']) {
        const checkIn = results(c, arrival, day, t)
        const checkOut = results(c, departure, day, t)
        assert.equal(checkIn[0].target, 'topic:stay')
        assert.equal(checkOut[0].target, 'topic:stay')
        const hour = id === 'pajulahti' && day === '2026-12-31' ? '15' : '16'
        assert.ok(checkIn[0].answer.endsWith(hour + (lang === 'en' ? ':00' : '.00')))
        assert.ok(checkOut[0].answer.endsWith(lang === 'en' ? '12:00' : '12.00'))
        assert.equal(
          checkIn.some((r) => r.id === 'tips/change'),
          hour === '15',
        )
        if (lang === 'sv' && hour === '15') assert.match(checkIn[1].answer, /kl\. 16/)
      }
    }
    const checkout = home(c, 'stay').find((i) => i.id === 'out')
    checkout.body.en = '11:45'
    assert.equal(results(c, 'checkout', '2026-12-31')[0].answer, 'Today · 11:45')
    checkout.until = '2026-12-30'
    assert.deepEqual(results(c, 'checkout', '2026-12-31'), [])
  }
})

test('Guest phrases find the right campus service first and show one Wi-Fi answer', () => {
  for (const id of ['pajulahti', 'kisakallio']) {
    const c = published(seed(id))
    addSwedish(c)
    for (const [lang, password, parking, hours, rent, benefits] of [
      ['fi', 'wifi salasana', 'autopaikka', 'kuntosalin aukioloajat', 'vuokraa välineitä', 'jäsenedut'],
      ['en', 'Wi-Fi password', 'car parking', 'gym hours', 'rent equipment', 'member benefits'],
      ['sv', 'wifi-lösenord', 'parkering', 'gymtider', 'hyra utrustning', 'medlemsförmåner'],
    ]) {
      const find = (q) => results(c, q, '2026-12-25', (v) => v?.[lang] || '')
      const network = id === 'pajulahti' ? 'VierasKolmeKampusta' : 'Kisakallio Guest'
      for (const word of [password, 'wifi', network]) {
        const rows = find(word)
        assert.deepEqual(
          rows.map((r) => r.target),
          ['page:wifi'],
        )
        assert.ok(rows[0].answer.includes(network))
        assert.match(
          rows[0].answer,
          id === 'pajulahti' ? /vastaanot|reception/i : /ei tarvitse|et tarvitse|no password|inget lösenord/i,
        )
      }
      assert.equal(find(parking)[0].target, 'page:arrival')
      assert.equal(find(hours)[0].target, 'topic:activities/gym')
      assert.match(find(hours)[0].answer, /7[.:]00–21[.:]00/)
      assert.equal(find(rent)[0].target, 'topic:activities/hire')
      for (const query of [benefits, 'klubb', 'club', 'klubi'])
        assert.equal(find(query)[0].target, 'topic:club')
    }
    assert.ok(!results(c, 'klubb', '2026-12-25').some((i) => i.id === 'activities/ice'))
    c.pages.find((p) => p.id === 'wifi').body.en = 'New network · Ask staff'
    assert.equal(results(c, 'wifi', '2026-12-25')[0].answer, 'New network · Ask staff')
  }
})

test('Wi-Fi upgrades preserve staff edits and only update unchanged starter instructions', () => {
  const c = seed('kisakallio')
  const wifi = c.pages.find((p) => p.id === 'wifi')
  const expected = wifi.body
  wifi.body = {
    fi: 'Valitse laitteesi Wi-Fi-asetuksista Kisakallio Guest. Et tarvitse salasanaa.',
    en: 'Ask staff for connection instructions.',
  }
  upgradeGuestbook(c)
  assert.equal(wifi.body.en, 'Ask staff for connection instructions.')
  wifi.body.en = 'Select Kisakallio Guest in your Wi-Fi settings. No password is needed.'
  upgradeGuestbook(c)
  assert.deepEqual(wifi.body, expected)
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

test('English range formatting is consistent across Today, search and weekly hours without editing schedules', () => {
  for (const id of ['pajulahti', 'kisakallio']) {
    const c = published(seed(id))
    addSwedish(c)
    const meal = home(c, 'today').find((row) => row.title.en === 'Breakfast')
    const raw = structuredClone(meal)
    const day = '2026-12-25'
    const expected = id === 'pajulahti' ? '07:15–09:30' : '07:00–09:30'
    const display = timeOnDay(meal, day)
    assert.equal(display.en, expected)
    const friday = raw.times[4] || raw.times[0]
    assert.equal(display.fi, friday.fi)
    assert.equal(display.sv, friday.sv)
    assert.equal(results(c, 'breakfast', day)[0].answer, 'Breakfast · ' + expected)
    assert.ok(weeklyHours(meal, weekFrom(day, 'en'), en).some((g) => g.value === expected))
    assert.deepEqual(meal, raw)
    const dated = { exceptions: { [day]: { en: '8:15–9:45' } } }
    assert.equal(timeOnDay(dated, day).en, '08:15–09:45')
    assert.equal(dated.exceptions[day].en, '8:15–9:45')
  }
})

test('Activity copy updates old defaults while preserving custom descriptions, times and links', () => {
  for (const id of ['pajulahti', 'kisakallio']) {
    const c = seed(id)
    const activities = c.pages.find((p) => p.id === 'home').sections.find((s) => s.id === 'activities')
    const gym = activities.items.find((i) => i.id === 'gym')
    const hire = activities.items.find((i) => i.id === 'hire')
    activities.title.en = 'Activities and extra services'
    gym.body.en = 'Contact the duty manager.'
    gym.times[0].en = '08:00–12:30 · guests only'
    hire.cta.en = id === 'pajulahti' ? 'Visit the shop' : 'View options'
    const target = hire.target
    upgradeGuestbook(c)
    assert.equal(activities.title.en, 'Activities and services')
    assert.equal(gym.body.en, 'Contact the duty manager.')
    assert.equal(gym.times[0].en, '08:00–12:30 · guests only')
    assert.equal(hire.cta.en, id === 'pajulahti' ? 'Browse equipment' : 'View rentals and courts')
    assert.equal(hire.target, target)
    assert.deepEqual(upgradeGuestbook(structuredClone(c)), c)
  }
})

test('Weekly hours only group matching days outside today and date exceptions', () => {
  const week = weekFrom('2027-01-01', 'fi')
  const row = { times: [{ en: '07:00' }], exceptions: { '2027-01-01': { en: '07:00' } } }
  assert.deepEqual(
    weeklyHours(row, week, en).map((g) => [g.date, g.current, g.exception]),
    [
      ['2026-12-28', false, false],
      ['2027-01-01', true, true],
      ['2027-01-02', false, false],
    ],
  )
  const normalDay = weekFrom('2026-12-30', 'en')
  assert.deepEqual(
    weeklyHours(row, normalDay, en).map((g) => [g.first, g.last, g.current, g.exception]),
    [
      ['Mon', 'Tue', false, false],
      ['Wed', undefined, true, false],
      ['Thu', undefined, false, false],
      ['Fri', undefined, false, true],
      ['Sat', 'Sun', false, false],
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
