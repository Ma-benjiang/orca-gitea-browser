// What the list and the detail page both draw, and the calls behind it.
import type { Check, CheckState, Label, OrcaWorkspace, PullFacts, RepoFacts, Result, Reviewer, Target, Task, User, Verdict } from '../src/protocol'
import { btn, type Child, el, icon, toast } from './dom'
import { type Inline, parse } from './markdown'

export async function ask<T>(request: Promise<Result<T>>): Promise<Result<T>> {
  try {
    return await request
  } catch (cause) {
    return { ok: false, error: cause instanceof Error ? cause.message : 'Orca 无法执行这个请求。' }
  }
}

export function openExternal(url: string): void {
  if (!/^(https?:|mailto:)/i.test(url)) {
    toast('已阻止不安全的外部链接。', true)
    return
  }
  void orca.shell?.openExternal(url).catch((cause: unknown) => toast(cause instanceof Error ? cause.message : '无法打开浏览器。', true))
}

export async function copy(text: string, message = '已复制链接'): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    // The frame may not be allowed to use the clipboard API; a selection still copies.
    const area = el('textarea', { value: text })
    document.body.append(area)
    area.select()
    const copied = document.execCommand('copy')
    area.remove()
    if (!copied) return toast(`无法复制。内容：${text}`, true)
  }
  toast(message)
}

export const keyOf = ({ repo, number }: Target) => `${repo}#${number}`
export const shortRepoName = (repo: string) => (repo.includes('/') ? repo.split('/')[1] : repo)
export const fullTime = (at: number) => (Number.isFinite(at) ? new Date(at).toLocaleString(orca.locale, { dateStyle: 'medium', timeStyle: 'short' }) : '')

const DEFAULT_BRANCHES = new Set(['main', 'master', 'head'])

export function normalizeBranchRef(raw: string | null | undefined): string {
  if (!raw) return ''
  let s = raw.trim()
  const colon = s.indexOf(':')
  if (colon >= 0) s = s.slice(colon + 1)
  if (s.startsWith('refs/heads/')) s = s.slice('refs/heads/'.length)
  return s.trim().toLowerCase()
}

export function isImplicitMatchBranch(raw: string | null | undefined): boolean {
  const norm = normalizeBranchRef(raw)
  return Boolean(norm && !DEFAULT_BRANCHES.has(norm))
}

export function relativeTime(at: number, now = Date.now()): string {
  if (!Number.isFinite(at)) return ''
  const seconds = Math.round((at - now) / 1000)
  const units: [Intl.RelativeTimeFormatUnit, number][] = [['year', 31_536_000], ['month', 2_592_000], ['day', 86_400], ['hour', 3_600], ['minute', 60]]
  const [unit, size] = units.find(([, length]) => Math.abs(seconds) >= length) ?? ['second', 1]
  return new Intl.RelativeTimeFormat(orca.locale, { numeric: 'auto', style: 'short' }).format(Math.trunc(seconds / size), unit)
}

export function shortRelativeTime(at: number, now = Date.now()): string {
  if (!Number.isFinite(at)) return ''
  const seconds = Math.max(0, Math.round((now - at) / 1000))
  if (seconds < 60) return '刚刚'
  const units: [number, string][] = [[31_536_000, 'y'], [2_592_000, 'mo'], [86_400, 'd'], [3_600, 'h'], [60, 'm']]
  const [size, suffix] = units.find(([length]) => seconds >= length) ?? [60, 'm']
  return `${Math.max(1, Math.trunc(seconds / size))}${suffix}`
}

// ---- Remembered answers
const repoFacts = new Map<string, Promise<Result<RepoFacts>>>()
export function factsOf(repo: string): Promise<Result<RepoFacts>> {
  let known = repoFacts.get(repo)
  if (!known) {
    known = ask(orca.plugin.request('repoFacts', { repo }))
    repoFacts.set(repo, known)
    void known.then((answer) => answer.ok || repoFacts.delete(repo))
  }
  return known
}

const pictures = new Map<string, Promise<string | null>>()
export function forget(): void {
  repoFacts.clear()
  pictures.clear()
}

/** Runs at most `limit` jobs at once, so a page of rows does not flood the server. */
export function limiter(limit: number): <T>(job: () => Promise<T>) => Promise<T> {
  let active = 0
  const waiting: (() => void)[] = []
  return async (job) => {
    if (active >= limit) await new Promise<void>((resolve) => waiting.push(resolve))
    else active++
    try {
      return await job()
    } finally {
      const next = waiting.shift()
      if (next) next()
      else active--
    }
  }
}
const pictureQueue = limiter(4)

export function avatar(user: User, size = 20): HTMLElement {
  const node = el('span', { className: 'avatar', title: user.name ? `${user.name} (${user.login})` : user.login }, user.login.slice(0, 1).toUpperCase())
  node.style.width = node.style.height = `${size}px`
  if (user.avatar) {
    let picture = pictures.get(user.avatar)
    if (!picture) {
      picture = pictureQueue(async () => {
        const answer = await ask(orca.plugin.request('avatar', { url: user.avatar }))
        return answer.ok ? answer.value : null
      })
      pictures.set(user.avatar, picture)
    }
    void picture.then((src) => src && node.replaceChildren(el('img', { src, alt: '' })))
  }
  return node
}

export const avatars = (users: User[], size = 20) => el('span', 'avatars', ...users.slice(0, 4).map((user) => avatar(user, size)), users.length > 4 && el('span', 'muted', `+${users.length - 4}`))

// ---- Live Orca Workspace Pill
export function workspacePill(ws: OrcaWorkspace, subtle = false, onOpen?: () => void, isCurrent = false): HTMLButtonElement {
  const state = ws.status?.state ?? 'inactive'
  let tone = 'muted'
  let label = subtle ? '工作区' : ws.name || '打开工作区'
  if (isCurrent) {
    if (state === 'working') {
      tone = 'accent'
      label = subtle ? '当前·运行中' : '当前工作区 · 运行中'
    } else if (state === 'permission') {
      tone = 'warn'
      label = subtle ? '当前·待确认' : '当前工作区 · 待确认'
    } else if (state === 'done') {
      tone = 'good'
      label = subtle ? '当前·已完成' : '当前工作区 · 已完成'
    } else {
      tone = 'good'
      label = subtle ? '当前工作区' : `当前 · ${ws.name || '工作区'}`
    }
  } else if (state === 'working') {
    tone = 'accent'
    label = subtle ? '运行中' : 'Agent 运行中'
  } else if (state === 'permission') {
    tone = 'warn'
    label = subtle ? '待确认' : '等待确认'
  } else if (state === 'done') {
    tone = 'good'
    label = subtle ? '已完成' : '已完成'
  }
  const branchHint = ws.branch ? ` (${ws.branch})` : ''
  const tooltip = isCurrent
    ? `当前 Orca 工作区：${ws.project ? `${ws.project} · ` : ''}${ws.name}${branchHint}`
    : `切换到 Orca 工作区：${ws.project ? `${ws.project} · ` : ''}${ws.name}${branchHint}`
  const node = btn(label, {
    className: `ws-pill tone-${tone} ${isCurrent ? 'is-current ' : ''}${state === 'working' ? 'pulse' : ''}`.trim(),
    label: tooltip,
    onclick: () => {
      if (onOpen) onOpen()
      else void ask(orca.plugin.request('openWorkspace', { workspaceId: ws.id })).then((res) => !res.ok && toast(res.error, true))
    }
  })
  node.prepend(el('i', 'ws-dot'))
  node.append(icon('arrow-up-right', 11))
  return node
}

// ---- States
export type Tone = 'open' | 'merged' | 'closed' | 'draft'
export const toneOf = (task: Pick<Task, 'merged' | 'state' | 'draft'>): Tone => (task.merged ? 'merged' : task.state !== 'open' ? 'closed' : task.draft ? 'draft' : 'open')
export const TONE_TEXT: Record<Tone, string> = { open: 'Open', merged: '已合并', closed: '已关闭', draft: 'Draft' }
export const isPull = (task: Pick<Task, 'url' | 'isPull'>) => (typeof task.isPull === 'boolean' ? task.isPull : /\/pulls\/\d+$/.test(task.url))

export function stateIcon(task: Pick<Task, 'url' | 'isPull' | 'merged' | 'state' | 'draft'>, size = 12): SVGSVGElement {
  const tone = toneOf(task)
  if (!isPull(task)) return icon(tone === 'open' ? 'circle-dot' : 'circle-check', size)
  return icon(tone === 'merged' ? 'git-merge' : tone === 'draft' ? 'git-pull-request-draft' : 'git-pull-request', size)
}
export const stateBadge = (task: Task) => el('span', `badge tone-${toneOf(task)}`, stateIcon(task), TONE_TEXT[toneOf(task)])

export function labelChip({ name, color }: Label): HTMLElement {
  const chip = el('span', { className: 'chip', title: name }, el('i'), el('span', 'truncate', name))
  const hex = color.replace(/^#/, '')
  if (/^[0-9a-f]{6}$/i.test(hex)) {
    const [red, green, blue] = [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16))
    chip.style.setProperty('--c', `#${hex}`)
    // Filled labels, as Gitea draws them, need text that stays readable on any colour.
    chip.style.setProperty('--ct', red * 0.299 + green * 0.587 + blue * 0.114 > 150 ? '#1b1c1d' : '#fff')
  }
  return chip
}

export function labelDot({ name, color }: Label): HTMLElement {
  const node = el('span', { className: 'label-dot', title: name }, el('i'), el('span', 'truncate', name))
  const hex = color.replace(/^#/, '')
  if (/^[0-9a-f]{6}$/i.test(hex)) node.style.setProperty('--c', `#${hex}`)
  return node
}

export const VERDICT: Record<Verdict, { text: string; icon: string; tone: string }> = {
  approved: { text: '已批准', icon: 'circle-check', tone: 'good' },
  changes: { text: '需修改', icon: 'circle-x', tone: 'bad' },
  commented: { text: '已评论', icon: 'message-square', tone: 'muted' },
  waiting: { text: '待审', icon: 'clock', tone: 'warn' }
}

export function reviewSummary(reviewers: Reviewer[]): { text: string; icon: string; tone: string; empty: boolean } {
  if (reviewers.length === 0) return { text: '无', icon: 'circle-minus', tone: 'muted', empty: true }
  const has = (verdict: Verdict) => reviewers.some((entry) => entry.verdict === verdict)
  const verdict: Verdict | null = has('changes') ? 'changes' : has('waiting') ? 'waiting' : has('approved') ? 'approved' : has('commented') ? 'commented' : null
  return verdict ? { ...VERDICT[verdict], empty: false } : { text: '无', icon: 'circle-minus', tone: 'muted', empty: true }
}

export const CHECK: Record<CheckState, { text: string; icon: string; tone: string }> = {
  success: { text: '通过', icon: 'circle-check', tone: 'good' },
  failure: { text: '失败', icon: 'circle-x', tone: 'bad' },
  pending: { text: '运行中', icon: 'clock', tone: 'warn' },
  skipped: { text: '已跳过', icon: 'circle-minus', tone: 'muted' }
}

export function checkSummary(checks: Check[]): { text: string; icon: string; tone: string; empty: boolean } {
  const count = (state: CheckState) => checks.filter((check) => check.state === state).length
  if (checks.length === 0) return { text: '无', icon: 'circle-minus', tone: 'muted', empty: true }
  if (count('failure')) return { ...CHECK.failure, text: `${count('failure')} 失败`, empty: false }
  if (count('pending')) return { ...CHECK.pending, text: `${count('pending')} 运行中`, empty: false }
  if (count('success')) return { ...CHECK.success, text: `${count('success')} 通过`, empty: false }
  return { ...CHECK.skipped, text: `${count('skipped')} 已跳过`, empty: false }
}

export function mergeSummary(task: Pick<Task, 'merged' | 'state' | 'draft'>, facts: PullFacts): { text: string; tone: string; ready: boolean } {
  const tone = toneOf(task)
  if (tone === 'merged') return { text: '已合并', tone: 'merged', ready: false }
  if (tone === 'closed') return { text: '已关闭', tone: 'closed', ready: false }
  if (tone === 'draft') return { text: '草稿', tone: 'muted', ready: false }
  return facts.mergeable ? { text: '可合并', tone: 'good', ready: true } : { text: '不可合并', tone: 'warn', ready: false }
}

export const delta = (facts: PullFacts) => [el('span', 'good num', `+${facts.additions}`), el('span', 'bad num', `−${facts.deletions}`)]

// ---- Markdown, as text nodes only
function inline(content: Inline[]): Node[] {
  return content.map((part) => {
    if (part.kind === 'link') {
      const { text, url } = part
      const link = el('a', { textContent: text, title: url, href: url })
      link.addEventListener('click', (event) => {
        event.preventDefault()
        openExternal(url)
      })
      return link
    }
    if (part.kind === 'text') return document.createTextNode(part.text)
    if (part.kind === 'code') return el('code', { textContent: part.text })
    if (part.kind === 'bold') return el('strong', { textContent: part.text })
    if (part.kind === 'italic') return el('em', { textContent: part.text })
    return el('del', { textContent: part.text })
  })
}

export function markdown(source: string): HTMLElement {
  const blocks: Child[] = parse(source).map((block) => {
    if (block.kind === 'rule') return el('hr')
    if (block.kind === 'code') {
      const copyBtn = btn(null, {
        icon: 'copy',
        className: 'ghost square small',
        label: '复制代码',
        onclick: () => void copy(block.text, '已复制代码')
      })
      return el(
        'div',
        'code-block',
        el('div', 'code-head', el('span', 'muted', block.lang || 'text'), copyBtn),
        el('pre', {}, el('code', { textContent: block.text }))
      )
    }
    if (block.kind === 'table')
      return el('div', 'table-wrap', el('table', {}, ...block.rows.map((row, index) => el('tr', {}, ...row.map((cell) => el(index === 0 ? 'th' : 'td', {}, ...inline(cell)))))))
    if (block.kind === 'item') {
      const node = el('div', { className: 'li' }, el('span', { className: 'li-mark', textContent: block.mark }), el('span', {}, ...inline(block.content)))
      node.style.marginLeft = `${block.depth * 18}px`
      return node
    }
    if (block.kind === 'heading') {
      const tag = (['h1', 'h2', 'h3', 'h4'] as const)[Math.min(3, Math.max(0, block.level - 1))]
      return el(tag, {}, ...inline(block.content))
    }
    return el(block.kind === 'quote' ? 'blockquote' : 'p', {}, ...inline(block.content))
  })
  return el('div', 'md', ...blocks)
}
