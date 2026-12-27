import { postgresStore } from '../postgres/store.js'
import { provisionStaff } from '../postgres/staff.js'

let store
try {
  const { GUIDE_OPERATOR_URL: url, GUIDE_PG_ID: id, GUIDE_PG_ENV: environment } = process.env
  const [action, name, role, flag, ...extra] = process.argv.slice(2)
  if (extra.length || (flag !== undefined && flag !== '--surveys')) throw new Error('Invalid arguments')
  store = postgresStore({ url, id, environment, operator: true })
  const result = await provisionStaff(store, action, name, role, flag === '--surveys')
  console.log(JSON.stringify(result))
} catch {
  console.error(
    'Staff operation failed. Check operator access and account. Use add|reset NAME editor|publisher [--surveys] or disable NAME.',
  )
  process.exitCode = 1
} finally {
  await store?.close()
}
