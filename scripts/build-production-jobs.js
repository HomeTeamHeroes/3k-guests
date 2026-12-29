import { copyFile, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { pinCampus } from './package-campus.js'
import { checkProductionCampus } from '../postgres/productionCampus.js'

if (process.argv.length > 3) throw Error('Expected one production campus')
const campus = checkProductionCampus(process.argv[2] ?? 'pajulahti')

// Two separate, unscheduled Vercel projects. Never copy a checkout, an
// installer, SQL definitions, a restore command or the staging handlers.
await mkdir('tmp', { recursive: true })
const pkg = JSON.parse(await readFile('package.json', 'utf8'))
const lock = JSON.parse(await readFile('package-lock.json', 'utf8'))
const common = [
  'postgres/store.js',
  'postgres/productionStore.js',
  'postgres/productionHost.js',
  'postgres/productionJob.js',
]
async function build(service, entry, files, modules) {
  const root = await mkdtemp('tmp/' + service + '-production-')
  const handler = service === 'backup' ? 'api/backup.js' : 'api/cron.js'
  for (const file of [...common, ...files, entry]) {
    const target = join(root, file === entry ? handler : file)
    await mkdir(dirname(target), { recursive: true })
    await copyFile(file, target)
  }
  await pinCampus(root, campus)
  const manifest = {
    name: 'guide-production-' + service,
    private: true,
    type: 'module',
    engines: { node: '24.x' },
    dependencies: Object.fromEntries(['pg', ...modules].map((name) => [name, pkg.dependencies[name]])),
  }
  const config = { regions: ['fra1'], git: { deploymentEnabled: false } }
  if (service === 'backup') config.functions = { [handler]: { maxDuration: 300 } }
  const packages = { ...lock.packages, '': manifest }
  for (const [file, value] of Object.entries({
    'package.json': manifest,
    'package-lock.json': { ...lock, name: manifest.name, packages },
    'vercel.json': config,
  }))
    await writeFile(join(root, file), JSON.stringify(value, null, 2))
  console.log(root)
}

await build(
  'outbox',
  'scripts/production-outbox.js',
  ['postgres/outbox.js', 'postgres/productionWorker.js', 'src/guestDay.js'],
  [],
)
await build(
  'backup',
  'scripts/production-writer.js',
  [
    'imageStorage.js',
    'postgres/archive.js',
    'postgres/backupSchedule.js',
    'postgres/media.js',
    'postgres/productionBackup.js',
    'postgres/productionImages.js',
    'postgres/recovery.js',
  ],
  ['@aws-sdk/client-s3', '@vercel/blob', 'age-encryption', 'express', 'sharp'],
)
