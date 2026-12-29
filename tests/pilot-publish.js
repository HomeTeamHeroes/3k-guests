import assert from 'node:assert/strict'

const button = (page, name) => page.getByRole('button', { name, exact: true })
const sentence = 'Harjoitusryhmä kokoontuu aulassa.'

// Only used by the disposable loopback rehearsal. Never publish to a shared preview.
export async function pilotPublish({ campus, baseURL, marketing, publisher, phone }) {
  assert.equal(new URL(baseURL).hostname, '127.0.0.1')
  const guest = await phone(375)
  const guide = async () => {
    const response = await guest.request.get('/api/public/guide')
    assert.ok(response.ok())
    return response.json()
  }
  const before = await guide()
  const arrival = before[campus].pages.find((page) => page.id === 'arrival')
  assert.ok(arrival.body.fi && !arrival.body.fi.includes(sentence))
  const state = async () => {
    const response = await marketing.request.get('/api/docs/' + campus)
    assert.ok(response.ok())
    return response.json()
  }
  const original = await state()
  const revision = original.history[0].rev
  const verifyArrival = async (frame, changed) => {
    await frame.getByRole('heading', { name: arrival.title.fi, exact: true }).waitFor()
    await frame.getByText(arrival.body.fi.split('\n')[0], { exact: false }).first().waitFor()
    assert.equal((await frame.locator('body').innerText()).includes(sentence), changed)
  }
  const live = async (changed) => {
    await guest.goto('/' + campus + '/arrival?lang=fi')
    await verifyArrival(guest, changed)
  }
  const preview = async (staff, changed) => {
    await button(staff, 'Esikatsele').tap()
    const frame = staff.frameLocator('iframe')
    await frame.locator('a[href*="/' + campus + '/arrival"]').first().tap()
    await verifyArrival(frame, changed)
    await button(staff.getByRole('dialog'), 'Sulje').tap()
  }
  const publish = async (changed) => {
    await publisher.goto('/admin')
    await publisher.getByRole('heading', { name: /Julkaisun tarkistus/ }).waitFor()
    assert.equal(await button(publisher, 'Tallenna luonnos').count(), 0)
    await preview(publisher, changed)
    publisher.once('dialog', (dialog) => dialog.accept())
    await button(publisher, 'Julkaise').tap()
    await publisher.getByText('Julkaistu', { exact: true }).waitFor()
    await live(changed)
  }
  await live(false)
  await marketing.goto('/admin')
  await button(marketing, 'Kampus ja valikko').tap()
  const contact = marketing.getByLabel('Vastaanoton sähköposti', { exact: true })
  const email = await contact.inputValue()
  await contact.fill('')
  await button(marketing, 'Sisällön tarkistus').tap()
  const dashboard = marketing.locator('.readiness')
  await dashboard.getByRole('searchbox').fill('Tarkista vastaanoton sähköposti')
  await dashboard.locator('button.rd-row').tap()
  assert.equal(await contact.inputValue(), '')
  await contact.fill(email)
  await button(marketing, 'Takaisin tarkistukseen').tap()
  await dashboard.locator('.rd-empty').waitFor()
  await button(marketing, 'Sivut ja kortit').tap()
  await button(marketing, arrival.title.fi).tap()
  assert.equal(await button(marketing, 'Julkaise').count(), 0)
  const intro = marketing.getByLabel('Johdanto FI', { exact: true })
  assert.equal(await intro.inputValue(), arrival.body.fi)
  await intro.fill(arrival.body.fi + '\n' + sentence)
  await button(marketing, 'Sisällön tarkistus').tap()
  await dashboard.getByRole('searchbox').fill(sentence)
  await dashboard.locator('button.rd-row').first().tap()
  await marketing.locator('.translation-list').waitFor()
  assert.equal(await marketing.locator('.translation-list select').first().inputValue(), 'selected')
  await button(marketing, 'Takaisin tarkistukseen').tap()
  assert.equal(await dashboard.getByRole('searchbox').inputValue(), sentence)
  assert.ok(await marketing.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  await button(marketing, 'Tallenna luonnos').tap()
  await marketing.getByText('Luonnos tallennettu', { exact: true }).waitFor()
  await preview(marketing, true)
  await live(false)
  assert.deepEqual(await guide(), before)
  await publisher.goto('/admin/readiness')
  await publisher.locator('.readiness').getByRole('searchbox').fill(sentence)
  await publisher.locator('.readiness button.rd-row').first().tap()
  await publisher.locator('.translation-list').waitFor()
  assert.equal(
    await publisher.locator('.translation-list textarea:not([readonly]):not([disabled])').count(),
    0,
  )
  assert.equal(await button(publisher, 'Tallenna luonnos').count(), 0)
  const forbidden = await marketing.request.post('/api/docs/' + campus + '/publish', {
    headers: { 'X-Guide': 'staff' },
    data: { version: (await state()).version },
  })
  assert.equal(forbidden.status(), 403)
  await publish(true)
  await marketing.reload()
  await button(marketing, 'Versiohistoria').tap()
  const row = marketing.locator('.revision').filter({ hasText: '#' + revision + ' ·' })
  marketing.once('dialog', (dialog) => dialog.accept())
  await button(row, 'Palauta luonnokseksi').tap()
  await marketing.getByText('Versio palautettu luonnokseksi', { exact: true }).waitFor()
  await preview(marketing, false)
  await live(true)
  await publish(false)
  assert.deepEqual(await guide(), before)
  assert.deepEqual((await state()).draft, original.draft)
  await guest.context().close()
}
