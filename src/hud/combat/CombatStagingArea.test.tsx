// @vitest-environment jsdom
/**
 * CombatStagingArea.test.tsx — milestone B.6 (doc 07 §3), the H4 reuse gate applied to band 2.
 * Extended by **X.1** (Iteration 8 wave 2, doc 10 §3.1): closes test-audit.md §4.1's MISSING
 * dragged-unit-double-render defect, and replaces the old hardcoded "only the viewer panel is a
 * drag source" tests with phase-aware gating through `canDragUnit` (F.1), per README D3's amendment
 * — "only the acting side is controllable", not "only the right side".
 *
 * ## The two `@react-three/fiber` mocks, and why they differ from every other combat test
 *
 * Every other combat test (`CombatViewport.test.tsx`, `SetupStaging.test.tsx`,
 * `BuildingModal.units.test.tsx`) stubs `<Canvas>` as `() => null` — its children never mount, so
 * those files can only prove a tile's OUTER DOM (`.hud-staging-tile`, its label, its modifier
 * class), never what `model` prop actually reached the canvas. That is not enough here: doc 08 §6
 * makes "a placeholder, a text label, or a hand-rolled equivalent where [a real 3D renderer] was
 * specified" a FAILED milestone "however green the tests are" — the whole point of this file is to
 * catch exactly that regression, so it needs the model to actually render.
 *
 * So `<Canvas>` here is mocked as a transparent pass-through (renders its `children`, nothing else)
 * rather than `() => null`. `PieceLights` (plain R3F intrinsics — `<ambientLight>`/
 * `<directionalLight>`, no hooks) mounts for real under that, exactly as `CardMarker.test.tsx`
 * mounts real R3F intrinsics directly with plain `react-dom` — no WebGL context is needed because
 * nothing here uses one.
 *
 * The real `<UnitModel>` cannot mount this way, though: `useUnitModel` calls R3F's `useLoader`
 * (mocked to `() => null` — the standing convention, since jsdom can't load an `.obj`), and
 * `useUnitModel`'s own body then calls `obj.updateMatrixWorld(...)` on that `null`, which throws.
 * So `scene/map/tokens/UnitModel` is mocked at the module boundary to a tiny stub that renders a
 * `data-*`-tagged `<div>` from its OWN props — the same "mock the child, assert the props it
 * received" technique `StagingModal.technologyHover.test.tsx` uses for `StagingCanvas`. This proves
 * the exact thing H4 cares about: `CombatStagingArea`'s production code constructs a real
 * `<UnitModel modelUrl=... color=... scale=... />` element (imported from the SAME module the map's
 * own tokens use) and hands it to `StagingTile` as `model` — not a `<span>` with the unit's name in
 * it, which is what iteration 7 shipped in the sibling surface this file is guarding against.
 */
import { BASE_RULESET_SKIRMISH_RESOLUTION } from '../../engine/__fixtures__/baseRuleset.js'
import type { ReactNode } from 'react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@react-three/fiber', () => ({
  Canvas: (props: { children?: ReactNode }) => <>{props.children}</>,
  useFrame: () => {},
  useThree: () => ({}),
  useLoader: () => null,
}))

interface CapturedModel {
  modelUrl: string
  color: string
  scale?: number
}
let capturedModels: CapturedModel[] = []
vi.mock('../../scene/map/tokens/UnitModel', () => ({
  UnitModel: (props: CapturedModel) => {
    capturedModels.push({ modelUrl: props.modelUrl, color: props.color, scale: props.scale })
    return (
      <div
        className="test-unit-model-stub"
        data-model-url={props.modelUrl}
        data-color={props.color}
        data-scale={props.scale}
      />
    )
  },
}))

import { playerColor, raceColor } from '../../state/palette'
import { factionColorFromHeroArt } from '../../state/factions'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import { useGameStore } from '../../state/gameStore'
import type { PlayerSummary } from '../../engine/types'
import { CombatDragContext } from './combatDragApi'
import { useCombatDragStore } from './combatDragStore'
import { CombatStagingArea } from './CombatStagingArea'
// Imported from the SLOTS module on purpose: the panel under test imports the very same binding
// rather than restating the number, so asserting against this one is asserting against the single
// measured constant — see its derivation in `CombatUnitSlots.tsx`.
import { COMBAT_UNIT_DESTROYED_TILT } from './CombatUnitSlots'
import type { CombatBattleSide, CombatBattleStep, CombatState, CombatUnit } from './combatTypes'
import { useConsoleStore } from '../../console/consoleStore'
import { useLiveStore } from '../../live/liveStore'
import type { ProjectionIndex } from '../../live/projection/projectView'
import { PLANET_ID_MAPPING } from '../../live/projection/planetIdMap'
import type { Command, UnitId } from 'sc-console/core'

const V1: CombatUnit = { id: 'v-marine-1', owner: 'p-viewer', unitDefId: 'marine', race: 'terran', assist: false }
const V2: CombatUnit = { id: 'v-firebat-1', owner: 'p-viewer', unitDefId: 'firebat', race: 'terran', assist: false }
const O1: CombatUnit = { id: 'o-zealot-1', owner: 'p-opponent', unitDefId: 'zealot', race: 'protoss', assist: false }

function battle(overrides: Partial<CombatState> = {}): CombatState {
  return {
    ...EMPTY_COMBAT_STATE,
    open: true,
    attacker: 'p-opponent',
    defender: 'p-viewer',
    viewer: 'p-viewer',
    units: { [V1.id]: V1, [V2.id]: V2, [O1.id]: O1 },
    // Mirrors EXAMPLE_BATTLE's own shape (doc 06 §3.1's CORRECTION): the viewer has leftovers, the
    // opponent's staging is empty — the required empty-panel case.
    staging: { viewer: [V1.id, V2.id], opponent: [] },
    ...overrides,
  }
}

function player(id: string, colorIndex: number): PlayerSummary {
  return {
    id: id as PlayerSummary['id'],
    name: id,
    leader: id,
    race: 'terran',
    colorIndex,
    conquestPoints: 0,
    isActive: false,
    heroArt: `/assets/heroes/${id}.png`,
  }
}

let container: HTMLDivElement
let root: Root | null = null

function mount(side: 'viewer' | 'opponent', startDrag: (...args: unknown[]) => void = () => {}): void {
  act(() => {
    root = createRoot(container)
    root.render(
      <CombatDragContext.Provider value={{ startDrag: startDrag as never }}>
        <CombatStagingArea side={side} />
      </CombatDragContext.Provider>,
    )
  })
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  capturedModels = []
  useCombatStore.setState(EMPTY_COMBAT_STATE)
  useGameStore.setState({ players: [] })
  useCombatDragStore.setState({ dragging: false, payload: null, hoveredSlotId: null })
})

afterEach(() => {
  if (root) {
    const r = root
    act(() => r.unmount())
    root = null
  }
  container.remove()
  useCombatStore.setState(EMPTY_COMBAT_STATE)
  useGameStore.setState({ players: [] })
  useCombatDragStore.setState({ dragging: false, payload: null, hoveredSlotId: null })
})

describe('CombatStagingArea — mount safety', () => {
  it('mounts both sides without throwing when the battle is empty — and renders nothing for either', () => {
    // [Staging-disappears task] Was `expect(panel).not.toBeNull()`. An empty `CombatState` stages
    // nothing on either side, which is now exactly the condition the panel refuses to render under.
    // Mount SAFETY is still the thing under test — a `null` return is a render, not a throw.
    expect(() => mount('opponent')).not.toThrow()
    expect(document.querySelector('.hud-combat-staging--opponent')).toBeNull()
  })
})

describe('CombatStagingArea — the tiles are real StagingTiles carrying a real UnitModel (H4)', () => {
  it('renders one .hud-staging-tile per staged unit — the shared component, not a hand-rolled tile', () => {
    useCombatStore.setState(battle())
    mount('viewer')
    const tiles = document.querySelectorAll('.hud-combat-staging--viewer .hud-staging-tile')
    expect(tiles.length).toBe(2)
    // Structural: StagingTile's own label element, carrying the resolved display name, not the raw
    // unitDefId and not a placeholder.
    const labels = [...document.querySelectorAll('.hud-combat-staging--viewer .hud-staging-tile__label')]
    expect(labels.map((l) => l.textContent)).toEqual(['Marine', 'Firebat'])
  })

  it('hands StagingTile a real <UnitModel>, resolved via unitModelFor — not a label standing in for it', () => {
    useCombatStore.setState(battle())
    mount('viewer')
    // The mocked UnitModel actually mounted (inside the pass-through <Canvas>), proving the
    // production component's `model` prop is a real <UnitModel> element and not e.g. a <span> of
    // text — the exact regression class doc 08 §6 names.
    expect(capturedModels.length).toBe(2)
    expect(capturedModels.every((m) => m.modelUrl.length > 0)).toBe(true)
    // marine/firebat resolve to DIFFERENT model urls — proves the real per-unit unitDefId reached
    // unitModelFor rather than one hard-coded/shared model.
    expect(new Set(capturedModels.map((m) => m.modelUrl)).size).toBe(2)
  })

  it('colours a unit by its owner`s FACTION, not by its seat index', () => {
    // > **CORRECTION** (maintainer: *"the units are always blue and red and not in the colors of the
    // > factions"*). This asserted `playerColor(colorIndex)` — and `colorIndex` is `projectView`'s
    // > TURN-ORDER POSITION, so in any two-player game the units were `PLAYER_COLORS[0]` and `[1]`
    // > (red and blue) regardless of who was playing. The map never had this problem because it
    // > resolves through `factionColorFromHeroArt`; the same unit was one colour on the board and
    // > another in combat.
    // >
    // > Seeded with a REAL leader slug, so the expected value comes from the faction table rather
    // > than a literal: `colorIndex` is deliberately set to something that would give a different
    // > answer, and the assertion still passes.
    const tassadar = { ...player('p-viewer', 4), heroArt: '/assets/heroes/tassadar.png' }
    useGameStore.setState({ players: [tassadar] })
    useCombatStore.setState(battle())
    mount('viewer')
    expect(capturedModels.every((m) => m.color === factionColorFromHeroArt(tassadar.heroArt))).toBe(true)
    expect(capturedModels.every((m) => m.color !== playerColor(4))).toBe(true)
  })

  it('degrades to raceColor(unit.race) when the owner is not in gameStore.players (never throws)', () => {
    // EXAMPLE_BATTLE's own real shape: the opponent player id has no gameStore.players entry.
    useCombatStore.setState(battle({ staging: { viewer: [], opponent: [O1.id] } }))
    expect(() => mount('opponent')).not.toThrow()
    expect(capturedModels.length).toBe(1)
    expect(capturedModels[0].color).toBe(raceColor('protoss'))
  })
})

/**
 * Reported from real use: *"in combat ui, when splash damage is resolved, the unit does not flip on
 * its side (destroyed)."* Splash kills from the whole contested area, so its casualty is very often
 * a unit no skirmish row names — one that was standing in a staging panel. `projectBattle.ts` now
 * produces a wreck for it (its own suite proves that); THIS panel is the only place that wreck is
 * ever drawn, so the flip has to happen here too or the fix stops one component short of visible.
 */
describe('CombatStagingArea — a unit destroyed by splash lies on its side, in the panel it died in', () => {
  const V_WRECK: CombatUnit = { ...V2, id: 'v-firebat-wreck', destroyed: true }
  const wreckBattle = () =>
    battle({
      units: { [V1.id]: V1, [V_WRECK.id]: V_WRECK, [O1.id]: O1 },
      staging: { viewer: [V1.id, V_WRECK.id], opponent: [] },
    })

  /** The `<group>` wrappers the tilted model is nested in — R3F intrinsics render as elements in
   *  jsdom, so the rotation is readable as an attribute, exactly as `CombatUnitSlots.test.tsx`
   *  reads its own. */
  const tiltsX = (): number[] =>
    [...document.querySelectorAll('.hud-combat-staging--viewer group')].map(
      (g) => Number.parseFloat((g.getAttribute('rotation') ?? '').split(',')[0] ?? 'NaN'),
    )

  it('the wreck renders AT ALL — it is still a tile, with its own model', () => {
    // The half that is easy to miss: `projectBattle`'s `stagingFor` used to filter wrecks out, so
    // before the fix there was nothing here to tilt.
    useCombatStore.setState(wreckBattle())
    mount('viewer')
    expect(document.querySelectorAll('.hud-combat-staging--viewer .hud-staging-tile').length).toBe(2)
    expect(capturedModels.length).toBe(2)
  })

  it('the wreck is tilted by exactly COMBAT_UNIT_DESTROYED_TILT, and the living unit is not', () => {
    useCombatStore.setState(wreckBattle())
    mount('viewer')
    const tilts = tiltsX()
    expect(tilts.length).toBe(1) // exactly ONE group — the living unit gets no wrapper at all
    expect(tilts[0]).toBeCloseTo(COMBAT_UNIT_DESTROYED_TILT)
  })

  it('a wreck is never a drag source, even when the phase gate would otherwise allow it', () => {
    // `stagingFor` used to guarantee this by dropping wrecks entirely; it now falls to the
    // affordance. Mock mode is used deliberately — it is the branch where `canDragUnit` can say yes
    // on shape alone, so `&& unit.destroyed !== true` is doing the work rather than the server's
    // `legal` set doing it invisibly.
    useCombatStore.setState({ ...wreckBattle(), step: 'ASSIGN_SUPPORT' as CombatBattleStep, awaiting: 'DEFENDER' as CombatBattleSide })
    const startDrag = vi.fn()
    mount('viewer', startDrag)
    const tiles = [...document.querySelectorAll('.hud-combat-staging--viewer .hud-staging-tile')]
    const wreckTile = tiles[1]!
    expect(wreckTile.className).not.toContain('hud-combat-staging__tile--draggable')
    act(() => {
      wreckTile.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 1 }))
    })
    expect(startDrag).not.toHaveBeenCalled()
  })
})

/**
 * ⭐⭐ [Staging-disappears task] The maintainer: *"the staging areas should disappear when all units
 * are placed (skirmishes are built and confirmed)."*
 *
 * This block REPLACES the old `describe('… empty state: the caption alone, the panel keeps its DOM
 * shape')`, whose two tests pinned the opposite contract (iteration 8's "the panel keeps its height
 * when empty" plus the visual-alignment pass's `No units staged` hint). Both are superseded — see
 * `CombatStagingArea.tsx`'s own header CORRECTION for why an empty `state.staging[side]` IS the ask's
 * condition rather than a proxy for it: `state/combatModel.ts`'s `supportAssignmentComplete` is a
 * verbatim port of `BattleQuery.supportAssignmentComplete:206-208`, and its whole body reduces to
 * `s.staging[screenSide].length === 0`.
 */
describe('CombatStagingArea — the panel disappears once its side has placed everything', () => {
  it('a side with nothing staged renders NO panel at all — not a caption, not a hint, not an empty container', () => {
    useCombatStore.setState(battle()) // battle()'s default leaves the opponent panel empty
    mount('opponent')
    expect(document.querySelector('.hud-combat-staging--opponent')).toBeNull()
    expect(document.querySelector('.hud-combat-staging__caption')).toBeNull()
    expect(document.querySelector('.hud-combat-staging__hint')).toBeNull()
  })

  it('the SAME side, holding one unit, renders its full panel — the gate is the contents, nothing else', () => {
    useCombatStore.setState(battle({ staging: { viewer: [], opponent: [O1.id] } }))
    mount('opponent')
    const panel = document.querySelector('.hud-combat-staging--opponent')!
    expect(panel.className).toBe('hud-combat-staging hud-combat-staging--opponent')
    expect(panel.querySelector('.hud-combat-staging__caption')!.textContent).toBe('Staging Area')
    expect(panel.querySelectorAll('.hud-staging-tile').length).toBe(1)
    // Unchanged from the old block: no inline height is ever set from content — the panel's height
    // comes from the containing band (`--combat-staging-h`), never from this component.
    expect((panel as HTMLElement).style.height).toBe('')
  })

  // It is PER SIDE, not per band. ASSIGN_SUPPORT runs attacker-then-defender (doc 09 §1.3), so this
  // exact half-finished state is reached in every real battle: the side that has confirmed is empty
  // and gone, the side still to act keeps its panel. Two `it`s rather than one with two `mount()`
  // calls — this file's `mount()` owns the single shared `root`, so mounting twice would orphan the
  // first tree and break the shared `afterEach` unmount.
  it('it is PER SIDE, not per band — the side still holding units keeps its panel', () => {
    useCombatStore.setState(battle({ staging: { viewer: [V1.id], opponent: [] } }))
    mount('viewer')
    expect(document.querySelector('.hud-combat-staging--viewer')).not.toBeNull()
  })

  it('it is PER SIDE, not per band — the finished side, in that SAME state, is already gone', () => {
    useCombatStore.setState(battle({ staging: { viewer: [V1.id], opponent: [] } }))
    mount('opponent')
    expect(document.querySelector('.hud-combat-staging--opponent')).toBeNull()
  })

  it('⭐ the panel does NOT vanish underneath its own drag — the raw staged array is what counts, not the visible tile count', () => {
    // Dragging a side's LAST unit out: the tile is filtered from the row (the X.1 mid-drag skip), but
    // the unit is still in `state.staging[side]` because no drop has happened, so the panel — the
    // gesture's own origin — must stay mounted. A count taken AFTER the skip filters would fail this.
    useCombatStore.setState(battle({ staging: { viewer: [V1.id], opponent: [] } }))
    useCombatDragStore.setState({
      dragging: true,
      payload: { kind: 'combatUnit', unitId: V1.id, from: { kind: 'staging' }, unitDefId: V1.unitDefId, color: '#fff' },
      hoveredSlotId: null,
    })
    mount('viewer')
    const panel = document.querySelector('.hud-combat-staging--viewer')
    expect(panel).not.toBeNull()
    expect(panel!.querySelectorAll('.hud-staging-tile').length).toBe(0)
  })

  it('⭐ a splash wreck keeps its panel alive — the one thing that is ONLY ever drawn here', () => {
    // `projectBattle.ts`'s `stagingFor` deliberately stopped filtering wrecks out, because a unit
    // killed by splash while unassigned never entered a slot and this panel is the only place it is
    // ever drawn. It is a member of `staging[side]` like any other unit, so `units.length` is
    // non-zero and the panel survives into RESOLVE_SPLASH_DAMAGE to show it. The two maintainer
    // requirements ("hide a finished panel" / "show the wreck") are answered by the same count.
    const wreck: CombatUnit = { ...V1, destroyed: true }
    useCombatStore.setState(
      battle({
        step: 'RESOLVE_SPLASH_DAMAGE',
        units: { [wreck.id]: wreck },
        staging: { viewer: [wreck.id], opponent: [] },
      }),
    )
    mount('viewer')
    expect(document.querySelector('.hud-combat-staging--viewer')).not.toBeNull()
    expect(document.querySelectorAll('.hud-combat-staging--viewer .hud-staging-tile').length).toBe(1)
  })
})

describe('CombatStagingArea — overflow: many units render into ONE scrolling row, never a second panel', () => {
  it('renders every unit into the same .hud-combat-staging__tiles container', () => {
    const many: Record<string, CombatUnit> = {}
    const ids: string[] = []
    for (let i = 0; i < 12; i++) {
      const id = `v-extra-${i}`
      many[id] = { id, owner: 'p-viewer', unitDefId: 'marine', race: 'terran', assist: false }
      ids.push(id)
    }
    useCombatStore.setState(battle({ units: many, staging: { viewer: ids, opponent: [] } }))
    mount('viewer')
    const containers = document.querySelectorAll('.hud-combat-staging--viewer .hud-combat-staging__tiles')
    expect(containers.length).toBe(1)
    expect(containers[0].querySelectorAll('.hud-staging-tile').length).toBe(12)
    // Exactly one panel — a wide side never spawns a second row/panel to fit its contents.
    expect(document.querySelectorAll('.hud-combat-staging--viewer').length).toBe(1)
  })
})

/**
 * [Wave 2, X.1] Phase-aware gating (doc 09 §3.3's table via F.1's `canDragUnit`), replacing the old
 * hardcoded `side === 'viewer'` rule. `phaseBattle` seeds BOTH panels with exactly one staged unit
 * each (`battle()`'s default leaves the opponent panel empty, which can't exercise "opponent tile
 * starts a drag").
 */
function phaseBattle(step: CombatBattleStep, awaiting: CombatBattleSide | null): CombatState {
  return battle({
    step,
    awaiting,
    staging: { viewer: [V1.id], opponent: [O1.id] },
  })
}

describe('CombatStagingArea — drag-source gating is phase-aware (README D3 amended, doc 09 §3.3, via canDragUnit)', () => {
  const phaseCases: {
    step: CombatBattleStep
    awaiting: CombatBattleSide | null
    expected: { viewer: boolean; opponent: boolean }
  }[] = [
    // The attacker acts first (`EXAMPLE_BATTLE`'s viewer is the DEFENDER) — turn 1 is the previously
    // -untested direction: BOTH panels drag (the attacker arranges both sides' front lines,
    // doc 09 §1.3), including the LEFT (opponent) panel, which part one never made a drag source.
    { step: 'ESTABLISH_SKIRMISHES', awaiting: 'DEFENDER', expected: { viewer: true, opponent: true } },
    // ASSIGN_SUPPORT restricts to the acting side's OWN unit (BattleDecider.java:729, no
    // attacker-proposes/defender-rearranges mechanic).
    { step: 'ASSIGN_SUPPORT', awaiting: 'ATTACKER', expected: { viewer: false, opponent: true } },
    { step: 'ASSIGN_SUPPORT', awaiting: 'DEFENDER', expected: { viewer: true, opponent: false } },
    // Neither step is about units at all — no staging drag source on either side.
    { step: 'PLACE_COMBAT_CARDS', awaiting: 'ATTACKER', expected: { viewer: false, opponent: false } },
    { step: 'RESOLVE_SKIRMISHES', awaiting: null, expected: { viewer: false, opponent: false } },
  ]

  const flattened = phaseCases.flatMap((c) =>
    (['viewer', 'opponent'] as const).map((side) => ({
      label: `${c.step} awaiting=${c.awaiting} — side=${side} draggable=${c.expected[side]}`,
      step: c.step,
      awaiting: c.awaiting,
      side,
      expectedDraggable: c.expected[side],
    })),
  )

  it.each(flattened)('$label', ({ step, awaiting, side, expectedDraggable }) => {
    useCombatStore.setState(phaseBattle(step, awaiting))
    const startDrag = vi.fn()
    mount(side, startDrag)
    const tile = document.querySelector(`.hud-combat-staging--${side} .hud-staging-tile`) as HTMLElement
    expect(tile).not.toBeNull()
    act(() => {
      tile.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 12, clientY: 34 }),
      )
    })
    if (expectedDraggable) {
      expect(startDrag).toHaveBeenCalledTimes(1)
    } else {
      expect(startDrag).not.toHaveBeenCalled()
    }
  })

  it('the payload/coordinates of a legal drag still round-trip through startDrag unchanged', () => {
    useCombatStore.setState(phaseBattle('ESTABLISH_SKIRMISHES', 'DEFENDER'))
    const startDrag = vi.fn()
    mount('opponent', startDrag)
    const tile = document.querySelector('.hud-combat-staging--opponent .hud-staging-tile') as HTMLElement
    act(() => {
      tile.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 12, clientY: 34 }),
      )
    })
    expect(startDrag).toHaveBeenCalledTimes(1)
    const [payload, x, y] = startDrag.mock.calls[0]
    expect(payload).toMatchObject({ kind: 'combatUnit', unitId: O1.id, from: { kind: 'staging' } })
    expect(x).toBe(12)
    expect(y).toBe(34)
  })

  it('the acting (left/opponent) panel is interactive; the non-acting (right/viewer) panel attaches NO pointer handler and is NOT dimmed', () => {
    const s = phaseBattle('ASSIGN_SUPPORT', 'ATTACKER') // opponent (attacker's screen side) acts
    useCombatStore.setState(s)

    const attackerStartDrag = vi.fn()
    mount('opponent', attackerStartDrag)
    const opponentTile = document.querySelector('.hud-combat-staging--opponent .hud-staging-tile') as HTMLElement
    act(() => {
      opponentTile.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 1, clientY: 2 }),
      )
    })
    expect(attackerStartDrag).toHaveBeenCalledTimes(1)
    act(() => root!.unmount())
    root = null

    const viewerStartDrag = vi.fn()
    mount('viewer', viewerStartDrag)
    const viewerTile = document.querySelector('.hud-combat-staging--viewer .hud-staging-tile') as HTMLElement
    act(() => {
      viewerTile.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 1, clientY: 2 }),
      )
    })
    expect(viewerStartDrag).not.toHaveBeenCalled()
    // Not dimmed — the standing rule (this file's own header/CSS comment): a non-acting panel is
    // live information, not a greyed-out affordance. Applies to whichever side is non-acting now,
    // not just the left one (README D3, amended).
    expect(viewerTile.getAttribute('aria-disabled')).toBeNull()
    expect(viewerTile.className).not.toMatch(/disabled/i)
    const viewerPanel = document.querySelector('.hud-combat-staging--viewer') as HTMLElement
    expect(viewerPanel.className).not.toMatch(/disabled/i)
  })
})

/**
 * A spectator fixture, built self-consistently rather than by overriding `viewer` on top of a
 * participant-oriented one: for a spectator, `viewerBattleSide` is null and `sideOfUnit`'s fallback
 * puts the ATTACKER (owner `'p-opponent'`) on the right (`'viewer'` screen key) and the DEFENDER
 * (owner `'p-viewer'`) on the left (`'opponent'` screen key) — the OPPOSITE assignment from
 * `phaseBattle`'s participant fixture, where the defender-viewer sits on the right. `staging` is
 * populated to match that flip so `selectStaging`/`canDragUnit` agree on which owner is in which
 * panel, exactly as a real `projectBattle` would produce for a spectator.
 */
function spectatorPhaseBattle(step: CombatBattleStep, awaiting: CombatBattleSide | null): CombatState {
  return battle({
    step,
    awaiting,
    viewer: 'p-spectator',
    staging: { viewer: [O1.id], opponent: [V1.id] },
  })
}

describe('CombatStagingArea — interaction gating: a spectator gets no drag source on EITHER panel', () => {
  // ESTABLISH_SKIRMISHES is the case that proves BOTH panels drag for a real participant (the
  // attacker arranges both sides' front lines, see the phase-aware gating suite above) — here the
  // viewer is a spectator instead, so `canAct` (via `canDragUnit`) must refuse on both, not just one.
  it('neither the opponent (left, holds the defender\'s unit) nor viewer (right, holds the attacker\'s unit) panel starts a drag', () => {
    useCombatStore.setState(spectatorPhaseBattle('ESTABLISH_SKIRMISHES', 'DEFENDER'))

    const opponentStartDrag = vi.fn()
    mount('opponent', opponentStartDrag)
    const opponentTile = document.querySelector('.hud-combat-staging--opponent .hud-staging-tile') as HTMLElement
    expect(opponentTile).not.toBeNull()
    act(() => {
      opponentTile.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 1, clientY: 2 }),
      )
    })
    expect(opponentStartDrag).not.toHaveBeenCalled()
    act(() => root!.unmount())
    root = null

    const viewerStartDrag = vi.fn()
    mount('viewer', viewerStartDrag)
    const viewerTile = document.querySelector('.hud-combat-staging--viewer .hud-staging-tile') as HTMLElement
    expect(viewerTile).not.toBeNull()
    act(() => {
      viewerTile.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 1, clientY: 2 }),
      )
    })
    expect(viewerStartDrag).not.toHaveBeenCalled()
  })

  it('both panels still render their real content — inert, not dimmed: no disabled/dimmed class, tiles present', () => {
    useCombatStore.setState(spectatorPhaseBattle('ESTABLISH_SKIRMISHES', 'DEFENDER'))
    mount('viewer')
    const tile = document.querySelector('.hud-combat-staging--viewer .hud-staging-tile') as HTMLElement
    expect(tile).not.toBeNull()
    expect(tile.className).not.toMatch(/disabled/i)
    expect(tile.className).not.toMatch(/draggable/) // the opt-in draggable modifier never applies
    const panel = document.querySelector('.hud-combat-staging--viewer') as HTMLElement
    expect(panel.className).not.toMatch(/disabled/i)
  })

  it('a genuine participant (viewer IS the defender) is unaffected: the acting panel still drags', () => {
    const s = phaseBattle('ESTABLISH_SKIRMISHES', 'DEFENDER') // viewer defaults to 'p-viewer' (participant)
    useCombatStore.setState(s)
    const startDrag = vi.fn()
    mount('viewer', startDrag)
    const tile = document.querySelector('.hud-combat-staging--viewer .hud-staging-tile') as HTMLElement
    act(() => {
      tile.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 1, clientY: 2 }),
      )
    })
    expect(startDrag).toHaveBeenCalledTimes(1)
  })
})

describe('CombatStagingArea — the in-flight dragged unit disappears from its own tile (X.1, test-audit.md §4.1 MISSING)', () => {
  it('is absent from its own tile while dragging === true; the other unit in the same panel still renders', () => {
    useCombatStore.setState(battle()) // ESTABLISH_SKIRMISHES by default — viewer panel draggable
    useCombatDragStore.setState({
      dragging: true,
      payload: {
        kind: 'combatUnit',
        unitId: V1.id,
        from: { kind: 'staging' },
        unitDefId: V1.unitDefId,
        color: '#ffffff',
      },
      hoveredSlotId: null,
    })
    mount('viewer')
    const labels = [
      ...document.querySelectorAll('.hud-combat-staging--viewer .hud-staging-tile__label'),
    ].map((l) => l.textContent)
    expect(labels).toEqual(['Firebat']) // V1 (Marine) is the in-flight drag; V2 (Firebat) still renders
  })

  it('reappears once the drag store goes back to not-dragging', () => {
    useCombatStore.setState(battle())
    useCombatDragStore.setState({
      dragging: false,
      payload: {
        kind: 'combatUnit',
        unitId: V1.id,
        from: { kind: 'staging' },
        unitDefId: V1.unitDefId,
        color: '#ffffff',
      },
      hoveredSlotId: null,
    })
    mount('viewer')
    // dragging: false — a stale payload alone must not hide anything.
    expect(document.querySelectorAll('.hud-combat-staging--viewer .hud-staging-tile').length).toBe(2)
  })

  it('a drag naming a unit in the OTHER side\'s panel does not remove anything from this one', () => {
    useCombatStore.setState(battle({ staging: { viewer: [V1.id, V2.id], opponent: [O1.id] } }))
    useCombatDragStore.setState({
      dragging: true,
      payload: {
        kind: 'combatUnit',
        unitId: O1.id,
        from: { kind: 'staging' },
        unitDefId: O1.unitDefId,
        color: '#ffffff',
      },
      hoveredSlotId: null,
    })
    mount('viewer')
    expect(document.querySelectorAll('.hud-combat-staging--viewer .hud-staging-tile').length).toBe(2)
  })
})

// ── Iteration 9, milestone B.4 — the live gate is useCombatUnitDraggable, not canDragUnit (doc 02
// §4.1) — APPEND-ONLY section, own fixtures, nothing above this line touched. ────────────────────

const B4_SEAT = 'p1'
/** The wire `UnitId` `V1.id` ('v-marine-1') resolves to once `index.battle` carries the mapping
 *  below — same fixture shape as `CombatSlotHighlights.test.tsx`'s own `B3_WIRE_UNIT`. */
const B4_WIRE_UNIT: UnitId = { owner: B4_SEAT, type: 'terran_marine', index: 0 }

const b4Cmd = (o: Record<string, unknown>): Command => o as unknown as Command

function b4Index(): ProjectionIndex {
  return {
    unitsByGroup: new Map(),
    uiRouteByRouteId: new Map(),
    routeIdByUiRoute: new Map(),
    planetIdMap: PLANET_ID_MAPPING,
    layout: {} as ProjectionIndex['layout'],
    resourceCardIdByUiId: new Map(),
    baseIdByUiBase: new Map(),
    transportIdByUiMarker: new Map(),
    battle: { unitIdByCombatUnitId: new Map([[V1.id, B4_WIRE_UNIT]]) },
  }
}

/** Live mode, `V1` wired to `B4_WIRE_UNIT`, and `legal` set to whatever the caller wants
 *  `combatAcceptsUnitDrag` to see. */
function seedB4Live(legal: Command[]): void {
  useConsoleStore.setState({ activeSeat: B4_SEAT, mapLive: true })
  useLiveStore.getState().setProjection({} as never, b4Index())
  useLiveStore.getState().setLegal(legal, 1, B4_SEAT)
}

function resetB4Live(): void {
  useConsoleStore.setState({ activeSeat: null, mapLive: true })
  useLiveStore.getState().clear()
}

const B4_PAIR_SKIRMISH_LEGAL: Command = b4Cmd({
  '@type': 'PairSkirmish',
  player: B4_SEAT,
  order: 'o1',
  attackerUnit: B4_WIRE_UNIT,
  defenderUnit: { owner: 'p2', type: 'protoss_zealot', index: 0 },
})

describe('CombatStagingArea — B.4, the live drag source is useCombatUnitDraggable (doc 01 §C.3)', () => {
  afterEach(resetB4Live)

  it('a unit the server does NOT offer is not draggable, even though mock rules (canDragUnit) would allow it here', () => {
    // Sanity: mock mode's own canDragUnit says yes for this exact tile — the existing suite above
    // already proves ESTABLISH_SKIRMISHES + the viewer's own staged unit starts a drag.
    useCombatStore.setState(battle())
    seedB4Live([]) // no PairSkirmish/UnpairSkirmish at all — combatAcceptsUnitDrag must refuse
    const startDrag = vi.fn()
    mount('viewer', startDrag)
    const tile = document.querySelector('.hud-combat-staging--viewer .hud-staging-tile') as HTMLElement
    expect(tile).not.toBeNull()
    act(() => {
      tile.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 1, clientY: 2 }),
      )
    })
    expect(startDrag).not.toHaveBeenCalled()
    // Also the CSS opt-in affordance never applies to a tile the server refuses.
    expect(tile.className).not.toMatch(/draggable/)
  })

  it('a unit the server DOES offer (a matching PairSkirmish in legal) is draggable', () => {
    useCombatStore.setState(battle())
    seedB4Live([B4_PAIR_SKIRMISH_LEGAL])
    const startDrag = vi.fn()
    mount('viewer', startDrag)
    const tile = document.querySelector('.hud-combat-staging--viewer .hud-staging-tile') as HTMLElement
    act(() => {
      tile.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 5, clientY: 6 }),
      )
    })
    expect(startDrag).toHaveBeenCalledTimes(1)
    const [payload] = startDrag.mock.calls[0]
    expect(payload).toMatchObject({ kind: 'combatUnit', unitId: V1.id, from: { kind: 'staging' } })
  })

  it('a spectator drags nothing in LIVE mode either — an honest empty `legal` (the real server behaviour for a non-participant) leaves the tile inert', () => {
    // The spectator invariant is enforced server-side in live mode (Rejection.NotABattleParticipant
    // leaves `legal` empty for every one of the spectator's own units) — this test proves the
    // component itself adds no compensating client-side override: an empty `legal` alone is enough
    // to leave every tile inert, exactly like the "no offer at all" case above.
    useCombatStore.setState(battle({ viewer: 'p-spectator' }))
    seedB4Live([])
    const startDrag = vi.fn()
    mount('viewer', startDrag)
    const tile = document.querySelector('.hud-combat-staging--viewer .hud-staging-tile') as HTMLElement
    expect(tile).not.toBeNull()
    act(() => {
      tile.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 1, clientY: 2 }),
      )
    })
    expect(startDrag).not.toHaveBeenCalled()
  })
})

// ── Iteration 8, live-defect pass — a drafted unit disappears from its origin panel too (this
// file's own header section) — APPEND-ONLY, own fixtures, nothing above this line touched. ────────

import { useCombatPairDraftStore } from './combatPairDraftStore'

describe('CombatStagingArea — a unit drafted into the pair draft disappears from its own tile', () => {
  afterEach(() => {
    useCombatPairDraftStore.getState().clear()
  })

  it('is absent from its own tile while drafted; the other unit in the same panel still renders', () => {
    useCombatStore.setState(battle())
    useCombatPairDraftStore.getState().place(0, V1.id, 'DEFENDER') // viewer === defender in this fixture
    mount('viewer')
    const labels = [
      ...document.querySelectorAll('.hud-combat-staging--viewer .hud-staging-tile__label'),
    ].map((l) => l.textContent)
    expect(labels).toEqual(['Firebat']) // V1 (Marine) is drafted; V2 (Firebat) still renders
  })

  it('reappears once the draft is cleared (a reseed, in the real app)', () => {
    useCombatStore.setState(battle())
    useCombatPairDraftStore.getState().place(0, V1.id, 'DEFENDER')
    mount('viewer')
    expect(document.querySelectorAll('.hud-combat-staging--viewer .hud-staging-tile').length).toBe(1)
    act(() => {
      useCombatPairDraftStore.getState().clear()
    })
    expect(document.querySelectorAll('.hud-combat-staging--viewer .hud-staging-tile').length).toBe(2)
  })

  it('a draft naming a unit in the OTHER side\'s panel does not remove anything from this one', () => {
    useCombatStore.setState(battle({ staging: { viewer: [V1.id, V2.id], opponent: [O1.id] } }))
    useCombatPairDraftStore.getState().place(0, O1.id, 'ATTACKER')
    mount('viewer')
    expect(document.querySelectorAll('.hud-combat-staging--viewer .hud-staging-tile').length).toBe(2)
  })

  it('an empty draft removes nothing — every staged unit still renders', () => {
    useCombatStore.setState(battle())
    mount('viewer')
    expect(document.querySelectorAll('.hud-combat-staging--viewer .hud-staging-tile').length).toBe(2)
  })
})

// ── [hot-seat defect pass] The hot seat, driven end to end through this surface ────────────────
//
// APPEND-ONLY, own fixtures, nothing above this line touched.
//
// The maintainer's report was about **hot seating**: control switching "sometimes when it's not
// supposed to and sometimes not when it's supposed to". The suites above prove the gate table
// against six hand-authored `CombatState` literals — but a literal encodes the answer its author
// expected. This block instead **drives** the store (`confirmPhase()`, the mock hot seat's only
// flow control) through the whole six-turn sequence of doc 09 §1.3 and asks the rendered panels,
// once per turn, "who may actually pick a unit up right now". That is the question the player asks,
// and it is the one that was wrong.
//
// The fixture is `battle()`'s own (viewer === DEFENDER, attacker on the LEFT), which is what makes
// four of the six turns belong to the non-viewer seat — the only arrangement in which "control
// moves, handedness never does" is genuinely under test.

import { actingBattleSide } from '../../state/combatModel'

/** Which panels offer a drag right now, asked of the real rendered DOM. */
function draggablePanels(): { viewer: boolean; opponent: boolean } {
  const answer = { viewer: false, opponent: false }
  for (const side of ['viewer', 'opponent'] as const) {
    const startDrag = vi.fn()
    mount(side, startDrag)
    const tile = document.querySelector(`.hud-combat-staging--${side} .hud-staging-tile`)
    if (tile) {
      act(() => {
        tile.dispatchEvent(
          new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 3, clientY: 4 }),
        )
      })
      answer[side] = startDrag.mock.calls.length > 0
    }
    act(() => root!.unmount())
    root = null
  }
  return answer
}

describe('CombatStagingArea — the mock hot seat hands the panels over at exactly the right points', () => {
  /** Both panels hold exactly one unit throughout, so "no drag" always means "refused", never
   *  "nothing to drag" — the distinction the whole block turns on. */
  function openDrivenBattle(): void {
    useCombatStore.setState(
      battle({
        step: 'ESTABLISH_SKIRMISHES',
        // The engine's own stale leftover from step 2 (doc 09 §1.2), shipped deliberately: turn 1
        // and turn 6 are live negative controls inside this drive, not just in the model's tests.
        awaiting: 'DEFENDER',
        staging: { viewer: [V1.id], opponent: [O1.id] },
      }),
    )
  }

  const TURNS: {
    label: string
    step: CombatBattleStep
    awaiting: CombatBattleSide | null
    expected: { viewer: boolean; opponent: boolean }
  }[] = [
    // Turn 1: the attacker arranges BOTH front lines (BattleDecider.java:611/:702), so both panels
    // are live even though only one seat is acting.
    { label: 'turn 1 — attacker pairs both front lines', step: 'ESTABLISH_SKIRMISHES', awaiting: 'DEFENDER', expected: { viewer: true, opponent: true } },
    // Turn 2: same seat, new step — the left panel keeps control and the right one must NOT gain it.
    { label: 'turn 2 — attacker assigns his own supporters', step: 'ASSIGN_SUPPORT', awaiting: 'ATTACKER', expected: { viewer: false, opponent: true } },
    // Turn 3: the one handover this surface can observe. BattleDecider.java:729 — a side may only
    // ever assign its OWN units, so the panels swap outright rather than both opening.
    { label: 'turn 3 — defender assigns his own supporters', step: 'ASSIGN_SUPPORT', awaiting: 'DEFENDER', expected: { viewer: true, opponent: false } },
    // Turns 4-6 are not about units at all: no staging drag source on either side, whoever acts.
    { label: 'turn 4 — attacker places cards', step: 'PLACE_COMBAT_CARDS', awaiting: 'ATTACKER', expected: { viewer: false, opponent: false } },
    { label: 'turn 5 — defender places cards', step: 'PLACE_COMBAT_CARDS', awaiting: 'DEFENDER', expected: { viewer: false, opponent: false } },
    { label: 'turn 6 — attacker resolves rows', step: 'RESOLVE_SKIRMISHES', awaiting: 'DEFENDER', expected: { viewer: false, opponent: false } },
  ]

  it('reaches all six turns in order by confirmPhase() alone — the mock hot seat has no other flow control', () => {
    openDrivenBattle()
    const walked: string[] = []
    for (let i = 0; i < TURNS.length; i++) {
      const s = useCombatStore.getState()
      walked.push(`${s.step}/${s.awaiting}`)
      act(() => useCombatStore.getState().confirmPhase())
    }
    expect(walked).toEqual(TURNS.map((t) => `${t.step}/${t.awaiting}`))
  })

  it('⭐ offers exactly the right panels at every one of the six turns, driven', () => {
    openDrivenBattle()
    const observed: { label: string; viewer: boolean; opponent: boolean }[] = []
    for (const turn of TURNS) {
      const s = useCombatStore.getState()
      expect(`${s.step}/${s.awaiting}`).toBe(`${turn.step}/${turn.awaiting}`) // still in step
      observed.push({ label: turn.label, ...draggablePanels() })
      act(() => useCombatStore.getState().confirmPhase())
    }
    expect(observed).toEqual(TURNS.map((t) => ({ label: t.label, ...t.expected })))
  })

  it('⭐ does NOT hand the panels over between turns 1 and 2 — a step change is not a seat change', () => {
    // ConfirmArrangement opens ASSIGN_SUPPORT awaiting the ATTACKER (BattleDecider.java:711) — the
    // very side that just confirmed. The right (viewer/defender) panel must stay inert across that
    // boundary; a rule that switches seats on every `step` change or every `confirmPhase()` lights
    // it up here, which is the "switches when it's not supposed to" half of the report.
    openDrivenBattle()
    const seatBefore = actingBattleSide(useCombatStore.getState())
    expect(seatBefore).toBe('ATTACKER')
    // Turn 1 opens BOTH panels — the attacker arranges both front lines — so "did the seat move"
    // cannot be read off the panels alone here; it is read off the acting side itself.
    expect(draggablePanels()).toEqual({ viewer: true, opponent: true })

    act(() => useCombatStore.getState().confirmPhase())

    expect(useCombatStore.getState().step).toBe('ASSIGN_SUPPORT')
    expect(useCombatStore.getState().awaiting).toBe('ATTACKER')
    expect(actingBattleSide(useCombatStore.getState())).toBe(seatBefore) // the seat did NOT move
    // The acting (left) panel stays open across the step boundary; the right one closes because the
    // RULE narrowed (a side may assign only its own units, BattleDecider.java:729), not because
    // control changed hands.
    expect(draggablePanels()).toEqual({ viewer: false, opponent: true })
  })

  it('⭐ DOES hand them over between turns 2 and 3 — one confirm, and the seat swaps', () => {
    openDrivenBattle()
    act(() => useCombatStore.getState().confirmPhase()) // -> turn 2, attacker's support
    expect(draggablePanels()).toEqual({ viewer: false, opponent: true })
    act(() => useCombatStore.getState().confirmPhase()) // -> turn 3, defender's support
    expect(draggablePanels()).toEqual({ viewer: true, opponent: false })
  })

  it('the non-acting panel is inert but NOT dimmed at every turn — it is live information, not a greyed-out affordance', () => {
    openDrivenBattle()
    for (const turn of TURNS) {
      for (const side of ['viewer', 'opponent'] as const) {
        mount(side)
        const panel = document.querySelector(`.hud-combat-staging--${side}`) as HTMLElement
        const tile = document.querySelector(`.hud-combat-staging--${side} .hud-staging-tile`) as HTMLElement
        expect(tile, `${turn.label}/${side}: the tile must still render`).not.toBeNull()
        expect(panel.className).not.toMatch(/disabled/i)
        expect(tile.className).not.toMatch(/disabled/i)
        expect(tile.getAttribute('aria-disabled')).toBeNull()
        // The opt-in draggable modifier is the ONLY thing that tracks the phase.
        expect(tile.className.includes('--draggable')).toBe(turn.expected[side])
        act(() => root!.unmount())
        root = null
      }
      act(() => useCombatStore.getState().confirmPhase())
    }
  })

  it('the dragged unit is still filtered from its own tile mid-drag, on whichever panel is acting', () => {
    // The X.1 contract, re-checked against DRIVEN state at the turn where the LEFT panel is the
    // acting one — the case a viewer-only fixture cannot reach.
    openDrivenBattle()
    act(() => useCombatStore.getState().confirmPhase()) // turn 2: the opponent (attacker) panel acts
    useCombatDragStore.setState({
      dragging: true,
      payload: { kind: 'combatUnit', unitId: O1.id, from: { kind: 'staging' }, unitDefId: O1.unitDefId, color: '#fff' },
      hoveredSlotId: null,
    })
    mount('opponent')
    expect(document.querySelectorAll('.hud-combat-staging--opponent .hud-staging-tile').length).toBe(0)
  })

  it('a spectator gets no panel at any of the six driven turns', () => {
    openDrivenBattle()
    useCombatStore.setState({ viewer: 'p-spectator' })
    for (const turn of TURNS) {
      expect(draggablePanels(), turn.label).toEqual({ viewer: false, opponent: false })
      act(() => useCombatStore.getState().confirmPhase())
    }
  })
})

describe('CombatStagingArea — the steps outside the six-turn sequence never open a panel', () => {
  // The other half of the fix (`combatModel.ts`'s nine-step table): `actingBattleSide` now names a
  // real side at START_OF_BATTLE_ABILITIES and RESOLVE_RETREATS, where it used to answer `null`.
  // That is correct for the status line and the Pass/Retreat affordances — and it must NOT leak a
  // unit-drag affordance into steps that are not about units. `canDragUnit`'s own `default:` arm is
  // what holds that line; this is the surface-level proof that it does.
  it.each([
    ['PLACE_ORDER_TOKEN', null],
    ['START_OF_BATTLE_ABILITIES', 'ATTACKER'],
    ['START_OF_BATTLE_ABILITIES', 'DEFENDER'],
    ['DRAW_COMBAT_CARDS', null],
    ['RESOLVE_SPLASH_DAMAGE', 'DEFENDER'],
    ['RESOLVE_RETREATS', 'DEFENDER'],
  ] as [CombatBattleStep, CombatBattleSide | null][])(
    'step %s (awaiting %s): neither panel is a drag source, though both still render their units',
    (step, awaiting) => {
      useCombatStore.setState(
        battle({ step, awaiting, staging: { viewer: [V1.id], opponent: [O1.id] } }),
      )
      expect(draggablePanels()).toEqual({ viewer: false, opponent: false })
      mount('viewer')
      expect(document.querySelectorAll('.hud-combat-staging--viewer .hud-staging-tile').length).toBe(1)
    },
  )

  it('a step-7 frame with a pending decision opens no panel either — the row is mid-resolution', () => {
    // `actingBattleSide` withdraws the attacker's turn while `pending` names an open
    // SkirmishResolution (BattleDecider.java:1190). Units were already ungated at step 7, so this
    // pins that the new arm does not accidentally invert anything here.
    useCombatStore.setState(
      battle({
        step: 'RESOLVE_SKIRMISHES',
        awaiting: 'DEFENDER',
        staging: { viewer: [V1.id], opponent: [O1.id] },
        pending: {
          '@kind': 'SkirmishResolution',
          skirmishIndex: 0,
          awaitingCancelReplacement: [],
          awaitingTargetChoice: ['DEFENDER'],
          awaitingCloakWithdrawal: {},
          awaitingEndOfDestroyChoice: null,
    ...BASE_RULESET_SKIRMISH_RESOLUTION,
        },
      }),
    )
    expect(draggablePanels()).toEqual({ viewer: false, opponent: false })
  })
})
