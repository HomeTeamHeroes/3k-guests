// Run separately from npm test. This rebuilds dist-demo in both Vercel modes.
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { demoSite, executablePath } from './static-site.js'

function build(cwd, mode) {
  execFileSync(process.execPath, ['scripts/build-vercel.js'], {
    cwd,
    env: { ...process.env, VERCEL_ENV: mode },
    timeout: 180000,
    windowsHide: true,
  })
}

function inventory() {
  const files = readdirSync('dist-demo', { recursive: true, withFileTypes: true })
  return new Map(
    files
      .filter((file) => file.isFile())
      .map((file) => {
        const path = join(file.parentPath, file.name)
        const digest = createHash('sha256').update(readFileSync(path)).digest('hex')
        return [path.slice('dist-demo/'.length).replaceAll('\\', '/'), digest]
      }),
  )
}

async function capture(browser, site, { campus, lang, style, viewport }, path) {
  const mobile = viewport.width === 390
  const page = await browser.newPage({
    viewport,
    isMobile: mobile,
    hasTouch: mobile,
    deviceScaleFactor: 1,
    timezoneId: 'Europe/Helsinki',
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  })
  const errors = []
  page.setDefaultTimeout(15000)
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('response', (r) => {
    if (!r.ok()) errors.push(r.status() + ' ' + r.url())
  })
  page.on('requestfailed', (r) => errors.push(r.failure().errorText))
  try {
    await page.route('**/*', (route) => {
      const request = route.request()
      if (request.method() === 'GET' && request.url().startsWith(site)) return route.continue()
      errors.push('Unexpected request outside the static sample')
      return route.abort()
    })
    await page.clock.setFixedTime(new Date('2026-12-21T09:00:00Z'))
    await page.goto(site + campus + '/?lang=' + lang + '&ui=' + style)
    await page
      .locator(`html[lang="${lang}"] .home-page[data-campus="${campus}"][data-style="${style}"] h1`)
      .waitFor()
    await page.evaluate(async () => {
      await document.fonts.ready
      const visible = [...document.images].filter((img) => {
        const r = img.getBoundingClientRect()
        return (
          r.width && r.height && r.right > 0 && r.left < innerWidth && r.top < innerHeight && r.bottom > 0
        )
      })
      await Promise.all(visible.map((img) => img.decode()))
    })
    const png = await page.screenshot({ path, animations: 'disabled' })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path)
    assert.deepEqual(errors, [], path)
    const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    assert.deepEqual([info.width, info.height], [viewport.width, viewport.height])
    return data
  } finally {
    await page.close()
  }
}

test(
  'Both Vercel modes preserve the guest files and all 24 approved views',
  { timeout: 720000 },
  async (t) => {
    assert.ok(!readdirSync('.').some((file) => /^\.env(?:$|\.)/i.test(file)), 'Remove local build overrides')
    assert.ok(!Object.keys(process.env).some((key) => /^VITE_/i.test(key)), 'Use a clean Vite environment')
    mkdirSync('tmp', { recursive: true })
    const output = mkdtempSync('tmp/visual-')
    const source = mkdtempSync('tmp/approved-')
    t.after(() => rmSync(source, { recursive: true, force: true }))
    const approved = execFileSync('git', ['rev-parse', '--verify', 'refs/remotes/origin/main^{commit}'], {
      encoding: 'utf8',
    }).trim()
    execFileSync('git', ['merge-base', '--is-ancestor', approved, 'HEAD'])
    execFileSync('git', ['diff', '--quiet', approved, '--', 'package.json', 'package-lock.json'])
    t.diagnostic('Reference ' + approved + ' · ' + output)
    // Use the same installed dependencies and browser. No checkout or changes to the Git index.
    const archive = join(source, 'approved.tar')
    execFileSync('git', ['archive', '--output=' + archive, approved])
    execFileSync('tar', ['-xf', archive, '-C', source])
    build(source, 'production')
    build('.', 'preview')
    const preview = inventory()
    for (const file of ['demo/index.html', 'demo/app/admin/surveys/index.html', 'klubi-emails/index.html'])
      assert.ok(preview.has(file), file)
    // Deliberately reuse the output directory so leftover preview routes fail the comparison.
    build('.', 'production')
    const sample = inventory()
    assert.deepEqual(sample, new Map([...preview].filter(([name]) => !/^(demo|klubi-emails)\//.test(name))))
    for (const name of sample.keys()) assert.doesNotMatch(name, /^(api|admin|uploads|preview)\//)

    const reference = await demoSite(t, '/', join(source, 'dist-demo'))
    const current = await demoSite(t)
    // GPU compositing varied between fresh contexts even for identical photos.
    // Use software rendering for both sides and keep the pixel tolerance at zero.
    const browser = await chromium.launch({ executablePath, args: ['--disable-gpu'] })
    t.after(() => browser.close())
    t.diagnostic([browser.version(), sample.size + ' public files'].join(' · '))
    const changes = []
    for (const viewport of [
      { width: 390, height: 844 },
      { width: 1366, height: 900 },
    ]) {
      for (const campus of ['pajulahti', 'kisakallio']) {
        for (const lang of ['fi', 'en', 'sv']) {
          for (const style of ['glass', 'classic']) {
            const view = { campus, lang, style, viewport }
            const name = [campus, lang, style, viewport.width].join('-')
            const before = await capture(browser, reference, view, join(output, name + '-approved.png'))
            const after = await capture(browser, current, view, join(output, name + '-current.png'))
            if (before.equals(after)) continue
            let pixels = 0
            for (let i = 0; i < before.length; i += 4)
              if (before.readUInt32LE(i) !== after.readUInt32LE(i)) pixels++
            changes.push({ name, pixels })
          }
        }
      }
    }
    assert.deepEqual(changes, [], 'Review changed pixels in ' + output)
  },
)
