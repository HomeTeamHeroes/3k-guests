import pg from 'pg'

export function postgresConfig(connectionString) {
  if (!URL.canParse(connectionString)) throw new Error('Invalid PostgreSQL connection')
  const url = new URL(connectionString)
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.username || url.pathname.length < 2)
    throw new Error('Expected a PostgreSQL connection for a named database')
  const local = ['127.0.0.1', '[::1]'].includes(url.hostname)
  // Never allow connection parameters to override TLS or redirect a local test.
  for (const [key, value] of url.searchParams) {
    if (key !== 'sslmode' || !['require', 'verify-full'].includes(value))
      throw new Error('Unexpected PostgreSQL connection option')
  }
  url.search = ''
  return {
    connectionString: url.href,
    ssl: local ? false : { rejectUnauthorized: true },
    connectionTimeoutMillis: 10000,
    types: {
      getTypeParser(oid, format) {
        if (oid === pg.types.builtins.JSON) return (value) => value
        if (oid === pg.types.builtins.INT8)
          return (value) => {
            const number = Number(value)
            if (!Number.isSafeInteger(number)) throw new Error('Unsafe database integer')
            return number
          }
        return pg.types.getTypeParser(oid, format)
      },
    },
  }
}

// Only static application SQL uses ? placeholders. Values are never interpolated.
export function statements(client) {
  function query(text, values) {
    let n = 0
    return client.query(
      text.replaceAll('?', () => '$' + ++n),
      values,
    )
  }
  return {
    get: async (text, ...values) => (await query(text, values)).rows[0],
    all: async (text, ...values) => (await query(text, values)).rows,
    run: async (text, ...values) => (await query(text, values)).rowCount,
    lock: ' FOR UPDATE',
  }
}

// A preview gets one campus at provisioning time. A request cannot choose its database scope.
export function previewCampus(value = process.env.GUIDE_PREVIEW_CAMPUS ?? 'pajulahti') {
  if (!['pajulahti', 'kisakallio'].includes(value)) throw Error('Invalid preview campus')
  return value
}

export function postgresStore({
  url, id, environment, operator = false, campus: selected, accounts, backupReader = false, dailyWorker = false,
}) {
  const campus = previewCampus(selected)
  if (!id || !['test', 'staging'].includes(environment)) throw new Error('Missing private database identity')
  const config = postgresConfig(url)
  // Both daily jobs may need to wake a suspended compute. Keep interactive requests at 10 seconds.
  if (environment === 'staging' && ((backupReader && operator) || (dailyWorker && !operator)))
    config.connectionTimeoutMillis = 30000
  const pool = new pg.Pool({ ...config, max: 5 })
  pool.on('error', () => console.error('Idle PostgreSQL connection failed'))
  // A publication updates live and appends history in one transaction. Read the
  // revision and optional body in the same statement, even through a pooled connection.
  async function publications(known) {
    const { rows } = await pool.query(
      `SELECT d.id,h.rev,CASE WHEN h.rev IS DISTINCT FROM
         (CASE d.id WHEN 'shared' THEN $3::bigint ELSE $4::bigint END)
         THEN d.live END AS doc
       FROM guide.identity i CROSS JOIN guide.docs d
       CROSS JOIN LATERAL (
         SELECT rev FROM guide.history WHERE doc=d.id ORDER BY rev DESC LIMIT 1
       ) h
       WHERE i.id=$1 AND i.environment=$2 AND i.schema_version=8 AND i.runtime_role=current_user
       ORDER BY d.id`,
      [id, environment, known.shared, known[campus]],
    )
    if (operator || rows.length !== 2 || rows[0].id !== campus || rows[1].id !== 'shared')
      throw new Error('Unexpected public database identity or guide data')
    return rows
  }
  function transaction(write, work) {
    return accounts ? accounts.transaction(write, (open) => local(write, work, open)) : local(write, work)
  }
  async function local(write, work, open) {
    const client = await pool.connect()
    let discard = false
    try {
      await client.query(write ? 'BEGIN' : 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
      await client.query('SET LOCAL search_path = pg_catalog, guide, pg_temp')
      const sql = statements(client)
      const match = await sql.get(
        `SELECT 1 FROM guide.identity WHERE id=? AND environment=? AND schema_version=8
        AND (runtime_role=current_user)=? AND (SELECT count(*)=2 AND bool_and(id IN ('shared',?)) FROM guide.docs)`,
        id,
        environment,
        !operator,
        campus,
      )
      if (!match) throw new Error('Unexpected PostgreSQL identity, schema, role or guide data')
      if (open) sql.accounts = open
      const result = await work(sql)
      await client.query('COMMIT')
      return result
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
    accounts,
    read: (work) => transaction(false, work),
    write: (work) => transaction(true, work),
    close: () => Promise.all([pool.end(), accounts?.close()]),
  }
}
