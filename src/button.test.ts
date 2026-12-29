import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { placeButton } from './button'

for (const [button, shown] of [[undefined, 'gitea-right'], ['left', 'gitea-left'], ['hidden', undefined]] as const)
  test(`shows the button where the setting says: ${button ?? 'default'}`, async () => {
    const host = mockHost({ settings: button ? { button } : {}, results: { 'statusBar.update': { ok: true } } })
    const worker = await mountWorker({ default: (orca) => orca.commands.register('open', () => placeButton(orca)) }, { host })
    await worker.command('open')
    assert.deepEqual(host.refusals, [])
    const calls = host.callsOf('statusBar.update') as { id: string; visible: boolean }[]
    assert.equal(calls.length, 2)
    assert.equal(calls.find(({ visible }) => visible)?.id, shown)
  })

test('shows pending review count when statusBadge is enabled and hides when disabled', async () => {
  const host = mockHost({ settings: { statusBadge: true }, results: { 'statusBar.update': { ok: true } } })
  const worker = await mountWorker({ default: (orca) => orca.commands.register('open', () => placeButton(orca, { count: 4 })) }, { host })
  await worker.command('open')
  const calls = host.callsOf('statusBar.update') as { id: string; text: string; tone: string }[]
  assert.equal(calls[0].text, 'Gitea · 4')
  assert.equal(calls[0].tone, 'accent')

  const hostOff = mockHost({ settings: { statusBadge: false }, results: { 'statusBar.update': { ok: true } } })
  const workerOff = await mountWorker({ default: (orca) => orca.commands.register('open', () => placeButton(orca, { count: 4 })) }, { host: hostOff })
  await workerOff.command('open')
  const offCalls = hostOff.callsOf('statusBar.update') as { id: string; text: string; tone: string }[]
  assert.equal(offCalls[0].text, 'Gitea')
  assert.equal(offCalls[0].tone, 'neutral')
})
