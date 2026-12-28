import { copyFile, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

// A separate, allowlisted deployment root. Never add functions or secrets to the public demo.
await mkdir('tmp', { recursive: true })
const root = await mkdtemp('tmp/worker-')
for (const dir of ['api', 'src', 'postgres']) await mkdir(join(root, dir))
for (const file of ['postgres/store.js', 'postgres/outbox.js', 'postgres/scheduled.js', 'src/guestDay.js'])
  await copyFile(file, join(root, file))
await copyFile('scripts/cron.js', join(root, 'api/cron.js'))
const pkg = JSON.parse(await readFile('package.json', 'utf8'))
const lock = JSON.parse(await readFile('package-lock.json', 'utf8'))
const manifest = {
  name: 'guide-outbox',
  private: true,
  type: 'module',
  engines: pkg.engines,
  dependencies: { pg: pkg.dependencies.pg },
}
// All pg prerequisites in this lockfile resolve at the root. Reject changes to that layout.
const packages = { '': manifest }
function include(name) {
  const key = 'node_modules/' + name
  if (packages[key]) return
  const item = lock.packages[key]
  if (!item || Object.keys(lock.packages).some((child) => child.startsWith(key + '/node_modules/')))
    throw new Error('Review the worker dependency tree')
  packages[key] = item
  for (const dep of Object.keys({ ...item.dependencies, ...item.optionalDependencies })) include(dep)
}
include('pg')
for (const [file, data] of Object.entries({
  'package.json': manifest,
  'package-lock.json': { ...lock, name: manifest.name, packages },
  'vercel.json': { regions: ['fra1'], crons: [{ path: '/api/cron', schedule: '0,30 * * * *' }] },
}))
  await writeFile(join(root, file), JSON.stringify(data, null, 2))
console.log(root)
