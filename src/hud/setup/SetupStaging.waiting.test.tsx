// @vitest-environment jsdom
/**
 * SetupStaging.waiting.test.tsx — the *"Waiting for other player..."* veil.
 *
 * Its own file rather than more cases in `SetupStaging.test.tsx`, on this folder's existing
 * precedent (`SetupStaging.pointerSession.test.tsx`, `SetupStaging.fit.test.ts` are each their own
 * concern): that file is the five-kind drag-dispatch and mount-safety suite, and none of its
 * fixtures are about turn ownership.
 *
 * The DECISION is pure and lives in `live/setupTurn.test.ts` (13 cases, including the base
 * sub-decision edge and both fail-open directions). What only a render can answer, and therefore
 * what this file covers:
 *
 *  1. the veil's presence tracks the legal set, and the tiles are still THERE underneath it
 *     (greyed, not unmounted — five WebGL contexts must not be torn down on a turn hand-over);
 *  2. the panel does not restructure: the tile row keeps its own element and its own children, so
 *     the `fit-content` panel cannot resize around the sentence;
 *  3. the CSS actually greys and disables — asserted against the stylesheet text, since jsdom
 *     applies neither `filter` nor `pointer-events` (the same technique `CardHand.test.tsx` uses to
 *     pin rules it cannot execute).
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Same stub, same reason, as `SetupStaging.test.tsx`'s: every tile frames a real 3D asset in a mini
// `<Canvas>`, which jsdom cannot mount. Everything asserted below is the tile's own plain DOM.
vi.mock('@react-three/fiber', () => ({
  Canvas: () => null,
  useFrame: () => {},
  useThree: () => ({}),
  useLoader: () => null,
}))

import type { Command, PlayerView as WirePlayerView } from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { useLiveStore } from '../../live/liveStore'
import { PLANET_ID_MAPPING } from '../../live/projection/planetIdMap'
import type { ProjectionIndex } from '../../live/projection/projectView'
import { WAITING_FOR_OTHER_PLAYER } from '../../live/setupTurn'
import { useGameStore } from '../../state/gameStore'
import { mockCatalog } from '../../engine/fixtures/catalog'
import { mockPlayerView } from '../../engine/fixtures/playerView'
import { PopLayerProvider } from '../common/PopLayer'
import { SetupStaging } from './SetupStaging'

const HERE = dirname(fileURLToPath(import.meta.url))
const CSS = readFileSync(resolve(HERE, 'SetupStaging.css'), 'utf8')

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

function setupView(step: string, pendingBaseFor: string | null = null): WirePlayerView {
  return {
    player: 'p1',
    state: {
      bases: [{ value: { id: { owner: 'p1', index: 0 }, planet: 'tarsonis', areaIndex: 0 } }],
      players: [{ key: 'p1', value: { faction: 'RAYNOR' } }],
      flow: {
        stack: [
          {
            '@kind': 'SetupFrame',
            step,
            pendingBaseDecision: pendingBaseFor ? { player: pendingBaseFor } : null,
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
        <SetupStaging />
      </PopLayerProvider>,
    )
  })
}

/** Seed a `PLACE_STARTING_FORCES` step — the one whose staging row is populated unconditionally
 *  from the roster, so "the tiles are still there" is observable independently of `legal`. */
function seedStartingForces(legal: Command[]): void {
  useLiveStore.getState().setProjection(setupView('PLACE_STARTING_FORCES'), idx())
  useLiveStore.getState().setLegal(legal, 1, 'p1')
}

const veil = () => document.querySelector('.setup-staging__waiting')
const panel = () => document.querySelector('.setup-staging')
const tiles = () => document.querySelectorAll('.setup-staging__tile')

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  useGameStore.getState().seed(mockPlayerView, mockCatalog)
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
  useConsoleStore.setState({ activeSeat: null, mapLive: false })
})

describe('the veil tracks whether this seat can act', () => {
  it('shows, with its message, when nothing is legal for me', () => {
    seedStartingForces([])
    mount()
    expect(veil()).not.toBeNull()
    expect(veil()!.textContent).toBe(WAITING_FOR_OTHER_PLAYER)
    expect(panel()!.className).toContain('setup-staging--waiting')
  })

  it('is absent when this step\'s own command is offered', () => {
    seedStartingForces([cmd({ '@type': 'PlaceStartingForces', player: 'p1' })])
    mount()
    expect(veil()).toBeNull()
    expect(panel()!.className).not.toContain('setup-staging--waiting')
  })

  it('is absent while the legal set has not been fetched yet — no flash on a step transition', () => {
    // `setProjection` without `setLegal`: `liveStore.legal` is still `null`, the real state on the
    // first frame of every step change and after a seat switch invalidates the cache.
    useLiveStore.getState().setProjection(setupView('PLACE_STARTING_FORCES'), idx())
    mount()
    expect(veil()).toBeNull()
  })

  it('lifts when the legal set arrives', () => {
    seedStartingForces([])
    mount()
    expect(veil()).not.toBeNull()
    act(() => {
      useLiveStore.getState().setLegal([cmd({ '@type': 'PlaceStartingForces', player: 'p1' })], 2, 'p1')
    })
    expect(veil()).toBeNull()
  })

  // The base sub-decision edge, at the DOM. Pure-tested in `live/setupTurn.test.ts`; repeated here
  // because it is the case where a wrong table would grey the panel out at the exact moment the
  // player has to drag his base token out of it.
  it('does not show while I owe the base decision, though no PlacePlanet is legal for me', () => {
    useLiveStore.getState().setProjection(setupView('PLACE_PLANETS_ROUND_1', 'p1'), idx())
    useLiveStore.getState().setLegal([cmd({ '@type': 'PlaceBase', player: 'p1' })], 1, 'p1')
    mount()
    expect(veil()).toBeNull()
    // …and the base token really is on offer underneath, i.e. this is not a vacuous pass.
    expect(document.querySelector('.setup-staging__tile--base')).not.toBeNull()
  })
})

describe('the veil overlays — it never replaces or restructures', () => {
  it('keeps every tile mounted underneath, so no WebGL context is torn down on a turn hand-over', () => {
    seedStartingForces([cmd({ '@type': 'PlaceStartingForces', player: 'p1' })])
    mount()
    const before = tiles().length
    expect(before).toBeGreaterThan(0)

    act(() => {
      useLiveStore.getState().setLegal([], 2, 'p1')
    })
    expect(veil()).not.toBeNull()
    expect(tiles().length).toBe(before)
  })

  it('renders the veil as a SIBLING of the tile row, not a wrapper around it', () => {
    seedStartingForces([])
    mount()
    // A wrapper would make the `fit-content` panel's width depend on the sentence's length, so the
    // whole staging area would visibly resize the moment the turn passes.
    expect(veil()!.querySelector('.setup-staging__tiles')).toBeNull()
    expect(veil()!.parentElement!.className).toContain('setup-staging')
    expect(document.querySelector('.setup-staging__tiles')).not.toBeNull()
  })

  it('hides the inert tile row from assistive tech, and announces the veil politely', () => {
    seedStartingForces([])
    mount()
    expect(document.querySelector('.setup-staging__tiles')!.getAttribute('aria-hidden')).toBe('true')
    expect(veil()!.getAttribute('role')).toBe('status')
    expect(veil()!.getAttribute('aria-live')).toBe('polite')
  })

  it('leaves the tile row fully exposed again once the veil lifts', () => {
    seedStartingForces([cmd({ '@type': 'PlaceStartingForces', player: 'p1' })])
    mount()
    expect(document.querySelector('.setup-staging__tiles')!.hasAttribute('aria-hidden')).toBe(false)
  })
})

/**
 * jsdom applies neither `filter` nor `pointer-events`, so these rules cannot be exercised by
 * rendering — they are pinned against the stylesheet text instead, the same technique
 * `CardHand.test.tsx` uses for `.hud-hand__card--lifted::after`. Each assertion states a property
 * the feature would be broken without.
 */
describe('the CSS actually greys out and disables', () => {
  it('desaturates the tile row, not merely dims it — "greyed out" has to reach the 3D art', () => {
    expect(CSS).toMatch(/\.setup-staging--waiting\s+\.setup-staging__tiles\s*\{[^}]*grayscale\(1\)/)
    expect(CSS).toMatch(/\.setup-staging--waiting\s+\.setup-staging__tiles\s*\{[^}]*opacity:/)
  })

  it('makes the tile row inert, which is the whole disabling mechanism (no handler is gated)', () => {
    expect(CSS).toMatch(/\.setup-staging--waiting\s+\.setup-staging__tiles\s*\{[^}]*pointer-events:\s*none/)
  })

  /**
   * ⚠ REVERSED from what this file first asserted, on the maintainer's own follow-up: *"the cursive
   * over the staging area looks stupid, make it normal and modern looking."* The original ask asked
   * for cursive literally and this test pinned it; seeing it rendered changed the requirement, so
   * the pin is now the opposite one. It is kept (rather than deleted) because "the message uses the
   * app's own font stack" is a real property worth defending — a future edit reaching for a
   * decorative face should fail here, not ship.
   */
  it('renders the message in the app\'s own UI stack — no script face, no italic', () => {
    const rule = CSS.match(/\.setup-staging__waiting-text\s*\{[^}]*\}/)?.[0] ?? ''
    expect(rule).toMatch(/font-family:\s*system-ui,\s*sans-serif\s*;/)
    expect(rule).not.toMatch(/cursive/)
    expect(rule).not.toMatch(/font-style:\s*italic/)
  })

  it('sizes the message well above the panel\'s other type, and scales it with the HUD', () => {
    const rule = CSS.match(/\.setup-staging__waiting-text\s*\{[^}]*\}/)?.[0] ?? ''
    const size = rule.match(/font-size:\s*calc\((\d+)px \* var\(--ui-font-scale\)\)/)
    expect(size, 'the message must scale with --ui-font-scale like every other size here').not.toBeNull()
    // The panel's largest existing type is the 13px title; the ask's *"bigger ... text"* has to
    // clear it. This half of the ask survived the typeface reversal untouched — only the FACE was
    // superseded, never the size.
    expect(Number(size![1])).toBeGreaterThan(13)
  })

  it('does not itself become a click target over the map', () => {
    const rule = CSS.match(/\.setup-staging__waiting\s*\{[^}]*\}/)?.[0] ?? ''
    expect(rule).toMatch(/pointer-events:\s*none/)
    expect(rule).toMatch(/position:\s*absolute/)
  })
})

// [Brood War — the installation token] When the only thing on offer to this seat is a command the
// staging area cannot issue, the veil must stop saying somebody else is being waited on. The
// decision is pinned in `live/setupTurn.test.ts`; what only a render can show is that the component
// actually swaps the sentence, and that it swaps ONLY the sentence — the tiles stay greyed and
// inert, because the staging area still genuinely cannot place an installation token.
describe('the veil names a console-only command instead of claiming someone else is acting', () => {
  it('swaps the message when PlaceInstallation is the only thing offered to me', () => {
    seedStartingForces([
      cmd({ '@type': 'PlaceInstallation', player: 'p1', planet: 'tarsonis', areaIndex: 0 }),
    ])
    mount()
    expect(veil()).not.toBeNull()
    expect(veil()!.textContent).not.toBe(WAITING_FOR_OTHER_PLAYER)
    expect(veil()!.textContent).toContain('installation token')
    expect(veil()!.textContent).toContain('console')
  })

  it('still greys and disables the tiles — the message changed, not the veil', () => {
    seedStartingForces([
      cmd({ '@type': 'PlaceInstallation', player: 'p1', planet: 'tarsonis', areaIndex: 0 }),
    ])
    mount()
    expect(panel()!.className).toContain('setup-staging--waiting')
    expect(tiles().length).toBeGreaterThan(0)
  })
})
