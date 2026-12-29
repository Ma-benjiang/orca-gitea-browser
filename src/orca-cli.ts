// Starts agents and opens panels through Orca's native host API and CLI.
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { env, execPath, platform } from 'node:process'
import type { OrcaWorkerApi } from 'orca/worker'
import type { Launch, Place } from './protocol'
import { parseOrcaProjectId } from './tea-auth'

/** Runs the Orca command with these arguments and resolves with what it printed. */
export type Run = (args: string[]) => Promise<string>

export function resolveOrcaCommand(
  plat: string = platform,
  exec: string = execPath,
  environment: Record<string, string | undefined> = env,
  exists: (path: string) => boolean = existsSync
): string {
  const name = plat === 'win32' ? 'orca.exe' : 'orca'
  const candidates: string[] = [join(dirname(exec), 'resources', 'bin', name)]
  if (plat === 'darwin') {
    const parts = exec.split('/')
    for (let i = parts.length - 1; i >= 0; i--) {
      if (parts[i].endsWith('.app')) {
        const appRoot = parts.slice(0, i + 1).join('/') || '/'
        candidates.push(join(appRoot, 'Contents', 'Resources', 'bin', name))
        break
      }
    }
    candidates.push('/Applications/Orca.app/Contents/Resources/bin/orca')
  }
  if (plat === 'win32' && environment.LOCALAPPDATA) {
    candidates.push(join(environment.LOCALAPPDATA, 'Programs', 'orca', 'resources', 'bin', name))
  }
  return candidates.find((path) => exists(path)) ?? name
}

/** No shell takes part, so nothing in a title or a prompt can become a command. */
export const runOrca: Run = (args) =>
  new Promise((resolve, reject) => {
    execFile(
      resolveOrcaCommand(),
      args,
      { timeout: 60_000, maxBuffer: 8 * 1024 * 1024, windowsHide: true, cwd: env.USERPROFILE ?? env.HOME },
      (error, stdout) => {
        // A refusal is printed as JSON too, with the reason.
        if (error && !stdout.includes('{')) reject(new Error(error.code === 'ENOENT' ? '找不到 Orca 的命令行工具。' : 'Orca 命令行未完成。'))
        else resolve(stdout)
      }
    )
  })

/** Robustly parses JSON printed by the CLI, tolerating noisy lines that may contain `{`. */
export function parseCliJson<T>(text: string): T {
  const lines = text.split(/\r?\n/)
  const starts: number[] = []
  let offset = 0
  for (const line of lines) {
    const trimmed = line.trimStart()
    if (trimmed.startsWith('{')) starts.push(offset + (line.length - trimmed.length))
    offset += line.length + 1
  }
  for (let i = starts.length - 1; i >= 0; i--) {
    try {
      return JSON.parse(text.slice(starts[i])) as T
    } catch {
      continue
    }
  }
  const first = text.indexOf('{')
  if (first >= 0) {
    return JSON.parse(text.slice(first)) as T
  }
  throw new Error('无法解析 Orca 命令行的响应。')
}

async function ask<T>(run: Run, args: string[]): Promise<T> {
  const text = await run([...args, '--json'])
  let answer: { ok?: boolean; result?: T; error?: { message?: string } }
  try {
    answer = parseCliJson(text)
  } catch {
    throw new Error('无法解析 Orca 命令行的响应。')
  }
  if (!answer.ok) throw new Error(answer.error?.message ?? 'Orca 拒绝了这个请求。')
  return answer.result as T
}

type RawHost = { id?: string; name?: string; kind?: string }

function hostLabel(hostId: string | null): string {
  if (!hostId || hostId === 'local') return '本机'
  return hostId.replace(/^(ssh|runtime):/, '')
}

export async function places(run: Run, orca?: OrcaWorkerApi): Promise<Place[]> {
  const found: Place[] = []
  const seen = new Set<string>()
  const add = (place: Place) => {
    const key = `${place.host}|${place.type}|${place.id}`
    if (seen.has(key)) return
    seen.add(key)
    found.push(place)
  }

  // Prefer Orca's native host API first (includes local, SSH, runtime, repo keys, and live status).
  if (orca) {
    const [wsRes, projRes] = await Promise.all([
      orca.host.call('workspace.list', { includeStatus: true }).catch(() => null),
      orca.host.call('project.list', {}).catch(() => null)
    ])
    const logins = (await (async () => {
      const { discoverLogins } = await import('./tea-auth')
      return (await discoverLogins()).logins
    })().catch(() => []))
    const projectRepos = new Map<string, string | null>()
    const pathRepoCache = new Map<string, string | null>()
    const detectCached = async (cwd: string): Promise<string | null> => {
      if (pathRepoCache.has(cwd)) return pathRepoCache.get(cwd)!
      const { detectRepoFromCwd } = await import('./tea-auth')
      const hit = logins.length > 0 ? (await detectRepoFromCwd(cwd, logins).catch(() => null))?.repo ?? null : null
      pathRepoCache.set(cwd, hit)
      return hit
    }

    await Promise.all(
      (projRes?.projects ?? []).map(async (proj) => {
        const host = proj.hostId ?? 'local'
        const parsed = parseOrcaProjectId(proj.id)
        let repoKey = parsed?.repo ?? null
        if (!repoKey && host === 'local' && proj.kind === 'git' && proj.path) {
          repoKey = await detectCached(proj.path)
        }
        projectRepos.set(proj.id, repoKey)
        if (proj.kind === 'git' && !proj.hidden) {
          add({
            host,
            hostName: hostLabel(host),
            type: 'repo',
            id: proj.id,
            name: proj.name,
            path: proj.path,
            repoKey
          })
        }
      })
    )
    await Promise.all(
      (wsRes?.workspaces ?? []).map(async (ws) => {
        const host = ws.hostId ?? 'local'
        const parsed = ws.projectId ? parseOrcaProjectId(ws.projectId) : null
        let repoKey = (ws.projectId ? projectRepos.get(ws.projectId) : null) ?? parsed?.repo ?? null
        if (!repoKey && host === 'local' && ws.path) {
          repoKey = await detectCached(ws.path)
        }
        add({
          host,
          hostName: hostLabel(host),
          type: 'workspace',
          id: ws.id,
          name: ws.project ? `${ws.project} · ${ws.name}` : ws.name,
          path: ws.path,
          repoKey,
          branch: ws.branch ? ws.branch.replace(/^refs\/heads\//, '') : null,
          status: ws.status?.state ?? null
        })
      })
    )
  }

  // Also include WSL environments (or fallback when native API unavailable).
  const hosts: { host: string; hostName: string }[] = orca ? [] : [{ host: 'local', hostName: '本机' }]
  const listed = await ask<{ hosts?: RawHost[] }>(run, ['host', 'list', '--include-wsl']).catch(() => ({ hosts: [] as RawHost[] }))
  for (const raw of listed.hosts ?? []) {
    if (raw.kind === 'environment' && raw.name) hosts.push({ host: raw.name, hostName: raw.name })
  }
  const envResults = await Promise.all(
    hosts.map(async (at) => {
      const [worktrees, repos] = await Promise.all([
        ask<{ worktrees?: { id: string; projectId?: string | null; displayName: string; path: string; branch?: string; isArchived?: boolean }[] }>(run, ['worktree', 'list', '--environment', at.host]).catch(() => null),
        ask<{ repos?: { id: string; displayName: string; path: string; kind?: string; gitRemoteIdentity?: { canonicalKey?: string } }[] }>(run, ['repo', 'list', '--environment', at.host]).catch(() => null)
      ])
      const list: Place[] = []
      for (const raw of worktrees?.worktrees ?? []) {
        if (raw.isArchived) continue
        const parsed = parseOrcaProjectId(raw.projectId)
        list.push({
          ...at,
          type: 'workspace',
          id: raw.id,
          name: raw.displayName,
          path: raw.path,
          repoKey: parsed?.repo ?? null,
          branch: raw.branch ? raw.branch.replace(/^refs\/heads\//, '') : null
        })
      }
      for (const raw of repos?.repos ?? []) {
        if (raw.kind === 'folder') continue
        const key = raw.gitRemoteIdentity?.canonicalKey
        const parsed = key ? parseOrcaProjectId(`git:${key}`) : null
        list.push({
          ...at,
          type: 'repo',
          id: raw.id,
          name: raw.displayName,
          path: raw.path,
          repoKey: parsed?.repo ?? null
        })
      }
      return list
    })
  )
  for (const item of envResults.flat()) add(item)
  return found
}

function validBaseBranch(value: string): boolean {
  const trimmed = value.trim()
  return Boolean(trimmed) && !trimmed.startsWith('-') && /^[^\s\x00-\x1f~^:?*[\\]+$/.test(trimmed)
}

export function launchArgs({ place, agent, prompt, name, url, surface, baseBranch }: Launch): string[] {
  if (!/^[a-z][a-z0-9-]*$/.test(agent)) throw new Error('agent 名称不正确。')
  if (!prompt.trim()) throw new Error('请输入给 agent 的指示。')
  if (prompt.length > 12_000) throw new Error('指示过长，请缩短到 12,000 字以内。')
  // A value that starts with a dash would read as an option.
  const text = prompt.trim().replace(/^-/, ' -')
  const surfaceArgs = surface === 'chat' || surface === 'terminal' ? ['--surface', surface] : []
  if (place.type === 'workspace') {
    const wsEnvArgs =
      place.host !== 'local' && !place.host.startsWith('ssh:') && !place.host.startsWith('runtime:')
        ? ['--environment', place.host]
        : []
    return ['agent', 'launch', ...wsEnvArgs, '--agent', agent, ...surfaceArgs, '--prompt', text, '--worktree', `id:${place.id}`, '--focus']
  }
  const envArgs = place.host.startsWith('ssh:') || place.host.startsWith('runtime:')
    ? ['--host', place.host]
    : ['--environment', place.host]
  const safe = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'gitea'
  const selector = place.id.startsWith('git:') ? ['--project', place.id] : ['--repo', `id:${place.id}`]
  const baseArgs = baseBranch && validBaseBranch(baseBranch) ? ['--base-branch', baseBranch.trim()] : []
  return ['worktree', 'create', ...envArgs, '--agent', agent, ...surfaceArgs, '--prompt', text, ...selector, ...baseArgs, '--name', safe, '--reference', url, '--activate']
}

export async function launch(run: Run, input: Launch): Promise<{ workspaceId: string | null }> {
  const result = await ask<{
    id?: string
    worktree?: { id?: string }
    workspaceId?: string
  }>(run, launchArgs(input))
  const workspaceId =
    result?.worktree?.id ??
    result?.workspaceId ??
    result?.id ??
    (input.place.type === 'workspace' ? input.place.id : null)
  return { workspaceId: typeof workspaceId === 'string' && workspaceId ? workspaceId : null }
}

export type WslWorkspace = { host: string; id: string; path: string; files: string }

/** The WSL workspace used last, with the network path this computer reaches its files by. */
export async function recentWsl(run: Run): Promise<WslWorkspace | null> {
  const { hosts = [] } = await ask<{ hosts?: RawHost[] }>(run, ['host', 'list', '--include-wsl'])
  const found = await Promise.all(
    hosts.map(async ({ id = '', name = '' }) => {
      const distro = /^wsl:([\w.-]+)$/.exec(id)?.[1]
      if (!distro) return []
      const { worktrees = [] } = await ask<{ worktrees?: { id: string; path: string; isArchived?: boolean; lastActivityAt?: number }[] }>(run, ['worktree', 'list', '--environment', name]).catch(() => ({ worktrees: [] }))
      return worktrees
        .filter((raw) => !raw.isArchived && raw.path.startsWith('/'))
        .map((raw) => ({ host: name, id: raw.id, path: raw.path, files: `\\\\wsl.localhost\\${distro}${raw.path.replace(/\//g, '\\')}`, at: raw.lastActivityAt ?? 0 }))
    })
  )
  const [latest] = found.flat().sort((a, b) => b.at - a.at)
  return latest ? { host: latest.host, id: latest.id, path: latest.path, files: latest.files } : null
}

export async function openInWsl(run: Run, { host, id }: WslWorkspace, file: string): Promise<void> {
  await ask(run, ['file', 'open', file, '--worktree', `id:${id}`, '--environment', host, '--focus'])
}

let cachedPluginKey: string | null = null

export function resetPluginKeyCache(): void {
  cachedPluginKey = null
}

/** Shows the sidebar panel, whichever workspace is on screen. Caches pluginKey to avoid an extra CLI spawn. */
export async function openPanel(run: Run): Promise<void> {
  if (!cachedPluginKey) {
    const listed = await ask<{ plugins?: { pluginKey: string }[] }>(run, ['plugin', 'list'])
    const key = listed.plugins?.find(({ pluginKey }) => pluginKey.endsWith('.gitea-browser'))?.pluginKey
    if (!key) throw new Error('找不到这个插件的侧边栏面板。')
    cachedPluginKey = key
  }
  try {
    await ask(run, ['plugin', 'open', cachedPluginKey, '--panel', 'gitea'])
  } catch {
    cachedPluginKey = null
    const listed = await ask<{ plugins?: { pluginKey: string }[] }>(run, ['plugin', 'list'])
    const key = listed.plugins?.find(({ pluginKey }) => pluginKey.endsWith('.gitea-browser'))?.pluginKey
    if (!key) throw new Error('找不到这个插件的侧边栏面板。')
    cachedPluginKey = key
    await ask(run, ['plugin', 'open', cachedPluginKey, '--panel', 'gitea'])
  }
}
