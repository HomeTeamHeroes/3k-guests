import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { build } from 'vite'

process.env.DEMO_BASE_PATH = '/'
await import('./build-demo.js')

// Only preview builds also include the interactive, browser-local sandbox.
// Reuse the same static guide and allowlisted photos. No server, uploads or credentials.
if (process.env.VERCEL_ENV !== 'production') {
  const { buildEmailPreview } = await import('./klubi-email-preview.js')
  await buildEmailPreview('dist-demo/klubi-emails')
  const root = 'dist-demo/demo'
  const outDir = join(root, 'app')
  await build({
    mode: 'phone',
    base: '/demo/app/',
    resolve: { alias: { 'csv-parse/sync': 'csv-parse/browser/esm/sync' } },
    build: {
      outDir,
      copyPublicDir: false,
      rollupOptions: {
        input: { app: 'index.html', launcher: 'scripts/survey-demo/demo.js' },
        output: {
          entryFileNames: (chunk) => (chunk.name === 'launcher' ? 'launcher.js' : 'assets/[name]-[hash].js'),
        },
      },
    },
  })
  const html = await readFile('scripts/survey-demo/index.html', 'utf8')
  await writeFile(join(root, 'index.html'), html.replace('/demo/demo.js', '/demo/app/launcher.js'))
  await copyFile('scripts/survey-demo/demo.css', join(root, 'demo.css'))
  await copyFile('public/mark.svg', join(outDir, 'mark.svg'))
  const guide = JSON.parse(await readFile('dist-demo/guide.json', 'utf8'))
  const routes = ['survey', 'admin/surveys', 'admin/surveys/results', 'admin/translations', 'admin/readiness']
  for (const id of ['pajulahti', 'kisakallio']) {
    for (const page of guide[id].pages) routes.push(page.id === 'home' ? id : join(id, page.id))
  }
  for (const route of routes) {
    await mkdir(join(outDir, route), { recursive: true })
    await copyFile(join(outDir, 'index.html'), join(outDir, route, 'index.html'))
  }
}
