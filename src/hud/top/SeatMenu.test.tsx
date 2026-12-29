// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useConsoleStore } from '../../console/consoleStore'
import { usePlayerNamesStore } from '../../state/playerNames'
import { PickerHeader } from '../setup/PickerHeader'
import { TopBar } from './TopBar'

const actions = vi.hoisted(() => ({ switchSeat: vi.fn(), setHotseat: vi.fn() }))
vi.mock('../../console/useConsole', () => ({ useConsole: () => ({ actions }) }))

let host: HTMLDivElement
let root: Root

const seats = () => [...host.querySelectorAll<HTMLElement>('[role="menuitemradio"]')]
const openMenu = () =>
  act(() => host.querySelector<HTMLElement>('.hud-topbar__menu-button')!.click())

beforeEach(() => {
  actions.switchSeat.mockClear()
  actions.setHotseat.mockClear()
  usePlayerNamesStore.setState({ names: { player1: 'Mira 1' } })
  useConsoleStore.setState({ seats: ['player1', 'player2'], activeSeat: 'player1', hotseat: true })
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  usePlayerNamesStore.setState({ names: {} })
  useConsoleStore.setState({ seats: [], activeSeat: null, hotseat: false })
})

it('lists the seats of a player who has several, and switches to the one pressed', () => {
  act(() => root.render(<TopBar />))
  openMenu()
  expect(seats().map((s) => [s.textContent, s.getAttribute('aria-checked')])).toEqual([
    ['Mira 1', 'true'],
    ['Player 2', 'false'],
  ])
  act(() => seats()[1]!.click())
  expect(actions.switchSeat).toHaveBeenCalledWith('player2')
  expect(host.querySelector('[role="menu"]')).toBeNull()
})

it('lets the player stop following the turn', () => {
  act(() => root.render(<TopBar />))
  openMenu()
  act(() => host.querySelector<HTMLElement>('[role="menuitemcheckbox"]')!.click())
  expect(actions.setHotseat).toHaveBeenCalledWith(false)
})

it('shows none of this to a player with one seat', () => {
  useConsoleStore.setState({ seats: ['player1'] })
  act(() => root.render(<TopBar />))
  openMenu()
  expect(seats()).toEqual([])
  expect(host.querySelector('[role="menuitemcheckbox"]')).toBeNull()
})

it('says in setup which seat is choosing, but only to a player with several', () => {
  const header = <PickerHeader title="Choose your faction" detail="Your pick." />
  act(() => root.render(header))
  expect(host.querySelector('h1')!.textContent).toBe('Mira 1:Choose your faction')
  act(() => useConsoleStore.setState({ seats: ['player1'] }))
  expect(host.querySelector('h1')!.textContent).toBe('Choose your faction')
})
