import { copyFile, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

// Never deploy the checkout. The mail service has no database, uploads, staff
// credentials, application routes, or access to either simulated inbox.
await mkdir('tmp', { recursive: true })
const root = await mkdtemp('tmp/klubi-mail-')
await mkdir(join(root, 'api'))
await copyFile('scripts/klubi-mail.js', join(root, 'api/klubi.js'))
await copyFile('scripts/klubi-mail-check.js', join(root, 'check.js'))
await copyFile('klubiTemplates.js', join(root, 'klubiTemplates.js'))
const lock = JSON.parse(await readFile('package-lock.json', 'utf8'))
const { jose, zod } = lock.packages[''].dependencies
const manifest = {
  name: 'klubi-mail-staging',
  private: true,
  type: 'module',
  engines: { node: '24.x' },
  dependencies: { jose, zod },
}
const packages = { '': manifest }
for (const name of Object.keys(manifest.dependencies)) {
  const path = 'node_modules/' + name
  const dep = lock.packages[path]
  if (!manifest.dependencies[name] || !dep || dep.dependencies || dep.optionalDependencies)
    throw Error('Review mail service dependencies')
  packages[path] = dep
}
for (const [file, data] of Object.entries({
  'package.json': manifest,
  'package-lock.json': { ...lock, name: manifest.name, packages },
  'vercel.json': { buildCommand: 'node check.js', regions: ['fra1'], git: { deploymentEnabled: false } },
}))
  await writeFile(join(root, file), JSON.stringify(data, null, 2))
console.log(root)
