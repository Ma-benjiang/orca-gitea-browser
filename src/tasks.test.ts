import { assert, mockHost, mountWorker, test } from 'orca/testing'
import type { Call, Reply, Transport } from './gitea'
import type { Filters } from './protocol'
import { reviewersOf } from './tasks'
import { start } from './worker'

const json = (value: unknown, total: number | null = null, status = 200): Reply => ({ status, total, text: JSON.stringify(value) })
const raw = (number: number, more: object = {}) => ({
  number, title: `T${number}`, state: 'open', html_url: `https://git.test/a/b/pulls/${number}`, updated_at: '2026-12-01T00:00:00Z',
  user: { login: 'ann' }, repository: { full_name: 'a/b' }, pull_request: { merged: false, draft: number % 2 === 0 }, ...more
})
const filters = (next: Partial<Filters>): Filters => ({
  kind: 'pulls', state: 'open', repo: null, text: '', draft: null, author: null, assignee: null, reviewer: null, reviewedBy: null, mentions: null, labels: [], ...next
})

async function setup(answer: (url: URL, call: Call) => Reply, run = async (_: string[]) => '{"ok":true,"result":{}}') {
  const seen: { path: string; method: string; body: unknown; token: string }[] = []
  const transport: Transport = async (url, token, call = {}) => {
    if (url.pathname.endsWith('/user')) return json({ login: 'ann' })
    seen.push({ path: url.pathname.replace('/api/v1', '') + url.search, method: call.method ?? 'GET', body: call.body, token })
    return answer(url, call)
  }
  const worker = await mountWorker(
    {
      default: (orca) =>
        start(orca, transport, run, {
          pollIntervalMs: 0,
          discover: async () => ({
            logins: [{ name: 'test', url: 'https://git.test', login: 'ann', token: 't', sshHost: 'git.test', isDefault: true, source: 'tea' }],
            checkedPaths: []
          })
        })
    },
    { host: mockHost() }
  )
  return { worker, seen }
}

test('lets Gitea filter when it can and computes hasMore without X-Total-Count', async () => {
  const thirty = Array.from({ length: 30 }, (_, i) => raw(i + 1))
  const { worker, seen } = await setup((url) => (url.searchParams.get('page') === '2' ? json([raw(1)], 61) : json(thirty, null)))
  const one = await worker.request('tasks', { filters: filters({ repo: 'a/b', author: '@me', labels: ['x', 'y'] }), page: 2 })
  assert.ok(one.ok && one.value.total === 61 && !one.value.partial && one.value.hasMore && one.value.items[0].isPull)
  assert.equal(seen[0].path, '/repos/a/b/issues?type=pulls&state=open&labels=x%2Cy&created_by=ann&limit=30&page=2')
  const noHeader = await worker.request('tasks', { filters: filters({ reviewer: '@me' }), page: 1 })
  assert.ok(noHeader.ok && noHeader.value.hasMore === true)
  const other = await worker.request('tasks', { filters: filters({ reviewer: 'bob' }), page: 1 })
  assert.equal(other.ok, false)
})

test('filters here what Gitea cannot, and says when it stopped early', async () => {
  const rows = Array.from({ length: 50 }, (_, index) => raw(index + 1))
  const { worker, seen } = await setup((url) => json(url.searchParams.get('page') === '3' ? [] : rows, 100))
  const drafts = await worker.request('tasks', { filters: filters({ draft: true }), page: 2 })
  assert.ok(drafts.ok && drafts.value.total === 50 && drafts.value.items.length === 20 && !drafts.value.partial)
  assert.equal(seen.length, 2)
  const endless = await setup(() => json(rows, 9000))
  const some = await endless.worker.request('tasks', { filters: filters({ draft: true }), page: 1 })
  assert.ok(some.ok && some.value.partial)
  assert.equal(endless.seen.length, 10)
})

test('paginates detail comments past page 1 and survives commit status 404', async () => {
  const { worker } = await setup((url) => {
    if (url.pathname.endsWith('/comments')) {
      const p = Number(url.searchParams.get('page') ?? 1)
      if (p === 1) return json(Array.from({ length: 50 }, (_, i) => ({ id: i + 1, body: `c${i + 1}`, user: { login: 'ann' }, created_at: `2026-12-01T00:${String(i).padStart(2, '0')}:00Z` })), 52)
      return json([
        { id: 51, body: 'c51', user: { login: 'ann' }, created_at: '2026-12-02T00:01:00Z' },
        { id: 52, body: 'c52', user: { login: 'ann' }, created_at: '2026-12-02T00:02:00Z' }
      ], 52)
    }
    if (url.pathname.endsWith('/reviews')) return json([{ id: 1, state: 'APPROVED', user: { login: 'bob' }, submitted_at: '2026-12-01T12:00:00Z' }])
    if (url.pathname.endsWith('/status')) return json({ message: 'not found' }, null, 404)
    if (url.pathname.includes('/pulls/')) return json({ head: { label: 'feat', ref: 'feat', sha: 'deadbeef' }, base: { label: 'main', ref: 'main' }, mergeable: true, additions: 3, deletions: 1, changed_files: 1, user: { login: 'ann' } })
    return json(raw(7, { body: 'desc' }))
  })
  const answer = await worker.request('task', { kind: 'pulls', repo: 'a/b', number: 7 })
  assert.ok(answer.ok)
  if (!answer.ok) return
  assert.equal(answer.value.thread.length, 53)
  assert.equal(answer.value.thread[answer.value.thread.length - 1].body, 'c52')
  assert.equal(answer.value.pull?.checks.length, 0)
  assert.equal(answer.value.pull?.reviewers[0]?.verdict, 'approved')
})

test('reads repoFacts with org fallback, boards/board, and truncated diff', async () => {
  const { worker } = await setup((url) => {
    if (url.pathname.endsWith('.diff')) return { status: 200, total: null, text: 'x'.repeat(250_000) }
    if (url.pathname.startsWith('/api/v1/orgs/')) return json({ message: 'nope' }, null, 404)
    if (url.pathname.endsWith('/labels')) return json([{ id: 1, name: 'bug', color: 'ff0000' }])
    if (url.pathname.endsWith('/assignees') || url.pathname.endsWith('/reviewers')) return json([{ login: 'ann' }])
    if (url.pathname.endsWith('/projects')) return json([{ id: 9, title: 'Sprint', num_open_issues: 2, num_closed_issues: 1 }])
    if (url.pathname.endsWith('/columns')) return json([{ id: 2, title: 'Done', sorting: 2, color: '#00ff00' }, { id: 1, title: 'Todo', sorting: 1, color: '#ff0000' }])
    if (url.pathname.endsWith('/issues')) return json([raw(3, { pull_request: null, html_url: 'https://git.test/a/b/issues/3' })])
    return json({ allow_squash_merge: true, default_merge_style: 'squash', default_delete_branch_after_merge: true, permissions: { push: true } })
  })
  const rf = await worker.request('repoFacts', { repo: 'a/b' })
  assert.ok(rf.ok && rf.value.canWrite && rf.value.defaultStyle === 'squash' && rf.value.labels.length === 1)
  const diff = await worker.request('diff', { repo: 'a/b', number: 7 })
  assert.ok(diff.ok && diff.value.truncated && diff.value.text.length === 240_000)
  const boards = await worker.request('boards', { repo: 'a/b' })
  assert.ok(boards.ok && boards.value[0].id === 9)
  const cols = await worker.request('board', { repo: 'a/b', id: 9 })
  assert.ok(cols.ok && cols.value[0].title === 'Todo' && cols.value[0].items[0].isPull === false)
})

test('keeps the last verdict of each reviewer', () => {
  const review = (id: number, login: string, state: string, dismissed = false) => ({ id, state, dismissed, user: { login }, submitted_at: '' })
  const found = reviewersOf([review(3, 'bob', 'COMMENT'), review(1, 'bob', 'APPROVED'), review(2, 'cat', 'REQUEST_CHANGES', true), review(4, 'ann', 'COMMENT'), review(5, 'dan', 'APPROVED')], [{ login: 'dan' }], 'ann')
  assert.deepEqual(found.map(({ user, verdict }) => [user.login, verdict]), [['bob', 'approved'], ['dan', 'waiting']])
})

test('writes exactly what was asked', async () => {
  const { worker, seen } = await setup((_, call) => (call.method === 'POST' ? json({ number: 9 }, null, 201) : { status: 204, total: null, text: '' }))
  const at = { repo: 'a/b', number: 7 }
  assert.deepEqual(await worker.request('createIssue', { repo: 'a/b', title: ' T ', body: 'B', labels: [1], assignees: ['ann'] }), { ok: true, value: { repo: 'a/b', number: 9 } })
  await worker.request('comment', { ...at, body: 'hi' })
  await worker.request('setState', { ...at, kind: 'pulls', state: 'closed' })
  await worker.request('setLabels', { ...at, labels: [] })
  await worker.request('setAssignees', { ...at, assignees: [] })
  await worker.request('setReviewers', { ...at, add: ['bob'], remove: ['cat'] })
  await worker.request('review', { ...at, event: 'APPROVED', body: '', sha: 'abc' })
  await worker.request('merge', { ...at, style: 'squash', sha: 'abc', deleteBranch: true, whenChecksSucceed: false })
  assert.deepEqual(seen.map(({ method, path, body }) => [method, path, body]), [
    ['POST', '/repos/a/b/issues', { title: 'T', body: 'B', labels: [1], assignees: ['ann'] }],
    ['POST', '/repos/a/b/issues/7/comments', { body: 'hi' }],
    ['PATCH', '/repos/a/b/pulls/7', { state: 'closed' }],
    ['PUT', '/repos/a/b/issues/7/labels', { labels: [] }],
    ['PATCH', '/repos/a/b/issues/7', { assignees: [] }],
    ['POST', '/repos/a/b/pulls/7/requested_reviewers', { reviewers: ['bob'] }],
    ['DELETE', '/repos/a/b/pulls/7/requested_reviewers', { reviewers: ['cat'] }],
    ['POST', '/repos/a/b/pulls/7/reviews', { event: 'APPROVED', body: '', commit_id: 'abc' }],
    ['POST', '/repos/a/b/pulls/7/merge', { do: 'squash', head_commit_id: 'abc', delete_branch_after_merge: true, merge_when_checks_succeed: false }]
  ])
})

test('refuses bad writes before they leave, and explains a read-only token', async () => {
  const { worker, seen } = await setup(() => json({ message: 'token scope' }, null, 403))
  const at = { repo: 'a/b', number: 7 }
  assert.equal((await worker.request('comment', { ...at, body: ' ' })).ok, false)
  assert.equal((await worker.request('comment', { repo: '../b', number: 7, body: 'x' })).ok, false)
  assert.equal((await worker.request('merge', { ...at, style: 'merge', sha: '', deleteBranch: false, whenChecksSucceed: false })).ok, false)
  assert.equal((await worker.request('review', { ...at, event: 'REQUEST_CHANGES', body: '', sha: 'a' })).ok, false)
  assert.equal(seen.length, 0)
  const refused = await worker.request('comment', { ...at, body: 'x' })
  assert.ok(!refused.ok && refused.error.includes('写入权限') && refused.error.includes('token scope'))
})

test('fetches pictures only from the server, without the token', async () => {
  const { worker, seen } = await setup(() => ({ status: 200, total: null, text: 'iVBORw0' }))
  assert.deepEqual(await worker.request('avatar', { url: 'https://git.test/avatars/1' }), { ok: true, value: 'data:image/png;base64,iVBORw0' })
  assert.equal(seen[0].token, '')
  assert.deepEqual(await worker.request('avatar', { url: 'https://other.test/avatars/1' }), { ok: true, value: null })
  assert.equal(seen.length, 1)
})

test('uses /pulls for clean single-repo PR lists and extracts branch refs', async () => {
  const { worker, seen } = await setup(() =>
    json([
      {
        number: 12,
        title: 'Add feature',
        state: 'open',
        draft: true,
        merged: false,
        html_url: 'https://git.test/a/b/pulls/12',
        updated_at: '2026-12-01T00:00:00Z',
        user: { login: 'ann' },
        head: { label: 'ann:refs/heads/feat/login', ref: 'ann:feat/login', sha: 'sha12', repo: { full_name: 'a/b' } },
        base: { label: 'main', ref: 'main' }
      }
    ], 1)
  )
  const res = await worker.request('tasks', { filters: filters({ repo: 'a/b' }), page: 1 })
  assert.ok(res.ok)
  if (!res.ok) return
  assert.equal(seen[0].path, '/repos/a/b/pulls?state=open&limit=30&page=1')
  assert.equal(res.value.items[0].isPull, true)
  assert.equal(res.value.items[0].draft, true)
  assert.equal(res.value.items[0].merged, false)
  assert.equal(res.value.items[0].headBranch, 'feat/login')
  assert.equal(res.value.items[0].headRepo, 'a/b')
})

test('finds PRs by branch safely, ignoring defaults and forks, and preferring merged closed PRs', async () => {
  let mode: 'open' | 'closed-fallback' | 'status-404' = 'open'
  const { worker, seen } = await setup((url) => {
    if (url.pathname.endsWith('/status')) {
      if (mode === 'status-404') return json({ message: 'missing' }, null, 404)
      return json({ statuses: [{ context: 'ci/build', status: 'success', description: 'ok' }] })
    }
    const state = url.searchParams.get('state')
    if (state === 'open') {
      if (mode === 'closed-fallback') return json([])
      return json([
        {
          number: 5,
          title: 'Fork PR',
          state: 'open',
          html_url: 'https://git.test/a/b/pulls/5',
          updated_at: '2026-12-01T00:00:00Z',
          head: { label: 'fork:feat/login', ref: 'feat/login', sha: 'forksha', repo: { full_name: 'fork/b' } },
          base: { label: 'main', ref: 'main' }
        },
        {
          number: 8,
          title: 'Real PR',
          state: 'open',
          mergeable: true,
          html_url: 'https://git.test/a/b/pulls/8',
          updated_at: '2026-12-01T01:00:00Z',
          head: { label: 'a:feat/login', ref: 'feat/login', sha: 'realsha', repo: { full_name: 'a/b' } },
          base: { label: 'main', ref: 'main' }
        }
      ])
    }
    return json([
      {
        number: 3,
        title: 'Closed unmerged',
        state: 'closed',
        merged: false,
        html_url: 'https://git.test/a/b/pulls/3',
        updated_at: '2026-12-01T00:00:00Z',
        head: { label: 'a:old-branch', ref: 'old-branch', sha: 's3', repo: { full_name: 'a/b' } },
        base: { label: 'main', ref: 'main' }
      },
      {
        number: 4,
        title: 'Merged one',
        state: 'closed',
        merged: true,
        html_url: 'https://git.test/a/b/pulls/4',
        updated_at: '2026-12-01T00:30:00Z',
        head: { label: 'a:old-branch', ref: 'old-branch', sha: 's4', repo: { full_name: 'a/b' } },
        base: { label: 'main', ref: 'main' }
      }
    ])
  })

  // Ignores default branches without making HTTP requests
  assert.deepEqual(await worker.request('branchPull', { repo: 'a/b', branch: 'main' }), { ok: true, value: null })
  assert.deepEqual(await worker.request('branchPull', { repo: 'a/b', branch: 'refs/heads/master' }), { ok: true, value: null })
  assert.equal(seen.length, 0)

  // Matches same-repo PR over fork PR and attaches checks
  const openRes = await worker.request('branchPull', { repo: 'a/b', branch: 'feat/login' })
  assert.ok(openRes.ok && openRes.value !== null)
  if (!openRes.ok || !openRes.value) return
  assert.equal(openRes.value.task.number, 8)
  assert.equal(openRes.value.headRef, 'feat/login')
  assert.equal(openRes.value.source, 'branch')
  assert.equal(openRes.value.checks[0]?.state, 'success')

  // Falls back to closed PRs and prefers merged over unmerged closed
  mode = 'closed-fallback'
  const closedRes = await worker.request('branchPull', { repo: 'a/b', branch: 'old-branch' })
  assert.ok(closedRes.ok && closedRes.value?.task.number === 4 && closedRes.value.task.merged === true)

  // Survives commit status 404
  mode = 'status-404'
  const noStatus = await worker.request('branchPull', { repo: 'a/b', branch: 'old-branch', fresh: true })
  assert.ok(noStatus.ok && noStatus.value?.task.number === 4 && noStatus.value.checks.length === 0)
})

test('edits PR/Issue title and body safely and flags truncated bodies', async () => {
  let bodyLen = 10
  const { worker, seen } = await setup((url, call) => {
    if (call.method === 'PATCH') return { status: 200, total: null, text: '{}' }
    if (url.pathname.endsWith('/comments')) return json([])
    return json(raw(7, { body: 'x'.repeat(bodyLen) }))
  })
  const at = { repo: 'a/b', number: 7 }

  assert.equal((await worker.request('editTask', { ...at, kind: 'pulls', title: '   ' })).ok, false)
  assert.equal((await worker.request('editTask', { ...at, kind: 'pulls' })).ok, false)
  assert.equal(seen.length, 0)

  const okPr = await worker.request('editTask', { ...at, kind: 'pulls', body: 'updated' })
  const okIssue = await worker.request('editTask', { ...at, kind: 'issues', title: ' New Title ', body: '' })
  assert.ok(okPr.ok && okIssue.ok)
  assert.deepEqual(
    seen.map(({ method, path, body }) => [method, path, body]),
    [
      ['PATCH', '/repos/a/b/pulls/7', { body: 'updated' }],
      ['PATCH', '/repos/a/b/issues/7', { title: 'New Title', body: '' }]
    ]
  )

  const shortDetail = await worker.request('task', { ...at, kind: 'issues' })
  assert.ok(shortDetail.ok && shortDetail.value.bodyTruncated === false)

  bodyLen = 40_005
  const longDetail = await worker.request('task', { ...at, kind: 'issues' })
  assert.ok(longDetail.ok && longDetail.value.bodyTruncated === true && longDetail.value.body.length > 40_000)
})
