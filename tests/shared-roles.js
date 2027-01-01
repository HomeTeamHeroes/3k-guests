import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { sampleCoupons } from '../scripts/couponSamples.js'

// Keep the expected permissions independent of the runtime grant table.
const admin = 'staging-admin'
const editors = ['editor', 'marketing', admin]
const publishers = ['publisher', admin]
const readers = [...editors, 'publisher']
const desks = ['reception', admin]
const lead = 'export-lead'
const forbidden = { error: 'forbidden' }

async function denyOthers(team, allowed, path, body) {
  for (const [role, person] of Object.entries(team)) {
    if (allowed.includes(role)) continue
    assert.deepEqual(await person.api(path, body, 403), forbidden, role + ' ' + path)
  }
}

const arrival = (doc) => doc.pages.find((page) => page.id === 'arrival')

async function guide(host, peer, team) {
  const { campus, api } = host
  const path = 'docs/' + campus
  const preview = 'guide?preview=1'
  for (const url of [path, 'docs/shared', preview]) await denyOthers(team, readers, url)
  const initial = await api(path)
  const before = arrival((await api('public/guide'))[campus]).body.fi
  let state = initial
  for (const role of editors) {
    const body = { version: state.version, draft: structuredClone(state.draft) }
    arrival(body.draft).body.fi = before + '\n' + campus + ' ' + role
    if (role === 'editor') await denyOthers(team, editors, path + '/save', body)
    state = await team[role].api(path + '/save', body)
    assert.equal(state.version, body.version + 1)
  }
  const marker = arrival(state.draft).body.fi
  assert.notEqual(marker, before)
  for (const role of readers) {
    const person = team[role]
    assert.equal(arrival((await person.api(path)).draft).body.fi, marker)
    await person.api('docs/shared')
    assert.equal(arrival((await person.api(preview))[campus]).body.fi, marker)
    await person.api('docs/' + peer.campus, undefined, 404)
  }
  assert.equal(arrival((await api('public/guide'))[campus]).body.fi, before)
  const publish = path + '/publish'
  await denyOthers(team, publishers, publish, state)
  await team.editor.api(publish, { ...state, role: 'publisher', publish: true }, 403)
  await team.publisher.api(publish, { ...state, draft: initial.draft }, 403)
  const published = await team.publisher.api(publish, state)
  assert.equal(published.history.length, initial.history.length + 1)
  assert.equal(arrival((await api('public/guide'))[campus]).body.fi, marker)
  assert.notEqual(arrival((await peer.api('public/guide'))[peer.campus]).body.fi, marker)
  const restore = { rev: initial.history[0].rev, version: published.version }
  await denyOthers(team, editors, path + '/restore', restore)
  const restored = await team.editor.api(path + '/restore', restore)
  await api(publish, restored)
  assert.equal(arrival((await api('public/guide'))[campus]).body.fi, before)
}

async function klubi(db, host, peer, team, email) {
  const path = host.admin
  for (const role of desks) {
    for (const format of ['api', 'csv']) {
      const row = {
        externalId: 'desk-' + randomBytes(8).toString('hex'),
        email: email(),
        firstName: 'Test',
        lastName: 'Member',
      }
      const batch =
        format === 'api'
          ? { rows: [row] }
          : { csv: Object.keys(row).join(',') + '\n' + Object.values(row).join(',') }
      const { api, username } = team[role]
      const url = path + 'import'
      await denyOthers(team, desks, url, batch)
      const preview = await api(url, batch)
      assert.equal(preview.add, 1)
      assert.match(preview.version, /^[a-f0-9]{64}$/)
      const submit = { ...batch, confirm: preview.version }
      await denyOthers(team, desks, url, submit)
      assert.deepEqual(await api(url, submit), { add: 1, skipped: 0, errors: [], committed: true })
      const query = { email: row.email }
      await denyOthers(team, desks, path + 'lookup', query)
      const [member] = (await api(path + 'lookup', query)).members
      assert.equal(member.external_id, row.externalId)
      assert.equal(member.profile.audit[0].actor, username)
      const edit = { id: member.id, revision: 1, firstName: 'Corrected', lastName: row.lastName }
      await denyOthers(team, desks, path + 'edit', edit)
      await api(path + 'edit', edit)
      const [after] = (await peer.api(peer.admin + 'lookup', query)).members
      assert.equal(after.id, member.id)
      assert.equal(after.profile.firstName, edit.firstName)
      assert.deepEqual(
        after.profile.audit.map((a) => [a.action, a.actor]),
        [
          ['import-' + format, username],
          ['correct-name', username],
        ],
      )
      const attempts = await db.query(
        "SELECT actor,campus FROM klubi.activity WHERE action='/api/surveys/:campus/klubi/edit' AND subject=$1",
        [String(member.id)],
      )
      assert.deepEqual(attempts.rows, [{ actor: username, campus: host.campus }])
    }
  }
}

async function releases(host, team) {
  const path = 'surveys/' + host.campus
  const { marketing, publisher } = team
  const programme = {
    code: 'REVIEW',
    title: host.campus,
    visible: false,
    body: { fi: 'Harjoitus', en: '', sv: '' },
    url: '',
  }
  await denyOthers(team, ['marketing'], path + '/programme', programme)
  await marketing.api(path + '/programme', { ...programme, visible: true }, 403)
  await marketing.api(path + '/programme', programme)
  const draft = { ...sampleCoupons()[0], enabled: false }
  await denyOthers(team, ['marketing', admin], path + '/coupon', draft)
  const { id } = await marketing.api(path + '/coupon', draft)
  const find = async (person, type) => {
    const { items } = await person.api(path + '/releases')
    return items.find(
      (r) => r.type === type && (type === 'programme' ? r.item.code === programme.code : r.item.id === id),
    )
  }
  await denyOthers(team, publishers, path + '/releases')
  for (const type of ['programme', 'coupon']) {
    const before = await find(publisher, type)
    const release = { version: before.version, enabled: true }
    await denyOthers(team, publishers, path + '/release', release)
    await publisher.api(path + '/release', release)
    const active = await find(team[admin], type)
    const flag = type === 'programme' ? 'visible' : 'enabled'
    assert.equal(active.item[flag], true)
    if (type === 'programme') await marketing.api(path + '/programme', programme, 403)
    else await team[admin].api(path + '/coupon', { ...draft, id }, 403)
    await team[admin].api(path + '/release', { version: active.version, enabled: false })
    assert.equal((await find(publisher, type)).item[flag], false)
  }
  const remove = path + '/remove-coupon/' + id
  await denyOthers(team, ['marketing'], remove, {})
  await marketing.api(remove, {})
  assert.equal(await find(publisher, 'coupon'), undefined)
}

async function campaign(host, peer, team, email) {
  const path = 'surveys/' + host.campus
  const code = 'STAFF-' + host.campus.toUpperCase()
  const guests = [email(), email()]
  const csv = [
    'email,checkIn,checkOut,eventCode',
    ...guests.map((e) => e + ',2026-03-01,2026-03-02,' + code),
  ].join('\n')
  const batch = { csv, save: true }
  await denyOthers(team, desks, path + '/import', batch)
  for (const [i, role] of desks.entries()) {
    const result = await team[role].api(path + '/import', batch)
    assert.equal(result.count, i === 0 ? 2 : 0)
    assert.equal(result.skipped, i === 0 ? 0 : 2)
  }
  const query = { email: guests[0] }
  await denyOthers(team, desks, path + '/lookup', query)
  const { stays } = await team.reception.api(path + '/lookup', query)
  assert.equal(stays.length, 1)
  const id = stays[0].id
  const access = path + '/access/' + id
  await denyOthers(team, desks, access, query)
  await denyOthers(team, [], access)
  for (const role of desks) {
    const { api } = team[role]
    assert.deepEqual((await api(path + '/lookup', query)).stays, stays)
    await api(access, { email: guests[1] }, 404)
    assert.match((await api(access, query)).access, /^[a-f0-9]{12}$/)
  }
  assert.deepEqual(await peer.api('surveys/' + peer.campus + '/lookup', query), { stays: [] })
  const settings = {
    mode: 'local',
    lang: 'en',
    subject: 'Fixture',
    body: 'Test',
    code,
    from: '',
    until: '',
    date: '2020-01-01',
    offset: 0,
    time: '10:00',
  }
  const route = path + '/campaign'
  const marketing = team.marketing
  await denyOthers(team, ['marketing'], route, { settings })
  const preview = await marketing.api(route, { settings })
  assert.equal(preview.count, 2)
  assert.deepEqual(Object.keys(preview).sort(), ['count', 'fingerprint', 'immediate', 'skipped'])
  const confirm = { settings, confirmation: preview.fingerprint }
  await denyOthers(team, ['marketing'], route, confirm)
  const { id: campaign } = await marketing.api(route, confirm)
  const invitation = path + '/invitation/' + id
  await denyOthers(team, desks, invitation, query)
  await team[admin].api(invitation, { email: guests[1] }, 404)
  const link = await team.reception.api(invitation, query)
  assert.deepEqual(await team[admin].api(invitation, query), link)
  const token = link.path.split('#')[1]
  const answers = host.campus === 'pajulahti' ? { overall: 5, recommend: 0 } : { overall: 3, recommend: 10 }
  await peer.browser().api('survey', { token }, 404)
  await host.browser().api('survey', { token, answers })
  const cancel = path + '/cancel/' + campaign
  await denyOthers(team, ['marketing'], cancel, {})
  assert.deepEqual(await marketing.api(cancel, {}), { count: 1 })
  // Keep a historical field in the disposable database. It must not reach either report.
  const updated = await host.owner.write((sql) =>
    sql.run(
      'UPDATE invitations SET answers=? WHERE campaign=? AND responded IS NOT NULL',
      JSON.stringify({ ...answers, comment: 'private history', email: guests[0] }),
      campaign,
    ),
  )
  assert.equal(updated, 1)
  return { campaign, answers }
}

async function reports(host, peer, team, { campaign, answers }) {
  const path = 'surveys/' + host.campus
  await denyOthers(team, [...desks, 'marketing', lead], path)
  for (const role of [...desks, 'marketing', lead]) {
    const data = await team[role].api(path)
    assert.doesNotMatch(
      JSON.stringify(data),
      /@|private history|"answers"|"token"|"stays"|"access"|"invitations"|"members"/,
    )
    if (role === 'marketing') {
      const report = data.campaigns.find((c) => c.id === campaign)
      assert.equal(report.summary.count, 1)
      assert.equal(report.summary.scores.overall.average, answers.overall.toFixed(2))
    } else if (role === lead)
      assert.deepEqual(data, { campaigns: [{ id: campaign, mode: 'local', count: 1 }] })
    else if (role === admin) {
      assert.deepEqual(Object.keys(data).sort(), [
        'codes',
        'couponEditor',
        'coupons',
        'klubiPreview',
        'publicRequiresLogin',
        'sharedKlubi',
      ])
      assert.equal(data.sharedKlubi, true)
      assert.equal(data.couponEditor, true)
    } else assert.deepEqual(data, { klubiPreview: true, sharedKlubi: true })
  }
  const url = path + '/export'
  await denyOthers(team, [lead], url, { campaign })
  await team[admin].api(url, { campaign, role: lead, export: true }, 403)
  await team[lead].api(url, { campaign, includeEmails: true }, 422)
  await team[lead].api('surveys/' + peer.campus + '/export', { campaign }, 404)
  await team[lead].api(url, { campaign: campaign + 1 }, 404)
  const expected = {
    csv:
      '\uFEFFoverall,service,dining,facilities,recommend\r\n' + answers.overall + ',,,,' + answers.recommend,
  }
  assert.deepEqual(await team[lead].api(url, { campaign }), expected)
}

async function activity(db, campus, actor, route) {
  const result = await db.query(
    'SELECT action,subject FROM klubi.activity WHERE actor=$1 AND campus=$2 AND action LIKE $3 AND at IS NOT NULL ORDER BY at',
    [actor, campus, route],
  )
  return result.rows
}

export async function checkRoles(t, db, host, peer, team, email) {
  const { campus } = host
  await t.test(
    campus + ' ordinary grants cannot offer a campus switch or select another campus',
    async () => {
      await denyOthers(team, [admin], 'admin-switch/offer', {
        challenge: randomBytes(32).toString('hex'),
        role: admin,
      })
      for (const person of Object.values(team)) await person.api('surveys/' + peer.campus, undefined, 404)
    },
  )
  await t.test(campus + ' guide save, preview and publication boundaries', () => guide(host, peer, team))
  await t.test(campus + ' Klubi lookup, editing and both import formats', () =>
    klubi(db, host, peer, team, email),
  )
  await t.test(campus + ' programme and coupon drafting and approval', () => releases(host, team))
  let report
  await t.test(campus + ' individual reception access and local campaign management', async () => {
    report = await campaign(host, peer, team, email)
  })
  assert.ok(report)
  await t.test(campus + ' dashboards and numeric export isolation', () => reports(host, peer, team, report))
  await t.test(campus + ' staff activity identifies guide actions', async () => {
    const saved = await activity(db, campus, team.editor.username, '/api/docs/%')
    const published = await activity(db, campus, team.publisher.username, '/api/docs/%')
    // Both the rejected substitute and the successful publication were authorized attempts.
    assert.deepEqual(
      { saved, published },
      {
        saved: [
          { action: '/api/docs/:id/save', subject: campus },
          { action: '/api/docs/:id/restore', subject: campus },
        ],
        published: Array(2).fill({ action: '/api/docs/:id/publish', subject: campus }),
      },
    )
  })
  await t.test(campus + ' export activity identifies the requested campaign', async () => {
    const route = '/api/surveys/:campus/export'
    // The missing selection and successful export commit. A malformed request rolls back.
    assert.deepEqual(await activity(db, campus, team[lead].username, route), [
      { action: route, subject: String(report.campaign + 1) },
      { action: route, subject: String(report.campaign) },
    ])
  })
  return report
}
