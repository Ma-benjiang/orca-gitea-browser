// The page one pull request or issue opens into — calm reading layout, live Orca workspace pill,
// collapsible grouped Checks, and Unified/Split diff viewer synced to Orca editor typography.
import type { Check, CheckState, Diff, OrcaContext, OrcaWorkspace, PullFacts, Result, Remark, Task, TaskDetail } from '../src/protocol'
import { type FileDiff, parseDiff, toSplitRows } from './diff'
import { confirmState, editAssignees, editLabels, editReviewers, openMergeDialog, startAgent, submitReview } from './dialogs'
import { btn, type Child, el, icon, menu, modEnter, nodes, toast } from './dom'
import { ask, avatar, CHECK, checkSummary, copy, delta, fullTime, isPull, keyOf, labelChip, markdown, mergeSummary, openExternal, relativeTime, shortRepoName, stateBadge, VERDICT, workspacePill } from './parts'

export type Tab = 'talk' | 'checks' | 'files'
export type DiffMode = 'unified' | 'split'

/** What was typed but not sent, kept while the tab is open. */
const drafts = new Map<string, string>()
const MAX_LINES = 1_500
let savedDiffMode: DiffMode = 'unified'

const CHECK_ORDER: CheckState[] = ['failure', 'pending', 'success', 'skipped']
const CHECK_LABELS: Record<CheckState, string> = {
  failure: '失败',
  pending: '运行中',
  success: '通过',
  skipped: '已跳过'
}

const time = (at: number) => el('span', { className: 'muted', title: fullTime(at) }, relativeTime(at))

function checkUrl(raw: string, taskUrl: string): string {
  if (/^https?:\/\//i.test(raw)) return raw
  if (raw.startsWith('/')) {
    try {
      return new URL(taskUrl).origin + raw
    } catch {
      return ''
    }
  }
  return ''
}

function summarizeCheckHeadline(checks: Check[]): { headline: string; detail: string; icon: string; tone: string } {
  if (checks.length === 0) return { headline: '暂无 Checks', detail: '', icon: 'circle-minus', tone: 'muted' }
  const counts: Record<CheckState, number> = { failure: 0, pending: 0, success: 0, skipped: 0 }
  for (const check of checks) counts[check.state] += 1
  const parts: string[] = []
  if (counts.failure) parts.push(`${counts.failure} 失败`)
  if (counts.pending) parts.push(`${counts.pending} 运行中`)
  if (counts.success) parts.push(`${counts.success} 通过`)
  if (counts.skipped) parts.push(`${counts.skipped} 跳过`)
  const detail = parts.length > 1 ? parts.join(' · ') : ''
  if (counts.failure) return { headline: `${counts.failure} 项 Checks 失败`, detail, icon: 'circle-x', tone: 'bad' }
  if (counts.pending) return { headline: `${counts.pending} 项 Checks 运行中`, detail, icon: 'clock', tone: 'warn' }
  if (counts.success) return { headline: `${counts.success} 项 Checks 全部通过`, detail, icon: 'circle-check', tone: 'good' }
  return { headline: `${counts.skipped} 项 Checks 已跳过`, detail: '', icon: 'circle-minus', tone: 'muted' }
}

function renderCheckRow(check: Check, taskUrl: string): HTMLElement {
  const url = checkUrl(check.url, taskUrl)
  const look = CHECK[check.state]
  const row = el(
    url ? 'button' : 'div',
    url ? { type: 'button', className: 'check-line clickable' } : 'check-line',
    el('span', look.tone, icon(look.icon, 14)),
    el('span', 'check-name truncate', check.name),
    el('span', 'muted truncate grow', check.description || ''),
    url && icon('external-link', 12, 'muted')
  )
  if (url) row.addEventListener('click', () => openExternal(url))
  return row
}

function renderDiffBody(body: HTMLElement, file: FileDiff, mode: DiffMode, limit: number): void {
  if (file.lines.length === 0) {
    body.replaceChildren(el('p', 'muted pad-sm', file.binary ? '二进制文件。' : '没有文本变更。'))
    return
  }
  if (mode === 'split') {
    const rows = toSplitRows(file.lines)
    const shown = rows.slice(0, limit)
    const splitSide = (line: FileDiff['lines'][number] | null, side: 'old' | 'new') => {
      if (!line) return el('div', 'split-cell empty')
      const no = side === 'old' ? line.old : line.new
      const mark = line.kind === 'add' ? '+' : line.kind === 'del' ? '−' : ' '
      return el('div', `split-cell ${line.kind}`, el('span', 'no', String(no ?? '')), el('span', 'mark', mark), el('span', 'src', line.text || ' '))
    }
    body.replaceChildren(
      ...shown.map((row) =>
        row.kind === 'hunk'
          ? el('div', 'split-hunk', row.text)
          : el('div', 'split-row', splitSide(row.left, 'old'), splitSide(row.right, 'new'))
      ),
      ...(rows.length > limit ? [btn(`显示其余 ${rows.length - limit} 行`, { className: 'ghost more-lines', onclick: () => renderDiffBody(body, file, mode, Infinity) })] : [])
    )
    return
  }
  body.replaceChildren(
    ...file.lines.slice(0, limit).map((line) =>
      el(
        'div',
        `line ${line.kind}`,
        el('span', 'no', String(line.old ?? '')),
        el('span', 'no', String(line.new ?? '')),
        el('span', 'mark', line.kind === 'add' ? '+' : line.kind === 'del' ? '−' : ' '),
        el('span', 'src', line.text || ' ')
      )
    ),
    ...(file.lines.length > limit ? [btn(`显示其余 ${file.lines.length - limit} 行`, { className: 'ghost more-lines', onclick: () => renderDiffBody(body, file, mode, Infinity) })] : [])
  )
}

function fileView(file: FileDiff, open: boolean, mode: DiffMode): HTMLElement {
  const body = el('div', `code ${mode === 'split' ? 'is-split' : 'is-unified'}`)
  const copyPath = btn(null, {
    icon: 'copy',
    className: 'ghost square tiny',
    label: '复制文件路径',
    onclick: () => void copy(file.path, '已复制文件路径')
  })
  const node = el('details', { className: 'file', open })
  node.append(
    el(
      'summary',
      {},
      icon('chevron-right', 14, 'turn'),
      el('code', 'grow truncate file-path', file.from ? `${file.from} → ${file.path}` : file.path),
      file.status !== 'modified' && el('span', `file-status status-${file.status}`, { added: '新增', deleted: '删除', renamed: '重命名' }[file.status]),
      el('span', 'good num', `+${file.additions}`),
      el('span', 'bad num', `−${file.deletions}`),
      copyPath
    ),
    body
  )
  const fill = () => node.open && body.childElementCount === 0 && renderDiffBody(body, file, mode, MAX_LINES)
  node.addEventListener('toggle', fill)
  fill()
  return node
}

export type DetailPage = {
  node: HTMLElement
  tab: () => Tab
  close: () => void
  setContext: (ctx: OrcaContext | null, linked: OrcaWorkspace | null) => void
}

export type DetailOptions = {
  embedded?: boolean
  expanded?: boolean
  context?: OrcaContext | null
  linkedWorkspace?: OrcaWorkspace | null
  onToggleExpand?: () => void
  onOpenWorkspace?: (workspaceId: string) => void
  onLaunched?: () => void
  onback: () => void
  onchanged: () => void
  findLinked?: (task: Task, headBranch?: string | null, headRepo?: string | null) => OrcaWorkspace | null
}

export function detailPage(start: Task, initialTab: Tab, options: DetailOptions): DetailPage {
  let task = start
  let tab: Tab = initialTab
  let full: TaskDetail | null = null
  let diff: Result<Diff> | null = null
  let problem: string | null = null
  let turn = 0
  let checksToggled: boolean | null = initialTab === 'checks' ? true : null
  let activityOpen = true
  let checksFilter: 'all' | 'failure' = 'all'
  let fileFilter = ''
  let diffMode: DiffMode = savedDiffMode
  let context: OrcaContext | null = options.context ?? null
  let linkedWs: OrcaWorkspace | null = options.linkedWorkspace ?? null
  let editingBody = false
  let bodyDraft = ''
  let bodyPreview = false
  let editingTitle = false
  let titleDraft = ''
  const collapsedCards = new Set<string>()

  const pull = isPull(start)
  const place = { repo: start.repo, number: start.number }
  const kind = pull ? 'pulls' : 'issues'
  const top = el('div', 'band top')
  const tabsBar = el('div', { className: 'tabs band detail-tabs', role: 'tablist' })
  const body = el('div', 'detail-body')
  const node = el('section', `detail ${options.embedded ? 'is-embedded' : ''}`, top, tabsBar, body)

  const changed = () => {
    options.onchanged()
    void load()
  }

  function startBodyEdit(detail: TaskDetail): void {
    if (detail.bodyTruncated) {
      toast('正文过长已截断，请在 Gitea 网页端编辑。', true)
      return
    }
    editingBody = true
    bodyDraft = detail.body
    bodyPreview = false
    if (tab !== 'talk') tab = 'talk'
    draw()
    const area = body.querySelector<HTMLTextAreaElement>('.desc-editor textarea')
    if (area) {
      area.focus()
      area.setSelectionRange(area.value.length, area.value.length)
    }
  }

  function startTitleEdit(): void {
    editingTitle = true
    titleDraft = task.title
    draw()
    const input = body.querySelector<HTMLInputElement>('.title-editor input')
    if (input) {
      input.focus()
      input.select()
    }
  }

  const resolveLinked = (): OrcaWorkspace | null => {
    if (options.findLinked) {
      const found = options.findLinked(
        task,
        full?.pull?.headRef || full?.pull?.head || task.headBranch,
        full?.pull?.headRepo ?? task.headRepo
      )
      if (found) return found
    }
    return linkedWs
  }

  function drawHead(): void {
    const facts = full?.pull ?? null
    const mergeState = facts && task.state === 'open' ? mergeSummary(task, facts) : null
    const ws = resolveLinked()
    const isCurrentWs = Boolean(ws && ws.id === context?.focused?.workspaceId)
    const keyPill = btn(`${shortRepoName(task.repo)} / #${task.number}`, {
      className: 'ghost tiny mono key-pill',
      label: `复制 ${keyOf(task)}`,
      onclick: () => void copy(keyOf(task), `已复制 ${keyOf(task)}`)
    })
    const more = btn(null, {
      icon: 'ellipsis',
      className: 'ghost square',
      label: '更多操作',
      onclick: () =>
        menu(more, [
          { text: '刷新详情', icon: 'refresh-cw', run: () => void load() },
          ...(full ? [{ text: '编辑描述', icon: 'pencil', run: () => startBodyEdit(full!) }] : []),
          { text: '编辑标题', icon: 'pencil', run: () => startTitleEdit() },
          ...(facts?.head ? [{ text: `复制分支：${facts.head}`, icon: 'git-branch', run: () => void copy(facts.head, '已复制分支名') }] : []),
          { text: '在浏览器中打开', icon: 'external-link', run: () => openExternal(task.url) },
          { text: '复制链接', icon: 'copy', run: () => void copy(task.url) },
          ...(task.merged
            ? []
            : [
                null,
                task.state === 'open'
                  ? { text: pull ? 'Close PR' : 'Close Issue', icon: 'circle-x', danger: true, run: () => confirmState(task, 'closed', changed) }
                  : { text: pull ? 'Reopen PR' : 'Reopen Issue', icon: 'circle-dot', run: () => confirmState(task, 'open', changed) }
              ])
        ])
    })

    top.replaceChildren(
      ...nodes(
        !options.embedded
          ? btn(null, { icon: 'arrow-left', className: 'ghost square', label: '返回列表 (Esc)', onclick: options.onback })
          : null,
        options.onToggleExpand
          ? btn(null, {
              icon: options.expanded ? 'minimize-2' : 'maximize-2',
              className: 'ghost square expand-btn',
              label: options.expanded ? '恢复分栏视图' : '展开详情',
              onclick: options.onToggleExpand
            })
          : null,
        keyPill,
        btn(null, { icon: 'external-link', className: 'ghost square narrow-hide', label: '在浏览器中打开', onclick: () => openExternal(task.url) }),
        el('span', 'grow'),
        ws && workspacePill(ws, false, options.onOpenWorkspace ? () => options.onOpenWorkspace!(ws.id) : undefined, isCurrentWs),
        ...(facts && task.state === 'open'
          ? [
              btn('Review', { icon: 'message-square', className: 'outline compact-hide', onclick: () => submitReview(task, facts, changed) }),
              !task.draft
                ? btn('Merge', {
                    icon: 'git-merge',
                    className: `top-action ${mergeState?.ready ? 'tinted' : 'outline'}`,
                    label: 'Merge PR',
                    onclick: () => openMergeDialog(task, facts, changed, undefined, !mergeState?.ready)
                  })
                : null
            ]
          : []),
        btn('交给 Agent', {
          icon: 'sparkles',
          className: 'primary top-action',
          label: '交给 Agent 处理',
          onclick: () => void startAgent(task, facts, context, options.onLaunched)
        }),
        more
      )
    )

    const checks = facts && checkSummary(facts.checks)
    const names: [Tab, string, string, string][] = pull
      ? [
          ['talk', 'Conversation', 'message-square', ''],
          ['checks', 'Checks', 'list-checks', checks && !checks.empty ? String(facts!.checks.length) : ''],
          ['files', 'Files changed', 'files', facts && facts.files > 0 ? String(facts.files) : '']
        ]
      : [['talk', 'Conversation', 'message-square', '']]
    tabsBar.replaceChildren(
      ...names.map(([id, text, image, count]) => {
        const button = btn(text, { icon: image, className: 'tab', onclick: () => show(id) })
        button.role = 'tab'
        button.ariaSelected = String(id === tab)
        if (count) button.append(el('span', `count ${id === 'checks' && checks?.tone === 'bad' ? 'bad' : ''}`, count))
        return button
      })
    )
  }

  function property(title: string, content: Child[], edit?: (anchor: HTMLElement) => void): HTMLElement {
    const label = el('span', 'prop-label', title)
    const inner: Child[] = content.length > 0 ? content : [el('span', 'prop-empty', '添加')]
    if (!edit) return el('div', 'prop-item', label, ...inner)
    const trigger = btn(null, { className: 'ghost prop-btn', label: `编辑 ${title}`, onclick: () => edit(trigger) })
    trigger.append(label, ...nodes(...inner))
    return trigger
  }

  function hero(detail: TaskDetail): HTMLElement {
    const facts = detail.pull
    const mergeState = facts && task.state === 'open' ? mergeSummary(task, facts) : null
    const branchBtn = facts
      ? btn(`${facts.head} → ${facts.base}`, {
          icon: 'git-branch',
          className: 'ghost branch-pill',
          label: `复制分支 ${facts.head}`,
          onclick: () => void copy(facts.head, '已复制分支名')
        })
      : null
    const props = el(
      'div',
      'props-strip',
      facts &&
        property(
          'Reviewers',
          facts.reviewers.map((entry) =>
            el(
              'span',
              'prop-person',
              avatar(entry.user, 16),
              el('span', 'truncate', entry.user.login),
              el('span', { className: VERDICT[entry.verdict].tone, title: VERDICT[entry.verdict].text }, icon(VERDICT[entry.verdict].icon, 11))
            )
          ),
          (anchor) => void editReviewers(anchor, task, facts, changed)
        ),
      property(
        'Assignees',
        task.assignees.map((user) => el('span', 'prop-person', avatar(user, 16), el('span', 'truncate', user.login))),
        (anchor) => void editAssignees(anchor, task, changed)
      ),
      property(
        'Labels',
        task.labels.length > 0 ? [el('span', 'chips', ...task.labels.map(labelChip))] : [],
        (anchor) => void editLabels(anchor, task, changed)
      ),
      detail.milestone ? property('Milestone', [el('span', 'prop-val', detail.milestone)]) : null
    )

    let titleNode: HTMLElement
    if (editingTitle) {
      const input = el('input', { type: 'text', ariaLabel: '标题', value: titleDraft })
      const cancelBtn = btn('取消', {
        className: 'ghost small',
        onclick: () => {
          editingTitle = false
          draw()
        }
      })
      const saveBtn = btn('保存', {
        className: 'primary small',
        onclick: async () => {
          const trimmed = input.value.trim()
          if (!trimmed) {
            toast('标题不能为空。', true)
            input.focus()
            return
          }
          if (trimmed === task.title) {
            editingTitle = false
            draw()
            return
          }
          saveBtn.disabled = cancelBtn.disabled = input.disabled = true
          const answer = await ask(orca.plugin.request('editTask', { ...place, kind, title: trimmed }))
          saveBtn.disabled = cancelBtn.disabled = input.disabled = false
          if (!answer.ok) {
            toast(answer.error, true)
            input.focus()
            return
          }
          task = { ...task, title: trimmed }
          if (full) full = { ...full, task }
          editingTitle = false
          toast('已更新标题')
          changed()
        }
      })
      input.addEventListener('input', () => {
        titleDraft = input.value
      })
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && !event.isComposing) {
          event.preventDefault()
          saveBtn.click()
        } else if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          editingTitle = false
          draw()
        }
      })
      titleNode = el('div', 'title-editor', input, saveBtn, cancelBtn)
    } else {
      titleNode = el(
        'div',
        'hero-title-row',
        el('h1', {}, task.title, el('span', 'muted hero-num', ` #${task.number}`)),
        btn(null, {
          icon: 'pencil',
          className: 'ghost square tiny title-edit-btn',
          label: '编辑标题',
          onclick: () => startTitleEdit()
        })
      )
    }

    return el(
      'div',
      'hero',
      titleNode,
      el(
        'div',
        'meta',
        stateBadge(task),
        el('span', 'author', avatar(task.author, 18), el('span', {}, task.author.login)),
        branchBtn,
        ...(facts && (facts.additions > 0 || facts.deletions > 0) ? delta(facts) : []),
        time(task.updatedAt)
      ),
      mergeState && !mergeState.ready && !task.draft
        ? el('p', 'inline-notice warn', icon('triangle-alert', 14), '当前暂不可直接合并（可能存在冲突或等待 Checks 完成），仍可点击 Merge 设置自动合并。')
        : null,
      props
    )
  }

  function renderRemark(remark: Remark): HTMLElement {
    const verdict = remark.verdict && VERDICT[remark.verdict]
    const hasBody = Boolean(remark.body && remark.body.trim())
    const collapsed = hasBody && collapsedCards.has(remark.key)
    const head = el(
      hasBody ? 'button' : 'header',
      hasBody ? { type: 'button', className: 'card-head clickable' } : 'card-head',
      avatar(remark.author, 20),
      el('strong', {}, remark.author.login),
      verdict && el('span', `verdict ${verdict.tone}`, icon(verdict.icon, 12), verdict.text),
      el('span', 'grow'),
      time(remark.at),
      collapsed && icon('chevron-right', 13, 'muted')
    )
    const card = el(
      'article',
      'card',
      remark.place && el('div', 'card-place', icon('file-text', 11), el('code', 'truncate', remark.place)),
      head
    )
    const bodyWrap = hasBody ? markdown(remark.body) : null
    if (bodyWrap) {
      bodyWrap.hidden = collapsed
      card.append(bodyWrap)
      head.addEventListener('click', () => {
        if (collapsedCards.has(remark.key)) collapsedCards.delete(remark.key)
        else collapsedCards.add(remark.key)
        draw()
      })
    }
    return card
  }

  function checksDisclosure(facts: PullFacts): HTMLElement {
    const summary = summarizeCheckHeadline(facts.checks)
    const hasProblem = facts.checks.some((c) => c.state === 'failure' || c.state === 'pending')
    const expanded = checksToggled !== null ? checksToggled : hasProblem
    const head = el(
      facts.checks.length > 0 ? 'button' : 'div',
      facts.checks.length > 0 ? { type: 'button', className: 'disclosure-head' } : 'disclosure-head',
      el('span', summary.tone, icon(summary.icon, 16)),
      el('span', 'disclosure-copy grow', el('strong', {}, summary.headline), summary.detail && el('span', 'muted', summary.detail)),
      facts.checks.length > 0 && icon(expanded ? 'chevron-down' : 'chevron-right', 14, 'muted')
    )
    const card = el('section', 'disclosure-card', head)
    if (facts.checks.length > 0) {
      head.addEventListener('click', () => {
        checksToggled = !expanded
        draw()
      })
    }
    if (expanded && facts.checks.length > 0) {
      const groups = CHECK_ORDER.map((status) => ({
        status,
        items: facts.checks.filter((c) => c.state === status)
      })).filter((g) => g.items.length > 0)
      card.append(
        el(
          'div',
          'disclosure-body',
          ...groups.map((group) =>
            el(
              'div',
              'check-group',
              groups.length > 1 && el('div', 'check-group-title', CHECK_LABELS[group.status]),
              ...group.items.map((check) => renderCheckRow(check, task.url))
            )
          )
        )
      )
    }
    return card
  }

  function descriptionSection(detail: TaskDetail): HTMLElement {
    if (!editingBody) {
      const desc = el(
        'div',
        'description',
        detail.body ? markdown(detail.body) : el('p', 'muted', '暂无描述，点击右上角“编辑”添加。')
      )
      desc.addEventListener('dblclick', () => {
        const selected = window.getSelection()?.toString() ?? ''
        if (!selected && !detail.bodyTruncated) startBodyEdit(detail)
      })
      return el(
        'section',
        'desc-section',
        el(
          'div',
          'desc-head',
          el('span', 'desc-label', '描述'),
          el('span', 'grow'),
          btn('编辑', {
            icon: 'pencil',
            className: 'ghost tiny desc-edit-btn',
            label: detail.bodyTruncated ? '正文过长已截断，请在 Gitea 网页端编辑' : '编辑描述',
            disabled: Boolean(detail.bodyTruncated),
            onclick: () => startBodyEdit(detail)
          })
        ),
        desc
      )
    }

    let saving = false
    const saveBtn = btn('保存', {
      className: 'primary',
      disabled: bodyDraft === detail.body,
      onclick: async () => {
        if (saving || bodyDraft === detail.body) return
        saving = true
        saveBtn.disabled = cancelBtn.disabled = true
        if (area) area.disabled = true
        const answer = await ask(orca.plugin.request('editTask', { ...place, kind, body: bodyDraft }))
        saving = false
        cancelBtn.disabled = false
        if (area) area.disabled = false
        if (!answer.ok) {
          saveBtn.disabled = bodyDraft === detail.body
          toast(answer.error, true)
          return
        }
        if (full) full = { ...full, body: bodyDraft, bodyTruncated: false }
        editingBody = false
        toast('已更新描述')
        changed()
      }
    })
    const cancelBtn = btn('取消', {
      className: 'ghost',
      onclick: () => {
        editingBody = false
        draw()
      }
    })

    const editTab = btn('编辑', {
      className: `seg ${!bodyPreview ? 'on' : ''}`.trim(),
      onclick: () => {
        if (!bodyPreview) return
        bodyPreview = false
        draw()
        body.querySelector<HTMLTextAreaElement>('.desc-editor textarea')?.focus()
      }
    })
    const previewTab = btn('预览', {
      className: `seg ${bodyPreview ? 'on' : ''}`.trim(),
      onclick: () => {
        if (bodyPreview) return
        bodyPreview = true
        draw()
      }
    })

    let area: HTMLTextAreaElement | null = null
    let contentNode: HTMLElement
    if (bodyPreview) {
      contentNode = el(
        'div',
        'desc-preview',
        bodyDraft.trim() ? markdown(bodyDraft) : el('p', 'muted', '暂无内容可预览。')
      )
    } else {
      area = el('textarea', {
        rows: Math.min(14, Math.max(4, bodyDraft.split('\n').length + 1)),
        placeholder: '添加描述（支持 Markdown）…',
        ariaLabel: '描述',
        value: bodyDraft
      })
      area.addEventListener('input', () => {
        bodyDraft = area!.value
        saveBtn.disabled = saving || bodyDraft === detail.body
      })
      area.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
          event.preventDefault()
          if (!saveBtn.disabled) saveBtn.click()
        } else if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          editingBody = false
          draw()
        }
      })
      contentNode = area
    }

    return el(
      'section',
      'desc-editor',
      el(
        'div',
        'desc-editor-head',
        el('div', 'seg-group', editTab, previewTab),
        el('span', 'grow'),
        el('span', 'muted tiny-hint', '支持 Markdown')
      ),
      contentNode,
      el(
        'div',
        'composer-foot',
        cancelBtn,
        el('span', 'grow'),
        el('span', 'muted hint compact-hide', modEnter()),
        saveBtn
      )
    )
  }

  function talk(detail: TaskDetail): HTMLElement {
    const facts = detail.pull
    const text = el('textarea', {
      rows: 3,
      placeholder: `添加评论（支持 Markdown），${modEnter()} 提交`,
      ariaLabel: '评论',
      value: drafts.get(keyOf(task)) ?? ''
    })
    const send = btn('发表评论', {
      className: text.value.trim() ? 'primary' : 'secondary',
      disabled: !text.value.trim(),
      onclick: async () => {
        if (send.disabled || !text.value.trim()) return
        send.disabled = text.disabled = true
        const answer = await ask(orca.plugin.request('comment', { ...place, body: text.value }))
        send.disabled = text.disabled = false
        if (!answer.ok) return toast(answer.error, true)
        drafts.delete(keyOf(task))
        toast('已发表评论')
        changed()
      }
    })
    text.addEventListener('input', () => {
      drafts.set(keyOf(task), text.value)
      const ready = Boolean(text.value.trim())
      send.disabled = !ready
      send.className = `btn ${ready ? 'primary' : 'secondary'}`
    })
    text.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) send.click()
    })

    const approvals = detail.thread.filter((r) => r.verdict === 'approved').length
    const changesRequested = detail.thread.filter((r) => r.verdict === 'changes').length
    const commentCount = detail.thread.filter((r) => !r.verdict || r.verdict === 'commented').length

    const activityHead = el(
      'button',
      { type: 'button', className: 'section-toggle' },
      icon(activityOpen ? 'chevron-down' : 'chevron-right', 14, 'muted'),
      el('span', {}, '活动'),
      el('span', 'grow'),
      approvals > 0 && el('span', 'stat good', icon('circle-check', 12), String(approvals)),
      changesRequested > 0 && el('span', 'stat bad', icon('circle-x', 12), String(changesRequested)),
      commentCount > 0 && el('span', 'stat muted', icon('message-square', 11), String(commentCount))
    )
    activityHead.addEventListener('click', () => {
      activityOpen = !activityOpen
      draw()
    })

    return el(
      'div',
      'reading-column',
      hero(detail),
      facts && checksDisclosure(facts),
      descriptionSection(detail),
      detail.hidden > 0 || detail.thread.length > 0
        ? el(
            'section',
            'activity',
            activityHead,
            activityOpen &&
              el(
                'div',
                'activity-list',
                detail.hidden > 0 && el('p', 'muted small-note', `更早的 ${detail.hidden} 条内容请在 Gitea 查看。`),
                ...detail.thread.map(renderRemark)
              )
          )
        : null,
      el(
        'div',
        'composer',
        text,
        el(
          'div',
          'composer-foot',
          task.merged
            ? el('span')
            : btn(task.state === 'open' ? 'Close' : 'Reopen', {
                className: 'ghost',
                onclick: () => confirmState(task, task.state === 'open' ? 'closed' : 'open', changed)
              }),
          el('span', 'grow'),
          el('span', 'muted hint compact-hide', modEnter()),
          send
        )
      )
    )
  }

  function checksTab(detail: TaskDetail): HTMLElement {
    const facts = detail.pull!
    if (facts.checks.length === 0) {
      return el('div', 'reading-column', hero(detail), el('div', 'empty', icon('circle-minus', 22), el('h2', {}, '没有 Checks'), el('p', 'muted', '这个 commit 没有报告任何状态。')))
    }
    const failCount = facts.checks.filter((c) => c.state === 'failure').length
    const shown = checksFilter === 'failure' ? facts.checks.filter((c) => c.state === 'failure') : facts.checks
    const groups = CHECK_ORDER.map((status) => ({ status, items: shown.filter((c) => c.state === status) })).filter((g) => g.items.length > 0)
    const toolbar = el(
      'div',
      'sub-toolbar',
      btn(`全部 (${facts.checks.length})`, {
        className: `choice ${checksFilter === 'all' ? 'on' : ''}`,
        onclick: () => ((checksFilter = 'all'), draw())
      }),
      failCount > 0 &&
        btn(`仅失败 (${failCount})`, {
          className: `choice ${checksFilter === 'failure' ? 'on' : ''}`,
          onclick: () => ((checksFilter = 'failure'), draw())
        })
    )
    return el(
      'div',
      'reading-column',
      hero(detail),
      toolbar,
      el(
        'div',
        'disclosure-card',
        ...groups.map((group) =>
          el(
            'div',
            'check-group',
            el('div', 'check-group-title', `${CHECK_LABELS[group.status]} (${group.items.length})`),
            ...group.items.map((check) => renderCheckRow(check, task.url))
          )
        )
      )
    )
  }

  async function filesView(): Promise<void> {
    const mine = turn
    if (!diff) {
      body.replaceChildren(el('p', 'muted pad', '加载变更中…'))
      const answer = await ask(orca.plugin.request('diff', place))
      if (mine !== turn) return
      diff = answer
      if (tab !== 'files') return
    }
    if (!diff.ok) return failed(diff.error)
    const allFiles = parseDiff(diff.value.text)
    if (full?.pull && full.pull.files === 0 && full.pull.additions === 0 && full.pull.deletions === 0 && allFiles.length > 0) {
      full.pull.files = allFiles.length
      full.pull.additions = allFiles.reduce((sum, f) => sum + f.additions, 0)
      full.pull.deletions = allFiles.reduce((sum, f) => sum + f.deletions, 0)
      drawHead()
    }
    const needle = fileFilter.trim().toLowerCase()
    const files = needle ? allFiles.filter((file) => `${file.from ?? ''} ${file.path}`.toLowerCase().includes(needle)) : allFiles
    const filterInput = el('input', { type: 'text', placeholder: '筛选文件名…', value: fileFilter, ariaLabel: '筛选文件名', spellcheck: false })
    const container = el('div', 'files-list')
    const renderFiles = () => {
      const q = filterInput.value.trim().toLowerCase()
      const filtered = q ? allFiles.filter((file) => `${file.from ?? ''} ${file.path}`.toLowerCase().includes(q)) : allFiles
      container.replaceChildren(
        ...(filtered.length === 0
          ? [el('p', 'muted pad', q ? '没有匹配的文件。' : '没有变更。')]
          : filtered.map((file, index) => fileView(file, index < 15 && file.lines.length < 500, diffMode)))
      )
    }
    filterInput.addEventListener('input', () => {
      fileFilter = filterInput.value
      renderFiles()
    })

    const totalAdd = allFiles.reduce((sum, f) => sum + f.additions, 0)
    const totalDel = allFiles.reduce((sum, f) => sum + f.deletions, 0)
    const setMode = (next: DiffMode) => {
      if (diffMode === next) return
      diffMode = savedDiffMode = next
      void filesView()
    }

    const toolbar = el(
      'div',
      'diff-toolbar',
      el('div', 'diff-search', icon('search', 13), filterInput),
      el('span', 'diff-stat muted', `${files.length}/${allFiles.length} 个文件`),
      el('span', 'good num', `+${totalAdd}`),
      el('span', 'bad num', `−${totalDel}`),
      el('span', 'grow'),
      el(
        'div',
        'seg-group compact-hide',
        btn('Unified', { className: `seg ${diffMode === 'unified' ? 'on' : ''}`, onclick: () => setMode('unified') }),
        btn('Split', { className: `seg ${diffMode === 'split' ? 'on' : ''}`, onclick: () => setMode('split') })
      ),
      btn('展开', {
        className: 'ghost tiny',
        onclick: () => {
          for (const details of Array.from(container.querySelectorAll<HTMLDetailsElement>('details.file'))) details.open = true
        }
      }),
      btn('折叠', {
        className: 'ghost tiny',
        onclick: () => {
          for (const details of Array.from(container.querySelectorAll<HTMLDetailsElement>('details.file'))) details.open = false
        }
      })
    )

    body.replaceChildren(
      el(
        'div',
        `files ${diffMode === 'split' ? 'is-split' : ''}`,
        toolbar,
        diff.value.truncated && el('p', 'alert', icon('triangle-alert'), '变更过大，这里只显示前面的部分。', btn('在 Gitea 查看', { className: 'outline', onclick: () => openExternal(`${task.url}/files`) })),
        container
      )
    )
    renderFiles()
  }

  function failed(message: string): void {
    body.replaceChildren(el('p', { className: 'alert bad', role: 'alert' }, icon('triangle-alert'), el('span', 'grow', message), btn('重试', { className: 'outline', onclick: () => void load() })))
  }

  function draw(): void {
    drawHead()
    if (problem && !full) return failed(problem)
    if (!full) {
      return body.replaceChildren(
        el('div', 'reading-column', ...Array.from({ length: 4 }, () => el('div', 'bone tall')))
      )
    }
    if (tab === 'files' && full.pull) return void filesView()
    body.replaceChildren(tab === 'checks' && full.pull ? checksTab(full) : talk(full))
  }

  function show(next: Tab): void {
    tab = next
    draw()
    body.scrollTop = 0
  }

  async function load(): Promise<void> {
    const mine = ++turn
    const answer = await ask(orca.plugin.request('task', { kind, ...place }))
    if (mine !== turn) return
    diff = null
    problem = answer.ok ? null : answer.error
    if (answer.ok) {
      full = answer.value
      task = full.task
    } else if (full) {
      toast(answer.error, true)
    }
    const at = body.scrollTop
    draw()
    body.scrollTop = at
  }

  draw()
  void load()
  return {
    node,
    tab: () => tab,
    close: () => void turn++,
    setContext: (nextCtx, nextLinked) => {
      context = nextCtx
      linkedWs = nextLinked
      drawHead()
    }
  }
}
