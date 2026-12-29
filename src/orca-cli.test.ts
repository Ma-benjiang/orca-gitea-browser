import { assert, test } from 'orca/testing'
import { launchArgs, openPanel, parseCliJson, resetPluginKeyCache, resolveOrcaCommand } from './orca-cli'
import type { Place } from './protocol'

const local: Place = {
  host: 'local',
  hostName: '本机',
  type: 'workspace',
  id: 'r::/x',
  name: 'x',
  path: '/x',
  repoKey: 'a/b'
}

test('resolves macOS .app bundled Orca CLI path', () => {
  const found = resolveOrcaCommand(
    'darwin',
    '/Applications/Orca.app/Contents/Frameworks/Orca Helper.app/Contents/MacOS/Orca Helper',
    {},
    (p) => p === '/Applications/Orca.app/Contents/Resources/bin/orca'
  )
  assert.equal(found, '/Applications/Orca.app/Contents/Resources/bin/orca')
})

test('extracts JSON robustly from noisy CLI output containing braces', () => {
  const noisy = 'warning {not json}\nmore info {x: 1}\n{"ok":true,"result":{"n":42}}\n'
  assert.deepEqual(parseCliJson(noisy), { ok: true, result: { n: 42 } })
})

test('builds safe launchArgs with surface, baseBranch, and flag-injection protection', () => {
  const input = {
    place: local,
    agent: 'claude',
    prompt: '--focus\n"; rm',
    name: 'PR 7: ../é',
    url: 'https://git.test/a/b/pulls/7',
    surface: 'chat' as const
  }
  assert.deepEqual(launchArgs(input), [
    'agent', 'launch', '--agent', 'claude',
    '--surface', 'chat', '--prompt', ' --focus\n"; rm', '--worktree', 'id:r::/x', '--focus'
  ])
  // SSH workspace must NOT pass --host to `orca agent launch`
  assert.deepEqual(
    launchArgs({ ...input, place: { ...local, host: 'ssh:abc', id: 'remote::/w' } }),
    [
      'agent', 'launch', '--agent', 'claude',
      '--surface', 'chat', '--prompt', ' --focus\n"; rm', '--worktree', 'id:remote::/w', '--focus'
    ]
  )
  // WSL / paired environment passes --environment to `orca agent launch`
  assert.deepEqual(
    launchArgs({ ...input, place: { ...local, host: 'Ubuntu (WSL)', id: 'wsl::/w' } }),
    [
      'agent', 'launch', '--environment', 'Ubuntu (WSL)', '--agent', 'claude',
      '--surface', 'chat', '--prompt', ' --focus\n"; rm', '--worktree', 'id:wsl::/w', '--focus'
    ]
  )
  // SSH repo keeps --host on `orca worktree create`
  assert.deepEqual(
    launchArgs({
      ...input,
      place: { ...local, host: 'ssh:abc', type: 'repo', id: 'git:git.test/a/b' },
      baseBranch: 'main'
    }),
    [
      'worktree', 'create', '--host', 'ssh:abc', '--agent', 'claude',
      '--surface', 'chat', '--prompt', ' --focus\n"; rm', '--project', 'git:git.test/a/b',
      '--base-branch', 'main', '--name', 'pr-7', '--reference', input.url, '--activate'
    ]
  )
  assert.throws(() => launchArgs({ ...input, agent: '--x' }))
})

test('caches pluginKey across openPanel calls and retries once on failure', async () => {
  resetPluginKeyCache()
  const calls: string[][] = []
  let failOnce = false
  const run = async (args: string[]) => {
    calls.push(args)
    if (args[0] === 'plugin' && args[1] === 'list') {
      return JSON.stringify({ ok: true, result: { plugins: [{ pluginKey: 'me.gitea-browser' }] } })
    }
    if (failOnce) {
      failOnce = false
      return JSON.stringify({ ok: false, error: { message: 'stale' } })
    }
    return JSON.stringify({ ok: true, result: {} })
  }
  await openPanel(run)
  await openPanel(run)
  assert.equal(calls.filter((c) => c[1] === 'list').length, 1)
  failOnce = true
  await openPanel(run)
  assert.equal(calls.filter((c) => c[1] === 'list').length, 2)
})
