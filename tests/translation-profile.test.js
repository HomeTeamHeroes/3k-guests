import test from 'node:test'
import assert from 'node:assert/strict'
import {
  defaults,
  effectiveProfile,
  findMemory,
  placement,
  remember,
  reviewCopy,
  relevantWords,
} from '../translationProfile.js'
import { copyFields, instituteName } from '../guideTranslations.js'
import { upgradeGuestbook } from '../guestbook.js'
import { validate, published } from '../model.js'
import { seed } from '../seed.js'
import { suggestions, translationHandler } from '../translate.js'
import { createGuideDocuments } from '../guideDocuments.js'

const name = { fi: 'Koitto', en: 'Koitto Hall', sv: 'Koittohallen' }
const term = { fi: 'Saunavuoro', en: 'Sauna session', sv: 'Bastutur' }
const profile = { ...defaults, organisation: 'Fictional visitors', names: [name], terms: [term] }
const text = { fi: 'Saunavuoro', en: 'Sauna session', sv: 'Bastutur' }
const row = {
  path: ['pages', 0, 'sections', 0, 'items', 0, 'title'],
  value: text,
  text,
  trail: [
    { id: 'one', title: { fi: 'Vapaa-aika' } },
    { id: 'two', title: { fi: 'Saunat' } },
    { id: 'three', title: text },
  ],
}

test('Official names cover Finnish inflections and short campus names in both languages', () => {
  assert.equal(instituteName.en, 'Three-Campus Sports Institute')
  assert.equal(instituteName.sv, 'Kolmen kampuksen urheiluopisto')
  assert.deepEqual(seed('shared').brand, instituteName)
  assert.deepEqual(relevantWords(defaults, ['Kolmen kampuksen urheiluopistossa']).names, [instituteName])
  for (const id of ['pajulahti', 'kisakallio']) {
    const campus = seed(id)
    const fi = campus.name.fi
    assert.deepEqual(reviewCopy({ fi, en: fi, sv: fi }, defaults), { en: [], sv: [] })
    assert.deepEqual(reviewCopy({ fi, en: fi + ' campus', sv: 'campus ' + fi }, defaults), {
      en: ['names'],
      sv: ['names'],
    })
  }
})

test('Only unchanged English starter names are upgraded', () => {
  const shared = seed('shared')
  shared.brand.en = 'Three Campuses Sports Institute'
  shared.brand.needsReview = ['en']
  upgradeGuestbook(shared)
  assert.equal(shared.brand.en, 'Three Campuses Sports Institute')
  delete shared.brand.needsReview
  upgradeGuestbook(shared)
  assert.equal(shared.brand.en, instituteName.en)
  const campus = seed('pajulahti')
  const home = campus.pages.find((p) => p.id === 'home')
  home.body.en = 'A custom welcome'
  upgradeGuestbook(campus)
  assert.equal(home.body.en, 'A custom welcome')
})

test('Shared language guidance, local overrides and field context only select public copy', async () => {
  const local = {
    ...profile,
    organisation: '',
    campus: 'A fictional lodge',
    terms: [{ ...term, fi: 'saunavuoro', en: 'Booked sauna session' }],
    names: [],
  }
  const active = effectiveProfile(profile, local)
  assert.equal(active.organisation, profile.organisation)
  assert.equal(active.terms.length, 1)
  assert.equal(active.terms[0].en, local.terms[0].en)
  assert.deepEqual(active.names, [name])
  assert.deepEqual(relevantWords(active, ['saunavuoro']).names, [])
  assert.deepEqual(placement(row), { area: 'pages', field: 'title', headings: ['Vapaa-aika', 'Saunat'] })
  assert.deepEqual(
    placement({
      ...row,
      trail: [{ title: { fi: 'avain@example.invalid' } }, { title: { fi: 'Ovikoodi 555' } }],
    }).headings,
    [],
  )
  let body
  const send = async (url, request) => {
    body = JSON.parse(request.body)
    return Response.json({
      choices: [
        {
          finish_reason: 'stop',
          message: {
            content: JSON.stringify({ translations: [{ index: 0, en: 'Sauna session', sv: 'Bastutur' }] }),
          },
        },
      ],
    })
  }
  const handler = translationHandler({
    session: () => 1,
    credential: () => 'dummy',
    generate: (texts, key, _, context) => suggestions(texts, key, send, context),
  })
  const req = {
    params: { id: 'kisakallio' },
    body: { texts: [text.fi], profile: active, placements: [placement(row)] },
  }
  await handler(req, { json: (r) => assert.equal(r.suggestions[0].sv, 'Bastutur') })
  const message = JSON.parse(body.messages[1].content)
  assert.equal(body.model, 'openai/gpt-6.3-astra')
  assert.equal(message.scope, 'kisakallio')
  assert.deepEqual(message.texts[0].placement, placement(row))
  assert.deepEqual(message.guidance.names, [])
  assert.equal(message.guidance.terms[0].sv, 'Bastutur')
  assert.equal(message.guidance.swedish, defaults.swedish)
  for (const patch of [
    { placements: [] },
    { placements: [{ ...placement(row), headings: ['guest@example.invalid'] }] },
    { profile: { ...profile, english: 'https://example.invalid' } },
    { profile: { ...profile, memory: [text] } },
    { scope: 'pajulahti' },
  ]) {
    await assert.rejects(handler({ ...req, body: { ...req.body, ...patch } }))
  }
})

test('Only explicit approvals match, including after reordering, with corrections and context isolation', () => {
  const memory = remember(row)
  assert.equal(findMemory(row), undefined)
  assert.equal(
    findMemory({ ...row, path: ['pages', 2, 'sections', 1, 'items', 3, 'title'] }, memory).sv,
    'Bastutur',
  )
  assert.equal(findMemory({ ...row, value: { ...text, fi: 'Saunavuorot' } }, memory), undefined)
  assert.equal(findMemory({ ...row, trail: [{ id: 'different' }] }, memory), undefined)
  assert.equal(findMemory({ ...row, path: ['pages', 0, 'body'] }, memory), undefined)
  const revised = remember({ ...row, text: { ...text, sv: 'En bastutur' } }, memory)
  assert.equal(revised.length, 1)
  assert.equal(findMemory(row, revised).sv, 'En bastutur')
})

test('Quality review flags changed times, numbers, fees, tokens, breaks, names and terminology per language', () => {
  const sample = {
    fi: 'Koitto {nimi}\nSaunavuoro 7.30–9.00 12,50 € 20 %',
    en: 'Koitto Hall {nimi}\nSauna session 07:30–09:00 €12.50 20%',
    sv: 'Koitto 8.00–9.00 bastuvakt 15',
  }
  const warnings = reviewCopy(sample, profile)
  assert.deepEqual(warnings.en, [])
  assert.deepEqual(warnings.sv, ['figures', 'units', 'slots', 'lines', 'names', 'terms'])
  assert.deepEqual(reviewCopy({ ...text, fi: '12.3.2027', en: '13.3.2027' }, profile).en, ['figures'])
})

test('Equivalent Finnish, English and Swedish clock formats pass review', () => {
  for (const [fi, en, sv] of [
    ['Kokoontuminen klo 11.', 'Meet at 11:00.', 'Samling kl. 11.00.'],
    ['Kello 09.00', '9 am', 'kl 9'],
    ['klo 15.05', '3:05 p.m.', 'klockan 15:05'],
    ['klo 0 ja klo 12', '12 am and 12 pm', '00:00 och 12:00'],
    ['klo 7.30–9', '07:30–09:00', 'kl. 7.30–9.00'],
    ['7.30–9', '7:30–9 am', '07.30–09.00'],
    ['09.05', '9:05 am', '09:05'],
    ['klo 11–12', '11–12 pm', 'kl. 11–12'],
    ['klo 22–02', '10 pm–2 am', 'kl. 22.00–02.00'],
    ['klo 13–15', '1–3 pm', 'kl. 13–15'],
    ['Ryhmä 11 klo 9', 'At 09:00, group 11', 'Grupp 11 kl. 9'],
  ]) {
    assert.deepEqual(reviewCopy({ fi, en, sv }, profile), { en: [], sv: [] }, fi)
  }
})

test('Clock equivalence does not excuse changed times or ordinary figures', () => {
  for (const [fi, en] of [
    ['klo 11', '11 pm'],
    ['klo 11', 'at 12:00'],
    ['klo 11', 'at 11:01'],
    ['klo 11.05', '11:50 am'],
    ['klo 11', '11:60'],
    ['klo 12', '12 am'],
    ['klo 9–11', '11:00–09:00'],
    ['klo 9 ja klo 9', '9 am'],
    ['Ryhmä 11 klo 9', 'Group 9 at 11'],
    ['klo 11, 12 €', 'at 11:00, €13'],
    ['11,05 €', '€11.50'],
    ['11,05 €', '€11.5'],
    ['11,00 €', '€11'],
    ['11.00 kg', '11 kg'],
    ['11.05.2027', '11.50.2027'],
    ['Ryhmä 11', 'Group 11:00'],
    ['klo 11', '11:00:15'],
    ['klo 7–9', '7:00–9:15'],
    ['11 paikkaa', '11 seats, 11 extra'],
  ]) {
    assert.deepEqual(reviewCopy({ fi, en, sv: fi }, profile).en, ['figures'], fi + ' → ' + en)
  }
})

test('Both guide drafts and shared settings round-trip without exposing profiles or memory to visitors or Content API', async () => {
  for (const id of ['shared', 'pajulahti', 'kisakallio']) {
    const doc = validate(id, seed(id))
    const draft = validate(id, { ...doc, translationProfile: profile, translationMemory: remember(row) })
    assert.deepEqual(draft.translationProfile, profile)
    assert.deepEqual(published(draft), published(doc))
    assert.equal(copyFields(draft).length, copyFields(doc).length)
    for (const patch of [
      { names: [name, name] },
      { terms: [{ ...term, en: '' }] },
      { campus: '040 123 4567' },
      { swedish: 'a'.repeat(801) },
    ])
      assert.throws(() => validate(id, { ...doc, translationProfile: { ...profile, ...patch } }))
    const sql = { get: async () => ({ draft: JSON.stringify(draft), version: 1 }), all: async () => [] }
    const service = createGuideDocuments({ read: (fn) => fn(sql) })
    const api = await service.readDraft(id)
    assert.equal(api.draft.translationProfile, undefined)
    assert.equal(api.draft.translationMemory, undefined)
    const staff = await service.staffState(id)
    assert.deepEqual(staff.draft.translationMemory, remember(row))
    if (id !== 'shared') assert.equal(staff.translationBase.organisation, profile.organisation)
  }
})
