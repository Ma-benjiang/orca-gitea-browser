import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { normalizeUrl, type Reply, type Transport } from './gitea'
import { discoverLogins } from './tea-auth'
import { start } from './worker'

const json = (value: unknown, total: number | null = null, status = 200): Reply => ({ status, total, text: JSON.stringify(value) })

test('accepts only plain https addresses', () => {
  assert.equal(normalizeUrl(' git.test/gitea/api/v1/ '), 'https://git.test/gitea')
  assert.throws(() => normalizeUrl('http://git.test'))
  assert.throws(() => normalizeUrl('https://me:pw@git.test'))
})

test('auto-discovers tea logins, switches logins, and keeps manual fallback safe', async () => {
  let status = 401
  const transport: Transport = async (url) => {
    if (url.pathname.endsWith('/user')) return json({ login: 'manual_user' }, null, status)
    return json([])
  }
  const host = mockHost()
  const worker = await mountWorker(
    {
      default: (orca) =>
        start(orca, transport, async () => '{"ok":true,"result":{}}', {
          pollIntervalMs: 0,
          discover: (manual) =>
            discoverLogins({
              configPaths: ['/none'],
              readFileFn: async () => `logins:\n  - name: work\n    url: https://git.work.test\n    token: tea_t\n    user: alice\n    default: true\n`,
              env: {},
              manual
            })
        })
    },
    { host }
  )

  const acc = await worker.request('account')
  assert.ok(acc.ok && acc.value.active?.login === 'alice' && acc.value.active.source === 'tea')
  assert.equal(JSON.stringify(acc).includes('tea_t'), false)

  // Manual connect fails with 401 and does not pollute storage
  const bad = await worker.request('connect', { url: 'https://manual.test', token: 'secret_m' })
  assert.equal(bad.ok, false)
  assert.equal(JSON.stringify(host.data().storage).includes('secret_m'), false)

  // Manual connect succeeds and becomes selectable without storing token in storage
  status = 200
  const ok = await worker.request('connect', { url: 'https://manual.test', token: 'secret_m' })
  assert.ok(ok.ok && ok.value.active?.url === 'https://manual.test' && ok.value.active.source === 'manual')
  assert.equal(JSON.stringify(host.data().storage).includes('secret_m'), false)

  const switched = await worker.request('selectLogin', { name: 'work' })
  assert.ok(switched.ok && switched.value.active?.name === 'work')

  const cleared = await worker.request('disconnect')
  assert.ok(cleared.ok && cleared.value.logins.length === 1)
})

test('exposes Orca context, avatar, and records task workspace links with kind on launch', async () => {
  const host = mockHost({
    results: {
      'workspace.list': {
        workspaces: [
          {
            id: 'ws-1',
            kind: 'worktree',
            name: 'feat',
            project: 'app',
            projectId: 'git:git.test/org/app',
            path: '/work/app',
            branch: 'refs/heads/feat',
            hostId: 'local',
            status: { state: 'working', unread: false, terminalCount: 1, lastActivityAt: 100 }
          },
          {
            id: 'ws-2',
            kind: 'worktree',
            name: 'bugfix',
            project: 'app',
            projectId: 'git:git.test/org/app',
            path: '/work/app-2',
            branch: 'refs/heads/bugfix',
            hostId: 'local',
            status: { state: 'done', unread: false, terminalCount: 0, lastActivityAt: 90 }
          }
        ],
        truncated: false
      },
      'workspace.readContext': { workspaceId: 'ws-1', branch: 'feat', displayName: 'feat', terminals: [] },
      'workspace.open': { opened: true }
    }
  })
  const worker = await mountWorker(
    {
      default: (orca) =>
        start(
          orca,
          async (url) => (url.pathname.endsWith('/user') ? json({ login: 'alice', avatar_url: 'https://git.test/avatars/alice.png' }) : json([])),
          async (_args) => JSON.stringify({ ok: true, result: { workspaceId: 'ws-1' } }),
          {
            pollIntervalMs: 0,
            discover: async () => ({
              logins: [{ name: 'work', url: 'https://git.test', login: 'alice', token: 't', sshHost: 'git.test', isDefault: true, source: 'tea' }],
              checkedPaths: []
            })
          }
        )
    },
    { host }
  )

  const acc = await worker.request('account')
  assert.ok(acc.ok && acc.value.active?.avatar === 'https://git.test/avatars/alice.png')

  const launched = await worker.request('launch', {
    place: { host: 'local', hostName: '本机', type: 'workspace', id: 'ws-1', name: 'feat', path: '/work/app', repoKey: 'org/app' },
    agent: 'claude',
    prompt: 'review this PR',
    name: 'pr-7',
    url: 'https://git.test/org/app/pulls/7',
    taskKey: 'org/app#7',
    taskKind: 'pulls'
  })
  assert.ok(launched.ok && launched.value.workspaceId === 'ws-1')

  await host.respond('storage.get', { value: { 'org/app#7': { workspaceId: 'ws-1', kind: 'pulls' }, 'org/app#12': { workspaceId: 'ws-2', kind: 'issues' } } })

  const ctx = await worker.request('orcaContext')
  assert.ok(ctx.ok)
  if (!ctx.ok) return
  assert.equal(ctx.value.focused?.repo, 'org/app')
  assert.equal(ctx.value.workspaces[0].status?.state, 'working')
  assert.deepEqual(ctx.value.links['org/app#7'], { workspaceId: 'ws-1', kind: 'pulls' })
  assert.deepEqual(ctx.value.links['org/app#12'], { workspaceId: 'ws-2', kind: 'issues' })

  const opened = await worker.request('openWorkspace', { workspaceId: 'ws-1' })
  assert.ok(opened.ok)
  assert.deepEqual(host.callsOf('workspace.open'), [{ workspaceId: 'ws-1' }])
})

test('caches branchPull results and invalidates on fresh or setState', async () => {
  let pullHits = 0
  const transport: Transport = async (url, _token, call = {}) => {
    if (url.pathname.endsWith('/user')) return json({ login: 'alice' })
    if (call.method === 'PATCH') return { status: 204, total: null, text: '' }
    if (url.pathname.endsWith('/pulls')) {
      pullHits++
      return json([
        {
          number: 9,
          title: 'Branch PR',
          state: 'open',
          html_url: 'https://git.test/org/app/pulls/9',
          updated_at: '2026-12-01T00:00:00Z',
          head: { label: 'org:feat/cache', ref: 'feat/cache', sha: 'abc', repo: { full_name: 'org/app' } },
          base: { label: 'main', ref: 'main' }
        }
      ])
    }
    if (url.pathname.endsWith('/status')) return json({ statuses: [] })
    return json([])
  }
  const worker = await mountWorker(
    {
      default: (orca) =>
        start(orca, transport, async () => '{"ok":true,"result":{}}', {
          pollIntervalMs: 0,
          discover: async () => ({
            logins: [{ name: 'work', url: 'https://git.test', login: 'alice', token: 't', sshHost: 'git.test', isDefault: true, source: 'tea' }],
            checkedPaths: []
          })
        })
    },
    { host: mockHost() }
  )

  const first = await worker.request('branchPull', { repo: 'org/app', branch: 'feat/cache' })
  const second = await worker.request('branchPull', { repo: 'org/app', branch: 'FEAT/CACHE' })
  assert.ok(first.ok && second.ok && first.value?.task.number === 9 && second.value?.task.number === 9)
  assert.equal(pullHits, 1)

  await worker.request('branchPull', { repo: 'org/app', branch: 'feat/cache', fresh: true })
  assert.equal(pullHits, 2)

  await worker.request('setState', { repo: 'org/app', number: 9, kind: 'pulls', state: 'closed' })
  await worker.request('branchPull', { repo: 'org/app', branch: 'feat/cache' })
  assert.equal(pullHits, 3)
})
