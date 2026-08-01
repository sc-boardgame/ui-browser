// @vitest-environment jsdom
/**
 * FactionPicker — the render-level test the iteration-7 integration audit added for the OTHER
 * unconditionally-mounted Setup component (`HudOverlay` mounts this and `SetupStaging` the same
 * way, for the same "must observe the step transition" reason).
 *
 * Doc 02 §8 deliberately plans no component test, because every DECISION lives in the pure
 * `factionPickerModel.ts` and is tested there. That reasoning is sound and this file does not
 * duplicate any of it. What it adds is the class of fact a pure test structurally cannot see, and
 * which this iteration proved is not hypothetical — `SetupStaging.tsx`'s sibling mount crashed the
 * whole React tree with an unstable store snapshot that no pure test could observe:
 *
 *  - the component MOUNTS without an unstable-snapshot render loop, in mock mode and in live mode
 *    before any projection has landed (the two paths every page load takes);
 *  - the mock-mode gate actually gates (`useFactionPickerActive`), i.e. nothing new renders in
 *    mock — doc 06 §5's "byte-identical" regression row;
 *  - no `<img>` is ever pointed at a guessed path (hookup guide §1.4).
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Command, PlayerView as WirePlayerView } from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { useLiveStore } from '../../live/liveStore'
import { PLANET_ID_MAPPING } from '../../live/projection/planetIdMap'
import type { ProjectionIndex } from '../../live/projection/projectView'
import { PopLayerProvider } from '../common/PopLayer'
import { FactionPicker } from './FactionPicker'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

function idx(): ProjectionIndex {
  return {
    unitsByGroup: new Map(),
    uiRouteByRouteId: new Map(),
    routeIdByUiRoute: new Map(),
    planetIdMap: PLANET_ID_MAPPING,
    layout: {} as ProjectionIndex['layout'],
    resourceCardIdByUiId: new Map(),
    baseIdByUiBase: new Map(),
    transportIdByUiMarker: new Map(),
  }
}

function chooseFactionsView(): WirePlayerView {
  return {
    player: 'p1',
    state: {
      flow: {
        stack: [
          {
            '@kind': 'SetupFrame',
            step: 'CHOOSE_FACTIONS',
            pendingBaseDecision: null,
            pendingZAxisRoutePlacement: [],
          },
        ],
      },
    },
  } as unknown as WirePlayerView
}

/** The FIRST frame of every new game: the zero-player-agency `DETERMINE_FIRST_PLAYER` step, whose
 *  automatic fold has not run yet because no command has been decided yet — while `legalCommands`
 *  already offers this seat its `ChooseFaction`s. */
function determineFirstPlayerView(): WirePlayerView {
  return {
    player: 'p1',
    state: {
      flow: {
        stack: [
          {
            '@kind': 'SetupFrame',
            step: 'DETERMINE_FIRST_PLAYER',
            pendingBaseDecision: null,
            pendingZAxisRoutePlacement: [],
          },
        ],
      },
    },
  } as unknown as WirePlayerView
}

let container: HTMLDivElement
let root: Root | null = null

function mount(): void {
  act(() => {
    root = createRoot(container)
    root.render(
      <PopLayerProvider>
        <FactionPicker />
      </PopLayerProvider>,
    )
  })
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  useLiveStore.getState().clear()
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
})

afterEach(() => {
  if (root) {
    const r = root
    act(() => r.unmount())
    root = null
  }
  container.remove()
  useLiveStore.getState().clear()
})

describe('<FactionPicker> — mount safety and the mock-mode gate', () => {
  it('mounts and renders nothing in mock mode on a real CHOOSE_FACTIONS view', () => {
    useLiveStore.getState().setProjection(chooseFactionsView(), idx())
    useLiveStore.getState().setLegal([], 1, 'p1')
    useConsoleStore.setState({ mapLive: false })
    expect(() => mount()).not.toThrow()
    expect(document.querySelector('.faction-picker')).toBeNull()
  })

  it('mounts in live mode before any projection has landed', () => {
    expect(() => mount()).not.toThrow()
    expect(document.querySelector('.faction-picker')).toBeNull()
  })
})

describe('<FactionPicker> — the six-card row (doc 02 §1/§4)', () => {
  it('renders all six cards, with exactly the one legal faction clickable', () => {
    useLiveStore.getState().setProjection(chooseFactionsView(), idx())
    useLiveStore
      .getState()
      .setLegal([cmd({ '@type': 'ChooseFaction', player: 'p1', faction: 'RAYNOR' })], 1, 'p1')
    mount()

    expect(document.querySelectorAll('.faction-card')).toHaveLength(6)
    expect(document.querySelectorAll('.faction-card--choosable')).toHaveLength(1)
  })

  it('never renders a guessed portrait path — every <img> resolves through the shared slug table', () => {
    useLiveStore.getState().setProjection(chooseFactionsView(), idx())
    useLiveStore.getState().setLegal([], 1, 'p1')
    mount()

    const imgs = [...document.querySelectorAll('.faction-card img')] as HTMLImageElement[]
    const placeholders = document.querySelectorAll('.faction-card__portrait-placeholder')
    // One or the other per card, never a broken `src` (hookup guide §1.4).
    expect(imgs.length + placeholders.length).toBe(6)
    for (const img of imgs) {
      expect(img.getAttribute('src')).toMatch(/^\/assets\/portraits\/[a-z]+\.jpg$/)
    }
  })

  it('not my turn: no card is clickable and an honest caption names no player (decision D1)', () => {
    useLiveStore.getState().setProjection(chooseFactionsView(), idx())
    useLiveStore.getState().setLegal([], 1, 'p1')
    mount()

    expect(document.querySelectorAll('.faction-card')).toHaveLength(6)
    expect(document.querySelectorAll('.faction-card--choosable')).toHaveLength(0)
    expect(document.querySelector('.faction-picker__caption')?.textContent).toContain('Waiting')
  })

  it('disappears on its own once the step advances past CHOOSE_FACTIONS', () => {
    useLiveStore.getState().setProjection(chooseFactionsView(), idx())
    useLiveStore.getState().setLegal([], 1, 'p1')
    mount()
    expect(document.querySelector('.faction-picker')).not.toBeNull()

    act(() => {
      const view = chooseFactionsView() as unknown as {
        state: { flow: { stack: { step: string }[] } }
      }
      view.state.flow.stack[0]!.step = 'ASSEMBLE_EVENT_DECK'
      useLiveStore.getState().setProjection(view as unknown as WirePlayerView, idx())
    })
    expect(document.querySelector('.faction-picker')).toBeNull()
  })
})

describe('<FactionPicker> — a brand-new game, before the first command is decided', () => {
  it('renders the six cards while the frame still reads DETERMINE_FIRST_PLAYER', () => {
    // The user-visible symptom of the second shipped defect: "I am in choose faction setup stage,
    // but the cards don't show." The frame lags the offer on the very first view of a new game, so
    // a step-only gate rendered nothing and the first move of the iteration was unreachable.
    useLiveStore.getState().setProjection(determineFirstPlayerView(), idx())
    useLiveStore
      .getState()
      .setLegal([cmd({ '@type': 'ChooseFaction', player: 'p1', faction: 'RAYNOR' })], 1, 'p1')
    mount()

    expect(document.querySelectorAll('.faction-card')).toHaveLength(6)
    expect(document.querySelectorAll('.faction-card--choosable')).toHaveLength(1)
  })

  // [Live-feedback widening] The residual the FIRST fix (the `choosable` branch above) left
  // behind: a seat with NO `ChooseFaction` of its own — everyone but the first-to-act seat — still
  // saw nothing while the frame read `DETERMINE_FIRST_PLAYER`, because neither branch of the old
  // gate fired for them. `useFactionPickerActive`'s step-order widening covers this: the picker is
  // now active at ANY Setup step at-or-before `CHOOSE_FACTIONS`, not just the one it's actually
  // offered at. This is display-only (doc D1 untouched): everyone sees the row, but nobody can
  // click a card that isn't actually offered to them.
  it('is ACTIVE at DETERMINE_FIRST_PLAYER even with nothing on offer, but nothing is clickable', () => {
    useLiveStore.getState().setProjection(determineFirstPlayerView(), idx())
    useLiveStore.getState().setLegal([], 1, 'p1')
    mount()

    expect(document.querySelector('.faction-picker')).not.toBeNull()
    expect(document.querySelectorAll('.faction-card')).toHaveLength(6)
    expect(document.querySelectorAll('.faction-card--choosable')).toHaveLength(0)
    expect(document.querySelector('.faction-picker__caption')?.textContent).toContain('Waiting')
  })

  it('stays inactive in mock mode at DETERMINE_FIRST_PLAYER too (the widening is still live-only)', () => {
    useLiveStore.getState().setProjection(determineFirstPlayerView(), idx())
    useLiveStore.getState().setLegal([], 1, 'p1')
    useConsoleStore.setState({ mapLive: false })
    expect(() => mount()).not.toThrow()
    expect(document.querySelector('.faction-picker')).toBeNull()
  })

  it('is inactive once Setup has moved past CHOOSE_FACTIONS, even though the widening covers steps BEFORE it', () => {
    // The widening is "at or before CHOOSE_FACTIONS in step order" — it must not accidentally cover
    // every Setup step. ASSEMBLE_EVENT_DECK is the very next step after CHOOSE_FACTIONS.
    const view = determineFirstPlayerView() as unknown as {
      state: { flow: { stack: { step: string }[] } }
    }
    view.state.flow.stack[0]!.step = 'ASSEMBLE_EVENT_DECK'
    useLiveStore.getState().setProjection(view as unknown as WirePlayerView, idx())
    useLiveStore.getState().setLegal([], 1, 'p1')
    mount()
    expect(document.querySelector('.faction-picker')).toBeNull()
  })
})
