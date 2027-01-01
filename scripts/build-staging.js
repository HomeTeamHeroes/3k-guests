import { execFileSync } from 'node:child_process'
import { copyFile, lstat, mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { pinCampus } from './package-campus.js'
import { checkProductionCampus } from '../postgres/productionCampus.js'

// Use an explicit allowlist. No local data, operator scripts, migrations,
// tests, proof credentials or unapproved photos enter the staging project.
await mkdir('tmp', { recursive: true })
const [mode, selected, ...extra] = process.argv.slice(2)
const review = mode === '--review'
const candidate = mode === '--production-candidate'
const production = candidate || mode === '--closed-production'
if (review) {
  if (!/^[a-f0-9]{40}$/.test(selected) || extra.length !== 1 || !extra[0])
    throw Error('Expected the checked review SHA and pilot directory')
} else if ((!production && mode !== undefined) || extra.length || (candidate && !selected))
  throw Error('Expected an explicit production build mode and campus')
const campus = production && checkProductionCampus(selected ?? 'pajulahti')
const root = await mkdtemp(
  candidate ? 'tmp/guide-candidate-' : production ? 'tmp/guide-closed-' : 'tmp/guide-staging-',
)
const assets = production ? 'private-assets' : 'public'
const files = [
  'lifecycle.js',
  'storage.js',
  'activityPlan.js',
  'contentApi.js',
  'contentKeys.js',
  'contentSchema.js',
  'couponModel.js',
  'couponRules.js',
  'coupons.js',
  'klubiEmail.js',
  'klubiTemplates.js',
  'klubiMembers.js',
  'draftChanges.js',
  'draftSnapshots.js',
  'guideTranslations.js',
  'translationProfile.js',
  'translate.js',
  'guestbook.js',
  'guestRoutes.js',
  'guideDocuments.js',
  'guideStore.js',
  'imageStorage.js',
  'loginLimits.js',
  'model.js',
  'seed.js',
  'surveyModel.js',
  'surveyQueue.js',
  'surveys.js',
  'pilotStaff.js',
  'photos.json',
  'facilities.json',
  'postgres/mfa.js',
  'postgres/outbox.js',
  'postgres/staff.js',
  'postgres/store.js',
  'src/guestDay.js',
  'src/activityDescriptions.js',
  'scripts/localize.js',
  'scripts/sv.json',
  'src/surveyLabels.js',
  'src/surveyStats.js',
]
async function copy(from, to = from) {
  const destination = join(root, to)
  await mkdir(dirname(destination), { recursive: true })
  if (review && !from.startsWith('dist/pilot/')) {
    // Keep the approved builder, manifest and config on main. Read the
    // allowlisted runtime as data, without checking out or running the PR.
    const source = from.replace(/^dist\//, 'public/')
    const data = execFileSync('git', ['cat-file', 'blob', selected + ':' + source])
    return writeFile(destination, data)
  }
  if (review) {
    from = join(pilot, from.slice('dist/pilot/'.length))
    if (!(await lstat(from)).isFile()) throw Error('Expected a regular pilot file')
  }
  await copyFile(from, destination)
}
for (const file of files) await copy(file)
if (production) {
  await copy('postgres/productionStore.js')
  await pinCampus(root, campus)
  await copy('postgres/productionHost.js')
  await copy('postgres/productionImages.js')
  await copy('server.js', 'guide-app.js')
  await copy(candidate ? 'scripts/production-candidate.js' : 'scripts/production-entry.js', 'server.js')
  await copy('scripts/production-profile.js', 'deployment.js')
} else {
  for (const file of ['server.js', 'staging.js', 'deployment.js', 'postgres/shared.js']) await copy(file)
}
const pilot = review ? extra[0] : 'dist/pilot'
if (review && (!(await lstat(pilot)).isDirectory() || !(await lstat(join(pilot, 'assets'))).isDirectory()))
  throw Error('Expected a pilot artifact without links')
await copy('dist/pilot/index.html', 'dist/index.html')
for (const name of ['mark.svg', 'images/logo.svg', 'images/logo-color.svg'])
  await copy('dist/' + name, assets + '/' + name)
const assetNames = await readdir(join(pilot, 'assets'))
if (review) {
  const html = await readFile(join(root, 'dist/index.html'), 'utf8')
  const entries = Array.from(html.matchAll(/(?:src|href)="\/assets\/([^"]+)"/g), (match) => match[1])
  if (
    !entries.some((name) => name.endsWith('.js')) ||
    !entries.some((name) => name.endsWith('.css')) ||
    entries.some((name) => !assetNames.includes(name))
  ) throw Error('Pilot entry missing from reviewed assets')
}
for (const name of assetNames) {
  const wordmark = /^(?:pajulahti|kisakallio)-(?:dark|white)-[a-zA-Z0-9_-]{8}\.png$/.test(name)
  const institute =
    /^(?:kolmen-kampuksen-urheiluopisto-logo(?:-valkoinen)?|three-campus-sports-institute-logo(?:-white)?)-[a-zA-Z0-9_-]{8}\.svg$/.test(
      name,
    )
  if (!wordmark && !institute && !/^[a-zA-Z0-9._-]+-[a-zA-Z0-9_-]{8}\.(?:js|css|woff2?)$/.test(name))
    throw new Error('Unexpected asset in staging build')
  await copy('dist/pilot/assets/' + name, assets + '/assets/' + name)
}
const pkg = JSON.parse(await readFile('package.json', 'utf8'))
const lock = JSON.parse(await readFile('package-lock.json', 'utf8'))
const dependencies = Object.fromEntries(
  ['@vercel/blob', ...(production ? [] : ['@vercel/oidc']), 'csv-parse', 'express', 'nodemailer', 'otpauth', 'pg', 'sharp', 'zod'].map((name) => [
    name,
    pkg.dependencies[name],
  ]),
)
const manifest = {
  name: candidate
    ? 'guide-production-candidate-' + campus
    : production
      ? 'guide-production-closed'
      : 'guide-staging',
  type: 'module',
  private: true,
  engines: { node: '24.x' },
  dependencies,
}
lock.name = manifest.name
lock.packages[''] = manifest
const config = {
  regions: ['fra1'],
  git: { deploymentEnabled: false },
  headers: [
    {
      source: '/(.*)',
      headers: [
        { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
      ],
    },
    {
      source: '/assets/(.*)',
      headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
    },
  ],
}
if (production) {
  config.headers.length = 1
  config.headers[0].headers.push({ key: 'Cache-Control', value: 'private, no-store' })
  // Express resolves these paths at request time. Bundle them in the candidate
  // function so direct asset requests still pass the host and storage checks.
  if (candidate) config.functions = { 'server.js': { includeFiles: 'private-assets/**' } }
}
for (const [file, data] of Object.entries({
  'package.json': manifest,
  'package-lock.json': lock,
  'vercel.json': config,
}))
  await writeFile(join(root, file), JSON.stringify(data, null, 2))
console.log(root)
