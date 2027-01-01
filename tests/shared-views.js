import assert from 'node:assert/strict'
import { join } from 'node:path'
import { checkInstituteLogo } from './institute-logo.js'

// Keep the expected controls independent of the grants and API assertions in shared-roles.js.
const button = (root, name) => root.getByRole('button', { name, exact: true })
async function controls(region, expected) {
  assert.deepEqual(await region.getByRole('button').allTextContents(), expected)
  for (const name of expected) {
    const control = button(region, name)
    assert.equal(await control.count(), 1, name)
    assert.ok(await control.isEnabled(), name)
  }
}

async function viewport(page, campus, role, lang, capture) {
  await checkInstituteLogo(page.locator('.staff header img'), lang, lang === 'en')
  const width = await page.evaluate(async () => {
    window.scrollTo(0, 0)
    await document.fonts.ready
    await Promise.all([...document.images].filter((img) => img.checkVisibility()).map((img) => img.decode()))
    return document.documentElement.scrollWidth - innerWidth
  })
  assert.ok(width <= 1, 'Horizontal overflow ' + width + 'px')
  // Only the initial studio, before any lookup, challenge, or file selection.
  assert.equal(await page.locator('.signin').count(), 0)
  if (capture)
    await page.screenshot({
      path: join(capture, [campus, role, lang].join('-') + '.png'),
      animations: 'disabled',
    })
}

export async function checkStaffView(page, campus, role, lang, capture) {
  const a = (fi, en) => (lang === 'fi' ? fi : en)
  const admin = role === 'staging-admin'
  const desk = admin || role === 'reception'
  const marketing = role === 'marketing'
  const lead = role === 'export-lead'
  const edit = admin || marketing || role === 'editor'
  const publish = admin || role === 'publisher'
  const guide = edit || publish
  const surveys = desk || marketing || lead
  const sidebar = page.locator('.studio aside')
  const menu = sidebar.locator('nav')
  const tools = a('Osallistujat ja kyselyt', 'Guests and surveys')
  const releases = a('Ohjelmat ja kupongit', 'Programmes and coupons')
  const ready = () =>
    page.locator('.survey-admin[aria-busy="false"] > .survey-section:not([inert])').waitFor()
  if (lang === 'fi') await button(page, 'FI · Suomi').tap()
  await page.locator('html[lang="' + lang + '"] .studio').waitFor()
  if (guide) await page.locator('.studio main > .editor-body:not([inert])').waitFor()
  else await ready()
  assert.equal(await sidebar.getByRole('link').getAttribute('href'), '/' + campus)
  assert.equal(await sidebar.getByRole('combobox').count(), admin ? 2 : guide ? 1 : 0)
  async function selector(name, options) {
    const select = sidebar.getByRole('combobox', { name, exact: true })
    assert.ok(await select.isEnabled(), name)
    assert.equal(await select.inputValue(), campus)
    assert.deepEqual(
      await select.locator('option').evaluateAll((items) => items.map((o) => o.value)),
      options,
    )
  }
  if (guide) await selector(a('Muokattava sisältö', 'Editing'), [campus, 'shared'])
  if (admin) await selector(a('Kampus', 'Campus'), ['pajulahti', 'kisakallio'])
  await controls(menu, [
    ...(edit
      ? [
          a('Sivut ja kortit', 'Pages and cards'),
          a('Kampus ja valikko', 'Campus and menu'),
          a('Kuvat', 'Media'),
          a('QR-koodit', 'QR codes'),
        ]
      : []),
    ...(role === 'publisher' ? [a('Julkaisun tarkistus', 'Review publication')] : []),
    ...(publish ? [releases] : []),
    ...(surveys ? [tools] : []),
    ...(guide
      ? [
          a('Sisällön tarkistus', 'Content readiness'),
          a('Käännökset', 'Translations'),
          a('Avustajan muutokset', 'Assistant edits'),
        ]
      : []),
    ...(edit ? [a('Versiohistoria', 'History')] : []),
  ])
  await controls(page.locator('.publish-bar .tools'), [
    ...(guide ? [a('Esikatsele', 'Preview')] : []),
    ...(edit ? [a('Tallenna luonnos', 'Save draft')] : []),
    ...(publish ? [a('Julkaise', 'Publish')] : []),
  ])
  await viewport(page, campus, role, lang, capture)
  if (publish) {
    await button(menu, releases).tap()
    await page.locator('.studio main details > summary').first().waitFor()
  }
  if (!surveys) return
  if (guide) await button(menu, tools).tap()
  await ready()
  const nav = page.locator('.survey-nav')
  const results = a('Tulokset', 'Results')
  const compose = a('Uusi kutsu', 'New invitation')
  const download = button(page, a('Vie vastaukset (CSV)', 'Export responses (CSV)'))
  // The administrator has no optional coupon editor grant in this fixture.
  await controls(
    nav,
    desk
      ? [a('Vieraat', 'Guests'), 'Klubi']
      : lead
        ? [results]
        : [a('Ohjelmat', 'Programmes'), a('Kupongit', 'Coupons'), compose, a('Lähtevät', 'Outbox'), results],
  )
  async function tab(name) {
    const [response] = await Promise.all([
      page.waitForResponse(new URL('/api/surveys/' + campus, page.url()).href),
      button(nav, name).tap(),
    ])
    assert.equal(response.status(), 200)
    await ready()
  }
  if (desk) {
    await page.getByLabel(a('Koko sähköpostiosoite', 'Exact email address')).waitFor()
    await page.getByLabel(a('Vieraslista', 'Guest file')).waitFor()
    await tab('Klubi')
    await button(page, a('Luo API-testiaineisto', 'Generate API sample')).waitFor()
    await page.getByText(a('Tuo CSV-tiedosto', 'Import a CSV file')).waitFor()
    await page
      .getByText(
        a('Yhteistä jäsenyyttä ei voi poistaa täällä.', 'Shared memberships cannot be removed here.'),
      )
      .waitFor()
    // The fictional reception-code member seeded in shared-postgres.js is shared by both hosts.
    await page.getByLabel(a('Sähköposti tai jäsennumero', 'Email or member ID')).fill('member@example.org')
    await button(page, a('Hae', 'Look up')).tap()
    const row = page.locator('.survey-row')
    await button(row, a('Uusi koodi', 'Replace code')).waitFor()
    await controls(row, [a('Muokkaa', 'Edit'), a('Uusi koodi', 'Replace code')])
  } else if (marketing) {
    await button(page, a('Uusi ohjelma', 'New programme')).waitFor()
    await tab(compose)
    await button(page, a('Esikatsele kutsua', 'Preview invitation')).waitFor()
    await tab(results)
    await page.locator('.survey-metrics').waitFor()
  }
  assert.equal(await download.count(), lead ? 1 : 0)
  if (lead) assert.ok(await download.isEnabled())
}
