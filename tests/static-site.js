import { once } from 'node:events'
import { existsSync } from 'node:fs'
import express from 'express'

export const executablePath =
  process.env.CHROME_PATH ||
  [
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].find(existsSync)

export async function demoSite(t, base = '/', root = 'dist-demo') {
  const app = express()
  app.use(base, express.static(root))
  const server = app.listen(0, '127.0.0.1')
  t.after(() => {
    server.close()
    server.closeAllConnections()
  })
  await once(server, 'listening')
  return 'http://127.0.0.1:' + server.address().port + base
}
