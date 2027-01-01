import { copyFile, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { build } from 'vite'

process.env.DEMO_BASE_PATH = '/'
const { writeRoutes } = await import('./build-demo.js')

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
  await writeRoutes(outDir, [
    'survey', 'admin/surveys', 'admin/surveys/results', 'admin/translations', 'admin/readiness',
  ])
}
