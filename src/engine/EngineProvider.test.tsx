// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ConsoleContext, type ConsoleContextValue } from '../console/ConsoleContext'
import { useConsoleStore } from '../console/consoleStore'
import { useGameStore } from '../state/gameStore'
import { EngineProvider } from './EngineProvider'

const originalSeed = useGameStore.getState().seed
const retryConnect = vi.fn()
let seed: ReturnType<typeof vi.fn>
let container: HTMLDivElement
let root: Root

const context = {
  session: { activeSeat: null },
  actions: {
    retryConnect,
    leaveConnectGate: () => useConsoleStore.setState({ connectGate: null }),
  },
} as unknown as ConsoleContextValue

async function render(): Promise<void> {
  await act(async () =>
    root.render(
      <ConsoleContext.Provider value={context}>
        <EngineProvider>
          <p>BOARD</p>
        </EngineProvider>
      </ConsoleContext.Provider>,
    ),
  )
}

const button = (label: string) =>
  [...container.querySelectorAll('button')].find((b) => b.textContent === label)

beforeEach(() => {
  seed = vi.fn(originalSeed)
  useGameStore.setState({ seed: seed as unknown as typeof originalSeed })
  useConsoleStore.setState({ activeSeat: null, mapLive: true, connectGate: null })
  container = document.createElement('div')
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  useGameStore.setState({ seed: originalSeed })
  useConsoleStore.setState({ connectGate: null })
})

describe('EngineProvider with a saved seat', () => {
  it.each(['connecting', 'unreachable', 'refused'] as const)(
    'never shows the sample board while the gate is %s',
    async (connectGate) => {
      useConsoleStore.setState({ connectGate })
      await render()
      expect(container.textContent).not.toContain('BOARD')
      expect(container.querySelector('[role]')).not.toBeNull()
      expect(seed).not.toHaveBeenCalled()
    },
  )

  it('offers a retry, and the sample board only when the player asks for it', async () => {
    useConsoleStore.setState({ connectGate: 'unreachable' })
    await render()
    act(() => button('Try again now')!.click())
    expect(retryConnect).toHaveBeenCalledTimes(1)

    await act(async () => button('Open the sample board')!.click())
    expect(container.textContent).toBe('BOARD')
  })

  it('shows the sample board straight away without a saved seat', async () => {
    await render()
    expect(container.textContent).toBe('BOARD')
  })
})
