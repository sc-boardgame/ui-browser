// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useConsoleStore } from '../../console/consoleStore'
import type { Phase } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { LiveToasts } from './LiveToasts'

const before = { console: useConsoleStore.getState(), game: useGameStore.getState() }
let container: HTMLDivElement
let root: Root

function loseConnection(phase: Phase) {
  act(() => {
    useGameStore.setState({ phase })
    useConsoleStore.setState({ connectionState: 'reconnecting' })
    root.render(<LiveToasts />)
  })
  act(() => vi.advanceTimersByTime(3000))
}

beforeEach(() => {
  vi.useFakeTimers()
  container = document.createElement('div')
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  useConsoleStore.setState(before.console, true)
  useGameStore.setState(before.game, true)
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('a lost connection', () => {
  it('offers to reload while the game is on', () => {
    loseConnection('PLANNING')
    expect(container.textContent).toContain('Connection lost. Trying again.')
    expect(container.querySelector('button')!.textContent).toBe('Reload')
  })

  it('is no error while a suspended game wakes up', () => {
    useConsoleStore.setState({ waking: true })
    loseConnection('PLANNING')
    expect(container.textContent).toContain('Waking up the game')
    expect(container.querySelector('button')).toBeNull()
  })

  it('tells a spectator how to get back to a paused game', () => {
    useConsoleStore.setState({ activeSeat: 'spectator' })
    loseConnection('PLANNING')
    expect(container.textContent).toMatch(/press Watch again/)
  })

  it('leaves the final board alone once the game is over, and names the archive', () => {
    loseConnection('GAME_OVER')
    expect(container.textContent).toMatch(/game is over.*archive/i)
    expect(container.querySelector('button')).toBeNull()
  })
})
