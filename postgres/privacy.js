import { createHash } from 'node:crypto'
import { z } from 'zod'

// Operator only. Never infer a retention period. A reviewed plan expires on any
// change to the selected rows, including a new invitation or a survey response.
export async function deletion(store, scope, value, confirmation) {
  const selection = {
    stay: ['stays', 'id=?'],
    member: ['klubi_members', 'id=?'],
    survey: ['invitations', 'id=?'],
    'stays-before': ['stays', '"checkOut"<?'],
    'surveys-before': [
      'invitations',
      `expires IS NOT NULL AND expires < EXTRACT(EPOCH FROM (?::date::timestamp AT TIME ZONE 'Europe/Helsinki'))*1000`,
    ],
  }
  if (!Object.hasOwn(selection, scope)) throw Error('Unknown deletion scope')
  if (scope.endsWith('-before')) z.iso.date().parse(value)
  else
    z.string()
      .regex(/^[1-9][0-9]{0,15}$/)
      .parse(value)
  const [table, where] = selection[scope]
  return (confirmation ? store.write : store.read)(async (sql) => {
    if (confirmation) await sql.get('SELECT pg_advisory_xact_lock(301,1)')
    const lock = confirmation ? ' FOR UPDATE' : ''
    const { id } = await sql.get('SELECT id FROM guide.identity')
    const rows = await sql.all(
      'SELECT id,xmin::text AS revision FROM guide.' + table + ' WHERE ' + where + ' ORDER BY id' + lock,
      value,
    )
    const ids = rows.map((r) => r.id)
    const invitations =
      table === 'klubi_members'
        ? []
        : await sql.all(
            'SELECT id,status,xmin::text AS revision FROM guide.invitations WHERE ' +
              (table === 'stays' ? 'stay' : 'id') +
              '=ANY(?::bigint[]) ORDER BY id' +
              lock,
            ids,
          )
    if (invitations.some((row) => row.status === 'sending')) throw Error('Reconcile active deliveries first')
    const fingerprint = createHash('sha256')
      .update(JSON.stringify([id, scope, value, rows, invitations]))
      .digest('hex')
    const counts = {
      stays: table === 'stays' ? ids.length : 0,
      members: table === 'klubi_members' ? ids.length : 0,
      invitations: invitations.length,
    }
    if (!confirmation) return { ...counts, fingerprint }
    if (fingerprint !== confirmation || !ids.length) throw Error('Review changed records')
    if (invitations.length)
      await sql.run(
        'DELETE FROM guide.invitations WHERE id=ANY(?::bigint[])',
        invitations.map((row) => row.id),
      )
    if (table !== 'invitations')
      await sql.run('DELETE FROM guide.' + table + ' WHERE id=ANY(?::bigint[])', ids)
    return { ...counts, deleted: true }
  })
}
