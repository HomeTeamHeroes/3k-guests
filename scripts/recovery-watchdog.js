// Operator hosts only. Share just the status directory read-only with a second
// host. The second host needs no archive credentials, signing key or receipts.
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { isAbsolute, join, resolve } from 'node:path'

const minute = 60000
function marker(dir, scope) {
  if (
    !isAbsolute(dir) ||
    !['pajulahti-production', 'kisakallio-production', 'pajulahti-staging', 'kisakallio-staging'].includes(
      scope,
    )
  )
    throw Error('Invalid monitor scope')
  return join(dir, scope + '.json')
}

export async function verifyAndReport(dir, scope, verify, clock = Date.now) {
  const path = marker(dir, scope)
  let ok = false
  try {
    await verify()
    ok = true
  } finally {
    // Replace atomically. An interrupted or failed write cannot refresh the old timestamp.
    const temporary = path + '.' + randomUUID()
    const status = JSON.stringify({ scope, ok, checked: clock() })
    await writeFile(temporary, status, { flag: 'wx', mode: 0o600 })
    await rename(temporary, path)
  }
}

export async function checkHeartbeat(dir, scope, clock = Date.now) {
  const status = JSON.parse(await readFile(marker(dir, scope), 'utf8'))
  const age = clock() - status.checked
  if (
    status.scope !== scope ||
    status.ok !== true ||
    !Number.isSafeInteger(status.checked) ||
    !(age >= 0 && age < 10 * minute)
  )
    throw Error('Failed or missing recovery heartbeat')
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const [action, scope, dir, ...extra] = process.argv.slice(2)
  try {
    if (extra.length) throw Error()
    if (action === 'check') await checkHeartbeat(dir, scope)
    else if (action === 'verify') {
      await verifyAndReport(dir, scope, () => {
        const { GUIDE_PREVIEW_CAMPUS = 'pajulahti', GUIDE_PG_ENV } = process.env
        const [campus, environment] = scope.split('-')
        if (environment !== GUIDE_PG_ENV) throw Error()
        if (environment === 'staging' && campus !== GUIDE_PREVIEW_CAMPUS) throw Error()
        const [script, ...args] =
          environment === 'production'
            ? ['production-recovery.js', '--campus', campus, 'verify']
            : ['check-offsite.js']
        execFileSync(process.execPath, [join(import.meta.dirname, script), ...args], {
          stdio: 'ignore',
          timeout: 4 * minute,
          windowsHide: true,
        })
      })
    } else throw Error()
  } catch {
    console.error('Recovery monitor failed. Check the verifier, scope, status directory and heartbeat.')
    process.exitCode = 1
  }
}
