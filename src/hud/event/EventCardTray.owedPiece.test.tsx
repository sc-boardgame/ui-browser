// @vitest-environment jsdom
import type { PlayerView as WirePlayerView } from 'sc-console/core'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

const owed = vi.hoisted(() => ({ piece: true }))
vi.mock('../../live/hud/useEventCardTrayOpen', () => ({ usePieceOwedToMap: () => owed.piece }))

import { useConsoleStore } from '../../console/consoleStore'
import { cardId } from '../../engine/types'
import { useEventCardPlayStore } from '../../live/hud/eventCardPlayStore'
import { useLiveStore } from '../../live/liveStore'
import { useGameStore } from '../../state/gameStore'
import { PopLayerProvider } from '../common/PopLayer'
import { EventCardTray } from './EventCardTray'

const playingEventCards = {
  player: 'p1',
  state: {
    flow: {
      stack: [
        {
          '@kind': 'RegroupingFrame',
          step: 'PLAY_EVENT_CARDS',
          owesDiscard: [],
          pendingStrategyChoices: [],
        },
      ],
    },
    players: [],
    routes: [],
  },
} as unknown as WirePlayerView

afterEach(() => useLiveStore.getState().clear())

describe('the event cards while a piece has to go onto the map', () => {
  it('stay out of the way, and come back once it is placed', () => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
    useLiveStore.getState().setProjection(playingEventCards, {} as never)
    useGameStore.setState((s) => ({
      localPlayer: { ...s.localPlayer, eventCardsInHand: [cardId(501)] },
    }))
    const root = createRoot(document.body.appendChild(document.createElement('div')))
    const render = () =>
      act(() =>
        root.render(
          <PopLayerProvider>
            <EventCardTray key="tray" />
          </PopLayerProvider>,
        ),
      )
    render()
    expect(useEventCardPlayStore.getState().trayHidden).toBe(true)
    expect(document.querySelector('.event-card-tray__card')).toBeNull()

    owed.piece = false
    render()
    expect(document.querySelector('.event-card-tray__card')).not.toBeNull()
    act(() => root.unmount())
  })
})
