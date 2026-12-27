import { randomUUID } from 'node:crypto'
import {
  accessSync,
  closeSync,
  constants,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  realpathSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { isAbsolute, join, relative, sep } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'

const marker = '.guide-storage.json'
const campus = 'pajulahti'
const root = import.meta.dirname

export function hostedEnvironment(env) {
  const name = env.GUIDE_ENV ?? (env.NODE_ENV === 'production' ? 'production' : undefined)
  if (name !== undefined && !['production', 'staging'].includes(name))
    throw new Error('GUIDE_ENV must be production or staging')
  if (!name && (env.GUIDE_STORAGE_ID || env.RAILWAY_VOLUME_MOUNT_PATH))
    throw new Error('Specify GUIDE_ENV for hosted storage')
  return name
}

export function assertLocalStorage(data) {
  if (existsSync(join(data, marker))) throw new Error('Hosted storage requires GUIDE_ENV')
}

function writable(path, directory = false) {
  const info = lstatSync(path)
  if (!(directory ? info.isDirectory() : info.isFile()) || !(info.mode & 0o222))
    throw new Error('Expected writable storage without symbolic links')
  accessSync(path, constants.R_OK | constants.W_OK | (directory ? constants.X_OK : 0))
  return info
}

function checkDirectory(data, env) {
  if (!data || !isAbsolute(data)) throw new Error('Hosted DATA_DIR must be an absolute path')
  const mount = env.RAILWAY_VOLUME_MOUNT_PATH
  if (mount !== undefined && (!isAbsolute(mount) || relative(mount, data)))
    throw new Error('DATA_DIR does not match the mounted Railway volume')
  writable(data, true)
  const real = realpathSync(data)
  for (const dir of ['public', 'dist', 'dist-demo']) {
    const subpath = relative(join(root, dir), real)
    if (!isAbsolute(subpath) && subpath !== '..' && !subpath.startsWith('..' + sep))
      throw new Error('Hosted storage must be outside public directories')
  }
}

function checkIdentity(actual, expected) {
  if (actual?.campus !== campus || actual.environment !== expected.environment || actual.id !== expected.id)
    throw new Error('Storage identity does not match this Pajulahti environment')
}

function verifyDatabase(db, identity) {
  checkIdentity(db.prepare('SELECT * FROM storage_identity WHERE singleton=1').get(), identity)
}

function probe(directory) {
  const path = join(directory, '.write-test-' + randomUUID())
  closeSync(openSync(path, 'wx', 0o600))
  unlinkSync(path)
}

// Keep a separate SQLite lock for the lifetime of the server. It survives an
// idle HTTP server, leaves the guide available to the key CLI, and is released
// by the OS even after a crash. A second sender must not reset active claims.
export function claimServer(data) {
  const file = join(data, '.guide-server.sqlite')
  if (existsSync(file)) writable(file)
  const lock = new DatabaseSync(file)
  try {
    lock.exec('BEGIN EXCLUSIVE')
    return lock
  } catch (error) {
    lock.close()
    throw new Error('Cannot take exclusive ownership of the Pajulahti volume', { cause: error })
  }
}

// Only the offline initialization command may create a new hosted store.
export function openHostedStorage(env, initialize = false) {
  const environment = hostedEnvironment(env)
  if (!environment) throw new Error('Set GUIDE_ENV before initializing storage')
  const data = env.DATA_DIR
  checkDirectory(data, env)
  const file = join(data, 'guide.sqlite')
  const uploads = join(data, 'uploads')
  const manifest = join(data, marker)
  if (initialize) {
    if (env.GUIDE_STORAGE_ID || readdirSync(data).length)
      throw new Error('Initialization requires an empty directory and no existing GUIDE_STORAGE_ID')
    const identity = { campus, environment, id: randomUUID() }
    mkdirSync(uploads, { mode: 0o700 })
    closeSync(openSync(file, 'wx', 0o600))
    const db = new DatabaseSync(file)
    db.exec(
      'CREATE TABLE storage_identity (singleton INTEGER PRIMARY KEY CHECK(singleton=1), campus TEXT, environment TEXT, id TEXT)',
    )
    db.prepare('INSERT INTO storage_identity VALUES (1,?,?,?)').run(campus, environment, identity.id)
    return {
      db,
      finish() {
        db.close()
        // Write the completion marker last. A partial initialization cannot go live.
        writeFileSync(manifest, JSON.stringify(identity) + '\n', { flag: 'wx', mode: 0o600 })
        return identity.id
      },
    }
  }

  if (!env.GUIDE_STORAGE_ID) throw new Error('Hosted startup requires GUIDE_STORAGE_ID')
  const identity = { campus, environment, id: env.GUIDE_STORAGE_ID }
  function checkFiles() {
    writable(data, true)
    writable(uploads, true)
    if (!lstatSync(manifest).isFile()) throw new Error('Missing storage marker')
    checkIdentity(JSON.parse(readFileSync(manifest, 'utf8')), identity)
    const info = writable(file)
    if (!info.size) throw new Error('Empty database')
    for (const suffix of ['-wal', '-shm']) if (existsSync(file + suffix)) writable(file + suffix)
    return info
  }
  const original = checkFiles()
  const url = pathToFileURL(file).href
  // The identity is written before WAL is enabled and never updated. Inspect only
  // that immutable value first, without creating WAL sidecars in an unrelated DB.
  const preflight = new DatabaseSync(url + '?immutable=1', { readOnly: true })
  try {
    verifyDatabase(preflight, identity)
  } finally {
    preflight.close()
  }
  probe(data)
  probe(uploads)
  // mode=rw prevents SQLite from recreating a file removed after preflight.
  const db = new DatabaseSync(url + '?mode=rw')
  try {
    verifyDatabase(db, identity)
    const docs = db
      .prepare(
        `SELECT id, version, json_valid(draft) AS validDraft, json_valid(live) AS validLive,
      EXISTS (SELECT 1 FROM history WHERE doc=docs.id) AS hasHistory FROM docs ORDER BY id`,
      )
      .all()
    if (docs.length !== 2 || docs[0].id !== campus || docs[1].id !== 'shared')
      throw new Error('Expected Pajulahti and shared documents only')
    if (docs.some((row) => !row.validDraft || !row.validLive || !row.hasHistory || !(row.version >= 1)))
      throw new Error('Incomplete Pajulahti content')
    if (
      !db
        .prepare(
          'SELECT 1 FROM auth WHERE id=1 AND (setup IS NOT NULL OR (hash IS NOT NULL AND salt IS NOT NULL))',
        )
        .get()
    )
      throw new Error('Missing staff access')
  } catch (error) {
    db.close()
    throw error
  }
  return {
    db,
    check() {
      const current = checkFiles()
      if (current.dev !== original.dev || current.ino !== original.ino) throw new Error('Database replaced')
      verifyDatabase(db, identity)
    },
  }
}
