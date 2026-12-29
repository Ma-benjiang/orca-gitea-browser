// Which side of the status bar has the button, and its optional pending-review badge.
import type { Disposable, OrcaWorkerApi } from 'orca/worker'

const SIDES = ['right', 'left'] as const

export type StatusBadge = { count: number | null; tooltip?: string }

export async function placeButton(orca: OrcaWorkerApi, badge?: StatusBadge): Promise<void> {
  const { button = 'right', statusBadge = true } = (await orca.settings.get()) as {
    button?: string
    statusBadge?: boolean
  }
  const showCount = statusBadge !== false && typeof badge?.count === 'number' && badge.count > 0
  const text = showCount ? `Gitea · ${badge.count}` : 'Gitea'
  const tone = showCount ? 'accent' : 'neutral'
  const tooltip = badge?.tooltip ?? (showCount ? `Gitea：${badge.count} 个待你 Review 的 PR` : '打开 Gitea 任务')
  await Promise.all(
    SIDES.map((side) =>
      orca.host.call('statusBar.update', {
        id: `gitea-${side}`,
        text,
        tone,
        tooltip,
        visible: side === button
      })
    )
  )
}

export function followButtonSetting(orca: OrcaWorkerApi, getBadge?: () => StatusBadge | undefined): Disposable {
  const place = () =>
    void placeButton(orca, getBadge?.()).catch((cause: unknown) =>
      orca.log(`status bar: ${cause instanceof Error ? cause.message : 'failed'}`)
    )
  const sub = orca.settings.onDidChange(place)
  place()
  return sub
}
