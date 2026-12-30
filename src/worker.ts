// Holds credentials (auto-discovered from `tea` CLI / env, or optional manual fallback),
// talks to Gitea over strict HTTPS, and bridges Orca workspaces and status bar badges.
import type { Disposable, OrcaWorkerApi } from 'orca/worker'
import { followButtonSetting, placeButton, type StatusBadge } from './button'
import { createClient, httpsTransport, normalizeUrl, type Server, type Transport } from './gitea'
import { launch, places, type Run, runOrca } from './orca-cli'
import { openSoon } from './open'
import type { AccountStatus, FocusedWorkspace, Kind, OrcaContext, OrcaWorkspace, Result, TaskLink, WorkspacePull } from './protocol'
import { createTasks, normalizeBranchRef } from './tasks'
import {
  detectRepoFromCwd,
  discoverLogins,
  matchHostToLogins,
  parseOrcaProjectId,
  selectLogin,
  type DiscoveryResult,
  type ManualCredentials,
  type ResolvedLogin
} from './tea-auth'

const MANUAL_ACCOUNT = 'account'
const TOKEN = 'token'
const SELECTED_LOGIN = 'selectedLogin'
const LINKS = 'taskLinks'
const MAX_LINKS = 200
const DEFAULT_POLL_MS = 3 * 60_000
const BRANCH_PULL_TTL_MS = 20_000

const NOT_CONFIGURED_MESSAGE = '未检测到 Gitea 登录配置。请在本机运行 tea login add，或设置 GITEA_URL / GITEA_TOKEN 环境变量。'

type SavedManual = { url: string; login: string }

async function settle<T>(run: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, value: await run() }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : '发生未知错误。' }
  }
}

export interface StartDeps {
  discover?: (manual: ManualCredentials | null) => Promise<DiscoveryResult>
  detectRepo?: (cwd: string, logins: ResolvedLogin[]) => Promise<{ repo: string; loginName: string | null } | null>
  pollIntervalMs?: number
  onBadge?: (badge: StatusBadge) => void
}

let activeCleanup: (() => void) | null = null

export function start(orca: OrcaWorkerApi, transport: Transport, run: Run, deps: StartDeps = {}): () => void {
  const gitea = createClient(transport)
  const tasks = createTasks(transport)
  const profileCache = new Map<string, { login: string; avatar: string }>()
  const branchPullCache = new Map<string, { at: number; value: WorkspacePull | null }>()
  let lastBadge: StatusBadge | undefined
  let disposed = false
  let contextTimer: ReturnType<typeof setTimeout> | undefined
  let badgeTimer: ReturnType<typeof setInterval> | undefined
  let badgeDebounce: ReturnType<typeof setTimeout> | undefined
  const disposables: Disposable[] = []

  const discoverFn = deps.discover ?? ((manual) => discoverLogins({ manual }))
  const detectRepoFn = deps.detectRepo ?? detectRepoFromCwd

  async function readManual(): Promise<ManualCredentials | null> {
    const [saved, token] = await Promise.all([
      orca.storage.get(MANUAL_ACCOUNT).catch(() => null) as Promise<SavedManual | null>,
      orca.secrets.get(TOKEN).catch(() => null)
    ])
    if (!saved?.url || !token) return null
    return { url: saved.url, login: saved.login ?? '', token }
  }

  async function readSelectedName(): Promise<string> {
    const value = await orca.storage.get(SELECTED_LOGIN).catch(() => null)
    return typeof value === 'string' ? value : ''
  }

  async function resolveProfile(entry: ResolvedLogin): Promise<{ login: string; avatar: string }> {
    const key = `${entry.url}#${entry.name}`
    const cached = profileCache.get(key)
    if (cached) return cached
    try {
      const profile = await gitea.me({ url: entry.url, token: entry.token })
      profileCache.set(key, profile)
      return profile
    } catch {
      return { login: entry.login, avatar: '' }
    }
  }

  async function resolveUsername(entry: ResolvedLogin): Promise<string> {
    if (entry.login) return entry.login
    return (await resolveProfile(entry)).login
  }

  async function currentAuth(): Promise<{
    discovered: DiscoveryResult
    selected: ResolvedLogin | null
  }> {
    const [manual, selectedName] = await Promise.all([readManual(), readSelectedName()])
    const discovered = await discoverFn(manual)
    const selected = selectLogin(discovered.logins, selectedName)
    return { discovered, selected }
  }

  async function buildAccountStatus(): Promise<AccountStatus> {
    const { discovered, selected } = await currentAuth()
    const sanitized = await Promise.all(
      discovered.logins.map(async (entry) => {
        const profile = entry === selected ? await resolveProfile(entry) : null
        return {
          name: entry.name,
          url: entry.url,
          login: profile?.login || entry.login,
          avatar: profile?.avatar ?? '',
          source: entry.source,
          isDefault: entry.isDefault
        }
      })
    )
    const activeEntry = selected
      ? sanitized.find((item) => item.name === selected.name && item.url === selected.url) ?? null
      : null
    return {
      active: activeEntry
        ? {
            name: activeEntry.name,
            url: activeEntry.url,
            login: activeEntry.login || activeEntry.name,
            avatar: activeEntry.avatar,
            source: activeEntry.source
          }
        : null,
      logins: sanitized,
      checkedPaths: discovered.checkedPaths
    }
  }

  async function requireServer(): Promise<{ server: Server; login: string }> {
    const { selected } = await currentAuth()
    if (!selected) throw new Error(NOT_CONFIGURED_MESSAGE)
    const login = await resolveUsername(selected)
    return { server: { url: selected.url, token: selected.token }, login }
  }

  async function readLinks(): Promise<Record<string, TaskLink>> {
    const saved = await orca.storage.get(LINKS).catch(() => null)
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {}
    const out: Record<string, TaskLink> = {}
    for (const [k, v] of Object.entries(saved as Record<string, unknown>)) {
      if (typeof v === 'string' && v) {
        out[k] = { workspaceId: v, kind: 'pulls' }
      } else if (v && typeof v === 'object' && !Array.isArray(v)) {
        const entry = v as { workspaceId?: unknown; kind?: unknown }
        if (typeof entry.workspaceId === 'string' && entry.workspaceId) {
          out[k] = { workspaceId: entry.workspaceId, kind: entry.kind === 'issues' ? 'issues' : 'pulls' }
        }
      }
    }
    return out
  }

  async function saveLink(taskKey: string, workspaceId: string, kind: Kind): Promise<void> {
    const links = await readLinks()
    delete links[taskKey]
    links[taskKey] = { workspaceId, kind }
    const keys = Object.keys(links)
    if (keys.length > MAX_LINKS) {
      for (const old of keys.slice(0, keys.length - MAX_LINKS)) delete links[old]
    }
    await orca.storage.set(LINKS, links)
  }

  const repoPathCache = new Map<string, { repo: string; loginName: string | null } | null>()

  async function detectRepoCached(cwd: string, logins: ResolvedLogin[]): Promise<{ repo: string; loginName: string | null } | null> {
    const key = `${cwd}|${logins.map((l) => l.name).join(',')}`
    if (repoPathCache.has(key)) return repoPathCache.get(key)!
    const found = await detectRepoFn(cwd, logins).catch(() => null)
    repoPathCache.set(key, found)
    return found
  }

  async function buildOrcaContext(): Promise<OrcaContext> {
    const [{ discovered }, wsRes, focusedRaw, links] = await Promise.all([
      currentAuth(),
      orca.host.call('workspace.list', { includeStatus: true }).catch(() => ({ workspaces: [], truncated: false })),
      orca.host.call('workspace.readContext').catch(() => null),
      readLinks()
    ])
    const projectRepoCache = new Map<string, { repo: string; loginName: string | null } | null>()
    const workspaces: OrcaWorkspace[] = await Promise.all(
      wsRes.workspaces.map(async (ws) => {
        const hostId = ws.hostId ?? 'local'
        const parsed = parseOrcaProjectId(ws.projectId)
        let repo: string | null = null
        if (parsed) {
          const matched = matchHostToLogins(parsed.host, discovered.logins)
          if (matched || discovered.logins.length === 0) repo = parsed.repo
        }
        if (!repo && ws.projectId && projectRepoCache.has(ws.projectId)) {
          repo = projectRepoCache.get(ws.projectId)?.repo ?? null
        }
        if (!repo && (hostId === 'local' || !hostId) && ws.path && discovered.logins.length > 0) {
          const detected = await detectRepoCached(ws.path, discovered.logins)
          if (ws.projectId) projectRepoCache.set(ws.projectId, detected)
          if (detected) repo = detected.repo
        }
        return {
          id: ws.id,
          name: ws.name,
          project: ws.project ?? '',
          repo,
          branch: ws.branch ? ws.branch.replace(/^refs\/heads\//, '') : null,
          path: ws.path,
          hostId,
          status: ws.status
            ? {
                state: ws.status.state,
                unread: ws.status.unread,
                terminalCount: ws.status.terminalCount,
                lastActivityAt: ws.status.lastActivityAt
              }
            : null
        }
      })
    )
    let focused: FocusedWorkspace | null = null
    if (focusedRaw?.workspaceId) {
      const hit = workspaces.find((ws) => ws.id === focusedRaw.workspaceId)
      let repo = hit?.repo ?? null
      let loginName: string | null = null
      if (hit && (hit.hostId === 'local' || !hit.hostId) && discovered.logins.length > 0) {
        const detected = await detectRepoCached(hit.path, discovered.logins)
        if (detected) {
          repo = repo ?? detected.repo
          loginName = detected.loginName
        }
      } else if (hit?.repo) {
        const rawWs = wsRes.workspaces.find((ws) => ws.id === hit.id)
        const info = parseOrcaProjectId(rawWs?.projectId)
        loginName = info ? matchHostToLogins(info.host, discovered.logins)?.name ?? null : null
      }
      focused = {
        workspaceId: focusedRaw.workspaceId,
        branch: (focusedRaw.branch || hit?.branch || '').replace(/^refs\/heads\//, ''),
        displayName: focusedRaw.displayName || hit?.name || '',
        repo,
        loginName
      }
    }
    const validIds = new Set(workspaces.map((ws) => ws.id))
    const activeLinks: Record<string, TaskLink> = {}
    for (const [k, v] of Object.entries(links)) if (validIds.has(v.workspaceId)) activeLinks[k] = v
    return { focused, workspaces, links: activeLinks }
  }

  function pushContextSoon(): void {
    if (disposed) return
    if (contextTimer !== undefined) clearTimeout(contextTimer)
    contextTimer = setTimeout(() => {
      contextTimer = undefined
      if (disposed) return
      void buildOrcaContext()
        .then((ctx) => {
          if (!disposed) orca.panels.post('context.changed', ctx)
        })
        .catch(() => undefined)
    }, 150)
  }

  async function refreshBadge(): Promise<void> {
    if (disposed) return
    const { statusBadge = true } = (await orca.settings.get().catch(() => ({}))) as { statusBadge?: boolean }
    if (statusBadge === false) {
      lastBadge = { count: null }
      if (deps.onBadge) deps.onBadge(lastBadge)
      else await placeButton(orca, lastBadge).catch(() => undefined)
      return
    }
    const { selected } = await currentAuth()
    if (!selected) {
      lastBadge = { count: null, tooltip: 'Gitea（未检测到登录）' }
    } else {
      try {
        const count = await tasks.pendingReviewCount({ url: selected.url, token: selected.token })
        lastBadge = {
          count,
          tooltip: count > 0 ? `Gitea：${count} 个待你 Review 的 PR` : '打开 Gitea 任务'
        }
      } catch {
        lastBadge = { count: null }
      }
    }
    if (disposed) return
    if (deps.onBadge) deps.onBadge(lastBadge)
    else await placeButton(orca, lastBadge).catch(() => undefined)
  }

  function refreshBadgeSoon(): void {
    if (disposed) return
    if (badgeDebounce !== undefined) clearTimeout(badgeDebounce)
    badgeDebounce = setTimeout(() => {
      badgeDebounce = undefined
      void refreshBadge()
    }, 1_000)
  }

  const done = async (work: Promise<void>) => {
    await work
    return null
  }

  // ---- Auth
  orca.panels.handle('account', () => settle(buildAccountStatus))
  orca.panels.handle('selectLogin', ({ name }) =>
    settle(async () => {
      branchPullCache.clear()
      await orca.storage.set(SELECTED_LOGIN, name)
      const status = await buildAccountStatus()
      orca.panels.post('account.changed', status)
      refreshBadgeSoon()
      return status
    })
  )
  orca.panels.handle('connect', (input) =>
    settle(async () => {
      const candidate = { url: normalizeUrl(input.url), token: input.token.trim() }
      if (!/^[\x21-\x7e]+$/.test(candidate.token)) throw new Error('请输入有效的 token。')
      const login = await gitea.login(candidate)
      branchPullCache.clear()
      // The old address must never be paired with the new token, or the other way around.
      await orca.storage.delete(MANUAL_ACCOUNT)
      await orca.secrets.set(TOKEN, candidate.token)
      await orca.storage.set(MANUAL_ACCOUNT, { url: candidate.url, login } satisfies SavedManual)
      const hostname = new URL(candidate.url).hostname
      await orca.storage.set(SELECTED_LOGIN, `manual:${hostname}`)
      const status = await buildAccountStatus()
      orca.panels.post('account.changed', status)
      refreshBadgeSoon()
      return status
    })
  )
  orca.panels.handle('disconnect', () =>
    settle(async () => {
      branchPullCache.clear()
      await orca.storage.delete(MANUAL_ACCOUNT)
      await orca.secrets.delete(TOKEN)
      const selectedName = await readSelectedName()
      if (selectedName.startsWith('manual:')) await orca.storage.delete(SELECTED_LOGIN)
      const status = await buildAccountStatus()
      orca.panels.post('account.changed', status)
      refreshBadgeSoon()
      return status
    })
  )

  // ---- Orca context
  orca.panels.handle('orcaContext', () => settle(buildOrcaContext))
  orca.panels.handle('openWorkspace', ({ workspaceId }) =>
    settle(async () => {
      await orca.host.call('workspace.open', { workspaceId })
      return null
    })
  )

  // ---- Reads
  orca.panels.handle('repos', () => settle(async () => gitea.repos((await requireServer()).server)))
  orca.panels.handle('tasks', ({ filters, page }) =>
    settle(async () => {
      const { server, login } = await requireServer()
      return tasks.list(server, login, filters, page)
    })
  )
  orca.panels.handle('branchPull', ({ repo, branch, fresh }) =>
    settle(async () => {
      const { server } = await requireServer()
      const key = `${server.url}|${repo.toLowerCase()}|${normalizeBranchRef(branch)}`
      const cached = !fresh ? branchPullCache.get(key) : undefined
      if (cached && Date.now() - cached.at < BRANCH_PULL_TTL_MS) return cached.value
      const value = await tasks.findPullByBranch(server, repo, branch)
      branchPullCache.set(key, { at: Date.now(), value })
      if (branchPullCache.size > 100) {
        const oldest = branchPullCache.keys().next().value
        if (oldest !== undefined) branchPullCache.delete(oldest)
      }
      return value
    })
  )
  orca.panels.handle('task', ({ kind, ...target }) => settle(async () => tasks.detail((await requireServer()).server, kind, target)))
  orca.panels.handle('pullFacts', (target) => settle(async () => tasks.pullFacts((await requireServer()).server, target)))
  orca.panels.handle('diff', (target) => settle(async () => tasks.diff((await requireServer()).server, target)))
  orca.panels.handle('repoFacts', ({ repo }) => settle(async () => tasks.repoFacts((await requireServer()).server, repo)))
  orca.panels.handle('avatar', ({ url }) => settle(async () => tasks.avatar((await requireServer()).server, url)))
  orca.panels.handle('boards', ({ repo }) => settle(async () => tasks.boards((await requireServer()).server, repo)))
  orca.panels.handle('board', ({ repo, id }) => settle(async () => tasks.board((await requireServer()).server, repo, id)))

  // ---- Writes
  orca.panels.handle('createIssue', ({ repo, ...issue }) => settle(async () => tasks.createIssue((await requireServer()).server, repo, issue)))
  orca.panels.handle('editTask', ({ kind, title, body, ...target }) =>
    settle(async () => {
      await tasks.editTask((await requireServer()).server, kind, target, { title, body })
      branchPullCache.clear()
      return null
    })
  )
  orca.panels.handle('comment', ({ body, ...target }) => settle(async () => done(tasks.comment((await requireServer()).server, target, body))))
  orca.panels.handle('setState', ({ kind, state, ...target }) =>
    settle(async () => {
      await tasks.setState((await requireServer()).server, kind, target, state)
      branchPullCache.clear()
      refreshBadgeSoon()
      return null
    })
  )
  orca.panels.handle('setLabels', ({ labels, ...target }) => settle(async () => done(tasks.setLabels((await requireServer()).server, target, labels))))
  orca.panels.handle('setAssignees', ({ assignees, ...target }) => settle(async () => done(tasks.setAssignees((await requireServer()).server, target, assignees))))
  orca.panels.handle('setReviewers', ({ add, remove, ...target }) =>
    settle(async () => {
      await tasks.setReviewers((await requireServer()).server, target, add, remove)
      refreshBadgeSoon()
      return null
    })
  )
  orca.panels.handle('review', ({ event, body, sha, ...target }) =>
    settle(async () => {
      await tasks.review((await requireServer()).server, target, event, body, sha)
      branchPullCache.clear()
      refreshBadgeSoon()
      return null
    })
  )
  orca.panels.handle('merge', ({ repo, number, ...options }) =>
    settle(async () => {
      await tasks.merge((await requireServer()).server, { repo, number }, options)
      branchPullCache.clear()
      refreshBadgeSoon()
      return null
    })
  )

  // ---- Commands & Agent launch
  orca.commands.register('open', () => openSoon(orca, run))
  orca.panels.handle('places', () => settle(() => places(run, orca)))
  orca.panels.handle('launch', (input) =>
    settle(async () => {
      const outcome = await launch(run, input)
      if (input.taskKey && outcome.workspaceId) {
        await saveLink(input.taskKey, outcome.workspaceId, input.taskKind ?? 'pulls').catch(() => undefined)
        pushContextSoon()
      }
      return outcome
    })
  )

  // ---- Live workspace events & periodic badge poll
  for (const eventName of ['workspace.changed', 'workspace.created', 'workspace.removed'] as const) {
    try {
      disposables.push(orca.events.on(eventName, pushContextSoon))
    } catch {
      // Older hosts or test harnesses without this event subscription.
    }
  }

  disposables.push(followButtonSetting(orca, () => lastBadge))
  const pollMs = deps.pollIntervalMs ?? DEFAULT_POLL_MS
  if (pollMs > 0) {
    void refreshBadge()
    badgeTimer = setInterval(() => void refreshBadge(), pollMs)
  }

  const cleanup = () => {
    disposed = true
    if (contextTimer !== undefined) clearTimeout(contextTimer)
    if (badgeDebounce !== undefined) clearTimeout(badgeDebounce)
    if (badgeTimer !== undefined) clearInterval(badgeTimer)
    for (const sub of disposables) {
      try {
        sub.dispose()
      } catch {
        // Ignore cleanup errors.
      }
    }
  }
  return cleanup
}

export default function activate(orca: OrcaWorkerApi): void {
  activeCleanup?.()
  activeCleanup = start(orca, httpsTransport, runOrca)
}

export function deactivate(): void {
  activeCleanup?.()
  activeCleanup = null
}
