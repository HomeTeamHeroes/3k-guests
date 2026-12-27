// Finish the database transaction before sending any HTTP response or session cookie.
export function guestRoutes(store, fail, authorize) {
  function transaction(mode, staff = false) {
    return (handler) => async (req, res) => {
      const result = await store[mode](async (sql) => {
        // Serialize staff roster and campaign changes so a confirmation sees the latest audience.
        if (staff && sql.lock) {
          await sql.get('SELECT pg_advisory_xact_lock(301,1)')
          const denied = await authorize(req, true)(sql)
          if (denied) return denied
        }
        return handler(sql, req)
      })
      if (result?.error) return fail(res, result.status, result.error)
      if (typeof result === 'function') return result(res)
      res.json(result)
    }
  }
  return { read: transaction('read'), write: transaction('write'), update: transaction('write', true) }
}

export const rejected = (status, error) => ({ status, error })
