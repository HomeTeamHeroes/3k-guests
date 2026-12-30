// Runs in the isolated mail service build, never in the browser or a guide.
// Brevo validates these requests but drops the messages before delivery.
import { mkdir, writeFile } from 'node:fs/promises'
import { deliver } from './api/klubi.js'

// Keep the build output separate from the server code.
await mkdir('public', { recursive: true })
await writeFile('public/robots.txt', 'User-agent: *\nDisallow: /\n')

try {
  if (
    process.env.VERCEL_ENV !== 'production' ||
    process.env.VERCEL_PROJECT_PRODUCTION_URL !== 'klubi-mail-stg-1228.vercel.app'
  )
    throw Error('Wrong service')
  for (const campus of ['pajulahti', 'kisakallio']) {
    const { ready, recipientHash } = await deliver({ action: 'status' }, campus, process.env)
    if (!ready) {
      console.log('Simulated mail only')
      break
    }
    await deliver(
      { action: 'send', recipientHash, code: '000000', lang: 'fi', intent: 'join' },
      campus,
      process.env,
      fetch,
      true,
    )
    console.log(campus, 'Brevo sandbox accepted')
  }
} catch {
  console.error('Check the staging sender, recipient and transactional key')
  process.exitCode = 1
}
