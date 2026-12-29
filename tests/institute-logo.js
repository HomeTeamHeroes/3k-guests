import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Compare the rendered asset with the supplied original, including in nested demo routes.
export async function checkInstituteLogo(locator, lang, colour = false) {
  const english = lang === 'en'
  const base = english ? 'three-campus-sports-institute-logo' : 'kolmen-kampuksen-urheiluopisto-logo'
  const variant = colour ? '' : english ? '-white' : '-valkoinen'
  const expected = readFileSync('assets/brand/logos/' + base + variant + '.svg', 'utf8')
  const { alt, svg } = await locator.evaluate(async (img) => {
    await img.decode()
    return { alt: img.alt, svg: await (await fetch(img.currentSrc)).text() }
  })
  assert.equal(alt, english ? 'Three-Campus Sports Institute' : 'Kolmen kampuksen urheiluopisto')
  assert.ok(svg === expected, 'Expected ' + base + variant + '.svg')
}
