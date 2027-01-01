import { execFileSync } from 'node:child_process'
import { appendFileSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  guides,
  scope,
  checkCampusPair,
  previewTarget,
  previewCandidate,
  promotePair,
  testedRevision,
  appOnly,
} from './preview-policy.js'
import { applicationChange, automaticRevision, awaitChecks, repository, reviewRun } from './preview-run.js'

const root = process.cwd()
const [action, number, ...extra] = process.argv.slice(2)
const automatic = action === 'plan' || action === 'publish-run'
const publish = action === 'publish' || action === 'publish-run'

function command(name, args, cwd = root, env = process.env) {
  const options = {
    cwd,
    env,
    encoding: 'utf8',
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  }
  try {
    // The global Vercel CLI on Windows is a PowerShell shim. Pass arguments
    // as data so no filenames or provider responses become shell commands.
    if (name === 'vercel' && process.platform === 'win32') {
      options.env = { ...env, PREVIEW_ARGS: JSON.stringify(args) }
      return execFileSync(
        'pwsh',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          '$a = ConvertFrom-Json $env:PREVIEW_ARGS; & vercel @a; exit $LASTEXITCODE',
        ],
        options,
      ).trim()
    }
    return execFileSync(name, args, options).trim()
  } catch {
    // Never echo CLI errors that include environment responses or tokens.
    throw Error('Preview command failed at ' + name + ' ' + args[0])
  }
}
const git = (...args) => command('git', args)
const env = { ...process.env }
delete env.VERCEL_PROJECT_ID
if (!automatic) delete env.VERCEL_ORG_ID
const inspection = env.PREVIEW_INSPECTION_TOKEN
delete env.PREVIEW_INSPECTION_TOKEN
function api(path, inspectOnly = false) {
  const credentials = automatic && inspectOnly ? { ...env, VERCEL_TOKEN: inspection } : env
  return JSON.parse(command('vercel', ['api', path, '--raw', '--scope', scope], root, credentials))
}

function inspect(project, p = api('/v9/projects/' + project)) {
  const { domains } = api('/v9/projects/' + project + '/domains')
  // The automatic publisher has project metadata access only. Missing or
  // incomplete scopes must fail closed without requesting environment values.
  const envs = automatic ? p.env : api('/v10/projects/' + project + '/env').envs
  if (!Array.isArray(envs)) throw Error('Expected staging environment metadata')
  return previewTarget(p, domains, envs, project)
}

function checkPairs() {
  const pair = guides.map((name) => api('/v9/projects/' + name))
  for (const service of ['guide', 'outbox', 'backup', 'verify']) {
    const projects = service === 'guide' ? pair : ['pajulahti', 'kisakallio'].map(
      (campus) => api('/v9/projects/' + campus + '-' + service + '-stg-1228', true),
    )
    const [a, b] = checkCampusPair(service, ...projects)
    if (a !== b) throw Error('Check matched releases for ' + service)
    console.log(service, 'Vercel settings checked for both campuses', a)
  }
  return pair
}

async function protectedUrl(address) {
  const r = await fetch('https://' + address + '/', {
    redirect: 'manual',
    signal: AbortSignal.timeout(15000),
  })
  await r.body?.cancel()
  if (r.status !== 302 || !r.headers.get('location')?.startsWith('https://vercel.com/sso-api'))
    throw Error('Expected the Vercel sign-in challenge')
}

const fields = 'state,isDraft,isCrossRepository,mergeStateStatus,mergeCommit,headRefOid,headRefName,baseRefOid,baseRefName,statusCheckRollup,autoMergeRequest'
const pull = (id) => JSON.parse(command('gh', ['pr', 'view', id, '--repo', repository, '--json', fields]))
const remote = (branch) => git('ls-remote', '--exit-code', 'origin', 'refs/heads/' + branch).split(/\s/)[0]
const changes = (from, to) => git('diff', '--no-renames', '--name-only', '-z', from, to).split('\0').filter(Boolean)

function workflowSource() {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'))
  const sha = reviewRun(event)
  const base = git('rev-parse', 'HEAD')
  if (
    process.env.GITHUB_REF !== 'refs/heads/main' ||
    process.env.GITHUB_EVENT_NAME !== 'workflow_run' ||
    process.env.GITHUB_SHA !== base ||
    remote('main') !== base || remote('review') !== sha
  ) throw Error('Review or main moved. Wait for the current review run.')
  git('merge-base', '--is-ancestor', base, sha)
  return { sha, run: event.workflow_run, base }
}

function revision() {
  if (automatic) {
    const { sha, run, base } = workflowSource()
    automaticRevision(pull('review'), run, base)
    return sha
  }
  if (
    git('branch', '--show-current') !== 'review' ||
    git('status', '--porcelain') ||
    readdirSync(root).some((file) => /^\.env(?:$|\.)/i.test(file)) ||
    Object.keys(process.env).some((key) => /^VITE_/i.test(key))
  )
    throw Error('Use a clean review checkout without local Vite overrides')
  const sha = git('rev-parse', 'HEAD')
  if (remote('review') !== sha)
    throw Error('Use the current remote review revision')
  const pr = pull(number)
  testedRevision(pr, sha, git('show', '-s', '--format=%P', sha).split(' '))
  if (pr.state === 'MERGED' && git('diff', '--name-only', pr.headRefOid, sha))
    throw Error('Merge tree differs from the tested head')
  return sha
}

async function run() {
  if (automatic) {
    if (number || extra.length) throw Error('Unexpected workflow arguments')
    const { sha, run, base } = workflowSource()
    const update = applicationChange(changes('HEAD', sha))
    if (action === 'plan') {
      if (update) await awaitChecks(() => pull('review'), run, base)
      appendFileSync(process.env.GITHUB_OUTPUT, 'publish=' + update + '\n')
      console.log(update ? 'Checked guide source ' + sha : 'Documentation or test changes only')
      return
    }
    if (!update || !inspection || !env.VERCEL_TOKEN || !env.VERCEL_ORG_ID || inspection === env.VERCEL_TOKEN)
      throw Error('Expected separate staging inspection and guide publication permissions')
  } else if (action !== undefined && (!publish || !/^[1-9]\d*$/.test(number) || extra.length))
    throw Error('Usage: npm run preview:publish -- <PR number>')
  const pair = checkPairs()
  const targets = guides.map((name, i) => inspect(name, pair[i]))
  if (targets[0].id === targets[1].id) throw Error('Expected separate staff projects')
  await Promise.all(targets.map((t) => protectedUrl(t.host)))
  if (!publish) return
  const sha = revision()
  for (const t of targets) appOnly(changes(t.sha, sha))
  if (targets.every((t) => t.sha === sha)) return
  const path = automatic
    ? process.env.PREVIEW_PACKAGE
    : command(process.execPath, [process.env.npm_execpath, 'run', 'build:staging']).split(/\r?\n/).at(-1)
  if (!/^tmp[\\/]guide-staging-[a-zA-Z0-9]+$/.test(path) || revision() !== sha)
    throw Error('Inspect the isolated build')
  const cwd = resolve(root, path)
  // Use the same allowlisted build with each project's own restricted settings.
  function deploy(target, args) {
    return command('vercel', [...args, '--scope', scope], cwd, {
      ...env, VERCEL_ORG_ID: target.team, VERCEL_PROJECT_ID: target.id,
    })
  }
  const candidates = []
  for (const target of targets) {
    const staged = JSON.parse(deploy(target, [
      'deploy', '.', '--prod', '--skip-domain', '--non-interactive', '--json',
      '--project', target.id, '--meta', 'rehearsalSha=' + sha,
    ]))
    const id = staged.deployment?.id
    if (!/^dpl_[a-zA-Z0-9]+$/.test(id)) throw Error('Inspect the staged deployment')
    const d = api('/v13/deployments/' + id)
    if (d.id !== id) throw Error('Unexpected candidate ID')
    previewCandidate(d, target, sha)
    await protectedUrl(d.url)
    candidates.push({ target, id })
  }
  const unchanged = (t) => JSON.stringify(inspect(t.name)) === JSON.stringify(t)
  if (!targets.every(unchanged) || revision() !== sha)
    throw Error('Preview or revision changed during staging')
  const promote = (t, id) => deploy(t, ['promote', id, '--non-interactive', '--yes'])
  await promotePair(candidates, sha, {
    inspect, promote, protectedUrl,
    current: () => revision() === sha,
    check: checkPairs,
  })
  console.log('Updated both protected staff addresses', sha)
}

run().catch((error) => {
  console.error(error instanceof SyntaxError ? 'Unexpected provider response' : error.message)
  process.exitCode = 1
})
