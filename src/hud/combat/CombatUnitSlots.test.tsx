// @vitest-environment jsdom
/**
 * CombatUnitSlots.test.tsx — milestone **G.1** (Iteration 8 wave 2, doc 10 §2.1/§2.2/§2.11), the H4
 * reuse gate applied to the battlefield itself, extended for item 2 (facing), item 3 (phase-gated
 * drag) and item 10 (hover names).
 *
 * No `@react-three/fiber` mock is needed here (unlike `CombatStagingArea.test.tsx`, which mounts a
 * REAL `<Canvas>` through `StagingTile`): `CombatUnitSlots` renders plain R3F intrinsics (`<group>`)
 * directly with no R3F hook of its own, so plain `react-dom` renders them as ordinary (unrecognized)
 * DOM elements — exactly the precedent `CombatBackdrop.test.tsx` (B.4) already established for
 * `<mesh>`/`<planeGeometry>`. `scene/map/tokens/UnitModel` is mocked at the module boundary to a
 * `<div>` that echoes its own props (`CombatStagingArea.test.tsx`'s technique, copied verbatim) —
 * proving the production code constructs a REAL `<UnitModel modelUrl=... color=... scale=...
 * name=.../>`, resolved per-unit through `unitModelFor`, not a placeholder standing in for it.
 *
 * ## Wave 2 — position AND rotation moved to the wrapping `<group>`
 *
 * Item 2 (doc 10 §2.2) moves `position` off `UnitModel` onto an outer `<group position=... rotation=
 * ...>` wrapper, present for EVERY placed unit now (draggable or not — see `CombatUnitSlots.tsx`'s
 * own CORRECTION). React DOM stringifies an array-valued prop on an unrecognized host tag into a
 * comma-joined attribute (`CombatBackdrop.test.tsx`'s own established idiom — `floats()` below is
 * copied from it), so `group.getAttribute('position')`/`'rotation'` is how this file reads them; the
 * mocked `UnitModel` stub no longer carries a position prop at all.
 *
 * ⚠ Per the milestone brief: no partial `vi.mock` of `combatSceneLayout` — every table here is the
 * REAL `combatSlots()` (imported unmocked), so a rendered unit's position is asserted against the
 * actual slot table, never a hand-typed literal, and `sideSign`/`COMBAT_UNIT_SCALE` are the real
 * exports too.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

interface CapturedModel {
  modelUrl: string
  color: string
  scale?: number
  name?: string
  opacity?: number
}
let capturedModels: CapturedModel[] = []
vi.mock('../../scene/map/tokens/UnitModel', () => ({
  UnitModel: (props: CapturedModel) => {
    capturedModels.push({
      modelUrl: props.modelUrl,
      color: props.color,
      scale: props.scale,
      name: props.name,
      opacity: props.opacity,
    })
    return (
      <div
        className="test-unit-model-stub"
        data-model-url={props.modelUrl}
        data-color={props.color}
        data-scale={props.scale}
        data-name={props.name}
        data-opacity={props.opacity}
      />
    )
  },
}))

import { unitModelFor } from '../../scene/map/tokens/unitModelFor'
import { buildUnitNameMap, unitDisplayName } from '../../scene/map/tokens/unitDisplayName'
import { playerColor, raceColor } from '../../state/palette'
import { factionColorFromHeroArt } from '../../state/factions'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import { supportersBySide } from '../../state/combatModel'
import { useGameStore } from '../../state/gameStore'
import type { PlayerSummary } from '../../engine/types'
import type { BuildingTrack, Race, UnitDefId } from '../../engine/types'
import { CombatDragContext } from './combatDragApi'
import { useCombatDragStore } from './combatDragStore'
import * as THREE from 'three'
import {
  combatCameraDistance,
  combatCameraPosition,
  combatCameraTarget,
  combatSlots,
  MAX_RENDERED_ROWS,
  COMBAT_UNIT_SCALE,
  sideSign,
} from './combatSceneLayout'
import { CombatUnitSlots, COMBAT_UNIT_DESTROYED_TILT, COMBAT_UNIT_FACING } from './CombatUnitSlots'
import { useCombatPairDraftStore } from './combatPairDraftStore'
import type {
  CombatBattleSide,
  CombatBattleStep,
  CombatSide,
  CombatSkirmish,
  CombatSlotTable,
  CombatState,
  CombatUnit,
} from './combatTypes'
import { useConsoleStore } from '../../console/consoleStore'
import { useLiveStore } from '../../live/liveStore'
import type { ProjectionIndex } from '../../live/projection/projectView'
import { PLANET_ID_MAPPING } from '../../live/projection/planetIdMap'
import type { Command, UnitId } from 'sc-console/core'

/** An aspect wide enough that nothing has to move closer together. */
const ROOMY = 8

const ATTACKER = 'p-opponent'
const DEFENDER = 'p-viewer'

function unit(id: string, owner: string, unitDefId: string, race: CombatUnit['race']): CombatUnit {
  return { id, owner, unitDefId, race, assist: false }
}

function emptyCards() {
  return { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false }
}

function skirmish(overrides: Partial<CombatSkirmish>): CombatSkirmish {
  return {
    attackerUnit: 'a0',
    defenderUnit: 'd0',
    supportingUnits: [],
    attackerCards: emptyCards(),
    defenderCards: emptyCards(),
    ...overrides,
  }
}

function state(overrides: Partial<CombatState> = {}): CombatState {
  return {
    ...EMPTY_COMBAT_STATE,
    open: true,
    attacker: ATTACKER,
    defender: DEFENDER,
    viewer: DEFENDER, // viewer is the DEFENDER — README D3's real test, matching EXAMPLE_BATTLE
    ...overrides,
  }
}

/** Builds the slot table the SAME way `CombatViewport.tsx` does: `supportersBySide` counts fed to
 *  the real `combatSlots`. Never hand-typed, so a table/state mismatch in the fixture would show up
 *  as a missing render rather than silently passing. */
function tableFor(s: CombatState): CombatSlotTable {
  const rowCount = s.skirmishes.length
  const supportCounts: Record<CombatSide, number[]> = { viewer: [], opponent: [] }
  for (let row = 0; row < rowCount; row++) {
    const bySide = supportersBySide(s, row)
    supportCounts.viewer.push(bySide.viewer.length)
    supportCounts.opponent.push(bySide.opponent.length)
  }
  return combatSlots({ rowCount, supportCounts }, ROOMY)
}

function slotFor(
  table: CombatSlotTable,
  row: number,
  side: CombatSide,
  kind: 'frontline' | 'support',
  index = 0,
): [number, number, number] {
  const slot = table.slots.find(
    (s) => s.row === row && s.side === side && s.kind === kind && s.index === index,
  )
  if (!slot) throw new Error(`no such slot: row ${row} ${side} ${kind}#${index}`)
  return slot.position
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

/** `CombatBackdrop.test.tsx`'s established idiom for reading an array-valued prop React DOM
 *  stringified onto an unrecognized host tag's attribute. */
function floats(attr: string | null): number[] {
  return (attr ?? '').split(',').map(Number)
}

let container: HTMLDivElement
let root: Root | null = null

function mount(table: CombatSlotTable, startDrag: (...args: unknown[]) => void = () => {}): void {
  act(() => {
    root = createRoot(container)
    root.render(
      <CombatDragContext.Provider value={{ startDrag: startDrag as never, release: () => {} }}>
        <CombatUnitSlots table={table} />
      </CombatDragContext.Provider>,
    )
  })
}

/** Every rendered `<group>`, correlated with its nested (mocked) `UnitModel` stub — the outer group
 *  carries position/rotation (item 2), the inner stub carries modelUrl/color/name (H4/item 10). */
function groups() {
  return [...container.querySelectorAll('group')].map((g) => {
    const stub = g.querySelector('.test-unit-model-stub') as HTMLElement
    return {
      el: g,
      modelUrl: stub?.dataset.modelUrl ?? '',
      color: stub?.dataset.color ?? '',
      name: stub?.dataset.name ?? '',
      position: floats(g.getAttribute('position')) as [number, number, number],
      rotation: floats(g.getAttribute('rotation')) as [number, number, number],
      rotationX: floats(g.getAttribute('rotation'))[0],
      rotationY: floats(g.getAttribute('rotation'))[1],
    }
  })
}

function dispatchPointerDownOnAll() {
  for (const g of container.querySelectorAll('group')) {
    g.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 41, clientY: 59 }))
  }
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  capturedModels = []
  useCombatStore.setState(EMPTY_COMBAT_STATE)
  useGameStore.setState({ players: [] })
  useCombatDragStore.setState({ dragging: false, payload: null, hoveredSlotId: null })
  useCombatPairDraftStore.getState().clear()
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
  useCombatPairDraftStore.getState().clear()
})

/**
 * The canonical fixture: 2 rows, different races per side (terran viewer / protoss opponent —
 * `unitModelFor`'s race-keyed resolution, doc 06 §3.1), one viewer supporter AND one opponent
 * supporter pre-placed in row 1 (so both the phase-gating logic and the colour degrade path are
 * exercised from one battle).
 */
const V_FRONT_0 = unit('v-front-0', DEFENDER, 'marine', 'terran')
const O_FRONT_0 = unit('o-front-0', ATTACKER, 'zealot', 'protoss')
const V_FRONT_1 = unit('v-front-1', DEFENDER, 'firebat', 'terran')
const O_FRONT_1 = unit('o-front-1', ATTACKER, 'dragoon', 'protoss')
const V_SUPPORT = unit('v-support', DEFENDER, 'siegetank', 'terran')
const O_SUPPORT = unit('o-support', ATTACKER, 'ghost', 'protoss')

function canonicalBattle(overrides: Partial<CombatState> = {}): CombatState {
  return state({
    units: {
      [V_FRONT_0.id]: V_FRONT_0,
      [O_FRONT_0.id]: O_FRONT_0,
      [V_FRONT_1.id]: V_FRONT_1,
      [O_FRONT_1.id]: O_FRONT_1,
      [V_SUPPORT.id]: V_SUPPORT,
      [O_SUPPORT.id]: O_SUPPORT,
    },
    staging: { viewer: [], opponent: [] },
    skirmishes: [
      skirmish({ attackerUnit: O_FRONT_0.id, defenderUnit: V_FRONT_0.id, supportingUnits: [] }),
      skirmish({
        attackerUnit: O_FRONT_1.id,
        defenderUnit: V_FRONT_1.id,
        supportingUnits: [V_SUPPORT.id, O_SUPPORT.id],
      }),
    ],
    ...overrides,
  })
}

describe('CombatUnitSlots — every position comes from the slot table (doc 07 §3\'s core acceptance)', () => {
  it('places every front-line and support unit at its OWN combatSlots() entry, not a literal', () => {
    const s = canonicalBattle()
    const table = tableFor(s)
    useCombatStore.setState(s)
    mount(table)

    const rendered = groups()
    expect(rendered.length).toBe(6)

    const expectedByUrl = new Map<string, [number, number, number]>()
    expectedByUrl.set(unitModelFor('zealot', 'protoss').url, slotFor(table, 0, 'opponent', 'frontline'))
    expectedByUrl.set(unitModelFor('marine', 'terran').url, slotFor(table, 0, 'viewer', 'frontline'))
    expectedByUrl.set(unitModelFor('dragoon', 'protoss').url, slotFor(table, 1, 'opponent', 'frontline'))
    expectedByUrl.set(unitModelFor('firebat', 'terran').url, slotFor(table, 1, 'viewer', 'frontline'))
    expectedByUrl.set(unitModelFor('siegetank', 'terran').url, slotFor(table, 1, 'viewer', 'support', 0))
    expectedByUrl.set(unitModelFor('ghost', 'protoss').url, slotFor(table, 1, 'opponent', 'support', 0))

    for (const g of rendered) {
      const expected = expectedByUrl.get(g.modelUrl)
      expect(expected, `unexpected modelUrl ${g.modelUrl}`).toBeDefined()
      expect(g.position).toEqual(expected)
    }
  })

  it('two races render two different models (real per-unit unitDefId+race resolution)', () => {
    const s = canonicalBattle()
    useCombatStore.setState(s)
    mount(tableFor(s))
    const terranUrl = unitModelFor('marine', 'terran').url
    const protossUrl = unitModelFor('zealot', 'protoss').url
    expect(capturedModels.some((m) => m.modelUrl === terranUrl)).toBe(true)
    expect(capturedModels.some((m) => m.modelUrl === protossUrl)).toBe(true)
    expect(terranUrl).not.toBe(protossUrl)
  })

  it('COMBAT_UNIT_SCALE is applied on top of unitModelFor\'s own per-type scale', () => {
    const s = canonicalBattle()
    useCombatStore.setState(s)
    mount(tableFor(s))
    for (const m of capturedModels) {
      const marine = unitModelFor('marine', 'terran').scale * COMBAT_UNIT_SCALE
      const firebat = unitModelFor('firebat', 'terran').scale * COMBAT_UNIT_SCALE
      const zealot = unitModelFor('zealot', 'protoss').scale * COMBAT_UNIT_SCALE
      const dragoon = unitModelFor('dragoon', 'protoss').scale * COMBAT_UNIT_SCALE
      const siegetank = unitModelFor('siegetank', 'terran').scale * COMBAT_UNIT_SCALE
      const ghost = unitModelFor('ghost', 'protoss').scale * COMBAT_UNIT_SCALE
      expect([marine, firebat, zealot, dragoon, siegetank, ghost]).toContain(m.scale)
    }
  })
})

describe('CombatUnitSlots — item 2: units face each other (doc 10 §2.2)', () => {
  it('COMBAT_UNIT_FACING pins the measured +Z forward axis from the .obj models, not a doc-assumed value', () => {
    // The .obj models' majority forward axis is +Z (confirmed by measurement in CombatUnitSlots.tsx's
    // header), so the shipped constant must be -Math.PI / 2 to map (0,0,1) to the viewer's -X direction.
    // An earlier plan doc wrongly assumed -Z and said +Math.PI / 2; that value is superseded.
    // This anchor pins the real measurement so a future reader doesn't "correct" it back.
    expect(COMBAT_UNIT_FACING).toBeCloseTo(-Math.PI / 2)
  })

  it('a viewer unit and an opponent unit carry rotations that differ by exactly π, both derived from sideSign/COMBAT_UNIT_FACING', () => {
    const s = state({
      units: { [V_FRONT_0.id]: V_FRONT_0, [O_FRONT_0.id]: O_FRONT_0 },
      skirmishes: [skirmish({ attackerUnit: O_FRONT_0.id, defenderUnit: V_FRONT_0.id, supportingUnits: [] })],
    })
    useCombatStore.setState(s)
    mount(tableFor(s))

    const rendered = groups()
    expect(rendered.length).toBe(2)
    const viewerGroup = rendered.find((g) => g.modelUrl === unitModelFor('marine', 'terran').url)!
    const opponentGroup = rendered.find((g) => g.modelUrl === unitModelFor('zealot', 'protoss').url)!

    expect(viewerGroup.rotationY).toBeCloseTo(sideSign('viewer') * COMBAT_UNIT_FACING)
    expect(opponentGroup.rotationY).toBeCloseTo(sideSign('opponent') * COMBAT_UNIT_FACING)
    expect(Math.abs(opponentGroup.rotationY - viewerGroup.rotationY)).toBeCloseTo(Math.PI)
  })

  it('every unit of a side — front line AND support — carries that side\'s rotation, asserted against the exported constant', () => {
    const s = canonicalBattle()
    useCombatStore.setState(s)
    mount(tableFor(s))

    const viewerRotation = sideSign('viewer') * COMBAT_UNIT_FACING
    const opponentRotation = sideSign('opponent') * COMBAT_UNIT_FACING
    // No players are seeded in this suite's beforeEach, so ownerColor degrades to raceColor — and in
    // this fixture every viewer unit is terran, every opponent unit is protoss, so colour cleanly
    // identifies side without coupling the test to `placedUnits`' internal render order.
    const viewerColor = raceColor('terran')
    const opponentColor = raceColor('protoss')

    for (const g of groups()) {
      if (g.color === viewerColor) expect(g.rotationY).toBeCloseTo(viewerRotation)
      else if (g.color === opponentColor) expect(g.rotationY).toBeCloseTo(opponentRotation)
      else throw new Error(`unexpected colour ${g.color}`)
    }
  })

  it('UnitModel itself receives no position — the wrapper alone carries it, or the rotation would orbit the unit', () => {
    const s = canonicalBattle()
    useCombatStore.setState(s)
    mount(tableFor(s))
    for (const m of capturedModels) {
      expect((m as unknown as { position?: unknown }).position).toBeUndefined()
    }
  })
})

describe('CombatUnitSlots — colour: the owner`s FACTION, degrading to raceColor(unit.race)', () => {
  it('resolves a seeded owner through gameStore.players -> its FACTION colour', () => {
    // > **CORRECTION** — see `CombatStagingArea.test.tsx`'s own note. `colorIndex` is turn-order
    // > position, so this asserted red-or-blue-by-seat: exactly the reported defect. The
    // > `colorIndex` below is left at a value that would give a DIFFERENT answer, so the row fails
    // > if the seat path ever comes back.
    const aldaris = { ...player(DEFENDER, 3), heroArt: '/assets/heroes/aldaris.png' }
    useGameStore.setState({ players: [aldaris] })
    const s = canonicalBattle()
    useCombatStore.setState(s)
    mount(tableFor(s))
    const viewerModel = capturedModels.find((m) => m.modelUrl === unitModelFor('marine', 'terran').url)
    expect(viewerModel?.color).toBe(factionColorFromHeroArt(aldaris.heroArt))
    expect(viewerModel?.color).not.toBe(playerColor(3))
  })

  it('degrades to raceColor(unit.race) for an owner with no gameStore.players entry (never throws)', () => {
    const s = canonicalBattle() // ATTACKER ('p-opponent') is never seeded in gameStore here
    useCombatStore.setState(s)
    expect(() => mount(tableFor(s))).not.toThrow()
    const opponentModel = capturedModels.find((m) => m.modelUrl === unitModelFor('zealot', 'protoss').url)
    expect(opponentModel?.color).toBe(raceColor('protoss'))
  })
})

describe('CombatUnitSlots — degenerate inputs (doc 03 §3.4), applied to the renderer', () => {
  it('rowCount 0: renders nothing and never throws', () => {
    const s = state({ skirmishes: [] })
    useCombatStore.setState(s)
    expect(() => mount(tableFor(s))).not.toThrow()
    expect(capturedModels.length).toBe(0)
  })

  it('a row with zero supporters renders the two front-line units and no support entries', () => {
    const s = state({
      units: { [V_FRONT_0.id]: V_FRONT_0, [O_FRONT_0.id]: O_FRONT_0 },
      skirmishes: [skirmish({ attackerUnit: O_FRONT_0.id, defenderUnit: V_FRONT_0.id, supportingUnits: [] })],
    })
    useCombatStore.setState(s)
    mount(tableFor(s))
    expect(capturedModels.length).toBe(2)
  })

  it('more rows than MAX_RENDERED_ROWS: only the rendered (capped) rows are placed', () => {
    const rowCount = MAX_RENDERED_ROWS + 2
    const units: Record<string, CombatUnit> = {}
    const skirmishes: CombatSkirmish[] = []
    for (let i = 0; i < rowCount; i++) {
      const a = unit(`a${i}`, ATTACKER, 'zealot', 'protoss')
      const d = unit(`d${i}`, DEFENDER, 'marine', 'terran')
      units[a.id] = a
      units[d.id] = d
      skirmishes.push(skirmish({ attackerUnit: a.id, defenderUnit: d.id, supportingUnits: [] }))
    }
    const s = state({ units, skirmishes })
    const table = tableFor(s)
    expect(table.rowCount).toBe(MAX_RENDERED_ROWS) // A.3's cap — sanity on the fixture itself
    useCombatStore.setState(s)
    mount(table)
    expect(capturedModels.length).toBe(MAX_RENDERED_ROWS * 2)
  })

  it('item 1: a row with a NULL attackerUnit renders only the defender\'s front-line unit — no throw, no blank scene', () => {
    const s = state({
      units: { [V_FRONT_0.id]: V_FRONT_0, [O_FRONT_1.id]: O_FRONT_1, [V_FRONT_1.id]: V_FRONT_1 },
      skirmishes: [
        skirmish({ attackerUnit: null, defenderUnit: V_FRONT_0.id, supportingUnits: [] }),
        skirmish({ attackerUnit: O_FRONT_1.id, defenderUnit: V_FRONT_1.id, supportingUnits: [] }),
      ],
    })
    useCombatStore.setState(s)
    expect(() => mount(tableFor(s))).not.toThrow()
    // Row 0's attacker slot is empty; row 0's defender AND all of row 1 still render.
    expect(capturedModels.length).toBe(3)
    expect(capturedModels.some((m) => m.modelUrl === unitModelFor('marine', 'terran').url)).toBe(true)
  })

  it('item 1: BOTH front-line slots null in one row still renders the other row fully', () => {
    const s = state({
      units: { [O_FRONT_1.id]: O_FRONT_1, [V_FRONT_1.id]: V_FRONT_1 },
      skirmishes: [
        skirmish({ attackerUnit: null, defenderUnit: null, supportingUnits: [] }),
        skirmish({ attackerUnit: O_FRONT_1.id, defenderUnit: V_FRONT_1.id, supportingUnits: [] }),
      ],
    })
    useCombatStore.setState(s)
    expect(() => mount(tableFor(s))).not.toThrow()
    expect(capturedModels.length).toBe(2)
  })
})

describe('CombatUnitSlots — the dragged unit disappears from the scene for the duration', () => {
  it('the unit whose id matches the in-flight drag payload is not rendered; everyone else still is', () => {
    const s = canonicalBattle()
    useCombatStore.setState(s)
    useCombatDragStore.setState({
      dragging: true,
      payload: {
        kind: 'combatUnit',
        unitId: V_SUPPORT.id,
        from: { kind: 'support', row: 1 },
        unitDefId: V_SUPPORT.unitDefId,
        color: '#ffffff',
      },
      hoveredSlotId: null,
    })
    mount(tableFor(s))
    expect(capturedModels.length).toBe(5)
    expect(capturedModels.some((m) => m.modelUrl === unitModelFor('siegetank', 'terran').url)).toBe(false)
  })

  it('reappears once the drag store goes back to not-dragging', () => {
    const s = canonicalBattle()
    useCombatStore.setState(s)
    useCombatDragStore.setState({
      dragging: false,
      payload: {
        kind: 'combatUnit',
        unitId: V_SUPPORT.id,
        from: { kind: 'support', row: 1 },
        unitDefId: V_SUPPORT.unitDefId,
        color: '#ffffff',
      },
      hoveredSlotId: null,
    })
    mount(tableFor(s))
    expect(capturedModels.length).toBe(6) // dragging:false — a stale payload alone must not hide it
  })
})

describe('CombatUnitSlots — item 3: phase-gated drag sources, via canDragUnit (F.1), doc 09 §3.3', () => {
  function phaseBattle(step: CombatBattleStep, awaiting: CombatBattleSide | null): CombatState {
    return canonicalBattle({ step, awaiting })
  }

  const cases: {
    label: string
    step: CombatBattleStep
    awaiting: CombatBattleSide | null
    expectedDraggable: string[]
  }[] = [
    {
      label: 'ESTABLISH_SKIRMISHES, awaiting the deliberately-stale DEFENDER (doc 09 §1.2) — both sides\' front lines drag, neither supporter does',
      step: 'ESTABLISH_SKIRMISHES',
      awaiting: 'DEFENDER',
      expectedDraggable: [O_FRONT_0.id, V_FRONT_0.id, O_FRONT_1.id, V_FRONT_1.id],
    },
    {
      label: 'ASSIGN_SUPPORT, awaiting ATTACKER (opponent screen side acts) — only the opponent\'s own supporter drags',
      step: 'ASSIGN_SUPPORT',
      awaiting: 'ATTACKER',
      expectedDraggable: [O_SUPPORT.id],
    },
    {
      label: 'ASSIGN_SUPPORT, awaiting DEFENDER (viewer screen side acts) — only the viewer\'s own supporter drags',
      step: 'ASSIGN_SUPPORT',
      awaiting: 'DEFENDER',
      expectedDraggable: [V_SUPPORT.id],
    },
    {
      label: 'PLACE_COMBAT_CARDS — no unit drag source at all',
      step: 'PLACE_COMBAT_CARDS',
      awaiting: 'ATTACKER',
      expectedDraggable: [],
    },
    {
      label: 'RESOLVE_SKIRMISHES — no unit drag source at all',
      step: 'RESOLVE_SKIRMISHES',
      awaiting: null,
      expectedDraggable: [],
    },
  ]

  it.each(cases)('$label', ({ step, awaiting, expectedDraggable }) => {
    const s = phaseBattle(step, awaiting)
    useCombatStore.setState(s)
    const startDrag = vi.fn()
    mount(tableFor(s), startDrag)

    expect(container.querySelectorAll('group').length).toBe(6) // every placed unit always gets a wrapper (item 2)
    dispatchPointerDownOnAll()

    const draggedIds = startDrag.mock.calls.map((c) => (c[0] as { unitId: string }).unitId).sort()
    expect(draggedIds).toEqual([...expectedDraggable].sort())
  })

  it('a front-line drag payload uses from: { kind: "staging" } (the CORRECTION documented in CombatUnitSlots.tsx: no frontline variant exists on the frozen type)', () => {
    const s = phaseBattle('ESTABLISH_SKIRMISHES', 'DEFENDER')
    useCombatStore.setState(s)
    const startDrag = vi.fn()
    mount(tableFor(s), startDrag)
    dispatchPointerDownOnAll()
    const frontLineCall = startDrag.mock.calls.find((c) => (c[0] as { unitId: string }).unitId === V_FRONT_0.id)!
    expect(frontLineCall[0]).toMatchObject({ kind: 'combatUnit', unitId: V_FRONT_0.id, from: { kind: 'staging' } })
  })

  it('a support drag payload uses from: { kind: "support", row } — unchanged from part one', () => {
    const s = phaseBattle('ASSIGN_SUPPORT', 'DEFENDER')
    useCombatStore.setState(s)
    const startDrag = vi.fn()
    mount(tableFor(s), startDrag)
    dispatchPointerDownOnAll()
    expect(startDrag).toHaveBeenCalledTimes(1)
    const [payload, x, y] = startDrag.mock.calls[0]
    expect(payload).toMatchObject({
      kind: 'combatUnit',
      unitId: V_SUPPORT.id,
      from: { kind: 'support', row: 1 },
      unitDefId: V_SUPPORT.unitDefId,
    })
    expect(x).toBe(41)
    expect(y).toBe(59)
  })

  it('a non-draggable unit gets a wrapper group with NO onPointerDown at all — clicking it never calls startDrag', () => {
    const s = phaseBattle('PLACE_COMBAT_CARDS', 'ATTACKER')
    useCombatStore.setState(s)
    const startDrag = vi.fn()
    mount(tableFor(s), startDrag)
    dispatchPointerDownOnAll()
    expect(startDrag).not.toHaveBeenCalled()
  })
})

describe('CombatUnitSlots — interaction gating: a spectator gets no drag source on any placed unit', () => {
  it('ESTABLISH_SKIRMISHES: normally BOTH front lines drag (see item 3\'s suite) — for a spectator, none do', () => {
    const s = canonicalBattle({ step: 'ESTABLISH_SKIRMISHES', awaiting: 'DEFENDER', viewer: 'p-spectator' })
    useCombatStore.setState(s)
    const startDrag = vi.fn()
    mount(tableFor(s), startDrag)
    expect(container.querySelectorAll('group').length).toBe(6) // rendering is unaffected — still 6 wrappers
    dispatchPointerDownOnAll()
    expect(startDrag).not.toHaveBeenCalled()
  })

  it('ASSIGN_SUPPORT: a spectator gets no drag source even on what would be the acting side\'s own supporter', () => {
    const s = canonicalBattle({ step: 'ASSIGN_SUPPORT', awaiting: 'ATTACKER', viewer: 'p-spectator' })
    useCombatStore.setState(s)
    const startDrag = vi.fn()
    mount(tableFor(s), startDrag)
    dispatchPointerDownOnAll()
    expect(startDrag).not.toHaveBeenCalled()
  })

  it('every unit still renders (same models, same colours) for a spectator — rendering is untouched, only interaction is gated', () => {
    // NOT a position-for-position match against the participant case: `sideOfUnit`'s own spectator
    // rule (doc 06 §2) puts the ATTACKER on the right regardless of who the real viewer is, and this
    // fixture's participant viewer is the DEFENDER — so the whole board legitimately mirrors
    // left/right between the two cases. That mirroring is `sideOfUnit`'s existing, already-tested
    // behaviour (`combatModel.test.ts`'s own spectator cases), not something this pass changes; what
    // this test pins is narrower: the same set of models/colours still renders, at SOME valid
    // slot-table position, never blank and never thrown.
    const participant = canonicalBattle()
    const spectator = canonicalBattle({ viewer: 'p-spectator' })
    useCombatStore.setState(participant)
    mount(tableFor(participant))
    const participantByUrl = new Map(groups().map((g) => [g.modelUrl, g.color]))
    act(() => root!.unmount())
    root = null
    capturedModels = []

    useCombatStore.setState(spectator)
    expect(() => mount(tableFor(spectator))).not.toThrow()
    const spectatorGroups = groups()

    expect(spectatorGroups.length).toBe(participantByUrl.size)
    for (const g of spectatorGroups) {
      expect(participantByUrl.get(g.modelUrl)).toBe(g.color) // same owner -> same colour, unaffected
      expect(g.position.every((n) => Number.isFinite(n))).toBe(true) // a real slot-table position
    }
  })

  it('a genuine participant viewer (control) still drags its own units in the same phase', () => {
    const s = canonicalBattle({ step: 'ASSIGN_SUPPORT', awaiting: 'DEFENDER' }) // viewer defaults to DEFENDER
    useCombatStore.setState(s)
    const startDrag = vi.fn()
    mount(tableFor(s), startDrag)
    dispatchPointerDownOnAll()
    expect(startDrag).toHaveBeenCalledTimes(1)
  })
})

describe('CombatUnitSlots — item 10: hovering a unit shows its name (doc 10 §2.11)', () => {
  function buildTracksWith(entries: { unitDefId: string; name: string; race: Race }[]): Record<Race, BuildingTrack[]> {
    const byRace: Record<Race, BuildingTrack[]> = { terran: [], protoss: [], zerg: [] }
    for (const e of entries) {
      byRace[e.race].push({
        track: 'FIRST',
        buildingName: `${e.race} building`,
        units: [{ unitDefId: e.unitDefId as UnitDefId, name: e.name, cost: { crystal: 0, gas: 0 }, level: 1 }],
      })
    }
    return byRace
  }

  it('every rendered UnitModel receives name === unitDisplayName(unitDefId, nameMap, catalogUnits) — never the raw id', () => {
    const buildTracks = buildTracksWith([
      { unitDefId: 'marine', name: 'Marine', race: 'terran' },
      { unitDefId: 'zealot', name: 'Zealot', race: 'protoss' },
    ])
    useGameStore.setState((s) => ({ catalog: { ...s.catalog, buildTracks } }))
    const s = state({
      units: { [V_FRONT_0.id]: V_FRONT_0, [O_FRONT_0.id]: O_FRONT_0 },
      skirmishes: [skirmish({ attackerUnit: O_FRONT_0.id, defenderUnit: V_FRONT_0.id, supportingUnits: [] })],
    })
    useCombatStore.setState(s)
    mount(tableFor(s))

    const nameMap = buildUnitNameMap(buildTracks)
    const expectedViewerName = unitDisplayName('marine', nameMap)
    const expectedOpponentName = unitDisplayName('zealot', nameMap)
    expect(expectedViewerName).toBe('Marine')
    expect(expectedOpponentName).toBe('Zealot')

    const viewerModel = capturedModels.find((m) => m.modelUrl === unitModelFor('marine', 'terran').url)
    const opponentModel = capturedModels.find((m) => m.modelUrl === unitModelFor('zealot', 'protoss').url)
    expect(viewerModel?.name).toBe(expectedViewerName)
    expect(opponentModel?.name).toBe(expectedOpponentName)
    // Never the raw id, never a race-generic fallback (unitDisplayName's own no-generic-fallback rule).
    expect(viewerModel?.name).not.toBe('marine')
    expect(viewerModel?.name).not.toMatch(/terran/i)
  })

  it('a non-draggable unit still receives its name — the tooltip is information, not an affordance', () => {
    // PLACE_COMBAT_CARDS: canDragUnit is false for every unit (item 3's own it.each already proves
    // this), yet the name must still be present.
    const s = canonicalBattle({ step: 'PLACE_COMBAT_CARDS', awaiting: 'ATTACKER' })
    useCombatStore.setState(s)
    mount(tableFor(s))
    expect(capturedModels.length).toBeGreaterThan(0)
    for (const m of capturedModels) {
      expect(m.name).toBeTruthy()
    }
  })

  it('an opponent unit receives its name too (never gated on canAct/canDragUnit)', () => {
    const s = state({
      units: { [O_FRONT_0.id]: O_FRONT_0, [V_FRONT_0.id]: V_FRONT_0 },
      skirmishes: [skirmish({ attackerUnit: O_FRONT_0.id, defenderUnit: V_FRONT_0.id, supportingUnits: [] })],
    })
    useCombatStore.setState(s)
    mount(tableFor(s))
    const opponentModel = capturedModels.find((m) => m.modelUrl === unitModelFor('zealot', 'protoss').url)
    expect(opponentModel?.name).toBeTruthy()
  })
})

describe('CombatUnitSlots — H4 reuse gate, made mechanical (doc 10 §2.11\'s explicit grep guard)', () => {
  it('the source contains no Html, no Text, and no second hover store — the hover affordance is UnitModel\'s own', () => {
    const src = readFileSync(resolve(__dirname, 'CombatUnitSlots.tsx'), 'utf8')
    expect(src).not.toMatch(/\bHtml\b/)
    expect(src).not.toMatch(/<Text\b/)
    expect(src).not.toMatch(/\buseState\s*\(/)
    expect(src).not.toMatch(/\bcreate\s*<[^>]*>\s*\(/) // no new zustand store defined in this file
    expect(src).not.toMatch(/@react-three\/drei/)
  })
})

// ── Iteration 9, milestone B.4 — the live gate is useCombatUnitDraggable, not canDragUnit (doc 02
// §4.1) — APPEND-ONLY section, own fixtures, nothing above this line touched. ────────────────────

describe('CombatUnitSlots — B.4, the live drag source is useCombatUnitDraggable (doc 01 §C.3)', () => {
  const B4_SEAT = 'p1'
  /** The wire `UnitId` `V_FRONT_0.id` ('v-front-0') resolves to once `index.battle` carries the
   *  mapping below — same fixture shape as `CombatSlotHighlights.test.tsx`'s own `B3_WIRE_UNIT`. */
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
      battle: { unitIdByCombatUnitId: new Map([[V_FRONT_0.id, B4_WIRE_UNIT]]) },
    }
  }

  /** Live mode, `V_FRONT_0` wired to `B4_WIRE_UNIT`, and `legal` set to whatever the caller wants
   *  `combatAcceptsUnitDrag` to see. */
  function seedB4Live(legal: Command[]): void {
    useConsoleStore.setState({ activeSeat: B4_SEAT, mapLive: true })
    useLiveStore.getState().setProjection({} as never, b4Index())
    useLiveStore.getState().setLegal(legal, 1, B4_SEAT)
  }

  afterEach(() => {
    useConsoleStore.setState({ activeSeat: null, mapLive: true })
    useLiveStore.getState().clear()
  })

  const B4_PAIR_SKIRMISH_LEGAL: Command = b4Cmd({
    '@type': 'PairSkirmish',
    player: B4_SEAT,
    order: 'o1',
    attackerUnit: { owner: 'p2', type: 'protoss_zealot', index: 0 },
    defenderUnit: B4_WIRE_UNIT,
  })

  it('a placed unit the server does NOT offer is not draggable, even though mock rules (canDragUnit) would allow it here', () => {
    // Sanity: item 3's own suite already proves this exact (step, awaiting) pair makes V_FRONT_0
    // draggable under mock rules.
    const s = canonicalBattle({ step: 'ESTABLISH_SKIRMISHES', awaiting: 'DEFENDER' })
    useCombatStore.setState(s)
    seedB4Live([]) // no PairSkirmish/UnpairSkirmish at all — combatAcceptsUnitDrag must refuse
    const startDrag = vi.fn()
    mount(tableFor(s), startDrag)
    dispatchPointerDownOnAll()
    expect(startDrag).not.toHaveBeenCalled()
  })

  it('a placed unit the server DOES offer (a matching PairSkirmish in legal) is draggable', () => {
    const s = canonicalBattle({ step: 'ESTABLISH_SKIRMISHES', awaiting: 'DEFENDER' })
    useCombatStore.setState(s)
    seedB4Live([B4_PAIR_SKIRMISH_LEGAL])
    const startDrag = vi.fn()
    mount(tableFor(s), startDrag)
    dispatchPointerDownOnAll()
    expect(startDrag).toHaveBeenCalledTimes(1)
    const [payload] = startDrag.mock.calls[0]
    expect(payload).toMatchObject({ kind: 'combatUnit', unitId: V_FRONT_0.id })
  })

  it('a spectator drags nothing in LIVE mode either — an honest empty `legal` (the real server behaviour for a non-participant) leaves every unit inert', () => {
    // The spectator invariant is enforced server-side in live mode (Rejection.NotABattleParticipant
    // leaves `legal` empty for every one of the spectator's own units) — this proves the component
    // adds no compensating client-side override: an empty `legal` alone is enough.
    const s = canonicalBattle({ step: 'ESTABLISH_SKIRMISHES', awaiting: 'DEFENDER', viewer: 'p-spectator' })
    useCombatStore.setState(s)
    seedB4Live([])
    const startDrag = vi.fn()
    mount(tableFor(s), startDrag)
    dispatchPointerDownOnAll()
    expect(startDrag).not.toHaveBeenCalled()
  })
})

// ── Iteration 8, live-defect pass — provisional units render from the pair draft (this file's own
// header section; `combatPairDraftStore.ts`'s own CORRECTION for the full defect writeup) —
// APPEND-ONLY, own fixtures, nothing above this line touched. ─────────────────────────────────────

describe('CombatUnitSlots — provisional units render from the pair draft', () => {
  it('renders a drafted half at its target row, translucent, through the SAME UnitModel/PlacedUnitGroup path (H4) — never a placeholder', () => {
    const s = state({
      units: { [V_FRONT_0.id]: V_FRONT_0 },
      skirmishes: [skirmish({ attackerUnit: null, defenderUnit: null, supportingUnits: [] })],
    })
    useCombatStore.setState(s)
    const table = tableFor(s)
    // V_FRONT_0's owner is DEFENDER === viewer in this fixture (`state()`'s own default) — the same
    // ATTACKER/DEFENDER draft vocabulary `CombatDragContext.tsx`'s `unitBattleSide` resolves.
    useCombatPairDraftStore.getState().place(0, V_FRONT_0.id, 'DEFENDER')
    mount(table)

    expect(capturedModels.length).toBe(1)
    const [m] = capturedModels
    expect(m.modelUrl).toBe(unitModelFor('marine', 'terran').url)
    expect(m.opacity).toBe(0.55) // PENDING_OPACITY — this repo's established provisional band
    const rendered = groups()[0]
    expect(rendered.position).toEqual(slotFor(table, 0, 'viewer', 'frontline'))
  })

  it('a CONFIRMED unit renders fully opaque — opacity 1, never the provisional band', () => {
    const s = canonicalBattle()
    useCombatStore.setState(s)
    mount(tableFor(s))
    expect(capturedModels.length).toBe(6)
    for (const m of capturedModels) expect(m.opacity).toBe(1)
  })

  it('a drafted half whose CONFIRMED counterpart is already non-null is never rendered a second time — ' +
    'the reseed-race guard (this file\'s header)', () => {
    const s = state({
      units: { [O_FRONT_0.id]: O_FRONT_0 },
      skirmishes: [skirmish({ attackerUnit: O_FRONT_0.id, defenderUnit: null, supportingUnits: [] })],
    })
    useCombatStore.setState(s)
    const table = tableFor(s)
    // A stale draft entry for the SAME unit/row/side the store already confirms — exactly the one
    // frame `CombatDragContext.tsx`'s reseed-clear effect has not yet run in.
    useCombatPairDraftStore.getState().place(0, O_FRONT_0.id, 'ATTACKER')
    mount(table)

    expect(capturedModels.length).toBe(1) // the CONFIRMED render only, never a second/translucent one
    expect(capturedModels[0].opacity).toBe(1)
  })

  it('a drafted unit currently mid-drag (dragging out) is not rendered at all — same "ghost is the ' +
    'source of truth" rule a placed unit already has', () => {
    const s = state({
      units: { [V_FRONT_0.id]: V_FRONT_0 },
      skirmishes: [skirmish({ attackerUnit: null, defenderUnit: null, supportingUnits: [] })],
    })
    useCombatStore.setState(s)
    useCombatPairDraftStore.getState().place(0, V_FRONT_0.id, 'DEFENDER')
    useCombatDragStore.setState({
      dragging: true,
      payload: {
        kind: 'combatUnit',
        unitId: V_FRONT_0.id,
        from: { kind: 'staging' },
        unitDefId: V_FRONT_0.unitDefId,
        color: '#ffffff',
      },
      hoveredSlotId: null,
    })
    mount(tableFor(s))
    expect(capturedModels.length).toBe(0)
  })

  it('a confirmed pairing and an independently-drafted unit in a DIFFERENT row coexist, both rendered, ' +
    'no collision', () => {
    const V_NEW = unit('v-new', DEFENDER, 'vulture', 'terran')
    const base = canonicalBattle()
    const s: CombatState = {
      ...base,
      units: { ...base.units, [V_NEW.id]: V_NEW },
      skirmishes: [...base.skirmishes, skirmish({ attackerUnit: null, defenderUnit: null, supportingUnits: [] })],
    }
    useCombatStore.setState(s)
    const table = tableFor(s)
    useCombatPairDraftStore.getState().place(2, V_NEW.id, 'DEFENDER')
    mount(table)

    expect(capturedModels.length).toBe(7) // 6 confirmed (canonicalBattle) + 1 provisional
    const provisional = capturedModels.find((m) => m.modelUrl === unitModelFor('vulture', 'terran').url)
    expect(provisional?.opacity).toBe(0.55)
    const rendered = groups().find((g) => g.modelUrl === unitModelFor('vulture', 'terran').url)!
    expect(rendered.position).toEqual(slotFor(table, 2, 'viewer', 'frontline'))
  })

  it('an empty draft renders nothing extra — confirmed units alone, unchanged from before this pass', () => {
    const s = canonicalBattle()
    useCombatStore.setState(s)
    mount(tableFor(s))
    expect(capturedModels.length).toBe(6)
  })

  describe('a drafted unit is still a live drag source, via the SAME useCombatUnitDraggable gate a placed unit uses', () => {
    // Live mode only: mock mode's own gate (`canDragUnit`) never learns about the LOCAL draft at all
    // — it is `state/combatModel.ts`'s pure port of the server rulebook, and the draft is a
    // `hud/combat/`-only concept (`combatPairDraftStore.ts`'s own header: "nothing in `live/**`
    // reads or writes this store", and nothing in `state/**` does either). In practice the draft is
    // ONLY ever populated by `CombatDragContext.tsx`'s live release branch, so this scenario is
    // exclusively a live-mode one — the B.4 describe block above is this test's own precedent for
    // the wiring.
    const PD_SEAT = 'p1'
    const PD_WIRE_UNIT: UnitId = { owner: PD_SEAT, type: 'terran_marine', index: 0 }
    const pdCmd = (o: Record<string, unknown>): Command => o as unknown as Command
    const PD_PAIR_SKIRMISH_LEGAL: Command = pdCmd({
      '@type': 'PairSkirmish',
      player: PD_SEAT,
      order: 'o1',
      attackerUnit: { owner: 'p2', type: 'protoss_zealot', index: 0 },
      defenderUnit: PD_WIRE_UNIT,
    })

    function pdIndex(): ProjectionIndex {
      return {
        unitsByGroup: new Map(),
        uiRouteByRouteId: new Map(),
        routeIdByUiRoute: new Map(),
        planetIdMap: PLANET_ID_MAPPING,
        layout: {} as ProjectionIndex['layout'],
        resourceCardIdByUiId: new Map(),
        baseIdByUiBase: new Map(),
        transportIdByUiMarker: new Map(),
        battle: { unitIdByCombatUnitId: new Map([[V_FRONT_0.id, PD_WIRE_UNIT]]) },
      }
    }

    afterEach(() => {
      useConsoleStore.setState({ activeSeat: null, mapLive: true })
      useLiveStore.getState().clear()
    })

    it('dragging it back out is the withdrawal gesture — the server still offers a PairSkirmish for it', () => {
      const s = state({
        step: 'ESTABLISH_SKIRMISHES',
        awaiting: 'DEFENDER',
        units: { [V_FRONT_0.id]: V_FRONT_0 },
        skirmishes: [skirmish({ attackerUnit: null, defenderUnit: null, supportingUnits: [] })],
      })
      useCombatStore.setState(s)
      useCombatPairDraftStore.getState().place(0, V_FRONT_0.id, 'DEFENDER')
      useConsoleStore.setState({ activeSeat: PD_SEAT, mapLive: true })
      useLiveStore.getState().setProjection({} as never, pdIndex())
      useLiveStore.getState().setLegal([PD_PAIR_SKIRMISH_LEGAL], 1, PD_SEAT)

      const startDrag = vi.fn()
      mount(tableFor(s), startDrag)
      dispatchPointerDownOnAll()
      expect(startDrag).toHaveBeenCalledTimes(1)
      expect(startDrag.mock.calls[0]![0]).toMatchObject({ kind: 'combatUnit', unitId: V_FRONT_0.id })
    })
  })
})

// -------------------------------------------------------------------------------------------------
// Destroyed units lie on their side (this task — maintainer requirement)
// -------------------------------------------------------------------------------------------------

/**
 * *"When a skirmish is resolved (and a unit should be destroyed), we want to flip the destroyed unit
 * on the side (flip it downwards towards the camera by 90 degrees so it lays on its side)."*
 *
 * The fixture deliberately uses a **destroyed clone of a live unit type** so every acceptance below
 * can be asserted against the live unit's own resolved model/colour rather than a literal — a wreck
 * that rendered a different model, or a placeholder, would fail here rather than look plausible.
 */
const V_WRECK = { ...unit('v-wreck', DEFENDER, 'marine', 'terran'), destroyed: true }
const O_WRECK = { ...unit('o-wreck', ATTACKER, 'zealot', 'protoss'), destroyed: true }

/** One row, both front lines alive; one row, both front lines destroyed. */
function wreckBattle(overrides: Partial<CombatState> = {}): CombatState {
  return state({
    units: {
      [V_FRONT_0.id]: V_FRONT_0,
      [O_FRONT_0.id]: O_FRONT_0,
      [V_WRECK.id]: V_WRECK,
      [O_WRECK.id]: O_WRECK,
    },
    staging: { viewer: [], opponent: [] },
    skirmishes: [
      skirmish({ attackerUnit: O_FRONT_0.id, defenderUnit: V_FRONT_0.id, supportingUnits: [] }),
      skirmish({ attackerUnit: O_WRECK.id, defenderUnit: V_WRECK.id, supportingUnits: [] }),
    ],
    ...overrides,
  })
}

describe('CombatUnitSlots — COMBAT_UNIT_DESTROYED_TILT is DERIVED from the camera, not guessed', () => {
  // The full argument lives in the constant's own doc comment. These anchors pin each step of it so
  // a future reader cannot "correct" the sign back the way doc 10 §2.2's worked example had
  // COMBAT_UNIT_FACING backwards — the exact mistake this repo has already made once on this axis.

  it('the camera really is on the +Z side of the battlefield, at every pan position', () => {
    // This is the whole basis of the sign. Asserted against the REAL layout functions, so a future
    // camera move breaks this test rather than silently laying every wreck the wrong way.
    for (const panX of [-4, 0, 2.5]) {
      const eye = combatCameraPosition(panX, combatCameraDistance(3))
      const target = combatCameraTarget(panX)
      const toCamera = new THREE.Vector3(...eye).sub(new THREE.Vector3(...target))
      expect(toCamera.z).toBeGreaterThan(0) // the camera looks down -Z, so "toward it" is +Z
      expect(toCamera.x).toBeCloseTo(0) // panX cancels: a pure lateral dolly, never an orbit
    }
  })

  it('the tilt is exactly 90 degrees, and it maps the model’s up axis onto +Z — toward the camera', () => {
    expect(Math.abs(COMBAT_UNIT_DESTROYED_TILT)).toBeCloseTo(Math.PI / 2) // "by 90 degrees"

    const up = new THREE.Vector3(0, 1, 0) // an upright model's own up axis
    const fallen = up
      .clone()
      .applyEuler(new THREE.Euler(COMBAT_UNIT_DESTROYED_TILT, sideSign('viewer') * COMBAT_UNIT_FACING, 0))
    expect(fallen.x).toBeCloseTo(0)
    expect(fallen.y).toBeCloseTo(0) // flat on the ground plane — lying down, not leaning
    expect(fallen.z).toBeCloseTo(1) // …with its top toward the camera

    // NEGATIVE CONTROL: the opposite sign lays every wreck AWAY from the camera, face-down behind
    // its own slot. Both are "a unit on its side"; only one is the one that was asked for.
    const wrong = up.clone().applyEuler(new THREE.Euler(-COMBAT_UNIT_DESTROYED_TILT, 0, 0))
    expect(wrong.z).toBeCloseTo(-1)
  })

  it('the fall is INDEPENDENT of facing — which is why the models’ forward-axis disagreement cannot affect it', () => {
    // `wraith`/`sciencevessel` are authored -Z-forward where the majority is +Z, so they render
    // backwards (a documented follow-up, NOT fixed here). The Y rotation's fixed axis IS the up
    // axis, so RY cannot move it — every unit tips its top toward the camera through the same 90°
    // whichever way it faces. Swept over both real side rotations plus deliberately off-axis ones.
    const facings = [
      sideSign('viewer') * COMBAT_UNIT_FACING,
      sideSign('opponent') * COMBAT_UNIT_FACING,
      0,
      Math.PI,
      1.234,
    ]
    for (const rotationY of facings) {
      const fallen = new THREE.Vector3(0, 1, 0).applyEuler(
        new THREE.Euler(COMBAT_UNIT_DESTROYED_TILT, rotationY, 0),
      )
      expect(fallen.z).toBeCloseTo(1)
      expect(fallen.y).toBeCloseTo(0)
    }
  })
})

describe('CombatUnitSlots — a destroyed unit renders, lying down, and is inert', () => {
  it('renders at its OWN slot-table position, lying on its side, while a live unit stays upright', () => {
    const s = wreckBattle()
    const table = tableFor(s)
    useCombatStore.setState(s)
    mount(table)

    const rendered = groups()
    expect(rendered.length).toBe(4) // a wreck renders — it does not disappear

    // Positions come from the REAL `combatSlots` table, exactly like every live unit's.
    const wreckGroups = rendered.filter((g) => g.rotationX !== 0)
    expect(wreckGroups.map((g) => g.position).sort()).toEqual(
      [slotFor(table, 1, 'opponent', 'frontline'), slotFor(table, 1, 'viewer', 'frontline')].sort(),
    )

    for (const g of rendered) {
      const row = g.position[2] === slotFor(table, 1, 'viewer', 'frontline')[2] ? 1 : 0
      // Asserted against the exported constant, never a literal — and the facing rotation is
      // untouched by the tilt, on both sides.
      expect(g.rotationX).toBeCloseTo(row === 1 ? COMBAT_UNIT_DESTROYED_TILT : 0)
      expect(Math.abs(g.rotationY)).toBeCloseTo(Math.abs(COMBAT_UNIT_FACING))
      expect(g.rotation[2]).toBeCloseTo(0)
    }
  })

  it('renders the unit’s OWN model — the unitDefId carried on the record, not a placeholder (H4)', () => {
    const s = wreckBattle()
    useCombatStore.setState(s)
    mount(tableFor(s))

    // V_WRECK is a destroyed `marine`/`terran`, same as the live V_FRONT_0 — so if the wreck were a
    // placeholder, or resolved through anything but `unitModelFor(unit.unitDefId, unit.race)`, the
    // two urls would differ. The projection derives that `unitDefId` from the wire `UnitId`'s own
    // `type` (`projectBattle.test.ts` pins that half); this pins that the renderer honours it.
    const marineUrl = unitModelFor('marine', 'terran').url
    const zealotUrl = unitModelFor('zealot', 'protoss').url
    expect(marineUrl).not.toBe(zealotUrl)
    expect(groups().filter((g) => g.modelUrl === marineUrl)).toHaveLength(2) // live + wreck
    expect(groups().filter((g) => g.modelUrl === zealotUrl)).toHaveLength(2)

    // Full opacity and the ordinary owner colour — a wreck is a real unit on the board, not a
    // provisional ghost (which is `PENDING_OPACITY`, asserted elsewhere in this file).
    for (const m of capturedModels) expect(m.opacity).toBe(1)
    const wreckModel = capturedModels.find((m) => m.modelUrl === marineUrl)!
    expect(wreckModel.color).toBe(raceColor('terran'))
    expect(wreckModel.scale).toBe(unitModelFor('marine', 'terran').scale * COMBAT_UNIT_SCALE)
  })

  it('is NOT draggable, in the very step where its live twin IS — no onPointerDown at all', () => {
    // ⚠ Not a vacuous assertion: `ESTABLISH_SKIRMISHES` makes placed front-line units on BOTH sides
    // draggable (doc 09 §3.3), so the live row-0 pair below really does drag. Only the wrecks are
    // refused, and they are refused by `unit.destroyed`, ahead of `useCombatUnitDraggable`.
    const s = wreckBattle({ step: 'ESTABLISH_SKIRMISHES', awaiting: 'DEFENDER' })
    useCombatStore.setState(s)
    const startDrag = vi.fn()
    mount(tableFor(s), startDrag)
    dispatchPointerDownOnAll()

    const draggedIds = startDrag.mock.calls.map((c) => (c[0] as { unitId: string }).unitId).sort()
    expect(draggedIds).toEqual([O_FRONT_0.id, V_FRONT_0.id].sort())
    expect(draggedIds).not.toContain(V_WRECK.id)
    expect(draggedIds).not.toContain(O_WRECK.id)
  })

  it('a live unit is completely unaffected — upright, draggable, byte-identical to before', () => {
    const live = canonicalBattle({ step: 'ESTABLISH_SKIRMISHES', awaiting: 'DEFENDER' })
    useCombatStore.setState(live)
    const startDrag = vi.fn()
    mount(tableFor(live), startDrag)

    for (const g of groups()) expect(g.rotationX).toBe(0) // nothing tips without `destroyed`
    dispatchPointerDownOnAll()
    expect(startDrag.mock.calls.map((c) => (c[0] as { unitId: string }).unitId).sort()).toEqual(
      [O_FRONT_0.id, V_FRONT_0.id, O_FRONT_1.id, V_FRONT_1.id].sort(),
    )
  })
})
