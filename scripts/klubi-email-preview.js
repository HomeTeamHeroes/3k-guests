import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { klubiMessage, logo } from '../klubiTemplates.js'

// A standalone proof for the protected review build. No accounts, requests or real codes.
export async function buildEmailPreview(root, exportFiles = false) {
  await mkdir(root, { recursive: true })
  const image = await readFile('assets/brand/logos/klubi-email-white.png', 'base64')
  const messages = {}
  for (const campus of ['pajulahti', 'kisakallio']) {
    for (const lang of ['fi', 'en', 'sv']) {
      for (const intent of ['join', 'login', 'recover', 'change']) {
        const key = [campus, lang, intent].join('-')
        const code = '047281'
        const { subject, html, text } = klubiMessage({ campus, lang, intent, code })
        messages[key] = { subject, text, html: html.replace(logo, 'LOGO_URL') }
        if (exportFiles) {
          const dir = join(root, campus, lang)
          await mkdir(dir, { recursive: true })
          const template = (value) => value.replace(code, '{{ params.code }}')
          await writeFile(join(dir, intent + '.html'), template(html))
          await writeFile(join(dir, intent + '.txt'), subject + '\n\n' + template(text))
        }
      }
    }
  }
  const page = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Klubi · Email preview</title>
<style>
*{box-sizing:border-box}
body{margin:0 auto;max-width:640px;background:#eef2f6;font:15px/1.45 system-ui,sans-serif;color:#142f4b}
header{margin:20px 12px 0;padding:16px 18px;border:1px solid #d5dfe8;background:white;border-radius:16px}
h1{display:flex;align-items:center;justify-content:space-between;font-size:19px;margin:0 0 14px;letter-spacing:-.4px}
small{font-size:12px;letter-spacing:0;font-weight:600;color:#506376}
.controls{display:grid;grid-template-columns:1fr 1fr;gap:8px}
label{font-weight:600;font-size:12px;color:#415568;min-width:0}
select{display:block;width:100%;margin-top:4px;padding:8px 6px;min-height:44px;background:white;border:1px solid #c1ccda;border-radius:8px;color:#142f4b;font-size:16px}
#subject{border-top:1px solid #e4e9ef;margin-top:16px;padding-top:12px;font-weight:600;overflow-wrap:anywhere}
iframe{width:100%;display:block;border:0}
pre{margin:14px 12px;border-radius:14px;padding:22px;background:white;white-space:pre-wrap;font:15px/1.5 monospace}
[hidden]{display:none}
@media(min-width:560px){.controls{grid-template-columns:1.15fr 1.35fr .9fr 1fr}}
</style></head>
<body><header><h1>Klubi email preview <small>Sample code only</small></h1>
<div class="controls">
<label>Campus<select id="campus"><option value="pajulahti">Pajulahti</option><option value="kisakallio">Kisakallio</option></select></label>
<label>Message<select id="intent"><option value="join">Sign up</option><option value="login">Sign in</option><option value="recover">Recovery</option><option value="change">Email change</option></select></label>
<label>Language<select id="language"><option value="fi">Suomi</option><option value="en">English</option><option value="sv">Svenska</option></select></label>
<label>Format<select id="format"><option>HTML</option><option>Plain text</option></select></label>
</div><div id="subject" aria-live="polite"></div></header>
<iframe title="Sample email" sandbox="allow-same-origin"></iframe><pre hidden></pre>
<script>
const samples=${JSON.stringify(messages).replaceAll('<', '\\u003c')}
const preview = document.querySelector('iframe')
const plain = document.querySelector('pre')
const field = id => document.getElementById(id).value
function resize() {
  if (!preview.hidden && preview.contentDocument?.body) preview.style.height = preview.contentDocument.body.offsetHeight + 2 + 'px'
}
function render() {
  const sample = samples[[field('campus'), field('language'), field('intent')].join('-')]
  document.getElementById('subject').textContent = sample.subject
  preview.hidden = field('format') !== 'HTML'
  plain.hidden = !preview.hidden
  plain.textContent = sample.text
  preview.srcdoc = sample.html.replace('LOGO_URL','data:image/png;base64,${image}')
}
preview.onload = resize
window.onresize = resize
document.addEventListener('change', render)
render()
</script></body></html>`
  await writeFile(join(root, 'index.html'), page)
}
