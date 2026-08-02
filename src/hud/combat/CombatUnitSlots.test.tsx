// @vitest-environment jsdom
/**
 * CombatUnitSlots.test.tsx — milestone B.5 (doc 07 §3), the H4 reuse gate applied to the battlefield
 * itself.
 *
 * No `@react-three/fiber` mock is needed here (unlike `CombatStagingArea.test.tsx`, which mounts a
 * REAL `<Canvas>` through `StagingTile`): `CombatUnitSlots` renders plain R3F intrinsics (`<group>`)
 * directly with no R3F hook of its own, so plain `react-dom` renders them as ordinary (unrecognized)
 * DOM elements — exactly the precedent `CombatBackdrop.test.tsx` (B.4) already established for
 * `<mesh>`/`<planeGeometry>`. `scene/map/tokens/UnitModel` is mocked at the module boundary to a
 * `<div>` that echoes its own props (`CombatStagingArea.test.tsx`'s technique, copied verbatim) —
 * proving the production code constructs a REAL `<UnitModel modelUrl=... color=... scale=...
 * position=.../>`, resolved per-unit through `unitModelFor`, not a placeholder standing in for it.
 *
 * ⚠ Per the milestone brief: no partial `vi.mock` of `combatSceneLayout` — every table here is the
 * REAL `combatSlots()` (imported unmocked), so a rendered unit's position is asserted against the
 * actual slot table, never a hand-typed literal.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

interface CapturedModel {
  modelUrl: string
  color: string
  scale?: number
  position?: [number, number, number]
}
let capturedModels: CapturedModel[] = []
vi.mock('../../scene/map/tokens/UnitModel', () => ({
  UnitModel: (props: CapturedModel) => {
    capturedModels.push({
      modelUrl: props.modelUrl,
      color: props.color,
      scale: props.scale,
      position: props.position,
    })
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

import { unitModelFor } from '../../scene/map/tokens/unitModelFor'
import { playerColor, raceColor } from '../../state/palette'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import { supportersBySide } from '../../state/combatModel'
import { useGameStore } from '../../state/gameStore'
import type { PlayerSummary } from '../../engine/types'
import { CombatDragContext } from './combatDragApi'
import { useCombatDragStore } from './combatDragStore'
import { combatSlots, MAX_RENDERED_ROWS, COMBAT_UNIT_SCALE } from './combatSceneLayout'
import { CombatUnitSlots } from './CombatUnitSlots'
import type { CombatSide, CombatSkirmish, CombatSlotTable, CombatState, CombatUnit } from './combatTypes'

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
  return combatSlots({ rowCount, supportCounts })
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

let container: HTMLDivElement
let root: Root | null = null

function mount(table: CombatSlotTable, startDrag: (...args: unknown[]) => void = () => {}): void {
  act(() => {
    root = createRoot(container)
    root.render(
      <CombatDragContext.Provider value={{ startDrag: startDrag as never }}>
        <CombatUnitSlots table={table} />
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

/**
 * The canonical fixture: 2 rows, different races per side (terran viewer / protoss opponent —
 * `unitModelFor`'s race-keyed resolution, doc 06 §3.1), one viewer supporter AND one opponent
 * supporter pre-placed in row 1 (so both the "only the viewer is a drag source" and the colour
 * degrade path are exercised from one battle).
 */
const V_FRONT_0 = unit('v-front-0', DEFENDER, 'marine', 'terran')
const O_FRONT_0 = unit('o-front-0', ATTACKER, 'zealot', 'protoss')
const V_FRONT_1 = unit('v-front-1', DEFENDER, 'firebat', 'terran')
const O_FRONT_1 = unit('o-front-1', ATTACKER, 'dragoon', 'protoss')
const V_SUPPORT = unit('v-support', DEFENDER, 'siegetank', 'terran')
const O_SUPPORT = unit('o-support', ATTACKER, 'dragoon', 'protoss')

function canonicalBattle(): CombatState {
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
  })
}

describe('CombatUnitSlots — every position comes from the slot table (doc 07 §3\'s core acceptance)', () => {
  it('places every front-line and support unit at its OWN combatSlots() entry, not a literal', () => {
    const s = canonicalBattle()
    const table = tableFor(s)
    useCombatStore.setState(s)
    mount(table)

    expect(capturedModels.length).toBe(6)

    const expectedByUrl = new Map<string, [number, number, number]>()
    expectedByUrl.set(unitModelFor('zealot', 'protoss').url, slotFor(table, 0, 'opponent', 'frontline'))
    expectedByUrl.set(unitModelFor('marine', 'terran').url, slotFor(table, 0, 'viewer', 'frontline'))
    expectedByUrl.set(unitModelFor('dragoon', 'protoss').url, slotFor(table, 1, 'opponent', 'frontline'))
    expectedByUrl.set(unitModelFor('firebat', 'terran').url, slotFor(table, 1, 'viewer', 'frontline'))
    expectedByUrl.set(unitModelFor('siegetank', 'terran').url, slotFor(table, 1, 'viewer', 'support', 0))
    // NOTE: O_SUPPORT shares 'dragoon'/'protoss' with O_FRONT_1 on purpose (see the dedicated
    // "two races" test below for the case where every url must be distinct); here it is fine for
    // the two dragoon renders to share an expected-url entry as long as EVERY captured position is
    // a real table entry for a dragoon-in-this-battle slot.
    const dragoonSlots = new Set([
      slotFor(table, 1, 'opponent', 'frontline').join(','),
      slotFor(table, 1, 'opponent', 'support', 0).join(','),
    ])

    for (const m of capturedModels) {
      expect(m.position).toBeDefined()
      if (m.modelUrl === unitModelFor('dragoon', 'protoss').url) {
        expect(dragoonSlots.has((m.position as number[]).join(','))).toBe(true)
        continue
      }
      const expected = expectedByUrl.get(m.modelUrl)
      expect(expected, `unexpected modelUrl ${m.modelUrl}`).toBeDefined()
      expect(m.position).toEqual(expected)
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
      // Every captured scale is some unit's (perTypeScale * COMBAT_UNIT_SCALE) — checked against
      // the two per-type scales actually present in this fixture rather than a hand-typed number.
      const marine = unitModelFor('marine', 'terran').scale * COMBAT_UNIT_SCALE
      const firebat = unitModelFor('firebat', 'terran').scale * COMBAT_UNIT_SCALE
      const zealot = unitModelFor('zealot', 'protoss').scale * COMBAT_UNIT_SCALE
      const dragoon = unitModelFor('dragoon', 'protoss').scale * COMBAT_UNIT_SCALE
      const siegetank = unitModelFor('siegetank', 'terran').scale * COMBAT_UNIT_SCALE
      expect([marine, firebat, zealot, dragoon, siegetank]).toContain(m.scale)
    }
  })
})

describe('CombatUnitSlots — colour: playerColor(colorIndex), degrading to raceColor(unit.race)', () => {
  it('resolves a seeded owner through gameStore.players -> playerColor(colorIndex)', () => {
    useGameStore.setState({ players: [player(DEFENDER, 3)] })
    const s = canonicalBattle()
    useCombatStore.setState(s)
    mount(tableFor(s))
    const viewerModel = capturedModels.find((m) => m.modelUrl === unitModelFor('marine', 'terran').url)
    expect(viewerModel?.color).toBe(playerColor(3))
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
    // Two front-liners per rendered row, never per REQUESTED row.
    expect(capturedModels.length).toBe(MAX_RENDERED_ROWS * 2)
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

describe('CombatUnitSlots — only a VIEWER support unit is a drag source (README D3, CBT-BG-040)', () => {
  it('pointerdown on the viewer supporter starts a combatUnit/support drag; nothing else does', () => {
    const s = canonicalBattle()
    useCombatStore.setState(s)
    const startDrag = vi.fn()
    mount(tableFor(s), startDrag)

    const groups = container.querySelectorAll('group')
    // 6 placed units => 6 wrapping <group>s, exactly one of which (the viewer supporter) has a
    // pointerdown handler attached.
    expect(groups.length).toBe(6)
    for (const g of groups) {
      g.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 41, clientY: 59 }))
    }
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

  it('front-line units attach no drag-start handler at all (CBT-BG-040: paired before step 5)', () => {
    const s = state({
      units: { [V_FRONT_0.id]: V_FRONT_0, [O_FRONT_0.id]: O_FRONT_0 },
      skirmishes: [skirmish({ attackerUnit: O_FRONT_0.id, defenderUnit: V_FRONT_0.id, supportingUnits: [] })],
    })
    useCombatStore.setState(s)
    const startDrag = vi.fn()
    mount(tableFor(s), startDrag)
    for (const g of container.querySelectorAll('group')) {
      g.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 1, clientY: 1 }))
    }
    expect(startDrag).not.toHaveBeenCalled()
  })
})
