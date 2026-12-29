import test from 'node:test'
import assert from 'node:assert/strict'
import { readiness } from '../src/contentReadiness.js'
import { guestDate } from '../src/guestDay.js'
import { seed } from '../seed.js'

const today = '2026-12-29'
const report = { fields: [] }
const inspect = (doc, opts) => readiness({ doc, report, today, ...opts }).tasks

test('Manual web review only lists valid visible web destinations', () => {
  const doc = {
    pages: [],
    menu: [
      { target: 'https://example.org/visit' },
      { target: 'javascript:void(0)' },
      { target: 'https://hidden.example.org/', hidden: true },
      { target: 'https://user:example@example.org/' },
      { target: 'tel:123456' },
    ],
  }
  const { tasks, external } = readiness({ doc, report, today })
  assert.deepEqual(
    external.map((v) => v.url),
    ['https://example.org/visit'],
  )
  assert.equal(tasks.filter((t) => t.reason === 'badLink').length, 2)
})

for (const campus of ['pajulahti', 'kisakallio']) {
  test(campus + ' draft checks use visible destinations, dated cards and the campus media library', () => {
    const doc = seed(campus)
    const home = doc.pages.find((p) => p.id === 'home')
    home.sections = [
      {
        id: 'events',
        layout: 'carousel',
        items: [
          { id: 'pdf', target: 'https://example.org/programme.PDF?x=3', until: '2026-12-28', photo: 'gone' },
          { id: 'today', target: 'https://example.org/', until: today, photo: 'photo' },
          { id: 'old', target: 'https://example.org/', eventStart: '2026-12-01', photo: '' },
          { id: 'hidden', hidden: true, target: '', until: '2025-01-02' },
        ],
      },
    ]
    doc.media = [
      { id: 'photo', src: '/images/test.webp' },
      { id: 'gone', hidden: true, src: '/images/old.webp' },
    ]
    doc.hero = 'photo'
    doc.menu = [
      { id: 'link', target: 'page:missing' },
      { id: 'ok', target: 'topic:events' },
      { id: 'bad', target: 'https://' },
    ]
    doc.email = ''
    const before = structuredClone(doc)
    const tasks = inspect(doc, { pilot: true })
    const find = (id) =>
      tasks
        .filter((t) => t.card === id)
        .map((t) => t.reason)
        .sort()
    assert.deepEqual(find('pdf'), ['brokenPhoto', 'eventLink', 'expired'])
    assert.deepEqual(find('old'), ['past', 'photo'])
    for (const id of ['hidden', 'today', 'ok']) assert.deepEqual(find(id), [])
    assert.deepEqual(find('link'), ['destination'])
    assert.deepEqual(find('bad'), ['badLink'])
    assert(tasks.some((t) => t.reason === 'email' && t.section === 'nav'))
    assert(!tasks.some((t) => t.section === 'places'))
    assert.deepEqual(doc, before)
    home.sections[0].hidden = true
    assert(inspect(doc).some((t) => t.card === 'ok' && t.reason === 'destination'))
    assert(!inspect(doc).some((t) => t.card === 'pdf'))
  })
}
test('Review flags target the exact field and language without exposing profile memory', () => {
  const field = {
    id: '["ui","title"]',
    missing: ['sv'],
    stale: ['en'],
    warnings: { en: ['units'], sv: [] },
    trail: [],
    path: ['ui', 'title'],
  }
  const report = { fields: [field] }
  const tasks = inspect({ ui: {} }, { report, pending: 2 })
  assert.equal(tasks.filter((t) => t.section === 'assistant').length, 1)
  assert.deepEqual(
    tasks.filter((t) => t.field === field.id).map((t) => [t.group, ...t.langs]),
    [
      ['missing', 'sv'],
      ['review', 'en'],
      ['quality', 'en'],
    ],
  )
  assert.deepEqual(inspect({ ui: {} }), [])
})
test('Finland date boundary keeps last display day inclusive', () => {
  const doc = {
    pages: [{ id: 'home', sections: [] }],
    menu: [{ id: 'expired', target: 'page:home', until: today }],
  }
  const expired = (time) =>
    inspect(doc, { today: guestDate(new Date(time)) }).some((t) => t.reason === 'expired')
  assert(!expired('2026-12-29T21:59:59Z'))
  assert(expired('2026-12-29T22:00:00Z'))
})
