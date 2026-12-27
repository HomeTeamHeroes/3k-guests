const campus = 'pajulahti'
const permissions = ['content:read', 'draft:read', 'draft:write']

export class ContentError extends Error {
  constructor(error, message, details = {}) {
    super(message)
    this.result = { error, message, ...details }
  }
}

export function contentOrigin(value = 'http://127.0.0.1:4173') {
  const url = URL.parse(value)
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url?.hostname)
  if (
    !url ||
    url.href !== url.origin + '/' ||
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback))
  )
    throw new ContentError(
      'configuration',
      'Set GUIDE_CONTENT_ORIGIN to an HTTPS origin or a loopback HTTP origin without credentials, path, query or fragment.',
    )
  return url.origin
}

const errors = {
  401: [
    'unauthorized',
    'The Content API key is invalid, expired or revoked. Ask the operator to replace it.',
  ],
  403: ['forbidden', 'This connection does not have permission for this operation.'],
  404: ['missingTarget', 'Check the page, section and item IDs against the current guide.'],
  409: [
    'conflict',
    'Read the latest draft, review overlapping edits and rebuild the batch. Never retry by changing only the version.',
  ],
  413: ['tooLarge', 'The batch or the resulting draft exceeds the Content API size limit.'],
  422: ['validation', 'Check the selected fields, dates, translations and schedule days.'],
}

function requestError(status, data) {
  const [code, message] = errors[status] || [
    'apiError',
    'The Content API request failed. Check the server and read the draft again before retrying a save.',
  ]
  const details = { status }
  if (Number.isSafeInteger(data?.index)) details.index = data.index
  if (status === 409 && Number.isSafeInteger(data?.version)) details.version = data.version
  if (status === 422 && data?.error === 'legacyConflict')
    return new ContentError(
      'legacyConflict',
      'This edit depends on legacy defaults and cannot be saved in isolation. Ask staff to review the affected content in the editor.',
      details,
    )
  const known = ['duplicateChange', 'invalidField', 'invalidDay', 'draftTooLarge']
  return new ContentError(known.includes(data?.error) ? data.error : code, message, details)
}

function invalidResponse() {
  throw new ContentError(
    'invalidResponse',
    'Unexpected Content API response. Check the server and reread the draft before retrying a save.',
  )
}

// Only these fixed Content API operations can carry the connection's bearer key.
export function createContentClient(origin, token) {
  const base = contentOrigin(origin) + '/api/content/v1'
  if (typeof token !== 'string' || !/^3k_content_[a-f0-9]{64}$/.test(token))
    throw new ContentError('configuration', 'Set GUIDE_CONTENT_TOKEN to a Pajulahti Content API key.')

  async function request(path, signal, method = 'GET', body) {
    const timeout = AbortSignal.timeout(10000)
    const headers = { Authorization: 'Bearer ' + token, Accept: 'application/json' }
    if (body) headers['Content-Type'] = 'application/json'
    let response, raw
    try {
      response = await fetch(base + path, {
        method,
        headers,
        body: body && JSON.stringify(body),
        credentials: 'omit',
        redirect: 'error',
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      })
      raw = await response.text()
    } catch {
      throw new ContentError(
        'unavailable',
        method === 'PATCH'
          ? 'Save outcome unknown. Read the draft and check the changes before retrying.'
          : 'Cannot reach the Content API. Check the configured origin and server.',
      )
    }
    // Never pass proxy error pages, credentials or arbitrary error messages to an assistant.
    let data
    if (response.headers.get('content-type')?.startsWith('application/json') && !raw.includes(token)) {
      try {
        data = JSON.parse(raw)
      } catch {
        invalidResponse()
      }
    }
    if (!response.ok) throw requestError(response.status, data)
    if (!data) invalidResponse()
    return data
  }

  async function scopes(signal) {
    const data = await request('/scopes', signal)
    const grant = Array.isArray(data.scopes) && data.scopes.find((s) => s?.id === campus)
    if (!Array.isArray(grant?.permissions) || !grant.permissions.includes('content:read'))
      throw requestError(403)
    return { scopes: [{ id: campus, permissions: permissions.filter((p) => grant.permissions.includes(p)) }] }
  }

  async function read(source, signal) {
    const data = await request(source === 'draft' ? '/pajulahti/draft' : '/pajulahti/live', signal)
    if (data.scope !== campus || !Array.isArray(data[source]?.pages)) invalidResponse()
    if (source === 'live') return { scope: campus, live: data.live }
    if (!Number.isSafeInteger(data.version) || data.version < 1) invalidResponse()
    return { scope: campus, version: data.version, draft: data.draft }
  }

  async function edit(batch, save, signal) {
    // PATCH runs the same validation as the dry run and checks the version atomically.
    const data = save
      ? await request('/pajulahti/draft', signal, 'PATCH', batch)
      : await request('/pajulahti/validate', signal, 'POST', batch)
    if (
      data.scope !== campus ||
      !Array.isArray(data.changes) ||
      typeof data.saved !== 'boolean' ||
      (!save && data.saved) ||
      data.version !== batch.version + Number(data.saved)
    )
      invalidResponse()
    return { scope: campus, version: data.version, saved: data.saved, changes: data.changes }
  }

  return { scopes, read, edit }
}
