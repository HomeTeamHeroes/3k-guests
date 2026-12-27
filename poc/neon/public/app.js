const el = (id) => document.getElementById(id)
const button = el('run')
let loaded = false

async function run(rehearse) {
  button.disabled = true
  el('report').hidden = true
  el('error').hidden = true
  button.textContent = rehearse ? 'Running…' : 'Loading…'
  try {
    const response = await fetch('/api/proof', {
      method: rehearse ? 'POST' : 'GET',
      headers: rehearse ? { 'X-Pajulahti-Proof': 'rehearse' } : {},
      cache: 'no-store',
    })
    if (!response.ok) throw new Error()
    const { guide, result } = await response.json()
    el('entry').textContent = guide.title
    el('live').textContent = guide.published
    el('draft').textContent = guide.draft
    el('revision').textContent = 'Publication ' + guide.revision
    el('version').textContent = 'Version ' + guide.version
    el('status').textContent = 'Neon connected'
    el('status').className = 'online'
    loaded = true
    if (rehearse) {
      if (!result.staleRejected || !result.publishedUnchanged || !result.rolledBack) throw new Error()
      const checks = [
        `Draft changed to ${result.attempted} at version ${result.editedVersion}.`,
        `A second edit using version ${guide.version} was rejected.`,
        `The guest view stayed at ${guide.published}.`,
        `Undo restored all ${result.restoredBytes} bytes at version ${result.restoredVersion}.`,
        `Rollback returned the database to version ${guide.version}.`,
      ]
      el('checks').replaceChildren(...checks.map((message) => {
        const item = document.createElement('li')
        item.textContent = message
        return item
      }))
      el('report').hidden = false
      el('note').textContent = 'The original draft is intact.'
    }
  } catch {
    el('status').textContent = 'Check unavailable'
    el('status').className = ''
    el('error').hidden = false
    el('error').textContent = 'Could not verify the guide. Check your preview access and try again.'
    el('note').textContent = ''
    el('entry').textContent = 'Guide unavailable'
    for (const id of ['live', 'draft', 'version', 'revision']) el(id).textContent = '—'
    loaded = false
  } finally {
    button.disabled = false
    button.textContent = loaded ? (rehearse ? 'Run again' : 'Run rehearsal') : 'Retry connection'
  }
}

button.addEventListener('click', () => run(loaded))
run(false)
