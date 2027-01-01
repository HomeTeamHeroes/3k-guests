// Run in a clean checkout after the pilot build. Never exercise provider credentials.
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const head = process.env.REVIEW_HEAD || execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
function build(...args) {
  return execFileSync(process.execPath, ['scripts/build-staging.js', ...args], {
    encoding: 'utf8', stdio: 'pipe',
  }).trim()
}

test('one reviewed pilot bundle reproduces every file of the tested staging package', () => {
  const expected = build()
  const actual = build('--review', head, 'dist/pilot')
  const files = (root) => readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath.slice(root.length + 1), entry.name)).sort()
  assert.deepEqual(files(actual), files(expected))
  for (const name of files(expected)) {
    const a = readFileSync(join(actual, name))
    const b = readFileSync(join(expected, name))
    if (process.platform === 'win32' && /\.(js|json)$/.test(name))
      assert.equal(a.toString(), b.toString().replaceAll('\r\n', '\n'), name)
    else assert.ok(a.equals(b), name)
  }
})

test('review packaging rejects an invalid revision, dangling asset, extra executable or linked entry', () => {
  const pilot = mkdtempSync('tmp/paired-pilot-')
  cpSync('dist/pilot', pilot, { recursive: true })
  const html = join(pilot, 'index.html')
  const original = readFileSync(html)
  const reject = (reason) => assert.throws(() => build('--review', head, pilot), (e) => {
    assert.match(e.stderr, reason)
    return true
  })
  assert.throws(() => build('--review', 'review', pilot), /Expected the checked review SHA/)
  writeFileSync(html, original + '<script src="/assets/missing.js"></script>')
  reject(/Pilot entry missing/)
  writeFileSync(html, original)
  if (process.platform !== 'win32') {
    const linked = mkdtempSync('tmp/paired-link-')
    symlinkSync('../' + pilot.slice('tmp/'.length) + '/assets', join(linked, 'assets'), 'dir')
    assert.throws(() => build('--review', head, linked), /without links/)
  }
  writeFileSync(join(pilot, 'assets', 'operator.js'), '')
  reject(/Unexpected asset/)
})
