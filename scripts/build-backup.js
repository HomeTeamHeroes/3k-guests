import { copyFile, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

// Never deploy the repository root or the public guide for a scheduled export.
await mkdir('tmp', { recursive: true })
const root = await mkdtemp('tmp/backup-')
for (const dir of ['api', 'postgres']) await mkdir(join(root, dir))
for (const path of [
  'postgres/store.js',
  'postgres/archive.js',
  'postgres/recovery.js',
  'postgres/backupSchedule.js',
  'postgres/media.js',
  'imageStorage.js',
  'postgres/previewBackupImages.js',
])
  await copyFile(path, join(root, path))
await copyFile('scripts/backup-cron.js', join(root, 'api/backup.js'))
const pkg = JSON.parse(await readFile('package.json', 'utf8'))
const lock = JSON.parse(await readFile('package-lock.json', 'utf8'))
const dependencies = Object.fromEntries(
  ['@aws-sdk/client-s3', '@vercel/blob', 'age-encryption', 'express', 'pg', 'sharp'].map((name) => [
    name,
    pkg.dependencies[name],
  ]),
)
const manifest = {
  name: 'guide-encrypted-backup',
  private: true,
  type: 'module',
  engines: { node: '24.x' },
  dependencies,
}
lock.name = manifest.name
lock.packages[''] = manifest
const config = {
  regions: ['fra1'],
  git: { deploymentEnabled: false },
  crons: [{ path: '/api/backup', schedule: '0,30 * * * *' }],
  functions: { 'api/backup.js': { maxDuration: 300 } },
}
for (const [name, value] of Object.entries({
  'package.json': manifest,
  'package-lock.json': lock,
  'vercel.json': config,
}))
  await writeFile(join(root, name), JSON.stringify(value, null, 2))
console.log(root)
