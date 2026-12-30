// Gitea Browser for Orca: zero-config `tea` CLI discovery, live workspace linking,
// Split View / Table View on wide tabs, calm 2-line Feed in narrow sidebars, and full keyboard nav.
import type { AccountStatus, Board, Check, Filters, Kind, OrcaContext, OrcaWorkspace, PullFacts, Result, Task, TaskPage } from '../src/protocol'
import { type DetailPage, detailPage, type Tab } from './detail'
import { editAssignees, editReviewers, mergeMenu, newIssue, startAgent } from './dialogs'
import { btn, type Child, closePopover, el, icon, menu, modKey, nodes, picker, popover, toast } from './dom'
import { ask, avatar, avatars, checkSummary, copy, delta, factsOf, forget, fullTime, isImplicitMatchBranch, isPull, keyOf, labelChip, labelDot, limiter, mergeSummary, normalizeBranchRef, openExternal, relativeTime, reviewSummary, shortRelativeTime, shortRepoName, stateBadge, stateIcon, toneOf, workspacePill } from './parts'
import { blank, formatQuery, pageNumbers, parseQuery, PEOPLE } from './query'
import { resolveSkin, type Skin, SKINS } from './skins'
import { css } from './style'

document.head.append(el('style', { textContent: css }))

const VIEW = 'tasks'
const SKIN = 'skin'
const SPLIT_MIN = 1040
const NARROW_MAX = 760
const TABLE_MODE_KEY = 'viewMode'

type Page = Kind | 'projects'
type ViewMode = 'split' | 'table'
type View = { page: Page; repo: string | null; queries: Record<Kind, string>; board: number | null; mode: ViewMode }

const isEditorTab = Boolean(orca.document && 'getViewState' in orca.document)
let view: View = { page: 'pulls', repo: null, queries: { pulls: 'is:pr is:open', issues: 'is:issue is:open' }, board: null, mode: 'split' }
let accountStatus: AccountStatus = { active: null, logins: [], checkedPaths: [] }
let orcaCtx: OrcaContext | null = null
let repos: string[] = []
let autoRepoEnabled = true
let repoOverride: string | null | undefined = undefined
let pageNumber = 1
let turn = 0
let currentItems: Task[] = []
let lastTaskPage: TaskPage | null = null
let selectedKey: string | null = null
let detailExpanded = false
let openDetail: DetailPage | null = null
let openTask: Task | null = null
let signedInKey: string | null | undefined = undefined
let lastWidth = window.innerWidth

type FocusedBanner = {
  task: Task
  checks: Check[]
  branch: string
  wsName: string
  source: 'link' | 'branch'
}

const facts = new Map<string, Promise<Result<PullFacts>>>()
const queue = limiter(6)
let rowObserver: IntersectionObserver | null = null
let rowUpdaters: (() => void)[] = []
let focusedBanner: FocusedBanner | null = null
let focusedLookupTurn = 0
let focusedLookupKey = ''

const kindNow = (): Kind => (view.page === 'issues' ? 'issues' : 'pulls')
const autoDetectedRepo = () => (autoRepoEnabled ? orcaCtx?.focused?.repo ?? null : null)
const effectiveRepo = (): string | null => (repoOverride !== undefined ? repoOverride : (autoDetectedRepo() ?? view.repo))
const isSplitNow = () => !isNarrowNow() && window.innerWidth >= SPLIT_MIN && view.page !== 'projects' && view.mode === 'split' && !detailExpanded
const isNarrowNow = () => window.innerWidth < NARROW_MAX

const filtersNow = (): Filters => {
  const filters = parseQuery(view.queries[kindNow()], kindNow())
  return { ...filters, repo: filters.repo ?? effectiveRepo() }
}

function closeDetail(): void {
  openDetail?.close()
  openDetail = null
  openTask = null
  detailExpanded = false
}

function save(next: Partial<View>): void {
  view = { ...view, ...next }
  if (isEditorTab && orca.document && 'setViewState' in orca.document) {
    try {
      orca.document.setViewState(view)
      return
    } catch {
      // Fall back to shared storage if rejected.
    }
  }
  void orca.storage.set(VIEW, view).catch(() => undefined)
}

function setQuery(query: string): void {
  save({ queries: { ...view.queries, [kindNow()]: query } })
  pageNumber = 1
  drawToolbar()
  void load()
}
const setFilters = (next: Partial<Filters>) => setQuery(formatQuery({ ...parseQuery(view.queries[kindNow()], kindNow()), ...next }))

// ---- Theme & Orca editor typography sync
let skin: Skin = 'orca'
const wear = () => (document.body.dataset.skin = resolveSkin(skin, document.documentElement.classList.contains('dark')))

function applyTypography(typo: { cssFontFamily?: string; fontSize?: number; lineHeight?: number; fontLigatures?: boolean } | null | undefined): void {
  if (!typo) return
  const root = document.documentElement.style
  if (typo.cssFontFamily) root.setProperty('--code-font', typo.cssFontFamily)
  if (typeof typo.fontSize === 'number' && typo.fontSize > 0) root.setProperty('--code-size', `${Math.max(10, Math.min(20, typo.fontSize - 1))}px`)
  if (typeof typo.lineHeight === 'number' && typo.lineHeight > 0) root.setProperty('--code-lh', String(typo.lineHeight))
  root.setProperty('--code-ligatures', typo.fontLigatures ? 'normal' : 'none')
}

// ---- Orca workspace lookup helpers
function findLinkedWorkspace(task: Task, headBranch?: string | null, headRepo?: string | null): OrcaWorkspace | null {
  if (!orcaCtx) return null
  const byId = new Map(orcaCtx.workspaces.map((ws) => [ws.id, ws]))
  const direct = orcaCtx.links[keyOf(task)]?.workspaceId
  if (direct && byId.has(direct)) return byId.get(direct)!
  if (focusedBanner && keyOf(focusedBanner.task) === keyOf(task) && orcaCtx.focused?.workspaceId) {
    const hit = byId.get(orcaCtx.focused.workspaceId)
    if (hit) return hit
  }
  const branch = normalizeBranchRef(headBranch ?? task.headBranch)
  if (!branch || !isImplicitMatchBranch(branch)) return null
  const targetRepo = (headRepo ?? task.headRepo ?? task.repo).toLowerCase()
  const targetShort = shortRepoName(targetRepo).toLowerCase()
  const matches = orcaCtx.workspaces.filter((ws) => {
    if (normalizeBranchRef(ws.branch) !== branch) return false
    if (ws.repo) return ws.repo.toLowerCase() === targetRepo
    return ws.project.toLowerCase() === targetShort
  })
  if (matches.length === 0) return null
  return matches.find((ws) => ws.id === orcaCtx!.focused?.workspaceId) ?? matches[0]
}

function focusedLinkedTaskRef(): { repo: string; number: number; kind: Kind } | null {
  const wsId = orcaCtx?.focused?.workspaceId
  if (!wsId || !orcaCtx) return null
  for (const [k, link] of Object.entries(orcaCtx.links)) {
    if (link.workspaceId !== wsId) continue
    const match = /^([\w.-]+\/[\w.-]+)#([1-9]\d*)$/.exec(k)
    if (match) return { repo: match[1], number: Number(match[2]), kind: link.kind }
  }
  return null
}

function openWorkspaceById(workspaceId: string): void {
  void ask(orca.plugin.request('openWorkspace', { workspaceId })).then((res) => !res.ok && toast(res.error, true))
}

// ---- Header & Account / Appearance Popover
const repoButton = btn('全部仓库', {
  icon: 'folder-git-2',
  after: 'chevron-down',
  className: 'ghost repo-btn',
  label: '选择仓库',
  onclick: () => {
    const autoRepo = autoDetectedRepo()
    picker(repoButton, {
      choices: [
        { value: '', text: '全部仓库', hint: '跨全部有权限的仓库' },
        ...repos.map((name) => ({
          value: name,
          text: shortRepoName(name),
          hint: name,
          badge: autoRepo === name ? '当前工作区' : undefined,
          badgeTone: 'good' as const
        }))
      ],
      selected: [effectiveRepo() ?? ''],
      placeholder: '搜索仓库',
      onpick: ([name]) => {
        const next = name || null
        if (autoDetectedRepo()) repoOverride = next
        else save({ repo: next, board: null })
        pageNumber = 1
        selectedKey = null
        closeDetail()
        drawToolbar()
        drawLayout()
        void load()
      }
    })
  }
})
const autoDot = el('i', 'auto-dot')
autoDot.hidden = true
repoButton.prepend(autoDot)

const modeToggle = btn(null, {
  icon: 'table-2',
  className: 'ghost square mode-toggle',
  label: '切换分栏 / 表格视图',
  onclick: () => {
    const next: ViewMode = view.mode === 'split' ? 'table' : 'split'
    save({ mode: next })
    void orca.storage.set(TABLE_MODE_KEY, next).catch(() => undefined)
    detailExpanded = false
    drawLayout()
    void load()
  }
})

const refreshBtn = btn(null, {
  icon: 'refresh-cw',
  className: 'ghost square',
  label: '刷新 (r)',
  onclick: () => reloadAll()
})

const createBtn = btn(null, {
  icon: 'plus',
  className: 'ghost square',
  label: '新建 Issue (c)',
  onclick: () =>
    newIssue(repos, effectiveRepo(), () => {
      if (view.page === 'issues') void load()
    })
})

const accountBtn = btn(null, {
  className: 'avatar-btn',
  label: '账号与外观',
  onclick: () => popover(accountBtn, accountPopover(), { end: true, className: 'account-pop' })
})

function sourceLabel(source: 'tea' | 'env' | 'manual'): string {
  return source === 'tea' ? 'tea CLI' : source === 'env' ? '环境变量' : '手动连接'
}

function accountPopover(): HTMLElement {
  const active = accountStatus.active
  const items: Child[] = []
  if (active) {
    const accAvatar = active.avatar
      ? avatar({ login: active.login || '?', name: '', avatar: active.avatar }, 32)
      : el('span', 'avatar acc-avatar', (active.login || '?').slice(0, 1).toUpperCase())
    accAvatar.classList.add('acc-avatar')
    items.push(
      el(
        'div',
        'acc-card',
        accAvatar,
        el(
          'div',
          'grow acc-meta',
          el('div', 'acc-name', el('strong', {}, active.login), el('span', 'pick-badge tone-good', sourceLabel(active.source))),
          el('span', 'muted truncate', active.url)
        )
      )
    )
  }
  if (accountStatus.logins.length > 1) {
    items.push(
      el('div', 'section-label', '切换已检测到的登录'),
      ...accountStatus.logins.map((entry) => {
        const isNow = active?.name === entry.name && active?.url === entry.url
        return btn(`${entry.login || entry.name} · ${entry.url.replace(/^https:\/\//, '')}`, {
          icon: isNow ? 'check' : 'server',
          className: `item ${isNow ? 'active' : ''}`,
          onclick: async () => {
            closePopover()
            const res = await ask(orca.plugin.request('selectLogin', { name: entry.name }))
            if (!res.ok) return toast(res.error, true)
            await applyAccountStatus(res.value, true)
            toast(`已切换到 ${res.value.active?.login ?? entry.name}`)
          }
        })
      })
    )
  }
  items.push(
    el('hr'),
    btn('重新检测 tea 配置', {
      icon: 'refresh-cw',
      className: 'item',
      onclick: async () => {
        closePopover()
        await syncAccount(true)
        toast('已重新检测 Gitea 登录')
      }
    }),
    btn('在浏览器中打开 Gitea', {
      icon: 'external-link',
      className: 'item',
      onclick: () => {
        closePopover()
        if (active) openExternal(effectiveRepo() ? `${active.url}/${effectiveRepo()}` : active.url)
      }
    }),
    el('hr'),
    el('div', 'section-label', '外观主题'),
    ...SKINS.map(([id, text, image]) =>
      btn(text, {
        icon: image,
        after: id === skin ? 'check' : undefined,
        className: `item ${id === skin ? 'active' : ''}`,
        onclick: () => {
          skin = id
          wear()
          void orca.storage.set(SKIN, id).catch(() => undefined)
          closePopover()
        }
      })
    )
  )
  const hasManual = accountStatus.logins.some((l) => l.source === 'manual')
  if (hasManual) {
    items.push(
      el('hr'),
      btn('清除手动连接', {
        icon: 'plug',
        className: 'item danger',
        onclick: async () => {
          closePopover()
          const res = await ask(orca.plugin.request('disconnect'))
          if (!res.ok) return toast(res.error, true)
          await applyAccountStatus(res.value, true)
        }
      })
    )
  }
  return el('div', 'menu account-menu', ...items)
}

// ---- Tabs, Search & Triage Presets
const tabs = (
  [['pulls', 'PR'], ['issues', 'Issue'], ['projects', '看板']] as const
).map(([page, text]) => {
  const button = btn(text, {
    className: 'nav-pill',
    onclick: () => {
      save({ page })
      pageNumber = 1
      selectedKey = null
      closeDetail()
      drawToolbar()
      drawLayout()
      void load()
    }
  })
  button.role = 'tab'
  return { page, button }
})

const search = el('input', { type: 'text', ariaLabel: '搜索', placeholder: '搜索标题、编号或关键词…', spellcheck: false })
const clearSearch = btn(null, {
  icon: 'x',
  className: 'ghost square small',
  label: '清除搜索',
  onclick: () => {
    search.value = ''
    setFilters({ text: '' })
    search.focus()
  }
})
const filterDot = el('i', 'filter-dot')
filterDot.hidden = true
const filterBtn = btn(null, {
  icon: 'list-filter',
  className: 'ghost square small',
  label: '高级筛选',
  onclick: () => popover(filterBtn, filterPanel(), { end: true, className: 'filters' })
})
filterBtn.append(filterDot)
const searchKbd = el('kbd', {}, modKey('F'))
const searchBox = el('div', 'search', icon('search', 13), search, clearSearch, searchKbd, filterBtn)

let typing = 0
const commitSearch = () => {
  const raw = search.value.trim()
  if (/(?:^|\s)(?:is|state|draft|label|repo|author|assignee|review-requested|reviewed-by|mentions):/i.test(raw)) {
    const parsed = parseQuery(raw, kindNow())
    setQuery(formatQuery(parsed))
  } else {
    const cur = parseQuery(view.queries[kindNow()], kindNow())
    if (cur.text !== raw) setQuery(formatQuery({ ...cur, text: raw }))
  }
}
search.addEventListener('input', (event) => {
  clearSearch.hidden = !search.value
  searchKbd.hidden = Boolean(search.value)
  clearTimeout(typing)
  if (!(event as InputEvent).isComposing) typing = window.setTimeout(commitSearch, 280)
})
search.addEventListener('compositionend', () => {
  clearTimeout(typing)
  typing = window.setTimeout(commitSearch, 280)
})
search.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.isComposing) {
    clearTimeout(typing)
    commitSearch()
  }
})

const presetStrip = el('div', 'preset-strip')
const wsBanner = el('div', 'ws-banner-wrap')
const paneHeader = el(
  'header',
  'pane-header',
  el('div', 'header-row', el('div', { className: 'nav-pills', role: 'tablist' }, ...tabs.map(({ button }) => button)), el('span', 'grow'), modeToggle, refreshBtn, createBtn, accountBtn),
  searchBox,
  presetStrip
)

const NOBODY: Pick<Filters, 'author' | 'assignee' | 'reviewer' | 'reviewedBy' | 'mentions'> = {
  author: null, assignee: null, reviewer: null, reviewedBy: null, mentions: null
}
type Preset = { id: string; label: string; patch: Partial<Filters> }
const PR_PRESETS: Preset[] = [
  { id: 'open', label: '进行中', patch: { state: 'open', draft: null, ...NOBODY } },
  { id: 'review-me', label: '待审', patch: { state: 'open', draft: null, ...NOBODY, reviewer: '@me' } },
  { id: 'mine', label: '我的', patch: { state: 'open', draft: null, ...NOBODY, author: '@me' } },
  { id: 'merged', label: '已合并', patch: { state: 'merged', draft: null, ...NOBODY } },
  { id: 'all', label: '全部', patch: { state: 'all', draft: null, ...NOBODY } }
]
const ISSUE_PRESETS: Preset[] = [
  { id: 'open', label: '进行中', patch: { state: 'open', draft: null, ...NOBODY } },
  { id: 'assigned', label: '指派我', patch: { state: 'open', draft: null, ...NOBODY, assignee: '@me' } },
  { id: 'mine', label: '我的', patch: { state: 'open', draft: null, ...NOBODY, author: '@me' } },
  { id: 'closed', label: '已关闭', patch: { state: 'closed', draft: null, ...NOBODY } },
  { id: 'all', label: '全部', patch: { state: 'all', draft: null, ...NOBODY } }
]
const isPresetActive = (f: Filters, p: Preset) => (Object.keys(p.patch) as (keyof Filters)[]).every((k) => f[k] === p.patch[k])

const STATES: [Filters['state'], string][] = [['open', '进行中'], ['closed', '已关闭'], ['merged', '已合并'], ['all', '全部']]

function extraFilters(filters: Filters): { text: string; drop: Partial<Filters> }[] {
  const named: Record<keyof typeof PEOPLE, string> = { author: '作者', assignee: '负责人', reviewer: '待审', reviewedBy: '已审', mentions: '提及' }
  const out: { text: string; drop: Partial<Filters> }[] = []
  if (filters.state === 'closed' && filters.kind === 'pulls') out.push({ text: '已关闭', drop: { state: 'open' } })
  if (filters.draft !== null) out.push({ text: filters.draft ? '仅 Draft' : '不含 Draft', drop: { draft: null } })
  for (const slot of Object.keys(PEOPLE) as (keyof typeof PEOPLE)[]) {
    const val = filters[slot]
    if (val && val !== '@me') out.push({ text: `${named[slot]}:${val}`, drop: { [slot]: null } })
  }
  if (filters.kind === 'pulls' && filters.assignee === '@me') out.push({ text: '指派给我', drop: { assignee: null } })
  if (filters.reviewedBy === '@me') out.push({ text: '我评审过', drop: { reviewedBy: null } })
  if (filters.mentions === '@me') out.push({ text: '提到我', drop: { mentions: null } })
  for (const label of filters.labels) out.push({ text: label, drop: { labels: filters.labels.filter((other) => other !== label) } })
  return out
}

function filterPanel(): HTMLElement {
  const box = el('div', 'filter-panel')
  const people = el('datalist', { id: 'people' })
  let labels: string[] = []
  const draw = () => {
    const filters = parseQuery(view.queries[kindNow()], kindNow())
    const apply = (next: Partial<Filters>) => {
      setFilters(next)
      draw()
    }
    const chip = (text: string, on: boolean, next: Partial<Filters>) => {
      const button = btn(text, { className: 'choice', onclick: () => apply(next) })
      button.ariaPressed = String(on)
      return button
    }
    const group = (title: string, ...children: Child[]) => el('section', {}, el('h2', {}, title), el('div', 'choices', ...children))
    const who = (text: string, next: Partial<Filters>) => chip(text, Object.entries({ ...NOBODY, ...next }).every(([slot, value]) => filters[slot as keyof Filters] === value), { ...NOBODY, ...next })
    const person = (title: string, slot: 'author' | 'assignee') => {
      const input = el('input', { value: filters[slot] ?? '', placeholder: '用户名或 @me', ariaLabel: title })
      input.setAttribute('list', 'people')
      input.addEventListener('change', () => apply({ [slot]: input.value.trim() || null }))
      return el('section', {}, el('h2', {}, title), input)
    }
    const pulls = view.page === 'pulls'
    const label = el('input', { placeholder: '输入 Label 名称，按 Enter 添加', ariaLabel: 'Label' })
    label.addEventListener('change', () => label.value.trim() && apply({ labels: [...new Set([...filters.labels, label.value.trim()])] }))
    box.replaceChildren(
      group('状态', ...STATES.filter(([state]) => pulls || state !== 'merged').map(([state, text]) => chip(text, filters.state === state, { state }))),
      group('快速筛选', who('所有人', {}), who('我创建的', { author: '@me' }), who('指派给我', { assignee: '@me' }), who('提到我', { mentions: '@me' }), ...(pulls ? [who('等我 Review', { reviewer: '@me' }), who('我 Review 过', { reviewedBy: '@me' })] : [])),
      ...(pulls ? [group('Draft', chip('全部', filters.draft === null, { draft: null }), chip('仅 Draft', filters.draft === true, { draft: true }), chip('不含 Draft', filters.draft === false, { draft: false }))] : []),
      el('div', 'two', person('作者', 'author'), person('负责人', 'assignee')),
      el(
        'section',
        {},
        el('h2', {}, 'Labels'),
        labels.length > 0
          ? el('div', 'choices scroll', ...labels.map((name) => chip(name, filters.labels.includes(name), { labels: filters.labels.includes(name) ? filters.labels.filter((other) => other !== name) : [...filters.labels, name] })))
          : label
      ),
      people,
      btn('清除全部筛选', { className: 'ghost small', onclick: () => apply({ ...blank(kindNow()), state: 'open' }) })
    )
  }
  draw()
  const repo = effectiveRepo()
  if (repo)
    void factsOf(repo).then((answer) => {
      if (!answer.ok || !box.isConnected) return
      labels = answer.value.labels.map(({ name }) => name)
      people.replaceChildren(...answer.value.people.map((user) => el('option', { value: user.login })))
      draw()
    })
  return box
}

function drawToolbar(): void {
  for (const { page, button } of tabs) button.ariaSelected = String(page === view.page)
  const repo = effectiveRepo()
  const isAuto = repoOverride === undefined && Boolean(autoDetectedRepo())
  autoDot.hidden = !isAuto
  repoButton.querySelector('span')!.textContent = repo ? shortRepoName(repo) : '仓库'
  repoButton.title = repo ? (isAuto ? `自动匹配当前工作区：${repo}` : repo) : '全部仓库'

  const active = accountStatus.active
  if (active?.avatar) {
    const node = avatar({ login: active.login || '?', name: '', avatar: active.avatar }, 22)
    accountBtn.replaceChildren(node)
  } else {
    accountBtn.replaceChildren(el('span', 'avatar-mini', (active?.login ?? '?').slice(0, 1).toUpperCase()))
  }

  const projects = view.page === 'projects'
  searchBox.hidden = projects
  modeToggle.hidden = projects || window.innerWidth < SPLIT_MIN
  modeToggle.replaceChildren(icon(view.mode === 'split' ? 'table-2' : 'columns-2', 14))
  modeToggle.title = view.mode === 'split' ? '切换到表格视图' : '切换到分栏视图'

  const filters = parseQuery(view.queries[kindNow()], kindNow())
  if (document.activeElement !== search) search.value = filters.text
  clearSearch.hidden = !search.value
  searchKbd.hidden = Boolean(search.value) || isNarrowNow()

  const extras = projects ? [] : extraFilters(filters)
  filterDot.hidden = extras.length === 0
  if (projects) {
    presetStrip.replaceChildren(
      repoButton,
      btn('在浏览器中打开', {
        icon: 'external-link',
        className: 'ghost tiny',
        onclick: () => accountStatus.active && openExternal(repo ? `${accountStatus.active.url}/${repo}` : accountStatus.active.url)
      })
    )
    return
  }

  const presets = kindNow() === 'issues' ? ISSUE_PRESETS : PR_PRESETS
  presetStrip.replaceChildren(
    ...nodes(
      repoButton,
      el('span', 'v-sep'),
      ...presets.map((preset) => {
        const active = isPresetActive(filters, preset)
        const button = btn(preset.label, {
          className: `preset ${active ? 'on' : ''}`,
          onclick: () => setFilters(preset.patch)
        })
        button.ariaPressed = String(active)
        return button
      }),
      ...extras.map(({ text, drop }) =>
        btn(text, { after: 'x', className: 'extra-pill', label: `移除 ${text}`, onclick: () => setFilters(drop) })
      ),
      extras.length > 0 && btn('重置', { className: 'ghost tiny', onclick: () => setQuery(formatQuery({ ...blank(kindNow()), state: 'open' })) })
    )
  )
}

function drawWorkspaceBanner(): void {
  if (!focusedBanner || !accountStatus.active) {
    wsBanner.replaceChildren()
    wsBanner.hidden = true
    return
  }
  const { task, checks, branch, wsName } = focusedBanner
  const check = checkSummary(checks)
  const labelRepo = effectiveRepo()?.toLowerCase() === task.repo.toLowerCase() ? `#${task.number}` : `${shortRepoName(task.repo)}#${task.number}`
  const card = btn(null, {
    className: `ws-pr-card ${selectedKey === keyOf(task) ? 'selected' : ''}`.trim(),
    label: `当前工作区（${wsName || branch}）对应 ${isPull(task) ? 'PR' : 'Issue'}：${keyOf(task)} ${task.title}`,
    onclick: () => showDetail(task, 'talk')
  })
  card.append(
    ...nodes(
      el(
        'span',
        'ws-pr-top',
        ...nodes(
          el('span', `tone-${toneOf(task)}`, stateIcon(task, 13)),
          el('span', 'ws-current-tag', '当前工作区'),
          el('span', 'mono muted', labelRepo),
          !check.empty && el('span', { className: `ws-pr-check ${check.tone}`, title: `Checks：${check.text}` }, icon(check.icon, 12)),
          el('span', 'grow'),
          icon('chevron-right', 13, 'muted')
        )
      ),
      el('span', 'ws-pr-title truncate', task.title)
    )
  )
  wsBanner.hidden = false
  wsBanner.replaceChildren(card)
}

// ---- List, Split View & Detail Shell
const notice = el('div', 'notice')
const list = el('div', 'list')
const pager = el('nav', { className: 'pager', ariaLabel: '分页' })
const listPane = el('section', 'list-pane', paneHeader, wsBanner, notice, list, pager)
const detailHost = el('div', 'detail-host')
const app = el('main', 'app', listPane, detailHost)

function drawEmptyDetail(): void {
  detailHost.replaceChildren(
    el(
      'div',
      'empty detail-empty',
      icon(view.page === 'issues' ? 'circle-dot' : 'git-pull-request', 24),
      el('h2', {}, view.page === 'issues' ? '选择一条 Issue 查看详情' : '选择一条 PR 查看详情'),
      el('p', 'muted', '点击左侧列表预览对话、Checks 与代码变更，或直接交给 Agent 处理。')
    )
  )
}

function drawLayout(): void {
  const split = isSplitNow()
  app.classList.toggle('is-split', split)
  app.classList.toggle('has-detail', Boolean(openDetail))
  if (split) {
    listPane.hidden = false
    detailHost.hidden = false
    if (!openDetail) drawEmptyDetail()
  } else if (openDetail) {
    listPane.hidden = true
    detailHost.hidden = false
  } else {
    listPane.hidden = false
    detailHost.hidden = true
  }
}

function showDetail(task: Task, tab: Tab = 'talk'): void {
  closePopover()
  selectedKey = keyOf(task)
  let dirty = false
  const scrollAt = list.scrollTop
  openDetail?.close()
  openTask = task
  const split = isSplitNow()
  const onToggleExpand =
    window.innerWidth >= SPLIT_MIN && view.page !== 'projects' && view.mode === 'split'
      ? () => {
          detailExpanded = !detailExpanded
          openDetail?.close()
          openDetail = null
          showDetail(task, tab)
        }
      : undefined
  openDetail = detailPage(task, tab, {
    embedded: split,
    expanded: detailExpanded,
    context: orcaCtx,
    linkedWorkspace: findLinkedWorkspace(task),
    findLinked: findLinkedWorkspace,
    onToggleExpand,
    onOpenWorkspace: openWorkspaceById,
    onLaunched: () => void syncContext(),
    onchanged: () => {
      dirty = true
      facts.clear()
      if (focusedBanner && keyOf(focusedBanner.task) === keyOf(task)) void syncFocusedPull(true)
      if (isSplitNow()) void load(true)
    },
    onback: () => {
      openDetail?.close()
      openDetail = null
      openTask = null
      detailExpanded = false
      drawLayout()
      list.scrollTop = scrollAt
      if (dirty) void load()
    }
  })
  detailHost.replaceChildren(openDetail.node)
  highlightSelected()
  drawLayout()
}

function highlightSelected(): void {
  for (const node of Array.from(list.querySelectorAll<HTMLElement>('.row,.feed-item'))) {
    node.classList.toggle('selected', node.dataset.key === selectedKey)
  }
  const card = wsBanner.querySelector<HTMLElement>('.ws-pr-card')
  if (card && focusedBanner) card.classList.toggle('selected', keyOf(focusedBanner.task) === selectedKey)
}

// ---- Viewport-lazy pullFacts fetching
function factsFor(task: Task, wanted: () => boolean): Promise<Result<PullFacts> | null> {
  const key = `${keyOf(task)}@${task.updatedAt}`
  const known = facts.get(key)
  if (known) return known
  return queue(async () => {
    if (!wanted()) return null
    const answer = ask(orca.plugin.request('pullFacts', { repo: task.repo, number: task.number }))
    facts.set(key, answer)
    if (!(await answer).ok) facts.delete(key)
    return answer
  })
}

function observeRow(target: HTMLElement, onVisible: () => void): void {
  if (!rowObserver) {
    rowObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          const cb = (entry.target as HTMLElement & { __onVisible?: () => void }).__onVisible
          if (cb) {
            delete (entry.target as HTMLElement & { __onVisible?: () => void }).__onVisible
            rowObserver?.unobserve(entry.target)
            cb()
          }
        }
      },
      { root: list, rootMargin: '160px' }
    )
  }
  ;(target as HTMLElement & { __onVisible?: () => void }).__onVisible = onVisible
  rowObserver.observe(target)
}

function resetObserver(): void {
  rowObserver?.disconnect()
  rowObserver = null
}

function reload(): void {
  facts.clear()
  void load()
}

function reloadAll(): void {
  facts.clear()
  forget()
  void syncContext()
  void syncFocusedPull(true)
  void load()
  void loadRepos()
}

// ---- Feed Item (Split View & Narrow Sidebar)
function feedItem(task: Task, wanted: () => boolean): HTMLElement {
  const pull = isPull(task)
  const tone = toneOf(task)
  const checkSlot = el('span', 'feed-check')
  const rightSlot = el('span', 'feed-right')
  let knownFacts: PullFacts | null = null

  const startBtn = btn(null, {
    icon: 'sparkles',
    className: 'ghost square tiny feed-start',
    label: '交给 Agent 处理',
    onclick: () => void startAgent(task, knownFacts, orcaCtx, () => void syncContext())
  })

  const showRepo = !effectiveRepo()
  const metaParts: Child[] = [
    el('span', 'mono muted', `#${task.number}`),
    ...(showRepo ? [el('span', 'muted dot-sep', '·'), el('span', 'muted truncate', shortRepoName(task.repo))] : []),
    el('span', 'muted dot-sep', '·'),
    el('span', 'muted truncate', task.author.login),
    ...(task.comments > 0 ? [el('span', 'inline muted', icon('message-square', 11), String(task.comments))] : []),
    ...task.labels.slice(0, isSplitNow() ? 1 : 2).map(labelDot)
  ]

  const node = el(
    'div',
    { className: `feed-item ${selectedKey === keyOf(task) ? 'selected' : ''}`, role: 'option' },
    el(
      'div',
      'feed-line1',
      el('span', `tone-${tone}`, stateIcon(task, 14)),
      el('span', 'feed-title truncate', task.title),
      checkSlot,
      el('span', { className: 'feed-time muted', title: fullTime(task.updatedAt) }, shortRelativeTime(task.updatedAt))
    ),
    el('div', 'feed-line2', el('div', 'feed-meta', ...metaParts), el('span', 'grow'), rightSlot, startBtn)
  )
  node.dataset.key = keyOf(task)
  node.addEventListener('click', () => showDetail(task, 'talk'))

  const renderRightSlot = () => {
    const ws = findLinkedWorkspace(task, knownFacts?.headRef || knownFacts?.head, knownFacts?.headRepo)
    const isCurrent = Boolean(ws && ws.id === orcaCtx?.focused?.workspaceId)
    node.classList.toggle('is-current-ws', isCurrent)
    if (ws) {
      rightSlot.replaceChildren(workspacePill(ws, true, () => openWorkspaceById(ws.id), isCurrent))
      return
    }
    if (pull && knownFacts && knownFacts.reviewers.length > 0) {
      const rev = reviewSummary(knownFacts.reviewers)
      rightSlot.replaceChildren(
        el('span', 'feed-reviewers', avatars(knownFacts.reviewers.slice(0, 2).map((r) => r.user), 16), !rev.empty && el('span', rev.tone, icon(rev.icon, 11)))
      )
      return
    }
    if (!pull && task.assignees.length > 0) {
      rightSlot.replaceChildren(avatars(task.assignees.slice(0, 2), 16))
      return
    }
    rightSlot.replaceChildren()
  }
  renderRightSlot()
  rowUpdaters.push(renderRightSlot)

  if (pull) {
    observeRow(node, () => {
      void factsFor(task, wanted).then((answer) => {
        if (!answer || !answer.ok || !wanted()) return
        knownFacts = answer.value
        const check = checkSummary(knownFacts.checks)
        if (!check.empty) {
          const btnCheck = btn(null, {
            icon: check.icon,
            className: `ghost square tiny ${check.tone}`,
            label: `Checks：${check.text}`,
            onclick: () => showDetail(task, 'checks')
          })
          checkSlot.replaceChildren(btnCheck)
        }
        renderRightSlot()
      })
    })
  }
  return node
}

// ---- Wide Table Row
function tableRow(task: Task, wanted: () => boolean): HTMLElement {
  const pull = isPull(task)
  const tone = toneOf(task)
  let knownFacts: PullFacts | null = null
  const wsSlot = el('span', 'table-ws')
  const rowEl = el('div', { className: `row ${selectedKey === keyOf(task) ? 'selected' : ''}` })
  rowEl.dataset.key = keyOf(task)
  rowEl.addEventListener('click', () => showDetail(task))
  const renderWsSlot = () => {
    const ws = findLinkedWorkspace(task, knownFacts?.headRef || knownFacts?.head, knownFacts?.headRepo)
    const isCurrent = Boolean(ws && ws.id === orcaCtx?.focused?.workspaceId)
    rowEl.classList.toggle('is-current-ws', isCurrent)
    wsSlot.replaceChildren(...(ws ? [workspacePill(ws, true, () => openWorkspaceById(ws.id), isCurrent)] : []))
  }
  renderWsSlot()
  rowUpdaters.push(renderWsSlot)
  const second = el(
    'span',
    'second',
    el('span', 'author', avatar(task.author, 16), el('span', 'truncate', task.author.login)),
    task.draft && el('span', 'draft-tag', 'Draft')
  )
  const size = el('span', 'delta')
  second.append(size, ...task.labels.slice(0, 3).map(labelChip), ...(task.labels.length > 3 ? [el('span', 'muted', `+${task.labels.length - 3}`)] : []))
  if (task.comments > 0) second.append(el('span', 'inline', icon('message-square', 12), String(task.comments)))

  const title = el('button', { type: 'button', className: 'title truncate', title: task.title, textContent: task.title })
  const more = btn(null, {
    icon: 'chevron-down',
    className: 'outline tiny square',
    label: '更多操作',
    onclick: () =>
      menu(more, [
        { text: '在浏览器中打开', icon: 'external-link', run: () => openExternal(task.url) },
        { text: '复制链接', icon: 'copy', run: () => void copy(task.url) },
        { text: '复制引用', icon: 'file-text', run: () => void copy(keyOf(task), `已复制 ${keyOf(task)}`) }
      ])
  })
  const start = el('span', 'split', btn('开始', { icon: 'sparkles', className: 'outline tiny', onclick: () => void startAgent(task, knownFacts, orcaCtx, () => void syncContext()) }), more)
  const cells: Child[] = [
    el('span', 'cell id', el('span', `number tone-${tone}`, stateIcon(task), el('span', 'num', `#${task.number}`))),
    el(
      'span',
      'cell name',
      el(
        'span',
        'first',
        title,
        tone === 'merged' || tone === 'closed' ? stateBadge(task) : null,
        wsSlot,
        effectiveRepo() ? null : el('span', { className: 'from truncate', title: task.repo }, shortRepoName(task.repo))
      ),
      second
    )
  ]
  const updated = el('span', { className: 'cell time num', title: fullTime(task.updatedAt) }, relativeTime(task.updatedAt))

  if (pull) {
    const [reviewers, checks, merge] = ['', '', ''].map(() => el('span', 'cell', el('span', 'bone')))
    cells.push(reviewers, checks, merge, updated)
    observeRow(rowEl, () => {
      void factsFor(task, wanted).then((answer) => {
        if (!answer || !wanted()) return
        if (!answer.ok) {
          for (const cell of [reviewers, checks, merge]) cell.replaceChildren(el('span', { className: 'muted', title: answer.error }, '—'))
          return
        }
        knownFacts = answer.value
        renderWsSlot()
        size.append(icon('files', 12), ...delta(knownFacts))
        const review = reviewSummary(knownFacts.reviewers)
        const askBtn = btn(review.text, {
          className: `ghost flush ${review.tone}`,
          label: knownFacts.reviewers.map(({ user }) => user.login).join('、') || 'Request review',
          onclick: () => void editReviewers(askBtn, task, knownFacts!, reload)
        })
        if (knownFacts.reviewers.length > 0) askBtn.prepend(avatars(knownFacts.reviewers.map(({ user }) => user), 18))
        reviewers.replaceChildren(askBtn)
        const check = checkSummary(knownFacts.checks)
        checks.replaceChildren(btn(check.text, { icon: check.icon, className: `pill ${check.tone}`, onclick: () => showDetail(task, 'checks') }))
        const state = mergeSummary(task, knownFacts)
        const mergeBtn = btn(state.text, {
          icon: 'git-merge',
          after: state.ready ? 'chevron-down' : undefined,
          className: `pill ${state.tone}`,
          onclick: () => (state.ready ? void mergeMenu(mergeBtn, task, knownFacts!, reload, () => showDetail(task)) : showDetail(task))
        })
        merge.replaceChildren(mergeBtn)
      })
    })
  } else {
    const people = btn(task.assignees.length > 0 ? null : '指派', {
      className: 'ghost flush muted',
      label: task.assignees.map(({ login }) => login).join('、') || 'Assign',
      onclick: () => void editAssignees(people, task, reload)
    })
    if (task.assignees.length > 0) people.append(avatars(task.assignees))
    cells.push(el('span', 'cell', people), el('span', 'cell', stateBadge(task)), updated)
  }
  cells.push(el('span', 'cell action', start))
  rowEl.append(...nodes(...cells))
  return rowEl
}

const skeleton = (feed: boolean) =>
  feed
    ? Array.from({ length: 8 }, () => el('div', 'feed-skeleton', el('span', 'bone'), el('span', 'bone short')))
    : Array.from({ length: 10 }, () =>
        el('div', 'row', ...Array.from({ length: view.page === 'pulls' ? 7 : 6 }, (_, index) => el('span', index < 2 ? `cell ${['id', 'name'][index]}` : 'cell', el('span', 'bone'))))
      )

const emptyState = (title: string, about: string) => el('div', 'empty', icon('inbox', 24), el('h2', {}, title), el('p', 'muted', about))

function problem(message: string): void {
  notice.replaceChildren(el('p', { className: 'alert bad', role: 'alert' }, icon('triangle-alert'), el('span', 'grow', message), btn('重试', { className: 'outline small', onclick: () => void load() })))
}

function drawPager(page: TaskPage): void {
  const { total, pageSize, hasMore } = page
  lastTaskPage = page
  const last = Math.max(pageNumber + (hasMore ? 1 : 0), Math.ceil(total / pageSize))
  const compact = isSplitNow() || isNarrowNow()
  const go = (next: number) => () => {
    pageNumber = next
    list.scrollTop = 0
    void load()
  }
  const summary = total > 0 ? `共 ${total} 项${hasMore && pageNumber * pageSize >= total ? '+' : ''}` : '共 0 项'
  pager.replaceChildren(
    el('span', 'muted num', summary),
    el('span', 'grow'),
    ...(last < 2 && !hasMore
      ? []
      : [
          btn(compact ? null : '上一页', { icon: 'chevron-left', className: 'ghost small', label: '上一页', disabled: pageNumber <= 1, onclick: go(pageNumber - 1) }),
          ...(compact
            ? [el('span', 'muted num pager-pos', `${pageNumber}/${last}`)]
            : pageNumbers(pageNumber, last).map((p) => {
                if (p === null) return el('span', 'muted', '…')
                const button = btn(String(p), { className: `ghost page small num ${p === pageNumber ? 'on' : ''}`, onclick: go(p) })
                if (p === pageNumber) button.setAttribute('aria-current', 'page')
                return button
              })),
          btn(compact ? null : '下一页', { after: compact ? undefined : 'chevron-right', icon: compact ? 'chevron-right' : undefined, className: 'ghost small', label: '下一页', disabled: !hasMore && pageNumber >= last, onclick: go(pageNumber + 1) })
        ])
  )
}

async function load(keepDetail = false): Promise<void> {
  const mine = ++turn
  const wanted = () => mine === turn
  resetObserver()
  rowUpdaters = []
  refreshBtn.classList.add('busy')
  notice.replaceChildren()
  const useFeed = isSplitNow() || isNarrowNow() || view.mode === 'split'
  list.className = `list ${view.page} ${view.page !== 'projects' && useFeed ? 'is-feed' : 'is-table'}`

  if (view.page === 'projects') {
    await loadBoards(wanted)
  } else {
    const heading =
      !useFeed
        ? el(
            'div',
            'row heading',
            ...(view.page === 'pulls' ? ['ID', '标题 / 上下文', 'Reviewers', 'Checks', 'Merge', '已更新', ''] : ['ID', '标题 / 上下文', 'Assignees', '状态', '已更新', '']).map((name, index) =>
              el('span', index < 2 ? `cell ${['id', 'name'][index]}` : 'cell', name)
            )
          )
        : null
    if (!keepDetail) {
      list.replaceChildren(...(heading ? [heading] : []), ...skeleton(useFeed))
      pager.replaceChildren()
    }
    const answer = await ask(orca.plugin.request('tasks', { filters: filtersNow(), page: pageNumber }))
    if (!wanted()) return
    if (answer.ok) {
      const { items, partial } = answer.value
      currentItems = items
      const nodes = items.map((task) => (useFeed ? feedItem(task, wanted) : tableRow(task, wanted)))
      list.replaceChildren(...(heading ? [heading] : []), ...nodes, ...(items.length === 0 ? [emptyState(view.page === 'pulls' ? '没有匹配的 PR' : '没有匹配的 Issue', '试试切换筛选条件或调整搜索关键词。')] : []))
      if (partial) notice.replaceChildren(el('p', 'alert warn', icon('triangle-alert'), 'Gitea 不支持这个筛选组合，因此只检查了前 500 项。请选择具体仓库缩小范围。'))
      drawPager(answer.value)
      if (isSplitNow() && items.length > 0 && !openDetail) {
        showDetail(items[0], 'talk')
      }
    } else {
      currentItems = []
      list.replaceChildren(...(heading ? [heading] : []))
      problem(answer.error)
    }
  }
  if (wanted()) refreshBtn.classList.remove('busy')
}

// ---- Project boards (with column accent bars & quick Start Agent)
async function loadBoards(wanted: () => boolean): Promise<void> {
  pager.replaceChildren()
  const repo = effectiveRepo()
  if (!repo) return list.replaceChildren(emptyState('请先选择仓库', 'Gitea 的 Project 属于单个仓库，请在上方选择一个。'))
  list.replaceChildren(el('p', 'muted pad', '加载看板中…'))
  const boards = await ask(orca.plugin.request('boards', { repo }))
  if (!wanted()) return
  if (!boards.ok) return list.replaceChildren(), problem(boards.error)
  if (boards.value.length === 0) return list.replaceChildren(emptyState('没有 Project 看板', '这个仓库没有 Open 的 Project。'))
  const chosen: Board = boards.value.find(({ id }) => id === view.board) ?? boards.value[0]
  const columns = await ask(orca.plugin.request('board', { repo, id: chosen.id }))
  if (!wanted()) return
  if (!columns.ok) return list.replaceChildren(), problem(columns.error)
  list.replaceChildren(
    el(
      'div',
      'boards',
      ...boards.value.map((board) => {
        const button = btn(board.title, { className: 'choice', onclick: () => (save({ board: board.id }), void load()) })
        button.ariaPressed = String(board.id === chosen.id)
        return button
      })
    ),
    el(
      'div',
      'columns-view',
      ...columns.value.map((column) => {
        const colNode = el('section', 'column')
        const hex = column.color.replace(/^#/, '')
        if (/^[0-9a-f]{6}$/i.test(hex)) colNode.style.setProperty('--col-c', `#${hex}`)
        colNode.append(
          el('h2', {}, el('span', 'col-title', el('i', 'col-dot'), column.title), el('span', 'count', String(column.items.length))),
          ...column.items.map((task) => {
            const tile = el(
              'div',
              { className: 'tile', onclick: () => showDetail(task) },
              el('div', 'tile-head', el('button', { type: 'button', className: 'title', textContent: task.title }), btn(null, { icon: 'sparkles', className: 'ghost square tiny tile-start', label: '交给 Agent', onclick: () => void startAgent(task, null, orcaCtx, () => void syncContext()) })),
              el('span', 'second', el('span', `number tone-${toneOf(task)}`, stateIcon(task), `#${task.number}`), ...task.labels.slice(0, 3).map(labelChip), el('span', 'grow'), avatars(task.assignees, 18))
            )
            return tile
          })
        )
        return colNode
      })
    )
  )
}

// ---- Zero-config NoAccountView (with collapsible manual fallback)
const TEA_LOGIN_CMD = 'tea login add --name gitea --url https://git.example.com --token <YOUR_TOKEN>'

function noAccountView(status: AccountStatus, failure = ''): HTMLElement {
  const copyBtn = btn('复制命令', {
    icon: 'copy',
    className: 'ghost tiny',
    onclick: () => void copy(TEA_LOGIN_CMD, '已复制 tea 登录命令')
  })
  const recheckBtn = btn('重新检测', {
    icon: 'refresh-cw',
    className: 'primary wide-center',
    onclick: async () => {
      recheckBtn.disabled = true
      await syncAccount(true)
      recheckBtn.disabled = false
    }
  })

  const url = el('input', { placeholder: 'https://git.example.com', ariaLabel: '网址', spellcheck: false })
  const token = el('input', { type: 'password', placeholder: 'Access token', ariaLabel: 'Token', autocomplete: 'off' })
  const errEl = el('p', { className: 'error', role: 'alert', hidden: !failure }, failure)
  const connectBtn = btn('手动连接', {
    icon: 'plug',
    className: 'outline',
    onclick: async () => {
      connectBtn.disabled = true
      errEl.textContent = ''
      errEl.hidden = true
      const res = await ask(orca.plugin.request('connect', { url: url.value, token: token.value }))
      connectBtn.disabled = false
      if (!res.ok) {
        errEl.textContent = res.error
        errEl.hidden = false
        return
      }
      await applyAccountStatus(res.value, true)
    }
  })
  const manualForm = el(
    'details',
    'manual-fallback',
    el('summary', {}, icon('chevron-right', 13, 'turn'), '或手动填写网址与 Token'),
    el('div', 'manual-body', url, token, connectBtn)
  )
  manualForm.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.isComposing && event.target !== connectBtn) connectBtn.click()
  })

  return el(
    'section',
    'connect-shell',
    el(
      'div',
      'connect-card',
      el('div', 'connect-hero', el('div', 'connect-logo', icon('tea', 26)), el('h1', {}, '未检测到 Gitea 登录'), el('p', 'muted', '自动复用本机 tea CLI 登录配置或环境变量，无需在这里手动填写网址与 Token。')),
      el(
        'div',
        'guide-box',
        el('div', 'guide-head', el('strong', {}, '方式一：tea CLI 登录（推荐）'), copyBtn),
        el('pre', 'guide-cmd', el('code', {}, TEA_LOGIN_CMD))
      ),
      el(
        'div',
        'guide-box',
        el('strong', {}, '方式二：环境变量'),
        el('p', 'muted small-note', '设置 GITEA_TOKEN_<HOST>（覆盖 tea 登录条目），或同时设置 GITEA_URL（https://）与 GITEA_TOKEN。')
      ),
      status.checkedPaths.length > 0 &&
        el('div', 'checked-paths', el('span', 'muted', '已检查的配置路径：'), ...status.checkedPaths.map((path) => el('code', 'muted', path))),
      errEl,
      recheckBtn,
      manualForm
    )
  )
}

// ---- Sync handlers
async function loadRepos(): Promise<void> {
  const answer = await ask(orca.plugin.request('repos'))
  if (answer.ok) {
    repos = answer.value
    drawToolbar()
  } else {
    toast(answer.error, true)
  }
}

async function syncContext(): Promise<void> {
  const res = await ask(orca.plugin.request('orcaContext'))
  if (!res.ok) return
  applyContext(res.value)
}

async function syncFocusedPull(force = false): Promise<void> {
  if (!accountStatus.active || !orcaCtx?.focused) {
    focusedLookupTurn++
    focusedBanner = null
    focusedLookupKey = ''
    drawWorkspaceBanner()
    for (const update of rowUpdaters) update()
    return
  }
  const focused = orcaCtx.focused
  const ref = focusedLinkedTaskRef()
  if (ref) {
    const key = `link|${focused.workspaceId}|${ref.repo}#${ref.number}|${ref.kind}`
    if (!force && key === focusedLookupKey) return
    focusedLookupKey = key
    const mine = ++focusedLookupTurn
    const res = await ask(orca.plugin.request('task', ref))
    if (mine !== focusedLookupTurn) return
    focusedBanner = res.ok
      ? { task: res.value.task, checks: res.value.pull?.checks ?? [], branch: focused.branch, wsName: focused.displayName, source: 'link' }
      : null
    drawWorkspaceBanner()
    for (const update of rowUpdaters) update()
    openDetail?.setContext(orcaCtx, openTask ? findLinkedWorkspace(openTask) : null)
    return
  }
  if (focused.repo && isImplicitMatchBranch(focused.branch)) {
    const key = `branch|${focused.workspaceId}|${focused.repo.toLowerCase()}|${normalizeBranchRef(focused.branch)}`
    if (!force && key === focusedLookupKey) return
    focusedLookupKey = key
    const mine = ++focusedLookupTurn
    const res = await ask(orca.plugin.request('branchPull', { repo: focused.repo, branch: focused.branch, fresh: force }))
    if (mine !== focusedLookupTurn) return
    focusedBanner =
      res.ok && res.value
        ? { task: res.value.task, checks: res.value.checks, branch: focused.branch, wsName: focused.displayName, source: 'branch' }
        : null
    drawWorkspaceBanner()
    for (const update of rowUpdaters) update()
    openDetail?.setContext(orcaCtx, openTask ? findLinkedWorkspace(openTask) : null)
    return
  }
  focusedLookupTurn++
  focusedBanner = null
  focusedLookupKey = ''
  drawWorkspaceBanner()
  for (const update of rowUpdaters) update()
}

function applyContext(next: OrcaContext): void {
  const prevRepo = autoDetectedRepo()
  orcaCtx = next
  const nextRepo = autoDetectedRepo()
  drawWorkspaceBanner()
  for (const update of rowUpdaters) update()
  openDetail?.setContext(orcaCtx, openTask ? findLinkedWorkspace(openTask) : null)
  void syncFocusedPull()
  if (prevRepo !== nextRepo && repoOverride === undefined) {
    drawToolbar()
    if (accountStatus.active && view.page !== 'projects') void load()
  } else {
    drawToolbar()
  }
}

async function applyAccountStatus(status: AccountStatus, forceReload = false): Promise<void> {
  accountStatus = status
  const active = status.active
  const nextKey = active ? `${active.name}|${active.login}@${active.url}` : null
  if (!forceReload && nextKey === signedInKey) return
  signedInKey = nextKey
  openDetail?.close()
  openDetail = null
  openTask = null
  detailExpanded = false
  selectedKey = null
  focusedLookupTurn++
  focusedBanner = null
  focusedLookupKey = ''
  facts.clear()
  forget()
  if (!active) {
    turn++
    document.body.replaceChildren(noAccountView(status))
    return
  }
  document.body.replaceChildren(app)
  drawToolbar()
  drawLayout()
  void syncContext()
  void load()
  void loadRepos()
}

async function syncAccount(forceReload = false): Promise<void> {
  const res = await ask(orca.plugin.request('account'))
  if (!res.ok) {
    signedInKey = undefined
    document.body.replaceChildren(noAccountView({ active: null, logins: [], checkedPaths: [] }, res.error))
    return
  }
  await applyAccountStatus(res.value, forceReload)
}

// ---- Keyboard navigation
document.addEventListener('keydown', (event) => {
  const target = event.target as HTMLElement | null
  const typing = target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)
  const modalOpen = Boolean(document.querySelector('.backdrop,.popover'))

  if (event.key.toLowerCase() === 'f' && (event.ctrlKey || event.metaKey) && view.page !== 'projects' && !modalOpen && (!openDetail || isSplitNow())) {
    event.preventDefault()
    search.focus()
    search.select()
    return
  }
  if (typing || modalOpen || !accountStatus.active) return

  if (event.key === 'Escape' && openDetail && !isSplitNow()) {
    event.preventDefault()
    openDetail.close()
    openDetail = null
    openTask = null
    detailExpanded = false
    drawLayout()
    return
  }
  if (event.key === 'r' && !event.ctrlKey && !event.metaKey && !event.altKey) {
    event.preventDefault()
    reloadAll()
    return
  }
  if (event.key === 'c' && !event.ctrlKey && !event.metaKey && !event.altKey) {
    event.preventDefault()
    newIssue(repos, effectiveRepo(), () => {
      if (view.page === 'issues') void load()
    })
    return
  }
  if (view.page === 'projects' || currentItems.length === 0) return

  if (event.key === 'j' || event.key === 'ArrowDown' || event.key === 'k' || event.key === 'ArrowUp') {
    event.preventDefault()
    const step = event.key === 'j' || event.key === 'ArrowDown' ? 1 : -1
    const idx = currentItems.findIndex((item) => keyOf(item) === selectedKey)
    const nextIdx = idx < 0 ? 0 : Math.max(0, Math.min(currentItems.length - 1, idx + step))
    const item = currentItems[nextIdx]
    selectedKey = keyOf(item)
    highlightSelected()
    list.querySelector<HTMLElement>(`[data-key="${CSS.escape(selectedKey)}"]`)?.scrollIntoView({ block: 'nearest' })
    if (isSplitNow()) showDetail(item, 'talk')
    return
  }
  if (event.key === 'Enter' && selectedKey && !openDetail) {
    const item = currentItems.find((entry) => keyOf(entry) === selectedKey)
    if (item) {
      event.preventDefault()
      showDetail(item, 'talk')
    }
  }
})

window.addEventListener('resize', () => {
  const crossed =
    (lastWidth < SPLIT_MIN && window.innerWidth >= SPLIT_MIN) ||
    (lastWidth >= SPLIT_MIN && window.innerWidth < SPLIT_MIN) ||
    (lastWidth < NARROW_MAX && window.innerWidth >= NARROW_MAX) ||
    (lastWidth >= NARROW_MAX && window.innerWidth < NARROW_MAX)
  lastWidth = window.innerWidth
  if (crossed && accountStatus.active) {
    drawToolbar()
    if (openDetail && openTask) {
      showDetail(openTask, openDetail.tab())
    } else if (isSplitNow() && currentItems.length > 0) {
      showDetail(currentItems[0], 'talk')
    }
    drawLayout()
    if (lastTaskPage && view.page !== 'projects') drawPager(lastTaskPage)
    void load(true)
  }
})

// ---- Boot & Orca host listeners
try {
  // On sidebar panels `orca.document.get()` can stay pending forever, so never block boot indefinitely.
  const docPromise = orca.document?.get().catch(() => undefined)
  if (isEditorTab && docPromise) {
    await Promise.race([docPromise, new Promise<void>((resolve) => setTimeout(resolve, 400))])
  }

  const tabState = isEditorTab && orca.document && 'getViewState' in orca.document ? (orca.document.getViewState() as Partial<View> | null) : null
  const savedView = (await orca.storage.get(VIEW).catch(() => null)) as Partial<View> | null
  const savedMode = (await orca.storage.get(TABLE_MODE_KEY).catch(() => null)) as ViewMode | null
  if (savedView) view = { ...view, ...savedView }
  if (tabState) view = { ...view, ...tabState }
  if (savedMode === 'split' || savedMode === 'table') view.mode = savedMode

  const settings = (await orca.settings.get().catch(() => ({}))) as { autoRepo?: boolean }
  autoRepoEnabled = settings.autoRepo !== false
  orca.settings.onDidChange(({ key }) => {
    if (key === 'autoRepo') {
      void orca.settings.get('autoRepo').then((value) => {
        autoRepoEnabled = value !== false
        repoOverride = undefined
        drawToolbar()
        if (accountStatus.active) void load()
      })
    }
  })

  const worn = await orca.storage.get(SKIN).catch(() => null)
  skin = SKINS.find(([id]) => id === worn)?.[0] ?? 'orca'
  wear()
  new MutationObserver(wear).observe(document.documentElement, { attributeFilter: ['class'] })
  orca.on('theme', wear)

  if (orca.host.has('editor.readTypography')) {
    void orca.host.call('editor.readTypography').then(applyTypography).catch(() => undefined)
  }
  orca.on('editor.typography.changed', (typo) => applyTypography(typo))

  orca.storage.onDidChange(({ key }) => {
    if (key === 'skin') {
      void orca.storage.get(SKIN).then((next) => {
        skin = SKINS.find(([id]) => id === next)?.[0] ?? 'orca'
        wear()
      })
    } else if (key === 'account') {
      void syncAccount(true)
    }
  })

  orca.plugin.on('context.changed', (ctx) => applyContext(ctx))
  orca.plugin.on('account.changed', (status) => void applyAccountStatus(status, true))

  // Initial paint while worker starts up
  drawToolbar()
  drawLayout()
  list.className = `list ${view.page} is-feed`
  if (view.page !== 'projects') list.replaceChildren(...skeleton(true))
  document.body.replaceChildren(app)
  await syncAccount()
} catch (err) {
  const message = err instanceof Error ? err.message : String(err)
  console.error('gitea-browser boot failed:', message)
  document.body.replaceChildren(el('p', { className: 'alert bad', role: 'alert' }, `Gitea Browser 启动失败：${message}`))
}
