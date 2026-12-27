import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { parseArgs } from 'node:util'
import { createContentKey, listContentKeys, revokeContentKey } from '../contentKeys.js'
import { assertLocalStorage, hostedEnvironment, openHostedStorage } from '../storage.js'

const usage = `npm run content-key -- create <name> [--draft | --draft-write] [--days 30]
npm run content-key -- list
npm run content-key -- revoke <id>`

function run() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { draft: { type: 'boolean' }, 'draft-write': { type: 'boolean' }, days: { type: 'string' } },
  })
  const [action, value] = positionals
  if (action !== 'create' && Object.keys(values).length) throw new Error(usage)
  const data = process.env.DATA_DIR || resolve(import.meta.dirname, '../data')
  const path = resolve(data, 'guide.sqlite')
  const hosted = hostedEnvironment(process.env)
  if (!hosted) {
    assertLocalStorage(data)
    if (!existsSync(path)) throw new Error('Start the Node app first and use its DATA_DIR.')
  }
  const db = hosted ? openHostedStorage(process.env).db : new DatabaseSync(path, { timeout: 5000 })
  try {
    if (action === 'list' && positionals.length === 1) return listContentKeys(db)
    if (positionals.length !== 2) throw new Error(usage)
    if (action === 'create')
      return createContentKey(db, value, {
        draft: values.draft,
        draftWrite: values['draft-write'],
        days: Number(values.days ?? 30),
      })
    if (action === 'revoke' && /^[1-9][0-9]*$/.test(value) && Number.isSafeInteger(Number(value)))
      return revokeContentKey(db, Number(value))
    throw new Error(usage)
  } finally {
    db.close()
  }
}

try {
  console.log(JSON.stringify(run(), null, 2))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
