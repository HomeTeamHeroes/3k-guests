import { staffFactor } from '../postgres/mfa.js'
import { open } from 'node:fs/promises'
import { isAbsolute, relative } from 'node:path'
import QRCode from 'qrcode'
import { postgresStore } from '../postgres/store.js'
import { provisionStaff } from '../postgres/staff.js'

let store, output
try {
  const { GUIDE_OPERATOR_URL: url, GUIDE_PG_ID: id, GUIDE_PG_ENV: environment } = process.env
  const [action, name, role, flag, ...extra] = process.argv.slice(2)
  if (extra.length || (flag !== undefined && flag !== '--surveys')) throw new Error('Invalid arguments')
  store = postgresStore({ url, id, environment, operator: true })
  const factor = action === 'disable' ? null : staffFactor(process.env)
  const file = process.env.GUIDE_MFA_ENROLLMENT_FILE
  if (factor && (!file || !isAbsolute(file) || !/^(?:\.\.[\\/]|[a-z]:)/i.test(relative(process.cwd(), file))))
    throw Error('Provide a private enrollment path outside the checkout')
  if (factor) output = await open(file, 'wx', 0o600)
  const { uri, ...result } = await provisionStaff(store, action, name, role, flag === '--surveys', factor)
  if (uri) await output.writeFile(await QRCode.toBuffer(uri))
  console.log(JSON.stringify(result))
} catch {
  console.error(
    'Staff operation failed. Check operator access and account. Use add|reset NAME editor|publisher [--surveys] or disable NAME.',
  )
  process.exitCode = 1
} finally {
  await output?.close()
  await store?.close()
}
