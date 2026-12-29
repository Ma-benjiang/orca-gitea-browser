// Auto-discovers Gitea logins from local `tea` CLI config and environment variables,
// and resolves Gitea repositories from Orca project IDs or git remote URLs.
import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { env as processEnv, platform as processPlatform } from 'node:process'
import { normalizeUrl, repoPath } from './gitea'
import type { AccountSource } from './protocol'

export interface ResolvedLogin {
  name: string
  url: string
  login: string
  token: string
  sshHost: string
  isDefault: boolean
  source: AccountSource
}

export interface ManualCredentials {
  url: string
  login: string
  token: string
}

export interface DiscoveryResult {
  logins: ResolvedLogin[]
  checkedPaths: string[]
}

export interface TeaConfigEntry {
  name: string
  url: string
  token: string
  user: string
  sshHost: string
  isDefault: boolean
}

export function teaConfigPaths(
  platform: string = processPlatform,
  env: Record<string, string | undefined> = processEnv,
  home: string = homedir()
): string[] {
  const candidates: string[] = []
  if (platform === 'darwin') {
    candidates.push(join(home, 'Library', 'Application Support', 'tea', 'config.yml'))
    if (env.XDG_CONFIG_HOME) candidates.push(join(env.XDG_CONFIG_HOME, 'tea', 'config.yml'))
    candidates.push(join(home, '.config', 'tea', 'config.yml'))
  } else if (platform === 'win32') {
    if (env.APPDATA) candidates.push(join(env.APPDATA, 'tea', 'config.yml'))
    candidates.push(join(home, '.config', 'tea', 'config.yml'))
  } else {
    if (env.XDG_CONFIG_HOME) candidates.push(join(env.XDG_CONFIG_HOME, 'tea', 'config.yml'))
    candidates.push(join(home, '.config', 'tea', 'config.yml'))
  }
  return [...new Set(candidates)]
}

export function hostEnvVarName(host: string): string {
  return `GITEA_TOKEN_${host.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`
}

function unquoteYaml(raw: string): string {
  const trimmed = raw.trim()
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed
      .slice(1, -1)
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\')
  }
  if (trimmed.length >= 2 && trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).replace(/''/g, "'")
  }
  return trimmed
}

function splitKeyValue(line: string): [string, string] | null {
  const idx = line.indexOf(':')
  if (idx === -1) return null
  const key = line.slice(0, idx).trim()
  if (!/^[a-zA-Z0-9_-]+$/.test(key)) return null
  const value = unquoteYaml(line.slice(idx + 1))
  return [key, value]
}

function validToken(token: string): boolean {
  const trimmed = token.trim()
  return trimmed.length > 0 && /^[\x21-\x7e]+$/.test(trimmed)
}

/** Parses the `logins:` list of a `tea` CLI `config.yml` without external YAML dependencies. */
export function parseTeaConfig(yamlText: string): TeaConfigEntry[] {
  const lines = yamlText.replace(/\r\n?/g, '\n').split('\n')
  const rawItems: Record<string, string>[] = []
  let inLogins = false
  let current: Record<string, string> | null = null
  let itemIndent = -1

  for (const rawLine of lines) {
    const trimmed = rawLine.trim()
    if (!trimmed || trimmed.startsWith('#')) continue

    const indent = rawLine.length - rawLine.trimStart().length
    if (indent === 0) {
      if (inLogins) break
      if (/^logins\s*:/.test(trimmed)) inLogins = true
      continue
    }

    if (!inLogins) continue

    if (trimmed.startsWith('- ')) {
      if (current) rawItems.push(current)
      current = {}
      itemIndent = indent
      const pair = splitKeyValue(trimmed.slice(2).trim())
      if (pair) current[pair[0]] = pair[1]
      continue
    }

    if (trimmed === '-') {
      if (current) rawItems.push(current)
      current = {}
      itemIndent = indent
      continue
    }

    if (current && indent > itemIndent) {
      const pair = splitKeyValue(trimmed)
      if (pair) current[pair[0]] = pair[1]
    }
  }
  if (current) rawItems.push(current)

  const entries: TeaConfigEntry[] = []
  for (const item of rawItems) {
    if (!item.url) continue
    let normalized: string
    try {
      normalized = normalizeUrl(item.url)
    } catch {
      continue
    }
    const hostname = new URL(normalized).hostname
    entries.push({
      name: item.name || hostname,
      url: normalized,
      token: item.token ?? '',
      user: item.user ?? '',
      sshHost: (item.ssh_host || hostname).toLowerCase(),
      isDefault: item.default?.toLowerCase() === 'true'
    })
  }
  return entries
}

export async function discoverLogins(
  options: {
    configPaths?: string[]
    readFileFn?: (path: string) => Promise<string>
    env?: Record<string, string | undefined>
    manual?: ManualCredentials | null
  } = {}
): Promise<DiscoveryResult> {
  const checkedPaths = options.configPaths ?? teaConfigPaths()
  const readFn = options.readFileFn ?? ((path: string) => readFile(path, 'utf8'))
  const env = options.env ?? processEnv

  let teaEntries: TeaConfigEntry[] = []
  for (const path of checkedPaths) {
    try {
      const text = await readFn(path)
      const parsed = parseTeaConfig(text)
      teaEntries = parsed
      if (parsed.length > 0) break
    } catch {
      continue
    }
  }

  const logins: ResolvedLogin[] = []
  const seenUrls = new Set<string>()

  for (const entry of teaEntries) {
    const hostname = new URL(entry.url).hostname
    const envToken = env[hostEnvVarName(hostname)]?.trim() ?? ''
    const teaToken = entry.token.trim()

    if (validToken(envToken)) {
      logins.push({
        name: entry.name,
        url: entry.url,
        login: entry.user,
        token: envToken,
        sshHost: entry.sshHost,
        isDefault: entry.isDefault,
        source: 'env'
      })
      seenUrls.add(entry.url)
    } else if (validToken(teaToken)) {
      logins.push({
        name: entry.name,
        url: entry.url,
        login: entry.user,
        token: teaToken,
        sshHost: entry.sshHost,
        isDefault: entry.isDefault,
        source: 'tea'
      })
      seenUrls.add(entry.url)
    }
  }

  // Fallback: bare GITEA_URL + GITEA_TOKEN environment variables.
  const rawEnvUrl = env.GITEA_URL?.trim() ?? ''
  const rawEnvToken = env.GITEA_TOKEN?.trim() ?? ''
  if (rawEnvUrl && validToken(rawEnvToken)) {
    try {
      const url = normalizeUrl(rawEnvUrl)
      if (!seenUrls.has(url)) {
        const hostname = new URL(url).hostname
        logins.push({
          name: hostname,
          url,
          login: '',
          token: rawEnvToken,
          sshHost: hostname.toLowerCase(),
          isDefault: false,
          source: 'env'
        })
        seenUrls.add(url)
      }
    } catch {
      // Ignore invalid GITEA_URL.
    }
  }

  // Fallback: manual connection saved in Orca secrets.
  const manual = options.manual
  if (manual && manual.url && validToken(manual.token)) {
    try {
      const url = normalizeUrl(manual.url)
      if (!seenUrls.has(url)) {
        const hostname = new URL(url).hostname
        logins.push({
          name: `manual:${hostname}`,
          url,
          login: manual.login,
          token: manual.token.trim(),
          sshHost: hostname.toLowerCase(),
          isDefault: logins.length === 0,
          source: 'manual'
        })
      }
    } catch {
      // Ignore invalid manual URL.
    }
  }

  return { logins, checkedPaths }
}

export function selectLogin(logins: ResolvedLogin[], selectedLogin: string): ResolvedLogin | null {
  const wanted = selectedLogin.trim()
  if (wanted) {
    const matched = logins.find((entry) => entry.name === wanted || entry.url === wanted)
    if (matched) return matched
  }
  return logins.find((entry) => entry.isDefault) ?? logins[0] ?? null
}

function validateRepoSegments(path: string): string | null {
  const cleaned = path.replace(/\.git$/i, '').replace(/\/+$/, '')
  const segments = cleaned.split('/').filter(Boolean)
  if (segments.length < 2) return null
  const candidate = `${segments[segments.length - 2]}/${segments[segments.length - 1]}`
  try {
    repoPath(candidate)
    return candidate
  } catch {
    return null
  }
}

/** Parses Orca's canonical projectId, e.g. `git:git.example.com/owner/repo`. */
export function parseOrcaProjectId(projectId: string | null | undefined): { host: string; repo: string } | null {
  if (!projectId) return null
  const trimmed = projectId.trim()
  if (!trimmed.startsWith('git:')) return null
  const rest = trimmed.slice(4)
  const slash = rest.indexOf('/')
  if (slash <= 0) return null
  const host = rest.slice(0, slash).toLowerCase()
  const repo = validateRepoSegments(rest.slice(slash + 1))
  if (!host || !repo) return null
  return { host, repo }
}

export function parseGitRemoteUrl(remoteUrl: string): { host: string; repo: string } | null {
  const trimmed = remoteUrl.trim()
  if (!trimmed) return null

  let host = ''
  let path = ''

  // SCP-style SSH: git@host:owner/repo.git
  const scp = /^(?:[^@/\s]+@)?([a-zA-Z0-9.-]+):(.+)$/.exec(trimmed)
  if (scp && !trimmed.includes('://')) {
    host = scp[1]
    path = scp[2]
  } else {
    try {
      const parsed = new URL(trimmed)
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:' && parsed.protocol !== 'ssh:') {
        return null
      }
      host = parsed.hostname
      path = parsed.pathname.replace(/^\/+/, '')
    } catch {
      return null
    }
  }

  const repo = validateRepoSegments(path)
  if (!host || !repo) return null
  return { host: host.toLowerCase(), repo }
}

export function matchHostToLogins(host: string, logins: ResolvedLogin[]): ResolvedLogin | null {
  const wanted = host.toLowerCase()
  return (
    logins.find((entry) => {
      try {
        return new URL(entry.url).hostname.toLowerCase() === wanted || entry.sshHost.toLowerCase() === wanted
      } catch {
        return entry.sshHost.toLowerCase() === wanted
      }
    }) ?? null
  )
}

function runGit(args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      'git',
      args,
      { timeout: 3_000, maxBuffer: 256 * 1024, windowsHide: true },
      (error, stdout) => {
        if (error) reject(error)
        else resolve(stdout)
      }
    )
  })
}

export async function detectRepoFromCwd(
  cwd: string,
  logins: ResolvedLogin[]
): Promise<{ repo: string; loginName: string | null } | null> {
  if (!cwd.trim() || logins.length === 0) return null

  let remoteUrl = ''
  try {
    remoteUrl = (await runGit(['-C', cwd, 'remote', 'get-url', 'origin'])).trim()
  } catch {
    try {
      const all = await runGit(['-C', cwd, 'remote', '-v'])
      const firstFetch = all.split('\n').find((line) => line.includes('(fetch)'))
      if (firstFetch) remoteUrl = firstFetch.trim().split(/\s+/)[1] ?? ''
    } catch {
      return null
    }
  }

  const parsed = parseGitRemoteUrl(remoteUrl)
  if (!parsed) return null

  const matched = matchHostToLogins(parsed.host, logins)
  if (!matched) return null

  return { repo: parsed.repo, loginName: matched.name }
}
