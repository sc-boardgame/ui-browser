// @vitest-environment jsdom
/** The map is drawn only while the player can see it. */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Command } from 'sc-console/core'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useConsoleStore } from '../console/consoleStore'
import { beginCloakWithdrawalPick, endCloakWithdrawalPick } from '../live/liveGestures'
import { useLiveStore } from '../live/liveStore'
import { useCombatStore } from '../state/combatStore'
import { MapViewport } from './MapViewport'

vi.mock('@react-three/fiber', async (original) => ({
  ...(await original<object>()),
  Canvas: ({ frameloop }: { frameloop: string }) => <div data-frameloop={frameloop} />,
}))

const WITHDRAW = {
  '@type': 'WithdrawCloakedUnit',
  player: 'player1',
  order: { owner: 'player3', type: 'MOBILIZE', special: false, index: 1 },
  skirmishIndex: 0,
  destAreaIndex: 3,
} as unknown as Command

const container = document.createElement('div')
let root: ReturnType<typeof createRoot>
const frameloop = () => container.querySelector('[data-frameloop]')?.getAttribute('data-frameloop')

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  useConsoleStore.setState({ mapLive: true, activeSeat: 'player1' })
  root = createRoot(container)
  act(() => root.render(<MapViewport />))
})

afterEach(() => {
  act(() => {
    endCloakWithdrawalPick()
    root.unmount()
  })
  useCombatStore.setState({ open: false })
  useLiveStore.setState({ legal: null })
  useConsoleStore.setState({ activeSeat: null })
})

it('draws the map while a cloaked unit picks where to withdraw to, though the battle is open', () => {
  expect(frameloop()).toBe('always')
  act(() => {
    useLiveStore.setState({ legal: [WITHDRAW] })
    useCombatStore.setState({ open: true })
  })
  expect(frameloop()).toBe('never')
  act(() => beginCloakWithdrawalPick())
  expect(frameloop()).toBe('always')
  act(() => endCloakWithdrawalPick())
  expect(frameloop()).toBe('never')
})
