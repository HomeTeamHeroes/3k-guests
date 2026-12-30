import pg from 'pg'
import { postgresConfig, statements, postgresStore, previewCampus } from './store.js'
import { staffFactor } from './mfa.js'

// The two guide databases keep their own operational transactions. A member
// change writes only to Klubi. A campus edit holds its Klubi authorization
// lock until the local commit has finished. Never retry a failed commit.
export function previewStore(config, env = process.env) {
  const campus = previewCampus(config.campus)
  const url = env.GUIDE_KLUBI_URL
  const key = env.GUIDE_KLUBI_MFA_KEY
  if (url === undefined && key === undefined) return postgresStore(config)
  if (!url || !key || config.operator || !['staging', 'test'].includes(config.environment))
    throw Error('Incomplete shared account configuration')
  const factor = staffFactor({ GUIDE_PG_ID: 'klubi-' + config.environment, GUIDE_STAFF_MFA_KEY: key })
  const pool = new pg.Pool({ ...postgresConfig(url), max: 4 })
  pool.on('error', () => console.error('Shared account connection failed'))
  function transaction(write, work) {
    // Defer this connection until a handler needs an identity or membership.
    let client, query
    async function open() {
      client = await pool.connect()
      await client.query(write ? 'BEGIN' : 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
      await client.query('SET LOCAL search_path = pg_catalog, klubi, pg_temp')
      const sql = statements(client)
      const ok = await sql.get(
        'SELECT 1 FROM binding WHERE runtime_role=current_user AND campus=? AND source_id=? AND environment=? AND enabled',
        campus,
        config.id,
        config.environment,
      )
      if (!ok) throw Error('Shared account binding unavailable')
      return { ...sql, sharedCampus: campus }
    }
    return (async () => {
      let discard = false
      try {
        const result = await work(() => (query ??= open()))
        if (client) await client.query('COMMIT')
        return result
      } catch (error) {
        if (client)
          try {
            await client.query('ROLLBACK')
          } catch {
            discard = true
          }
        throw error
      } finally {
        client?.release(discard)
      }
    })()
  }
  const accounts = {
    campus,
    factor,
    transaction,
    read: (work) => transaction(false, async (open) => work(await open())),
    write: (work) => transaction(true, async (open) => work(await open())),
    close: () => pool.end(),
  }
  return postgresStore({ ...config, campus, accounts })
}
