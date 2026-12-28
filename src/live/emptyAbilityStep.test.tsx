// @vitest-environment jsdom
/** ui-browser#178: a player with no start-of-battle ability is not asked whether to use one. */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import type { Command, SubmitResult } from 'sc-console/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@react-three/fiber', () => ({
  Canvas: () => null,
  useFrame: () => {},
  useThree: () => ({}),
  useLoader: () => null,
}))

import { useConsoleStore } from '../console/consoleStore'
import { PopLayerProvider } from '../hud/common/PopLayer'
import { CombatViewport } from '../hud/combat/CombatViewport'
import { useAsksForBattlePass } from './emptyAbilityStep'
import { useLiveToastStore } from './hud/liveToasts'
import { useLiveStore } from './liveStore'
import { setLiveSession } from './sessionRegistry'
import { resetSubmitGuard } from './submitGuard'

const ORDER = { owner: 'p1', type: 'MOBILIZE', special: false, index: 0 }
const cmd = (type: string, rest: object = {}): Command =>
  ({ '@type': type, player: 'p1', order: ORDER, ...rest }) as unknown as Command

const PASS = cmd('PassStartOfBattleAbilities')

const accepted = { ok: true, events: [] } as unknown as SubmitResult
const rejected = { ok: false, rejection: { '@type': 'NotYourTurn' } } as unknown as SubmitResult

let container: HTMLDivElement
let root: Root
let asks: boolean
let submit: ReturnType<typeof vi.fn<(cmd: Command) => Promise<SubmitResult>>>

function Probe() {
  asks = useAsksForBattlePass()
  return null
}

async function offer(legal: Command[], seq = 1): Promise<void> {
  await act(async () => useLiveStore.getState().setLegal(legal, seq, 'p1'))
}

beforeEach(async () => {
  resetSubmitGuard()
  submit = vi.fn(async () => accepted)
  setLiveSession({ submit } as never)
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
  container = document.createElement('div')
  root = createRoot(container)
  // The real combat window, still closed: it is what mounts the automatic pass.
  await act(async () =>
    root.render(
      <PopLayerProvider>
        <CombatViewport />
        <Probe />
      </PopLayerProvider>,
    ),
  )
})

afterEach(() => {
  act(() => root.unmount())
  setLiveSession(null)
  useConsoleStore.setState({ activeSeat: null, mapLive: true, eventTail: [] })
  useLiveStore.getState().clear()
  useLiveToastStore.setState({ toasts: [] })
  resetSubmitGuard()
})

describe('the start-of-battle ability step', () => {
  it('passes by itself when passing is all there is', async () => {
    await offer([PASS])
    expect(submit.mock.calls).toEqual([[PASS]])
    expect(asks).toBe(false)
  })

  it.each([
    ['a technology', cmd('UseStartOfBattleAbility', { ability: 7, payment: [] })],
    ['Consume', cmd('UseConsume', { ability: 9, unitToDestroy: null })],
    ['an Event card', cmd('UseEventCardStartOfBattleAbility', { card: 12 })],
    ['a Retreat card', cmd('UseRetreatEventCard', { card: 13, destAreaIndex: 1, units: [] })],
    ['a hero ability', cmd('UseHeroStartOfBattleAbility')],
    ['a command this app does not know', cmd('UseWhateverComesNext')],
  ])('waits for the player who has %s to use', async (_name, ability) => {
    await offer([PASS, ability])
    expect(submit).not.toHaveBeenCalled()
    expect(asks).toBe(true)
  })

  it('passes once the last ability is used up', async () => {
    await offer([PASS, cmd('UseConsume', { ability: 9, unitToDestroy: null })])
    await offer([PASS], 2)
    expect(submit.mock.calls).toEqual([[PASS]])
  })

  it('sends one pass even if the offers refresh while it is on its way', async () => {
    submit.mockImplementation(() => new Promise(() => {}))
    await offer([PASS])
    await offer([{ ...PASS }])
    expect(submit).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['nothing', []],
    ['the only other pass', [cmd('PassMobilizeStep')]],
    ['a single confirm', [cmd('ConfirmArrangement')]],
  ])('leaves %s alone', async (_name, legal) => {
    await offer(legal)
    expect(submit).not.toHaveBeenCalled()
    expect(asks).toBe(false)
  })

  it.each([
    ['refused', async () => rejected],
    [
      'lost',
      async () => {
        throw new Error('offline')
      },
    ],
  ])('hands the pass to the player when it is %s', async (_name, answer) => {
    submit.mockImplementation(answer)
    await offer([PASS])
    expect(submit).toHaveBeenCalledTimes(1)
    expect(asks).toBe(true)
    expect(useLiveToastStore.getState().toasts).toEqual([])
  })

  it('goes one move further back when undo led to it', async () => {
    useLiveStore.getState().setProjection({ player: 'p1' } as never, {} as never)
    const undone = { seq: 5, event: { '@kind': 'MoveUndone', player: 'p1' }, seat: 'p1' }
    useConsoleStore.setState({ eventTail: [undone] as never })
    await offer([PASS])
    expect(submit.mock.calls).toEqual([[{ '@type': 'Undo', player: 'p1' }]])
  })

  it('passes again when there is nothing further back', async () => {
    useLiveStore.getState().setProjection({ player: 'p1' } as never, {} as never)
    const undone = { seq: 5, event: { '@kind': 'MoveUndone', player: 'p1' }, seat: 'p1' }
    useConsoleStore.setState({ eventTail: [undone] as never })
    submit.mockImplementation(async (c) => (c['@type'] === 'Undo' ? rejected : accepted))
    await offer([PASS])
    expect(submit).toHaveBeenLastCalledWith(PASS)
  })

  it('does nothing outside live play', async () => {
    await act(async () => useConsoleStore.setState({ mapLive: false }))
    await offer([PASS])
    expect(submit).not.toHaveBeenCalled()
  })
})
