import test from 'node:test'
import assert from 'node:assert/strict'
import { klubiMessage, logo } from '../klubiTemplates.js'

test('Klubi codes stay selectable and private across campuses and translations', () => {
  const code = '019731'
  const email = 'reader@example.org'
  for (const campus of ['pajulahti', 'kisakallio']) {
    const name = campus === 'pajulahti' ? 'Pajulahti' : 'Kisakallio'
    for (const lang of ['fi', 'en', 'sv']) {
      const subjects = new Set()
      for (const intent of ['join', 'login', 'recover', 'change']) {
        const { to, subject, text, html } = klubiMessage({ campus, lang, intent, email, code })
        assert.equal(to, email)
        assert.ok(subject.startsWith(name) && !subject.includes(code))
        subjects.add(subject)
        assert.ok(html.includes('<html lang="' + lang + '">'))
        assert.ok(html.includes('src="' + logo + '"') && html.includes('>' + code + '<'))
        assert.equal(html.split(code).length, 2)
        assert.ok(!html.includes(email) && !text.includes(email))
        assert.doesNotMatch(html, /<script|<form|<a\s|data:image/i)
        assert.ok(text.includes('\n\n' + code + '\n\n'))
        for (const part of [text, html]) assert.match(part, /10 minu/)
      }
      assert.equal(subjects.size, 4)
    }
  }
  for (const code of ['<img/>', '12345', '0123456', 123456])
    assert.throws(() => klubiMessage({ code, email, campus: 'pajulahti', lang: 'fi' }))
})
