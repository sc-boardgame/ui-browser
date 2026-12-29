// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { useConsoleStore } from '../../console/consoleStore'
import { mockCatalog } from '../../engine/fixtures/catalog'
import { mockPlayerView } from '../../engine/fixtures/playerView'
import type { PlayerSummary } from '../../engine/types'
import { useClockStore, type Clocks, type SeatClock } from '../../state/clockStore'
import { useGameStore } from '../../state/gameStore'
import { PlayerCard } from '../left/PlayerCard'

const [PLAYER, OTHER] = mockPlayerView.players as [PlayerSummary, PlayerSummary]

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  useGameStore.getState().seed(mockPlayerView, mockCatalog)
  useConsoleStore.setState({ activeSeat: OTHER.id, mapLive: true })
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  act(() => useClockStore.getState().setClocks(null))
  useConsoleStore.setState(useConsoleStore.getInitialState())
})

const arrive = (by: SeatClock['by'], extensions: number, maxExtensions = 5) =>
  act(() => {
    const seat = { leftMs: null, limitMs: 180_000, random: false, strikes: 0 }
    const clocks: Clocks = {
      gameLeftMs: null,
      timeUp: false,
      turn: { seconds: 180, maxExtensions, everyTurns: 3, started: true },
      // The clock runs for the other one: the blocks don't wait for a player's turn.
      seats: [
        { ...seat, player: PLAYER.id, by, extensions },
        { ...seat, player: OTHER.id, by: 'HUMAN', extensions: 1, leftMs: 90_000 },
      ],
      vote: null,
    }
    useClockStore.getState().setClocks(clocks)
  })
const render = (variant: 'rail' | 'local' | 'large', player = PLAYER) =>
  act(() => root.render(<PlayerCard player={player} variant={variant} />))
const shown = () => container.querySelector('.player-extensions')?.getAttribute('aria-label')

it.each(['rail', 'local', 'large'] as const)(
  'the %s card shows how many extensions the player has, also when it is not their turn',
  (variant) => {
    arrive('HUMAN', 3)
    render(variant)
    expect(shown()).toBe('Extensions: 3 of 5')
    expect(container.querySelectorAll('.player-extensions__one')).toHaveLength(5)
    expect(container.querySelectorAll('.player-extensions__one--left')).toHaveLength(3)
    arrive('HUMAN', 0)
    expect(shown()).toBe('Extensions: 0 of 5')
  },
)

it('the card of an AI shows them too', () => {
  arrive('AI', 3)
  render('rail')
  expect(shown()).toBe('Extensions: 3 of 5')
})

it('the large card says it in words', () => {
  arrive('HUMAN', 3)
  render('large')
  expect(container.querySelector('.player-extensions')!.textContent).toBe('Extensions 3 of 5')
})

it('shows nothing where there are no extensions to have', () => {
  render('rail')
  expect(shown(), 'a game without a turn timer').toBeUndefined()
  arrive('AI_COMING', 0)
  expect(shown(), 'a seat nobody plays yet').toBeUndefined()
  arrive('HUMAN', 0, 0)
  expect(shown(), 'a turn timer without extensions').toBeUndefined()
  arrive('HUMAN', 3)
  render('rail', { ...PLAYER, out: 'forfeited' })
  expect(shown(), 'a player who is out').toBeUndefined()
})
