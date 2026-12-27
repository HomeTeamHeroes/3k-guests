import { attachDatabasePool } from '@vercel/functions'
import { Pool } from 'pg'
import { createHandler } from '../lib/handler.js'

let pool

export function previewPool() {
  const connectionString = process.env.PAJULAHTI_POC_DATABASE_URL
  if (process.env.VERCEL_ENV !== 'preview' || !connectionString)
    throw new Error('Only configured previews can connect')
  if (!pool) {
    pool = new Pool({
      connectionString,
      max: 3,
      connectionTimeoutMillis: 10000,
      idleTimeoutMillis: 5000,
    })
    pool.on('error', () => console.error('Preview database connection interrupted'))
    attachDatabasePool(pool)
  }
  return pool
}

export default createHandler(previewPool)
