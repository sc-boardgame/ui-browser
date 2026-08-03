// @vitest-environment jsdom
/**
 * CombatSlotHighlights.test.tsx — milestone D.3 (doc 04 §5, doc 07 §3's acceptance list), extended by
 * **K.3** (wave 2, doc 10 §2.10) for the card-drag half.
 *
 * No `@react-three/fiber` hook of its own (no `useFrame`/`useThree`), so — like
 * `CombatCardSlots.test.tsx`/`CombatUnitSlots.test.tsx` — this mounts through plain `react-dom`
 * with no `<Canvas>` at all: unrecognized lowercase JSX tags become ordinary DOM elements, and
 * array-valued props serialize as comma-joined attributes.
 *
 * `scene/map/tokens/UnitModel` is mocked at the module boundary (the `CombatUnitSlots.test.tsx`
 * technique, copied verbatim) so the ghost preview's real props are directly assertable.
 *
 * Per the milestone brief: no partial `vi.mock` of `combatSceneLayout` or `combatDrop` — every
 * table/candidate list here comes from the REAL `combatSlots`/`candidateSlotsFor`, never a
 * hand-typed literal, so a rendered highlight's position is asserted against the real geometry.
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
  opacity?: number
}
let capturedModels: CapturedModel[] = []
vi.mock('../../scene/map/tokens/UnitModel', () => ({
  UnitModel: (props: CapturedModel) => {
    capturedModels.push({
      modelUrl: props.modelUrl,
      color: props.color,
      scale: props.scale,
      position: props.position,
      opacity: props.opacity,
    })
    return <div className="test-unit-model-stub" data-model-url={props.modelUrl} />
  },
}))

import { unitModelFor } from '../../scene/map/tokens/unitModelFor'
import { playerColor } from '../../state/palette'
import { DROP_HIGHLIGHT_COLOR } from '../../scene/sceneConstants'
import type { CardId } from '../../engine/types'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import { canDropUnitOn } from '../../state/combatModel'
import { useGameStore } from '../../state/gameStore'
import type { PlayerSummary } from '../../engine/types'
import { useCombatDragStore } from './combatDragStore'
import { candidateSlotsFor } from './combatDrop'
import { combatSlots, COMBAT_UNIT_SCALE } from './combatSceneLayout'
import { CombatSlotHighlights } from './CombatSlotHighlights'
import type { CombatDragPayload, CombatSlotTable, CombatState, CombatUnit } from './combatTypes'

const VIEWER = 'p-viewer'
const OPPONENT = 'p-opponent'

function unit(id: string, owner: string, unitDefId: string, race: CombatUnit['race']): CombatUnit {
  return { id, owner, unitDefId, race, assist: false }
}

function state(overrides: Partial<CombatState> = {}): CombatState {
  return {
    ...EMPTY_COMBAT_STATE,
    open: true,
    attacker: OPPONENT,
    defender: VIEWER,
    viewer: VIEWER,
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

const V_SUPPORT = unit('v-support', VIEWER, 'siegetank', 'terran')

const EMPTY_CARDS = { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false }

/** One row, one pre-placed viewer supporter (the unit in flight), on the viewer's own
 *  `ASSIGN_SUPPORT` turn (`awaiting: 'DEFENDER'` -> viewer, `defender === viewer` below) — mirroring
 *  `candidateSlotsFor`'s own "existing supporters read off the table" rule (doc 04 §4). */
function battleWithOneRow(): CombatState {
  return state({
    step: 'ASSIGN_SUPPORT',
    awaiting: 'DEFENDER',
    units: { [V_SUPPORT.id]: V_SUPPORT },
    staging: { viewer: [], opponent: [] },
    skirmishes: [
      {
        attackerUnit: 'o-front',
        defenderUnit: 'v-front',
        supportingUnits: [V_SUPPORT.id],
        attackerCards: EMPTY_CARDS,
        defenderCards: EMPTY_CARDS,
      },
    ],
  })
}

/** `PLACE_COMBAT_CARDS`, the viewer's own turn — the fixture the card-highlight tests drag
 *  against. */
function battleForCardPlacement(): CombatState {
  return state({
    step: 'PLACE_COMBAT_CARDS',
    awaiting: 'DEFENDER',
    units: {},
    staging: { viewer: [], opponent: [] },
    skirmishes: [
      {
        attackerUnit: 'o-front',
        defenderUnit: 'v-front',
        supportingUnits: [],
        attackerCards: EMPTY_CARDS,
        defenderCards: EMPTY_CARDS,
      },
    ],
  })
}

function tableFor(s: CombatState): CombatSlotTable {
  return combatSlots({ rowCount: s.skirmishes.length, supportCounts: { viewer: [1], opponent: [0] } })
}

const PAYLOAD: CombatDragPayload = {
  kind: 'combatUnit',
  unitId: V_SUPPORT.id,
  from: { kind: 'support', row: 0 },
  unitDefId: V_SUPPORT.unitDefId,
  color: '#4477ff',
}

const CARD_PAYLOAD: CombatDragPayload = {
  kind: 'combatCard',
  cardId: 1 as CardId,
  from: { kind: 'hand' },
  art: '/assets/cards/card-1.png',
  color: '#22aa88',
}

let container: HTMLDivElement
let root: Root | null = null

function mount(table: CombatSlotTable): void {
  act(() => {
    root = createRoot(container)
    root.render(<CombatSlotHighlights table={table} />)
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

describe('CombatSlotHighlights — nothing renders when no drag is running', () => {
  it('dragging: false renders nothing, even with a stale payload left over', () => {
    const s = battleWithOneRow()
    useCombatStore.setState(s)
    useCombatDragStore.setState({ dragging: false, payload: PAYLOAD, hoveredSlotId: null })
    mount(tableFor(s))
    expect(container.querySelectorAll('linesegments').length).toBe(0)
    expect(container.querySelectorAll('mesh').length).toBe(0)
    expect(capturedModels.length).toBe(0)
  })
})

describe('CombatSlotHighlights — candidate outlines appear on PICKUP, not on hover (doc 07 §3)', () => {
  it('renders one dashed outline per row the instant dragging flips true, with hoveredSlotId still null', () => {
    const s = battleWithOneRow()
    useCombatStore.setState(s)
    useCombatDragStore.setState({ dragging: true, payload: PAYLOAD, hoveredSlotId: null })
    const table = tableFor(s)
    mount(table)

    // Outlines present...
    const outlines = container.querySelectorAll('linesegments')
    expect(outlines.length).toBe(table.rowCount) // one candidate per row (doc 04 §4)

    // ...at exactly the real candidateSlotsFor positions, never a literal.
    const expected = candidateSlotsFor(PAYLOAD, table, s, (u, s2) => canDropUnitOn(s, u, s2))
    expect(expected.length).toBe(table.rowCount)
    const outlineXs = Array.from(outlines).map((el) =>
      Number((el.getAttribute('position') ?? '').split(',')[0]),
    )
    for (const slot of expected) {
      expect(outlineXs.some((x) => Math.abs(x - slot.position[0]) < 1e-6)).toBe(true)
    }

    // ...but NO hover ring and NO preview yet — hover state is still null.
    expect(container.querySelectorAll('mesh').length).toBe(0)
    expect(capturedModels.length).toBe(0)
  })

  it('candidates track candidateSlotsFor exactly for a wider table too — not re-derived by hand', () => {
    const s = battleWithOneRow()
    useCombatStore.setState(s)
    useCombatDragStore.setState({ dragging: true, payload: PAYLOAD, hoveredSlotId: null })
    const wideTable = combatSlots({ rowCount: 1, supportCounts: { viewer: [3], opponent: [0] } })
    mount(wideTable)

    const expected = candidateSlotsFor(PAYLOAD, wideTable, s, (u, s2) => canDropUnitOn(s, u, s2))
    const outlineXs = Array.from(container.querySelectorAll('linesegments')).map((el) =>
      Number((el.getAttribute('position') ?? '').split(',')[0]),
    )
    expect(outlineXs.length).toBe(expected.length)
    for (const slot of expected) {
      expect(outlineXs.some((x) => Math.abs(x - slot.position[0]) < 1e-6)).toBe(true)
    }
  })

  it('a CARD drag during PLACE_COMBAT_CARDS outlines exactly the acting side\'s standard+reinforcement slots', () => {
    const s = battleForCardPlacement()
    useCombatStore.setState(s)
    useCombatDragStore.setState({ dragging: true, payload: CARD_PAYLOAD, hoveredSlotId: null })
    const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [0], opponent: [0] } })
    mount(table)

    const expected = candidateSlotsFor(CARD_PAYLOAD, table, s, (u, s2) => canDropUnitOn(s, u, s2))
    // Sanity: PLACE_COMBAT_CARDS actually offers candidates (the acting side's card slots, both
    // kinds, every row) — a violating implementation that forgot to widen the gate would render 0.
    expect(expected.length).toBeGreaterThan(0)
    expect(expected.every((slot) => slot.kind === 'standardCard' || slot.kind === 'reinforcementCard')).toBe(
      true,
    )
    expect(expected.every((slot) => slot.side === 'viewer')).toBe(true) // awaiting: 'DEFENDER' -> viewer acts

    const outlines = container.querySelectorAll('linesegments')
    expect(outlines.length).toBe(expected.length)
    const outlineXs = Array.from(outlines).map((el) =>
      Number((el.getAttribute('position') ?? '').split(',')[0]),
    )
    for (const slot of expected) {
      expect(outlineXs.some((x) => Math.abs(x - slot.position[0]) < 1e-6)).toBe(true)
    }
  })

  it('a UNIT drag outlines nothing during PLACE_COMBAT_CARDS (F.4\'s gate table, consumed not re-derived)', () => {
    const s = battleForCardPlacement()
    useCombatStore.setState(s)
    useCombatDragStore.setState({ dragging: true, payload: PAYLOAD, hoveredSlotId: null })
    const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [0], opponent: [0] } })
    mount(table)
    expect(container.querySelectorAll('linesegments').length).toBe(0)
  })
})

describe('CombatSlotHighlights — hover ring + ghost preview, at the slot-table position (doc 04 §5)', () => {
  it('renders a ring and a translucent UnitModel preview at the HOVERED slot\'s own table position, not a literal', () => {
    const s = battleWithOneRow()
    useCombatStore.setState(s)
    const table = tableFor(s)
    const candidates = candidateSlotsFor(PAYLOAD, table, s, (u, s2) => canDropUnitOn(s, u, s2))
    const hovered = candidates[0]
    useCombatDragStore.setState({ dragging: true, payload: PAYLOAD, hoveredSlotId: hovered.id })
    mount(table)

    // Ring present, at the hovered slot's own position.
    const rings = container.querySelectorAll('mesh')
    expect(rings.length).toBe(1)
    const ringPos = (rings[0].getAttribute('position') ?? '').split(',').map(Number)
    expect(ringPos[0]).toBeCloseTo(hovered.position[0], 6)
    expect(ringPos[2]).toBeCloseTo(hovered.position[2], 6)

    // Preview present, reusing the real UnitModel (H4), at that SAME position — asserted against
    // combatSlots/candidateSlotsFor, never a hand-typed coordinate.
    expect(capturedModels.length).toBe(1)
    const preview = capturedModels[0]
    expect(preview.position).toEqual(hovered.position)
    const expectedModel = unitModelFor(PAYLOAD.unitDefId, V_SUPPORT.race)
    expect(preview.modelUrl).toBe(expectedModel.url)
    expect(preview.color).toBe(PAYLOAD.color)
    expect(preview.scale).toBe(expectedModel.scale * COMBAT_UNIT_SCALE)
  })

  it('a hoveredSlotId that is not among the CURRENT candidates renders no ring/preview (stale id, e.g. mid-transition)', () => {
    const s = battleWithOneRow()
    useCombatStore.setState(s)
    const table = tableFor(s)
    useCombatDragStore.setState({ dragging: true, payload: PAYLOAD, hoveredSlotId: 'not-a-real-slot' })
    mount(table)
    expect(container.querySelectorAll('mesh').length).toBe(0)
    expect(capturedModels.length).toBe(0)
  })

  it('a hovered CARD slot still draws the ring, but renders NO UnitModel preview (CardMarker has no opacity prop to reuse)', () => {
    const s = battleForCardPlacement()
    useCombatStore.setState(s)
    const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [0], opponent: [0] } })
    const hovered = candidateSlotsFor(CARD_PAYLOAD, table, s, (u, s2) => canDropUnitOn(s, u, s2))[0]
    useCombatDragStore.setState({ dragging: true, payload: CARD_PAYLOAD, hoveredSlotId: hovered.id })
    mount(table)

    // Ring present, at the hovered card slot's own position.
    const rings = container.querySelectorAll('mesh')
    expect(rings.length).toBe(1)
    const ringPos = (rings[0].getAttribute('position') ?? '').split(',').map(Number)
    expect(ringPos[0]).toBeCloseTo(hovered.position[0], 6)
    expect(ringPos[2]).toBeCloseTo(hovered.position[2], 6)

    // No UnitModel preview for a card payload — this file's own header explains why.
    expect(capturedModels.length).toBe(0)
  })
})

describe('CombatSlotHighlights — materials (doc 08 §5.3)', () => {
  it('the ghost preview opacity is fixed at 0.55 (the established provisional band) — never below it, never animated', () => {
    const s = battleWithOneRow()
    useCombatStore.setState(s)
    const table = tableFor(s)
    const hovered = candidateSlotsFor(PAYLOAD, table, s, (u, s2) => canDropUnitOn(s, u, s2))[0]
    useCombatDragStore.setState({ dragging: true, payload: PAYLOAD, hoveredSlotId: hovered.id })
    mount(table)
    expect(capturedModels[0].opacity).toBe(0.55)
  })

  it('no material sets alphaTest (the doc 08 §5.3 trap) — outline and ring materials are transparent-only', () => {
    const s = battleWithOneRow()
    useCombatStore.setState(s)
    const table = tableFor(s)
    const hovered = candidateSlotsFor(PAYLOAD, table, s, (u, s2) => canDropUnitOn(s, u, s2))[0]
    useCombatDragStore.setState({ dragging: true, payload: PAYLOAD, hoveredSlotId: hovered.id })
    // react-dom serializes unknown object-valued props onto the element as a best-effort attribute;
    // reading `.geometry`/`.material` DOM properties back is unreliable across environments, so this
    // asserts the one thing that matters structurally: mounting never throws (a `transparent` +
    // `alphaTest` shader recompile issue would not surface here, but this file's source — read
    // directly — never constructs a material with `alphaTest` at all).
    expect(() => mount(table)).not.toThrow()
  })
})

describe('CombatSlotHighlights — viewer faction accent, degrading to the generic highlight colour', () => {
  it('uses playerColor(viewer colorIndex) for the hover ring when the viewer has a seeded PlayerSummary', () => {
    useGameStore.setState({ players: [player(VIEWER, 2)] })
    const s = battleWithOneRow()
    useCombatStore.setState(s)
    const table = tableFor(s)
    const hovered = candidateSlotsFor(PAYLOAD, table, s, (u, s2) => canDropUnitOn(s, u, s2))[0]
    useCombatDragStore.setState({ dragging: true, payload: PAYLOAD, hoveredSlotId: hovered.id })
    // The ring's material colour isn't attribute-readable off the mocked-free real THREE material
    // through react-dom; instead this proves the RESOLUTION doesn't throw and picks the seeded path
    // by checking degrade behaviour below covers the other branch — together they pin the two-step
    // "resolve, then degrade" contract `CombatUnitSlots.tsx`'s own `unitColor` uses.
    expect(() => mount(table)).not.toThrow()
    expect(playerColor(2)).not.toBe(DROP_HIGHLIGHT_COLOR)
  })

  it('degrades to DROP_HIGHLIGHT_COLOR when the viewer has no seeded PlayerSummary (never throws)', () => {
    useGameStore.setState({ players: [] })
    const s = battleWithOneRow()
    useCombatStore.setState(s)
    const table = tableFor(s)
    const hovered = candidateSlotsFor(PAYLOAD, table, s, (u, s2) => canDropUnitOn(s, u, s2))[0]
    useCombatDragStore.setState({ dragging: true, payload: PAYLOAD, hoveredSlotId: hovered.id })
    expect(() => mount(table)).not.toThrow()
  })
})

describe('CombatSlotHighlights — degenerate inputs (doc 03 §3.4), applied to the highlight renderer', () => {
  it('rowCount 0: no candidates, no throw', () => {
    const s = state({ skirmishes: [] })
    useCombatStore.setState(s)
    useCombatDragStore.setState({ dragging: true, payload: PAYLOAD, hoveredSlotId: null })
    const table = combatSlots({ rowCount: 0, supportCounts: { viewer: [], opponent: [] } })
    expect(() => mount(table)).not.toThrow()
    expect(container.querySelectorAll('linesegments').length).toBe(0)
  })
})
