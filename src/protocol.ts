// The panel <-> worker contract, declared once for both sides.
export type Kind = 'pulls' | 'issues'
export type State = 'open' | 'closed' | 'all'
export type AccountSource = 'tea' | 'env' | 'manual'
export type DiscoveredLogin = {
  name: string
  url: string
  login: string
  avatar?: string
  source: AccountSource
  isDefault: boolean
}
export type Account = {
  name: string
  url: string
  login: string
  avatar?: string
  source: AccountSource
}
export type AccountStatus = {
  active: Account | null
  logins: DiscoveredLogin[]
  checkedPaths: string[]
}

export type Item = {
  repo: string
  number: number
  title: string
  state: string
  draft: boolean
  merged: boolean
  author: string
  labels: string[]
  comments: number
  updatedAt: number
  url: string
}

// ---- The task page (sidebar panel & main-area tab)
export type User = { login: string; name: string; avatar: string }
export type Label = { id: number; name: string; color: string }
/** `@me` stands for the connected account wherever a login goes. */
export type Filters = {
  kind: Kind
  state: State | 'merged'
  repo: string | null
  text: string
  draft: boolean | null
  author: string | null
  assignee: string | null
  /** Asked to review. */
  reviewer: string | null
  reviewedBy: string | null
  mentions: string | null
  labels: string[]
}
export type Task = Omit<Item, 'labels' | 'author'> & {
  author: User
  labels: Label[]
  assignees: User[]
  isPull: boolean
  headBranch?: string | null
  headRepo?: string | null
}
/** `partial`: Gitea cannot filter this way itself, and there was more than this plugin reads. */
export type TaskPage = {
  items: Task[]
  total: number
  pageSize: number
  partial: boolean
  hasMore: boolean
}
export type Verdict = 'approved' | 'changes' | 'commented' | 'waiting'
export type Reviewer = { user: User; verdict: Verdict; team: boolean }
export type CheckState = 'success' | 'failure' | 'pending' | 'skipped'
export type Check = { name: string; state: CheckState; description: string; url: string }
export type PullFacts = {
  head: string
  headRef?: string
  headRepo?: string | null
  base: string
  sha: string
  additions: number
  deletions: number
  files: number
  mergeable: boolean
  reviewers: Reviewer[]
  checks: Check[]
}
export type WorkspacePull = {
  task: Task
  head: string
  headRef: string
  base: string
  mergeable: boolean
  checks: Check[]
  source: 'branch'
}
export type MergeStyle = 'merge' | 'rebase' | 'rebase-merge' | 'squash' | 'fast-forward-only'
export type RepoFacts = {
  labels: Label[]
  people: User[]
  reviewers: User[]
  mergeStyles: MergeStyle[]
  defaultStyle: MergeStyle
  deleteBranch: boolean
  canWrite: boolean
}
export type Remark = {
  key: string
  author: User
  at: number
  body: string
  verdict: Verdict | null
  place: string | null
}
export type TaskDetail = {
  task: Task
  createdAt: number
  body: string
  bodyTruncated?: boolean
  milestone: string | null
  pull: PullFacts | null
  thread: Remark[]
  hidden: number
}
export type Diff = { text: string; truncated: boolean }
export type Board = { id: number; title: string; open: number; closed: number }
export type Column = { id: number; title: string; color: string; items: Task[] }
export type Target = { repo: string; number: number }
export type ReviewEvent = 'APPROVED' | 'REQUEST_CHANGES' | 'COMMENT'

// ---- Orca workspace integration
export type WorkspaceAgentState = 'working' | 'permission' | 'done' | 'active' | 'inactive'
export type WorkspaceStatus = {
  state: WorkspaceAgentState
  unread: boolean
  terminalCount: number
  lastActivityAt: number | null
}
export type OrcaWorkspace = {
  id: string
  name: string
  project: string
  repo: string | null
  branch: string | null
  path: string
  hostId: string
  status: WorkspaceStatus | null
}
export type FocusedWorkspace = {
  workspaceId: string
  branch: string
  displayName: string
  repo: string | null
  loginName: string | null
}
export type TaskLink = {
  workspaceId: string
  kind: Kind
}
export type OrcaContext = {
  focused: FocusedWorkspace | null
  workspaces: OrcaWorkspace[]
  links: Record<string, TaskLink>
}

/** Somewhere Orca can start an agent: a workspace, or a repository that gets a new worktree. */
export type Place = {
  host: string
  hostName: string
  type: 'workspace' | 'repo'
  id: string
  name: string
  path: string
  repoKey: string | null
  branch?: string | null
  status?: WorkspaceAgentState | null
}
export type LaunchSurface = 'default' | 'chat' | 'terminal'
export type Launch = {
  place: Place
  agent: string
  prompt: string
  name: string
  url: string
  surface?: LaunchSurface
  baseBranch?: string
  taskKey?: string
  taskKind?: Kind
}

/** Failures travel as values, so their message reaches the panel unchanged. */
export type Result<T> = { ok: true; value: T } | { ok: false; error: string }

declare module 'orca' {
  interface PluginRequests {
    account: { output: Result<AccountStatus> }
    selectLogin: { input: { name: string }; output: Result<AccountStatus> }
    connect: { input: { url: string; token: string }; output: Result<AccountStatus> }
    disconnect: { output: Result<AccountStatus> }
    repos: { output: Result<string[]> }

    orcaContext: { output: Result<OrcaContext> }
    openWorkspace: { input: { workspaceId: string }; output: Result<null> }

    tasks: { input: { filters: Filters; page: number }; output: Result<TaskPage> }
    branchPull: { input: { repo: string; branch: string; fresh?: boolean }; output: Result<WorkspacePull | null> }
    task: { input: Target & { kind: Kind }; output: Result<TaskDetail> }
    pullFacts: { input: Target; output: Result<PullFacts> }
    diff: { input: Target; output: Result<Diff> }
    repoFacts: { input: { repo: string }; output: Result<RepoFacts> }
    avatar: { input: { url: string }; output: Result<string | null> }
    boards: { input: { repo: string }; output: Result<Board[]> }
    board: { input: { repo: string; id: number }; output: Result<Column[]> }

    createIssue: {
      input: { repo: string; title: string; body: string; labels: number[]; assignees: string[] }
      output: Result<Target>
    }
    editTask: {
      input: Target & { kind: Kind; title?: string; body?: string }
      output: Result<null>
    }
    comment: { input: Target & { body: string }; output: Result<null> }
    setState: { input: Target & { kind: Kind; state: 'open' | 'closed' }; output: Result<null> }
    setLabels: { input: Target & { labels: number[] }; output: Result<null> }
    setAssignees: { input: Target & { assignees: string[] }; output: Result<null> }
    setReviewers: { input: Target & { add: string[]; remove: string[] }; output: Result<null> }
    review: { input: Target & { event: ReviewEvent; body: string; sha: string }; output: Result<null> }
    merge: {
      input: Target & { style: MergeStyle; sha: string; deleteBranch: boolean; whenChecksSucceed: boolean }
      output: Result<null>
    }

    places: { output: Result<Place[]> }
    launch: { input: Launch; output: Result<{ workspaceId: string | null }> }
  }

  interface PluginPanelEvents {
    'context.changed': OrcaContext
    'account.changed': AccountStatus
  }
}
