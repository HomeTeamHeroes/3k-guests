import test from 'node:test'
import assert from 'node:assert/strict'
import { editCopy, translationStatus, replaceCopy, copyFields } from '../guideTranslations.js'
import { draftDictionary, addSwedish } from '../scripts/localize.js'
import { suggestions, translationHandler } from '../translate.js'
import { validate } from '../model.js'
import { seed } from '../seed.js'

test('Legacy Swedish remains editable and explicit Swedish survives validation and guest projection', () => {
  const title = { fi: 'Aamiainen', en: 'Breakfast' }
  const dict = draftDictionary(title)
  assert.equal(translationStatus(title, dict).text.sv, 'Frukost')
  assert.equal(title.sv, undefined)
  const updated = editCopy(title, { fi: 'Päivän aamiainen' }, dict)
  assert.deepEqual(updated.needsReview, ['en', 'sv'])
  const custom = editCopy(updated, { sv: 'Dagens frukost' }, dict)
  assert.deepEqual(custom.needsReview, ['en'])
  const doc = seed('pajulahti')
  doc.pages[0].title = custom
  const draft = validate('pajulahti', doc)
  const guest = structuredClone(draft)
  addSwedish(guest)
  assert.deepEqual(guest.pages[0].title, { fi: 'Päivän aamiainen', en: 'Breakfast', sv: 'Dagens frukost' })
  assert.deepEqual(draft.pages[0].title.needsReview, ['en'])
  assert.deepEqual(editCopy(custom, { en: 'Breakfast' }, dict).needsReview, undefined)
  const shared = seed('shared')
  shared.brand.sv = 'Idrottsinstitutet'
  assert.equal(validate('shared', shared).brand.sv, shared.brand.sv)
  assert.throws(() => validate('shared', { ...shared, brand: { ...shared.brand, sv: 'x'.repeat(8001) } }))
})

test('Empty translations count as missing while guest fallback and optional blank fields still work', () => {
  const doc = {
    items: [
      { title: { fi: 'Aamiainen', en: 'Breakfast', sv: '' } },
      { title: { fi: '', en: '' } },
      { title: { fi: 'Finninkielinen', en: 'Unlisted copy' } },
    ],
  }
  const dictionary = draftDictionary(doc)
  const fields = copyFields(doc)
  assert.deepEqual(
    fields.map(({ value }) => translationStatus(value, dictionary).missing),
    [['sv'], [], ['sv']],
  )
  const next = replaceCopy(doc, fields[0].path, { ...fields[0].value, sv: 'Morgonmål' })
  assert.equal(doc.items[0].title.sv, '')
  assert.equal(next.items[0].title.sv, 'Morgonmål')
  addSwedish(doc)
  assert.equal(doc.items[0].title.sv, 'Breakfast')
  assert.equal(doc.items[2].title.sv, 'Unlisted copy')
})

test('Gateway requests contain only the selected source texts and reject malformed or partial output', async () => {
  const source = ['Tervetuloa', 'Ohjelma']
  const rows = [
    { index: 0, en: 'Welcome', sv: 'Välkommen' },
    { index: 1, en: 'Programme', sv: 'Program' },
  ]
  const mock =
    (translations, reason = 'stop') =>
    async (url, options) => {
      assert.equal(url, 'https://ai-gateway.vercel.sh/v1/chat/completions')
      assert.equal(options.headers.Authorization, 'Bearer fictional')
      assert.equal(options.redirect, 'error')
      const body = JSON.parse(options.body)
      assert.equal(body.model, 'openai/gpt-6.3-astra')
      assert.equal(body.reasoning_effort, 'low')
      assert.equal(body.max_completion_tokens, 8000)
      assert.equal('temperature' in body || 'max_tokens' in body, false)
      assert.deepEqual(
        JSON.parse(body.messages[1].content),
        source.map((fi, index) => ({ index, fi })),
      )
      assert.equal(body.response_format.json_schema.strict, true)
      return Response.json({
        choices: [{ finish_reason: reason, message: { content: JSON.stringify({ translations }) } }],
      })
    }
  assert.deepEqual(
    await suggestions(source, 'fictional', mock(rows)),
    rows.map(({ en, sv }) => ({ en, sv })),
  )
  for (const bad of [
    [],
    [rows[0], rows[0]],
    [...rows].reverse(),
    [rows[0], { ...rows[1], sv: ' ' }],
    [rows[0], { ...rows[1], fi: 'Overwrite' }],
  ])
    await assert.rejects(suggestions(source, 'fictional', mock(bad)))
  await assert.rejects(suggestions(source, 'fictional', mock(rows, 'length')))
  await assert.rejects(suggestions(source, 'fictional', async () => new Response(null, { status: 503 })))
})

test('AI is bounded and fails privately without a key, on malformed inputs, throttling or provider failure', async () => {
  let runs = 0
  const handler = translationHandler({
    session: () => 'session',
    credential: (r) => r.key,
    fail: (_, status, error) => ({ status, error }),
    generate: async () => {
      runs++
      throw Error('private upstream details')
    },
  })
  const body = { texts: ['Aamiainen'] }
  assert.equal((await handler({ body })).status, 503)
  for (const invalid of [
    { ...body, role: 'publisher' },
    { texts: [''] },
    { texts: ['person@example.invalid'] },
    { texts: ['040 123 4567'] },
    { texts: ['https://example.invalid'] },
    { texts: Array(9).fill('X') },
    { texts: ['x'.repeat(5000), 'x'.repeat(3001)] },
  ])
    await assert.rejects(handler({ body: invalid, key: 'secret' }))
  assert.equal(runs, 0)
  for (let i = 0; i < 10; i++)
    assert.deepEqual(await handler({ body, key: 'secret' }), { status: 502, error: 'translation' })
  assert.equal((await handler({ body, key: 'secret' })).status, 429)
  assert.equal(runs, 10)
})
