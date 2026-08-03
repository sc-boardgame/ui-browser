// @vitest-environment jsdom
/**
 * BattleAreaMarker.test.tsx — milestone MK.5's acceptance line, extended by **MK.6**
 * (`docs/agents/tasks/iteration9/03-battle-marker.md`, the MK.5/MK.6 rows of the acceptance table).
 *
 * Mounted through plain `react-dom` with no `<Canvas>`/no real R3F reconciler — the repo's standing
 * idiom for scene components with no `@testing-library` (`CombatSkirmishClickTargets.test.tsx`,
 * `BattleMarkerToken.test.tsx`). `@react-three/fiber` is mocked down to just `useFrame` (a no-op
 * capture, `BattleMarkerToken.test.tsx`'s own shape) because `BattleMarkerToken` calls it and there
 * is no real R3F context running in this environment to satisfy the real hook. Nothing else in this
 * file's import chain touches `@react-three/fiber` (checked: `live/liveReact.ts`'s own import list
 * has no `@react-three/fiber` specifier), so this is a full — not partial — mock of that module.
 *
 * `../../live/liveGestures` IS partially replaced, but via the `importOriginal` spread pattern
 * (`CombatSkirmishClickTargets.test.tsx`'s own `vi.doMock('./combatTypes', importOriginal...)`
 * shape) rather than a bare object literal — every export `live/liveReact.ts` actually needs
 * (`orderStackActionable`, `liveAcceptsBuildDrop`, `liveAcceptsUnitDrop`, ...) stays real; only
 * `handleSetupAreaClick` is swapped for a spy, so this cannot silently zero out an unrelated
 * transitive import the way a bare-literal mock did earlier this session.
 *
 * ── the H-N1 regression guard, and an honest note on what this CAN and CANNOT prove here ──────
 * The real hazard (doc 03 §7/H-N1) is a `@react-three/fiber` RAYCAST detail: the marker
 * (`BATTLE_MARKER_Y`) and the area ring (`AreaMarkers.tsx`'s `TOKEN_Y`) are SIBLINGS under the same
 * `<Planet>` group, both potentially hit by one ray, and R3F dispatches an event to every hit unless
 * one calls `stopPropagation()`. That multi-hit dispatch is real-R3F machinery this environment does
 * not run (no Canvas, no raycaster) — a plain DOM `dispatchEvent` on the marker's own element cannot
 * "leak" to a SIBLING element's listener via native bubbling regardless of what this component does
 * (bubbling only reaches ANCESTORS), so a naive click-and-check-the-sibling-fired test would pass
 * whether or not `stopPropagation()` is actually called, proving nothing. Two tests below cover the
 * real risk instead: (1) `handleSetupAreaClick` is spied and asserted never called — the literal
 * MK.5 acceptance wording; (2) the dispatched native events' OWN `stopPropagation` method is spied
 * and asserted CALLED — this is the part that actually fails if a future edit drops the
 * `e.stopPropagation()` calls from `BattleAreaMarker.tsx`, which is the regression H-N1 exists to
 * catch. **MK.6 extends both checks to the live branch**, which MK.5 left uncovered because the
 * live branch had no click handler at all at that time (§8's honesty gate, now closed — see
 * `BattleAreaMarker.tsx`'s own header, "H-N2 → MK.6"). Same caveat applies there too: these tests
 * prove `stopPropagation()` is CALLED and that no sibling handler fires via the DOM/spy path
 * available in this harness; they still cannot exercise R3F's actual multi-hit raycast dispatch.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const __dirname = dirname(fileURLToPath(import.meta.url))

type FrameCallback = (state: unknown, delta: number) => void

vi.mock('@react-three/fiber', () => ({
  useFrame: (_cb: FrameCallback) => {},
}))

vi.mock('../../live/liveGestures', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../live/liveGestures')>()
  return { ...actual, handleSetupAreaClick: vi.fn(() => false) }
})

import type { PlayerView as WirePlayerView } from 'sc-console/core'
import { handleSetupAreaClick } from '../../live/liveGestures'
import { useConsoleStore } from '../../console/consoleStore'
import { useLiveStore } from '../../live/liveStore'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import { planetId, type PlanetId } from '../../engine/types'
import { areaSnappoints } from './areas'
import { PLANET_DISC_RADIUS } from '../constants'
import { BattleAreaMarker } from './BattleAreaMarker'

const PLANET_A: PlanetId = planetId('tarsonis')
const PLANET_B: PlanetId = planetId('antigaprime')
const areas = areaSnappoints(4, PLANET_DISC_RADIUS)

/** Mirrors `battlePresence.test.ts`'s own helper — a minimal wire view carrying only what
 *  `topFrame`/`battlePresence` read, for the live-mode tests below (`useBattleAreaMarker`'s live
 *  branch reads `wireView`, never `combatStore` — §3's "two different stores for two different
 *  modes" split). */
function wireViewWithFrame(...stack: (Record<string, unknown> | undefined)[]): WirePlayerView {
  return { player: 'p1', state: { flow: { stack: stack.filter(Boolean) } } } as unknown as WirePlayerView
}

function battleFrame(planet: string, areaIndex: number) {
  return {
    '@kind': 'BattleFrame',
    step: 'DEPLOY_UNITS',
    awaiting: null,
    order: 'order-1',
    planet,
    areaIndex,
    attacker: 'p1',
    defender: 'p2',
    skirmishes: [],
    pending: null,
    battleWideDetector: [],
    triggeredSplash: [],
    battleWideBonus: [],
    mustPlayCardsFirstFaceUp: null,
    pendingAdaptiveDraw: null,
  }
}

let container: HTMLDivElement
let root: Root | null = null

function mount(planet: PlanetId): void {
  act(() => {
    root = createRoot(container)
    root.render(<BattleAreaMarker planetId={planet} areas={areas} />)
  })
}

function unmount(): void {
  if (root) {
    const r = root
    act(() => r.unmount())
    root = null
  }
}

/** The per-marker wrapper `<group>` this file's own `BattleAreaMarkerItem` renders — distinguished
 *  from `BattleMarkerToken`'s own inner spinning `<group ref={groupRef}>` (no `position` attribute)
 *  by carrying a `position` attribute (`battleMarkerPosition(...)`). */
function markerWrapperGroups(): Element[] {
  return [...container.querySelectorAll('group')].filter((el) => el.hasAttribute('position'))
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  useCombatStore.setState(EMPTY_COMBAT_STATE)
  useConsoleStore.setState({ activeSeat: null, mapLive: true }) // mock mode by default
  useLiveStore.setState({ wireView: null })
  vi.mocked(handleSetupAreaClick).mockClear()
})

afterEach(() => {
  unmount()
  container.remove()
  useCombatStore.setState(EMPTY_COMBAT_STATE)
  useLiveStore.setState({ wireView: null })
})

describe('no battle anywhere: zero DOM output (the byte-identical Planet.tsx guarantee)', () => {
  it('renders nothing at all when combatStore has no battle (planetId === "")', () => {
    mount(PLANET_A)
    expect(container.innerHTML).toBe('')
  })

  it('renders nothing for a DIFFERENT planet than the one combatStore names', () => {
    useCombatStore.setState({ planetId: PLANET_B, areaIndex: 0 })
    mount(PLANET_A)
    expect(container.innerHTML).toBe('')
  })
})

describe('exactly one marker renders — not zero, not more than one', () => {
  it('with combatStore naming this planet + one area index, exactly one active marker renders among 4 areas', () => {
    useCombatStore.setState({ planetId: PLANET_A, areaIndex: 2 })
    mount(PLANET_A)

    const wrappers = markerWrapperGroups()
    expect(wrappers).toHaveLength(1)
    // Positioned at area index 2's own centroid, at BATTLE_MARKER_Y (proves it's the right area,
    // not just "some" marker).
    const [x, y, z] = wrappers[0]!.getAttribute('position')!.split(',').map(Number)
    expect([x, z]).toEqual([areas[2]!.local.x, areas[2]!.local.z])
    expect(y).toBeGreaterThan(0)

    // Exactly one spinning icon's worth of geometry. [iteration8 redesign: two crossed swords
    // (blade/tip/guard/grip/pommel each = 5 parts) + one shared glow halo + one hit-proxy sphere
    // (iteration8's second maintainer pass, the forgiving click target) = 12 meshes; see
    // `battleMarkerGeometry.ts`'s header for the shape. This count is MK.4's surface, not MK.5's —
    // it only needs to prove "exactly one marker's worth", not pin MK.4's own part count, but a
    // literal is still the simplest falsifiable check available here.
    expect(container.querySelectorAll('mesh')).toHaveLength(12)
  })

  it('a battle on a different planet renders zero markers for THIS planet', () => {
    useCombatStore.setState({ planetId: PLANET_B, areaIndex: 2 })
    mount(PLANET_A)
    expect(markerWrapperGroups()).toHaveLength(0)
  })
})

describe('mock mode: the marker IS clickable — H-N1 regression guard', () => {
  it('a synthesized click calls useCombatStore.setState({ open: true })', () => {
    useCombatStore.setState({ planetId: PLANET_A, areaIndex: 1, open: false })
    mount(PLANET_A)

    const [wrapper] = markerWrapperGroups()
    act(() => wrapper!.dispatchEvent(new MouseEvent('click', { bubbles: true })))

    expect(useCombatStore.getState().open).toBe(true)
  })

  it('the reopen call is the SAME open flag TopBar.tsx already uses — nothing else in the state changes', () => {
    useCombatStore.setState({ planetId: PLANET_A, areaIndex: 1, open: false, attacker: 'keep-me' })
    mount(PLANET_A)

    const [wrapper] = markerWrapperGroups()
    act(() => wrapper!.dispatchEvent(new MouseEvent('click', { bubbles: true })))

    expect(useCombatStore.getState().attacker).toBe('keep-me')
  })

  it('clicking the marker never calls handleSetupAreaClick — the literal MK.5 acceptance wording', () => {
    useCombatStore.setState({ planetId: PLANET_A, areaIndex: 1, open: false })
    mount(PLANET_A)

    const [wrapper] = markerWrapperGroups()
    act(() => wrapper!.dispatchEvent(new MouseEvent('click', { bubbles: true })))

    expect(handleSetupAreaClick).not.toHaveBeenCalled()
  })

  it('the click handler calls e.stopPropagation() — the falsifiable H-N1 guard (fails if a future edit drops the stop)', () => {
    useCombatStore.setState({ planetId: PLANET_A, areaIndex: 1, open: false })
    mount(PLANET_A)

    const [wrapper] = markerWrapperGroups()
    const clickEvent = new MouseEvent('click', { bubbles: true })
    const stopSpy = vi.spyOn(clickEvent, 'stopPropagation')
    act(() => wrapper!.dispatchEvent(clickEvent))

    expect(stopSpy).toHaveBeenCalled()
  })

  it('onPointerDown ALSO calls e.stopPropagation() unconditionally — blocks Planet.tsx\'s own ancestor click-to-focus gesture', () => {
    useCombatStore.setState({ planetId: PLANET_A, areaIndex: 1, open: false })
    mount(PLANET_A)

    const [wrapper] = markerWrapperGroups()
    const downEvent = new MouseEvent('pointerdown', { bubbles: true, button: 0 })
    const stopSpy = vi.spyOn(downEvent, 'stopPropagation')
    act(() => wrapper!.dispatchEvent(downEvent))

    expect(stopSpy).toHaveBeenCalled()
  })
})

describe('the hit proxy widens the clickable footprint beyond the sword meshes themselves (iteration8 second maintainer pass)', () => {
  // These drive events on the invisible proxy mesh SPECIFICALLY (not the marker's own wrapper
  // <group>, which every other click test in this file dispatches on) — proving the enlarged
  // target actually feeds the same H-N1 stopPropagation wiring, not just that the wrapper works.
  function proxyMeshEl(): Element {
    return container.querySelector('spheregeometry')!.closest('mesh')!
  }

  it('a click dispatched on the proxy sphere (not a sword mesh) still reaches BattleAreaMarker\'s onClick and opens the viewport', () => {
    useCombatStore.setState({ planetId: PLANET_A, areaIndex: 1, open: false })
    mount(PLANET_A)

    act(() => proxyMeshEl().dispatchEvent(new MouseEvent('click', { bubbles: true })))

    expect(useCombatStore.getState().open).toBe(true)
  })

  it('H-N1 still holds for a click that lands on the proxy specifically: stopPropagation fires and handleSetupAreaClick is never called', () => {
    useCombatStore.setState({ planetId: PLANET_A, areaIndex: 1, open: false })
    mount(PLANET_A)

    const clickEvent = new MouseEvent('click', { bubbles: true })
    const stopSpy = vi.spyOn(clickEvent, 'stopPropagation')
    act(() => proxyMeshEl().dispatchEvent(clickEvent))

    expect(stopSpy).toHaveBeenCalled()
    expect(handleSetupAreaClick).not.toHaveBeenCalled()
  })
})

describe('live mode: the marker reopens the viewport — MK.6', () => {
  // `useBattleAreaMarker`'s live branch reads `battlePresence(wireView)`, never `combatStore` (§3)
  // — so activating the marker in live mode requires a real wire view with a top-of-stack
  // `BattleFrame`, not a `combatStore.setState`. This is the "drive the live path the way
  // `useBattleAreaMarker`'s live branch actually reads state" instruction: `wireView`/`wireView`
  // (`useLiveStore`) is what makes the marker ACTIVE, never `combatStore` in this block.
  function activateLiveBattle(): void {
    useLiveStore.setState({ wireView: wireViewWithFrame(battleFrame('tarsonis', 1)) })
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
  }

  it('a synthesized click in live mode opens the viewport via setState({ open: true })', () => {
    activateLiveBattle()
    // `combatStore` starts closed but already carries content — standing in for what
    // `useCombatLifecycle` would have seeded from the real frame before the player pressed Escape
    // (this unit doesn't mount `CombatViewport`/the lifecycle itself; MK.6's own job is only the
    // `open` flip, proven in isolation here).
    useCombatStore.setState({ open: false, planetId: PLANET_A, areaIndex: 1 })
    mount(PLANET_A)

    const [wrapper] = markerWrapperGroups()
    expect(wrapper).toBeTruthy() // the marker is visible in live mode
    act(() => wrapper!.dispatchEvent(new MouseEvent('click', { bubbles: true })))

    expect(useCombatStore.getState().open).toBe(true)
  })

  it('the live click flips ONLY `open` — everything else the (simulated) lifecycle seeded survives untouched', () => {
    activateLiveBattle()
    useCombatStore.setState({
      open: false,
      planetId: PLANET_A,
      areaIndex: 1,
      attacker: 'keep-me-real-frame-data',
    })
    mount(PLANET_A)

    const [wrapper] = markerWrapperGroups()
    act(() => wrapper!.dispatchEvent(new MouseEvent('click', { bubbles: true })))

    // Proves the click never reseeds via `openCombat`/a fresh `CombatState` — a reseed would have
    // no reason to preserve this literal, but `setState({ open: true })` (a partial patch) does.
    expect(useCombatStore.getState().attacker).toBe('keep-me-real-frame-data')
  })

  it('clicking the marker in live mode never calls handleSetupAreaClick (H-N1, live branch)', () => {
    activateLiveBattle()
    useCombatStore.setState({ open: false, planetId: PLANET_A, areaIndex: 1 })
    mount(PLANET_A)

    const [wrapper] = markerWrapperGroups()
    act(() => wrapper!.dispatchEvent(new MouseEvent('click', { bubbles: true })))

    expect(handleSetupAreaClick).not.toHaveBeenCalled()
  })

  it('the live click handler calls e.stopPropagation() (H-N1, live branch)', () => {
    activateLiveBattle()
    useCombatStore.setState({ open: false, planetId: PLANET_A, areaIndex: 1 })
    mount(PLANET_A)

    const [wrapper] = markerWrapperGroups()
    const clickEvent = new MouseEvent('click', { bubbles: true })
    const stopSpy = vi.spyOn(clickEvent, 'stopPropagation')
    act(() => wrapper!.dispatchEvent(clickEvent))

    expect(stopSpy).toHaveBeenCalled()
  })

  it('onPointerDown still stops propagation in live mode (unconditional — see file header)', () => {
    activateLiveBattle()
    mount(PLANET_A)

    const [wrapper] = markerWrapperGroups()
    const downEvent = new MouseEvent('pointerdown', { bubbles: true, button: 0 })
    const stopSpy = vi.spyOn(downEvent, 'stopPropagation')
    act(() => wrapper!.dispatchEvent(downEvent))

    expect(stopSpy).toHaveBeenCalled()
  })
})

describe('the live click is honest: no fixture, ever (doc 03 §8 disqualification)', () => {
  it('BattleAreaMarker.tsx never IMPORTS EXAMPLE_BATTLE or CALLS openCombat', () => {
    // Strip comments first: the file's own header PROSE names both symbols (explaining why
    // they're absent), so a raw substring match would false-positive on the explanation itself.
    // What must actually be absent is a real import specifier or a real call expression.
    const source = readFileSync(resolve(__dirname, 'BattleAreaMarker.tsx'), 'utf8')
    const code = source
      .replace(/\/\*[\s\S]*?\*\//g, '') // block comments (the file header)
      .replace(/\/\/.*$/gm, '') // line comments
    expect(code).not.toMatch(/EXAMPLE_BATTLE/)
    expect(code).not.toMatch(/openCombat\s*\(/)
  })
})

describe('hover: only the emissive intensity, never gates the marker itself', () => {
  it('pointerover/pointerout toggle the token into its hovered visual state without unmounting it', () => {
    useCombatStore.setState({ planetId: PLANET_A, areaIndex: 1 })
    mount(PLANET_A)

    const [wrapper] = markerWrapperGroups()
    act(() => wrapper!.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })))
    const hoveredIntensity = Number(
      container.querySelector('meshstandardmaterial')!.getAttribute('emissiveintensity'),
    )
    expect(hoveredIntensity).toBeGreaterThan(0)

    act(() => wrapper!.dispatchEvent(new MouseEvent('pointerout', { bubbles: true })))
    const restIntensity = Number(
      container.querySelector('meshstandardmaterial')!.getAttribute('emissiveintensity'),
    )
    // [iteration8 redesign] MK.4's rest intensity is a deliberate nonzero baseline glow now (the
    // maintainer's "blue glowing" ask), not `0` — the invariant this test actually cares about is
    // "hover lifts it", so assert that relationship rather than MK.4's own literal floor value.
    expect(restIntensity).toBeLessThan(hoveredIntensity)
  })
})
