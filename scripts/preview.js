import { execFileSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  host,
  project,
  scope,
  checkCampusPair,
  previewTarget,
  previewCandidate,
  testedRevision,
  appOnly,
} from './preview-policy.js'

const root = process.cwd()
const repository = 'HomeTeamHeroes/3k-guests'
const [action, number, ...extra] = process.argv.slice(2)
const publish = action === 'publish'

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
delete env.VERCEL_ORG_ID
const vc = (args, cwd) => command('vercel', [...args, '--scope', scope], cwd, env)
const api = (path) => JSON.parse(vc(['api', path, '--raw']))

function inspect(p = api('/v9/projects/' + project)) {
  const { domains } = api('/v9/projects/' + project + '/domains')
  const { envs } = api('/v10/projects/' + project + '/env')
  return previewTarget(p, domains, envs)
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

function revision() {
  if (
    git('branch', '--show-current') !== 'review' ||
    git('status', '--porcelain') ||
    readdirSync(root).some((file) => /^\.env(?:$|\.)/i.test(file)) ||
    Object.keys(process.env).some((key) => /^VITE_/i.test(key))
  )
    throw Error('Use a clean review checkout without local Vite overrides')
  const sha = git('rev-parse', 'HEAD')
  if (git('ls-remote', '--exit-code', 'origin', 'refs/heads/review').split(/\s/)[0] !== sha)
    throw Error('Use the current remote review revision')
  const fields =
    'state,isDraft,isCrossRepository,mergeStateStatus,mergeCommit,headRefOid,headRefName,baseRefName,statusCheckRollup'
  const pr = JSON.parse(
    command('gh', ['pr', 'view', number, '--repo', repository, '--json', fields]),
  )
  testedRevision(pr, sha, git('show', '-s', '--format=%P', sha).split(' '))
  if (pr.state === 'MERGED' && git('diff', '--name-only', pr.headRefOid, sha))
    throw Error('Merge tree differs from the tested head')
  return sha
}

async function run() {
  if (action !== undefined && (!publish || !/^[1-9]\d*$/.test(number) || extra.length))
    throw Error('Usage: npm run preview:publish -- <PR number>')
  const guide = api('/v9/projects/' + project)
  const target = inspect(guide)
  for (const service of ['guide', 'outbox', 'backup']) {
    const first =
      service === 'guide' ? guide : api('/v9/projects/pajulahti-' + service + '-stg-1228')
    const second = api('/v9/projects/kisakallio-' + service + '-stg-1228')
    const [a, b] = checkCampusPair(service, first, second)
    console.log(service, 'Vercel settings checked. Pajulahti', a, 'Kisakallio', b)
  }
  await Promise.all([protectedUrl(host), protectedUrl('kisakallio-guide-stg-1228.vercel.app')])
  console.log('Protected preview', host, target.sha)
  if (!publish) return
  const sha = revision()
  appOnly(git('diff', '--no-renames', '--name-only', target.sha, sha).split(/\r?\n/))
  const output = command(process.execPath, [process.env.npm_execpath, 'run', 'build:staging'])
  const path = output.split(/\r?\n/).at(-1)
  if (!/^tmp[\\/]guide-staging-[a-zA-Z0-9]+$/.test(path) || revision() !== sha)
    throw Error('Inspect the isolated build')
  const cwd = resolve(root, path)
  env.VERCEL_ORG_ID = target.team
  env.VERCEL_PROJECT_ID = target.id
  // This is the stable slot of the dedicated preview project. Never upload
  // the repository root or assign a domain before checking the staged build.
  const staged = JSON.parse(
    vc(
      [
        'deploy',
        '.',
        '--prod',
        '--skip-domain',
        '--non-interactive',
        '--json',
        '--project',
        target.id,
        '--meta',
        'rehearsalSha=' + sha,
      ],
      cwd,
    ),
  )
  const id = staged.deployment?.id
  if (!/^dpl_[a-zA-Z0-9]+$/.test(id)) throw Error('Inspect the staged deployment')
  const d = api('/v13/deployments/' + id)
  if (d.id !== id) throw Error('Unexpected candidate ID')
  previewCandidate(d, target, sha)
  await protectedUrl(d.url)
  if (JSON.stringify(inspect()) !== JSON.stringify(target) || revision() !== sha)
    throw Error('Preview or revision changed during staging')
  vc(['promote', d.id, '--non-interactive', '--yes'], cwd)
  const updated = inspect()
  if (updated.active !== d.id || updated.sha !== sha) throw Error('Check active preview')
  await protectedUrl(host)
  console.log('Updated protected preview', host, sha)
}

run().catch((error) => {
  console.error(error instanceof SyntaxError ? 'Unexpected provider response' : error.message)
  process.exitCode = 1
})
