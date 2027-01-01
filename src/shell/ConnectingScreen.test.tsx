// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { JoinFailed } from '../join/JoinFailed'
import { RUNTIME_CONFIG_GLOBAL } from '../platform/runtimeConfig'
import { ConnectingScreen } from './ConnectingScreen'

vi.mock('../console/useConsole', () => ({ useConsole: () => ({ actions: {} }) }))

afterEach(() => vi.unstubAllGlobals())

/** Games open in the manager's own tab, and an installed app has no Back button. */
describe('a game that does not open', () => {
  it.each(['refused', 'unreachable', 'waking'] as const)('offers the manager when %s', (gate) => {
    expect(renderToStaticMarkup(<ConnectingScreen gate={gate} />)).toContain('Exit Game')
  })

  it('offers the manager when the join link is spent', () => {
    vi.stubGlobal(RUNTIME_CONFIG_GLOBAL, { managerUrl: 'https://manager.example/' })
    const html = renderToStaticMarkup(<JoinFailed reason="absent" message="Spent." />)
    expect(html).toContain('href="https://manager.example/"')
  })
})
