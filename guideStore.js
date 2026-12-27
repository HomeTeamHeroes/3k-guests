// Guide transactions never perform network or file I/O outside the selected database.
// Serialize callbacks on the single SQLite handle, including reads spanning multiple queries.
export function sqliteStore(db) {
  const sql = {
    get: (query, ...values) => db.prepare(query).get(...values),
    all: (query, ...values) => db.prepare(query).all(...values),
    run: (query, ...values) => db.prepare(query).run(...values).changes,
    lock: '',
  }
  let pending = Promise.resolve()
  function transaction(begin, work) {
    const result = pending.then(async () => {
      db.exec(begin)
      try {
        const value = await work(sql)
        db.exec('COMMIT')
        return value
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    })
    pending = result.catch(() => {})
    return result
  }
  return {
    read: (work) => transaction('BEGIN', work),
    write: (work) => transaction('BEGIN IMMEDIATE', work),
  }
}
