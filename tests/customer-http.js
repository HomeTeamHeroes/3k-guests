import { createServer, request } from 'node:http'
import { once } from 'node:events'
import assert from 'node:assert/strict'

// Both the HTTP client and Chromium's intercepted requests go only to loopback.
// No proxy, DNS resolution of the simulated host, or Vercel access required.
export function loopbackHttp(host, port) {
  return function send(path, { method = 'GET', headers = {}, body } = {}) {
    return new Promise((resolve, reject) => {
      const req = request(
        {
          hostname: '127.0.0.1',
          port,
          signal: AbortSignal.timeout(20000),
          path,
          method,
          headers: {
            host,
            'x-forwarded-proto': 'https',
            'x-vercel-forwarded-for': '192.0.2.1',
            ...headers,
          },
        },
        async (res) => {
          try {
            const chunks = []
            for await (const chunk of res) chunks.push(chunk)
            const data = Buffer.concat(chunks)
            resolve({
              status: res.statusCode,
              headers: res.headers,
              body: data,
              json: () => JSON.parse(data),
            })
          } catch (error) {
            reject(error)
          }
        },
      )
      req.on('error', reject)
      req.end(body)
    })
  }
}

export async function customerHttp(t, host, app) {
  const server = createServer(app).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.close()
    server.closeAllConnections()
  })
  const send = loopbackHttp(host, server.address().port)
  const origin = 'https://' + host
  async function api(path, status, data, cookie) {
    const headers = {
      origin,
      'x-guide': 'staff',
      'content-type': 'application/json',
    }
    if (cookie) headers.cookie = cookie
    const response = await send('/api/' + path, {
      method: data ? 'POST' : 'GET',
      headers,
      body: JSON.stringify(data),
    })
    assert.equal(response.status, status, path + ' returned ' + response.status)
    return response
  }
  async function phone(browser) {
    const page = await browser.newPage({
      baseURL: origin,
      viewport: { width: 375, height: 812 },
      isMobile: true,
      hasTouch: true,
      serviceWorkers: 'block',
    })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.name))
    await page.route('**/*', async (route) => {
      const req = route.request()
      const url = new URL(req.url())
      if (url.origin !== origin || req.method() !== 'GET') {
        errors.push('Unexpected request to ' + url.origin)
        return route.abort()
      }
      const result = await send(url.pathname + url.search)
      const headers = { ...result.headers }
      for (const key of ['connection', 'keep-alive', 'transfer-encoding']) delete headers[key]
      await route.fulfill({
        status: result.status,
        headers,
        body: result.body,
      })
    })
    return { page, errors }
  }
  return { send, api, phone }
}
