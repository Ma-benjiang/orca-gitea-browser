// One press opens the task page in the workspace on screen. Orca ties a main-area tab to a file, so an empty one
// is kept in each workspace where the page was opened.
import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { OrcaWorkerApi } from 'orca/worker'
import { openInWsl, openPanel, recentWsl, type Run } from './orca-cli'

/** Orca shows this name on the tab. */
export const FILE = 'Gitea 任务'
/** Orca cannot bring a file tab of a WSL workspace to the front, so the person has to pick it. */
export const PICK = '请点击上方的“Gitea 任务”标签页。'
/** Orca runs its own Tasks page when a replacement takes 2 s. */
const PATIENCE_MS = 1_500
export type Disk = { exists: (path: string) => boolean; create: (path: string) => void }
/** `wx` never overwrites. */
const disk: Disk = { exists: existsSync, create: (path) => writeFileSync(path, '', { flag: 'wx' }) }

function keepFile(path: string, { exists, create }: Disk): void {
  if (!exists(path)) create(path)
}

/** What Orca should tell the person; nothing when the page is on screen. */
export async function openBoard(orca: OrcaWorkerApi, run: Run, files: Disk = disk): Promise<string | undefined> {
  const [{ workspaces }, context] = await Promise.all([orca.host.call('workspace.list', {}), orca.host.call('workspace.readContext').catch(() => null)])
  const local = workspaces.filter(({ path, hostId }) => (hostId === null || hostId === 'local') && files.exists(path))
  const focused = local.find(({ id }) => id === context?.workspaceId)
  if (!focused) {
    // Orca names no focused workspace to plugins while one on a WSL host is on screen.
    const wsl = await recentWsl(run).catch(() => null)
    if (wsl) {
      keepFile(`${wsl.files}\\${FILE}`, files)
      await openInWsl(run, wsl, FILE)
      return PICK
    }
  }
  const workspace = focused ?? local[0]
  if (!workspace) return '找不到可以打开标签页的工作区。请先在 Orca 打开一个 Project。'
  keepFile(join(workspace.path, FILE), files)
  await orca.host.call('workspace.open', { workspaceId: workspace.id })
  await orca.host.call('editor.open', { workspaceId: workspace.id, path: FILE })
  return undefined
}

/** Where the person's setting says: the sidebar, or a tab of the main area. */
export async function open(orca: OrcaWorkerApi, run: Run, files: Disk = disk): Promise<string | undefined> {
  const { place = 'sidebar' } = (await orca.settings.get()) as { place?: string }
  if (place === 'tab') return openBoard(orca, run, files)
  await openPanel(run)
  return undefined
}

/** Answers in time even when the command line is slow; the page then opens a moment later. */
export function openSoon(orca: OrcaWorkerApi, run: Run): Promise<string | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const opening = open(orca, run)
  opening.catch((cause: unknown) => orca.log(`open: ${cause instanceof Error ? cause.message : 'failed'}`))
  const patience = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), PATIENCE_MS)
  })
  return Promise.race([opening, patience]).finally(() => {
    if (timer !== undefined) clearTimeout(timer)
  })
}
