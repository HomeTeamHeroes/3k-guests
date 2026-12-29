import pg from 'pg'
import { postgresConfig, statements } from './store.js'
import { checkProductionCampus, productionCampus } from './productionCampus.js'

export function productionRole(id, purpose, campus = productionCampus) {
  if (
    !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id) ||
    !['app', 'worker', 'backup'].includes(purpose)
  )
    throw Error('Invalid production identity or role')
  // Preserve the installed Pajulahti roles. Distinct names also bind the
  // worker, which deliberately cannot read the guide documents.
  const prefix = checkProductionCampus(campus) === 'pajulahti' ? 'guide_prod_' : 'guide_prod_kisa_'
  return prefix + purpose + '_' + id.replaceAll('-', '')
}

// A Neon copy inherits the identity row. Also check the actual project and
// branch on every checkout so that a clone cannot impersonate the source.
const bound = `i.environment='production' AND i.schema_version=8
  AND i.neon_project=current_setting('neon.project_id',true)
  AND i.neon_branch=current_setting('neon.branch_id',true)
  AND current_user=session_user AND EXISTS (
    SELECT 1 FROM pg_catalog.pg_roles r WHERE r.rolname=current_user
      AND NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication)
      AND NOT EXISTS (SELECT FROM pg_catalog.pg_auth_members m WHERE m.member=r.oid))`

export function productionStore({ url, id, purpose, campus = productionCampus }) {
  const login = productionRole(id, purpose, campus)
  if (new URL(url).username !== login) throw Error('Wrong production login')
  const pool = new pg.Pool({ ...postgresConfig(url), max: purpose === 'app' ? 5 : 2 })
  pool.on('error', () => console.error('Idle production connection failed'))
  async function publications(known) {
    if (purpose !== 'app') throw Error('Unexpected public database identity')
    const { rows } = await pool.query(
      `SELECT d.id,h.rev,CASE WHEN h.rev IS DISTINCT FROM
         (CASE d.id WHEN 'shared' THEN $3::bigint ELSE $4::bigint END)
         THEN d.live END AS doc
       FROM guide.identity i CROSS JOIN guide.docs d
       CROSS JOIN LATERAL (
         SELECT rev FROM guide.history WHERE doc=d.id ORDER BY rev DESC LIMIT 1
       ) h
       WHERE i.id=$1 AND current_user=$2 AND i.runtime_role=current_user AND ${bound}
       ORDER BY d.id`,
      [id, login, known.shared, known[campus]],
    )
    if (rows.length !== 2 || rows[0].id !== campus || rows[1].id !== 'shared')
      throw Error('Unexpected public database identity or guide data')
    return rows
  }
  async function transaction(write, work) {
    if (write && purpose === 'backup') throw Error('Read-only backup connection')
    const client = await pool.connect()
    let discard = false
    try {
      await client.query(write ? 'BEGIN' : 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
      await client.query('SET LOCAL search_path = pg_catalog, guide, pg_temp')
      const sql = statements(client)
      const match = await sql.get(
        `SELECT 1 FROM guide.identity i WHERE i.id=? AND current_user=? AND i.runtime_role=? AND ${bound}
        ${purpose === 'worker' ? '' : "AND (SELECT count(*) FROM guide.docs WHERE id IN ('shared', ?))=2"}`,
        id,
        login,
        productionRole(id, 'app', campus),
        ...(purpose === 'worker' ? [] : [campus]),
      )
      if (!match) throw Error('Unexpected production identity, role or guide data')
      const value = await work(sql)
      await client.query('COMMIT')
      return value
    } catch (error) {
      try {
        await client.query('ROLLBACK')
      } catch {
        discard = true
      }
      throw error
    } finally {
      client.release(discard)
    }
  }
  return {
    campus,
    publications,
    read: (work) => transaction(false, work),
    write: (work) => transaction(true, work),
    close: () => pool.end(),
  }
}
