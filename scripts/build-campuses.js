import { execFileSync } from 'node:child_process'

// Build only. No project linking, deployments or remote credentials.
for (const campus of ['pajulahti', 'kisakallio']) {
  for (const [label, args] of [
    ['closed', ['scripts/build-staging.js', '--closed-production', campus]],
    ['candidate', ['scripts/build-staging.js', '--production-candidate', campus]],
    ['outbox and backup', ['scripts/build-production-jobs.js', campus]],
  ]) {
    const paths = execFileSync(process.execPath, args, { encoding: 'utf8' }).trim()
    console.log(campus, label, paths)
  }
}
