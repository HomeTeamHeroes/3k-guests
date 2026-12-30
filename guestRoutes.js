import { permits } from './postgres/staff.js'

// Staff requests declare their grant at the route. Recheck the session after any wait
// for the roster lock and hold the account until the operation commits.
export function guestRoutes(store, fail, authorize) {
  function transaction(mode, permission, handler, serialize = false) {
    return async (req, res) => {
      if (permission && authorize && !permits(req.staff, permission)) return fail(res, 403, 'forbidden')
      const result = await store[mode](async (sql) => {
        if (permission && authorize) {
          if (serialize) await sql.get('SELECT pg_advisory_xact_lock(301,1)')
          const denied = await authorize(req, permission)(sql)
          if (denied) return denied
        }
        return handler(sql, req)
      })
      if (result?.error) return fail(res, result.status, result.error)
      if (typeof result === 'function') return result(res)
      res.json(result)
    }
  }
  const member = (handler) => async (sql, req) => handler(sql.accounts ? await sql.accounts() : sql, req)
  const shared = {
    read: (handler) => transaction('read', null, member(handler)),
    write: (handler) => transaction('write', null, member(handler)),
    inspect: (permission, handler) => transaction(authorize ? 'write' : 'read', permission, member(handler)),
    update: (permission, handler) => transaction('write', permission, member(handler), true),
  }
  return {
    shared,
    read: (handler) => transaction('read', null, handler),
    write: (handler) => transaction('write', null, handler),
    inspect: (permission, handler) => transaction(authorize ? 'write' : 'read', permission, handler),
    update: (permission, handler) => transaction('write', permission, handler, true),
  }
}

export const rejected = (status, error) => ({ status, error })
