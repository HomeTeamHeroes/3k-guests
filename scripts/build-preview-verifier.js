import { copyFile, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

// Upload only this package to the protected verifier projects. No guide or writer runtime.
await mkdir('tmp', { recursive: true })
const root = await mkdtemp('tmp/preview-verifier-')
for (const dir of ['api', 'postgres']) await mkdir(join(root, dir))
for (const file of ['postgres/backupSchedule.js', 'postgres/archive.js'])
  await copyFile(file, join(root, file))
await copyFile('scripts/preview-verifier.js', join(root, 'api/verify.js'))
const lock = JSON.parse(await readFile('package-lock.json', 'utf8'))
const client = '@aws-sdk/client-s3'
const pkg = {
  name: 'guide-preview-verifier',
  private: true,
  type: 'module',
  engines: { node: '24.x' },
  dependencies: { [client]: lock.packages[''].dependencies[client] },
}
lock.name = pkg.name
lock.packages[''] = pkg
const config = {
  regions: ['fra1'],
  git: { deploymentEnabled: false },
  // Run independently so a missed midnight writer still triggers a check.
  crons: [{ path: '/api/verify', schedule: '10 0 * * *' }],
  functions: { 'api/verify.js': { maxDuration: 30 } },
}
for (const [file, contents] of Object.entries({
  'package.json': pkg,
  'package-lock.json': lock,
  'vercel.json': config,
}))
  await writeFile(join(root, file), JSON.stringify(contents, null, 2))
console.log(root)
