import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'

// Only synthetic inputs. There is deliberately no filesystem or database URL option.
function guide(hours) {
  const item = {
    id: 'sunrise',
    title: { fi: 'Aamiainen · Koivula', en: 'Breakfast at Birch Lodge' },
    times: [hours],
    body: { fi: 'Hyvää huomenta!', en: 'Good morning!' },
  }
  const section = { id: 'meals', layout: 'today', items: [item] }
  const page = { id: 'welcome', sections: [section] }
  // Non-canonical order, whitespace and Unicode expose accidental JSON normalization.
  return JSON.stringify({ pages: [page], fixture: 'fictional-pajulahti-v1' }, null, 2)
}

export function sqliteFixture() {
  const db = new DatabaseSync(':memory:')
  try {
    db.exec(`
      CREATE TABLE docs (id TEXT PRIMARY KEY,draft TEXT,live TEXT,version INTEGER DEFAULT 1);
      CREATE TABLE history (rev INTEGER PRIMARY KEY AUTOINCREMENT,doc TEXT,created TEXT,content TEXT);
    `)
    const live = guide('07:00–09:00')
    db.prepare('INSERT INTO docs VALUES(?,?,?,?)').run('pajulahti', guide('07:30–09:30'), live, 7)
    db.prepare('INSERT INTO history VALUES(?,?,?,?)').run(4, 'pajulahti', '2026-01-15T08:30:00Z', live)
    return {
      doc: db.prepare('SELECT * FROM docs').get(),
      publication: db.prepare('SELECT * FROM history').get(),
    }
  } finally {
    db.close()
  }
}

// Render the fixed sample as standalone PostgreSQL SQL for an isolated SQL console.
// Never take input from a request, a file, or the real guest app.
export function sampleSql() {
  const { doc, publication } = sqliteFixture()
  const literal = (text) => {
    if (text.includes('$sample$')) throw new Error('Unexpected fixture delimiter')
    return '$sample$' + text + '$sample$'
  }
  return `INSERT INTO pajulahti_poc.docs (id, draft, live, version)
VALUES (${literal(doc.id)}, ${literal(doc.draft)}, ${literal(doc.live)}, ${doc.version});
INSERT INTO pajulahti_poc.history (rev, doc, created, content)
VALUES (${publication.rev}, ${literal(publication.doc)}, ${literal(publication.created)}, ${literal(publication.content)});
SELECT setval(pg_get_serial_sequence('pajulahti_poc.history', 'rev'), max(rev)) FROM pajulahti_poc.history;`
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(sampleSql())
