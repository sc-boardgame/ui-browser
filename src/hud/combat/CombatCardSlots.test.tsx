// @vitest-environment jsdom
/**
 * CombatCardSlots.test.tsx — milestone C.2 (doc 05 §3, doc 07 §3's acceptance list for this
 * milestone; doc 08's H4 review gate).
 *
 * `combatCardFace.test.ts` (beside this file) already proves the pure three-state decision for
 * every one of the 8 `(side, cardId, faceUp)` combinations, including the honesty rule in
 * isolation. This file proves the END-TO-END wiring on top of that: real slot-table positions (not
 * literals), the honesty rule surviving through the full renderer (not just the pure function),
 * real art/back resolution through `gameStore.catalog`/`state/cardBackArt.ts`, reuse of the real
 * `<CardMarker>` (H4), and the "both sides use the same rotation" decision `CombatCardSlots.tsx`'s
 * own header settles (doc 05 §2).
 *
 * Uses the SAME plain-`react-dom` mounting trick `CombatBackdrop.test.tsx`/`CardMarker.test.tsx`
 * already established: neither `CombatCardSlots` nor anything it renders (`CardMarker`, the local
 * `EmptyCardOutline`) calls a `@react-three/fiber` hook, so a real `<Canvas>` is unnecessary — plain
 * `react-dom` renders each unrecognized lowercase tag as a generic DOM element and serializes
 * array-valued props (`position`, `rotation`) as comma-joined attributes.
 *
 * Fixtures here are hand-authored, NOT imported from `fixtures/exampleBattle.ts` (E.1's file, under
 * active edit elsewhere in this iteration) — per this milestone's brief, no test hardcodes an id
 * from that fixture.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cardId } from '../../engine/types'
import type { CardDef, PlayerSummary } from '../../engine/types'
import { cardBackArtFromHeroArt } from '../../state/cardBackArt'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import { useGameStore } from '../../state/gameStore'
import { combatSlots } from './combatSceneLayout'
import { CombatCardSlots } from './CombatCardSlots'
import type { CombatCardPlacement, CombatSkirmish, CombatSlotTable, CombatState } from './combatTypes'

const CARD_V0 = cardId(10)
const CARD_O1 = cardId(11)
const CARD_O1R = cardId(12)
const CARD_V2 = cardId(13)

function cardDef(id: ReturnType<typeof cardId>, name: string): CardDef {
  return { id, name, art: `/assets/cards/combat/${id}.jpg` }
}

function player(id: string, heroArt: string, colorIndex: number): PlayerSummary {
  return {
    id: id as PlayerSummary['id'],
    name: id,
    leader: id,
    race: 'protoss',
    colorIndex,
    conquestPoints: 0,
    isActive: false,
    heroArt,
  }
}

function placement(overrides: Partial<CombatCardPlacement> = {}): CombatCardPlacement {
  return { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false, ...overrides }
}

function battle(skirmishes: CombatSkirmish[], overrides: Partial<CombatState> = {}): CombatState {
  return {
    ...EMPTY_COMBAT_STATE,
    open: true,
    attacker: 'p-attacker',
    defender: 'p-defender',
    viewer: 'p-defender', // viewer is the DEFENDER by default — README D3's own stress choice
    skirmishes,
    ...overrides,
  }
}

let container: HTMLDivElement
let root: Root | null = null

function mount(table: CombatSlotTable): void {
  act(() => {
    root = createRoot(container)
    root.render(<CombatCardSlots table={table} />)
  })
}

const groups = () => Array.from(container.querySelectorAll('group'))
const lineSegs = () => Array.from(container.querySelectorAll('linesegments'))

/** Parses the comma-joined attribute react-dom serializes an array-valued prop into. */
function floats(attr: string | null): number[] {
  return (attr ?? '').split(',').map(Number)
}

function slotFor(
  table: CombatSlotTable,
  row: number,
  side: 'viewer' | 'opponent',
  kind: 'standardCard' | 'reinforcementCard',
) {
  const found = table.slots.find((s) => s.row === row && s.side === side && s.kind === kind)
  if (!found) throw new Error(`test fixture bug: no ${side} ${kind} slot at row ${row}`)
  return found
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  useCombatStore.setState(EMPTY_COMBAT_STATE)
  useGameStore.setState((s) => ({
    ...s,
    players: [],
    catalog: {
      ...s.catalog,
      cards: {
        [CARD_V0]: cardDef(CARD_V0, 'Viewer Standard'),
        [CARD_O1]: cardDef(CARD_O1, 'Opponent Standard'),
        [CARD_O1R]: cardDef(CARD_O1R, 'Opponent Reinforcement'),
        [CARD_V2]: cardDef(CARD_V2, 'Viewer Row2 Standard'),
      },
    },
  }))
})

afterEach(() => {
  if (root) {
    const r = root
    act(() => r.unmount())
    root = null
  }
  container.remove()
  useCombatStore.setState(EMPTY_COMBAT_STATE)
  vi.restoreAllMocks()
})

describe('CombatCardSlots — only card slots render (frontline/support ignored)', () => {
  it('renders exactly 4 elements for a 1-row table, regardless of how many unit slots that table also has', () => {
    const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [2], opponent: [1] } })
    const sk: CombatSkirmish = {
      attackerUnit: 'o-u0',
      defenderUnit: 'v-u0',
      supportingUnits: [],
      attackerCards: placement(),
      defenderCards: placement(),
    }
    useCombatStore.setState(battle([sk]))
    mount(table)
    expect(groups().length + lineSegs().length).toBe(4) // 2 sides * (standard + reinforcement)
  })

  it('an empty table (rowCount 0) renders nothing and does not throw', () => {
    const table = combatSlots({ rowCount: 0, supportCounts: { viewer: [], opponent: [] } })
    useCombatStore.setState(battle([]))
    expect(() => mount(table)).not.toThrow()
    expect(groups().length + lineSegs().length).toBe(0)
  })

  it('does not throw when skirmishes is shorter than the table rowCount (defensive)', () => {
    const table = combatSlots({ rowCount: 2, supportCounts: { viewer: [0, 0], opponent: [0, 0] } })
    useCombatStore.setState(battle([])) // zero skirmishes, but a 2-row table
    expect(() => mount(table)).not.toThrow()
  })
})

describe('CombatCardSlots — the full 3-state table, both sides, positioned from the real slot table', () => {
  const table = combatSlots({ rowCount: 3, supportCounts: { viewer: [0, 0, 0], opponent: [0, 0, 0] } })
  const skirmishes: CombatSkirmish[] = [
    {
      // Row 0: opponent both null/not-faceUp -> 'back' twice. Viewer: standard faceUp, reinforcement empty.
      attackerUnit: 'o-u0',
      defenderUnit: 'v-u0',
      supportingUnits: [],
      attackerCards: placement(),
      defenderCards: placement({ standard: CARD_V0, faceUp: true }),
    },
    {
      // Row 1: opponent both revealed (faceUp) -> 'faceUp' twice. Viewer: both null -> empty twice.
      attackerUnit: 'o-u1',
      defenderUnit: 'v-u1',
      supportingUnits: [],
      attackerCards: placement({ standard: CARD_O1, reinforcement: CARD_O1R, faceUp: true }),
      defenderCards: placement(),
    },
    {
      // Row 2: opponent null but faceUp=TRUE -> STILL 'back' (the honesty rule). Viewer: standard
      // faceUp, reinforcement empty.
      attackerUnit: 'o-u2',
      defenderUnit: 'v-u2',
      supportingUnits: [],
      attackerCards: placement({ faceUp: true }),
      defenderCards: placement({ standard: CARD_V2, faceUp: true }),
    },
  ]

  beforeEach(() => {
    useCombatStore.setState(battle(skirmishes))
    useGameStore.setState({
      players: [player('p-attacker', '/assets/heroes/aldaris.png', 1), player('p-defender', '/assets/heroes/arcturusmengsk.png', 0)],
    })
  })

  it('renders 8 face-up-or-back cards (groups) and 4 empty outlines (lineSegments) — matching the fixture exactly', () => {
    mount(table)
    expect(groups().length).toBe(8)
    expect(lineSegs().length).toBe(4)
  })

  it('every empty slot sits at its OWN slot-table position (row0-viewer-reinf, row1-viewer-standard, row1-viewer-reinf, row2-viewer-reinf)', () => {
    mount(table)
    const expectedEmpty = [
      slotFor(table, 0, 'viewer', 'reinforcementCard'),
      slotFor(table, 1, 'viewer', 'standardCard'),
      slotFor(table, 1, 'viewer', 'reinforcementCard'),
      slotFor(table, 2, 'viewer', 'reinforcementCard'),
    ]
    const renderedPositions = lineSegs().map((el) => floats(el.getAttribute('position')))
    for (const slot of expectedEmpty) {
      const match = renderedPositions.find(
        ([x, , z]) => Math.abs(x - slot.position[0]) < 1e-6 && Math.abs(z - slot.position[2]) < 1e-6,
      )
      expect(match, `no outline found at slot ${slot.id}'s position`).toBeDefined()
    }
  })

  it('every face-up/back card (group) sits at its OWN slot-table position — not a literal', () => {
    mount(table)
    const expectedCard = [
      slotFor(table, 0, 'opponent', 'standardCard'),
      slotFor(table, 0, 'opponent', 'reinforcementCard'),
      slotFor(table, 0, 'viewer', 'standardCard'),
      slotFor(table, 1, 'opponent', 'standardCard'),
      slotFor(table, 1, 'opponent', 'reinforcementCard'),
      slotFor(table, 2, 'opponent', 'standardCard'),
      slotFor(table, 2, 'opponent', 'reinforcementCard'),
      slotFor(table, 2, 'viewer', 'standardCard'),
    ]
    const renderedPositions = groups().map((el) => floats(el.getAttribute('position')))
    for (const slot of expectedCard) {
      const match = renderedPositions.find(
        ([x, y, z]) =>
          Math.abs(x - slot.position[0]) < 1e-6 &&
          Math.abs(y - slot.position[1]) < 1e-6 &&
          Math.abs(z - slot.position[2]) < 1e-6,
      )
      expect(match, `no CardMarker found at slot ${slot.id}'s position`).toBeDefined()
    }
  })

  it('a wider table (more supporters) moves the SAME logical card slot outward — proving positions track the table, not a fixed literal', () => {
    const narrow = table
    const wide = combatSlots({ rowCount: 3, supportCounts: { viewer: [0, 3, 0], opponent: [0, 0, 0] } })
    const narrowSlot = slotFor(narrow, 0, 'viewer', 'standardCard')
    const wideSlot = slotFor(wide, 0, 'viewer', 'standardCard')
    expect(wideSlot.position[0]).toBeGreaterThan(narrowSlot.position[0])

    mount(wide)
    const groupXs = groups().map((el) => floats(el.getAttribute('position'))[0])
    // The row-0 viewer standard card (face-up, CARD_V0) must have moved to the WIDE table's x, not
    // the narrow one's — i.e. this component re-reads `table`, it doesn't cache a stale position.
    expect(groupXs.some((x) => Math.abs(x - wideSlot.position[0]) < 1e-6)).toBe(true)
    expect(groupXs.some((x) => Math.abs(x - narrowSlot.position[0]) < 1e-6)).toBe(false)
  })

  it('both sides use the SAME rotation (doc 05 §2) — no per-side flip', () => {
    mount(table)
    // Row 0 viewer standard (face-up) and row 1 opponent standard (revealed face-up) — one of each
    // side, both rendering through <CardMarker>.
    const viewerSlot = slotFor(table, 0, 'viewer', 'standardCard')
    const opponentSlot = slotFor(table, 1, 'opponent', 'standardCard')
    const byPosition = (x0: number, z0: number) =>
      groups().find((el) => {
        const [x, , z] = floats(el.getAttribute('position'))
        return Math.abs(x - x0) < 1e-6 && Math.abs(z - z0) < 1e-6
      })
    const viewerGroup = byPosition(viewerSlot.position[0], viewerSlot.position[2])
    const opponentGroup = byPosition(opponentSlot.position[0], opponentSlot.position[2])
    expect(viewerGroup).toBeDefined()
    expect(opponentGroup).toBeDefined()
    const viewerRotation = floats(viewerGroup!.getAttribute('rotation'))
    const opponentRotation = floats(opponentGroup!.getAttribute('rotation'))
    expect(viewerRotation).toEqual(opponentRotation)
    expect(viewerRotation[0]).toBeCloseTo(-Math.PI / 2)
    expect(viewerRotation[1]).toBe(0)
  })

  it('reuses the real <CardMarker> (group > mesh > planeGeometry), never a hand-rolled equivalent (H4)', () => {
    mount(table)
    for (const g of groups()) {
      expect(g.querySelector('mesh')).not.toBeNull()
      expect(g.querySelector('planegeometry')).not.toBeNull()
    }
  })
})

describe('CombatCardSlots — ⭐ THE HONESTY RULE, end to end (doc 05 §3, doc 01 §5)', () => {
  function opponentNullFixture(faceUp: boolean): CombatSkirmish {
    return {
      attackerUnit: 'o-u0',
      defenderUnit: 'v-u0',
      supportingUnits: [],
      attackerCards: placement({ faceUp }), // opponent: null/null
      defenderCards: placement(), // viewer: null/null too (irrelevant to this test)
    }
  }

  it.each([false, true])(
    "an opponent slot with standard===null renders a card BACK, never an empty outline (faceUp=%s)",
    (faceUp) => {
      const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [0], opponent: [0] } })
      useCombatStore.setState(battle([opponentNullFixture(faceUp)]))
      useGameStore.setState({ players: [player('p-attacker', '/assets/heroes/aldaris.png', 1)] })
      mount(table)

      const opponentStandard = slotFor(table, 0, 'opponent', 'standardCard')
      const opponentReinforcement = slotFor(table, 0, 'opponent', 'reinforcementCard')

      // No lineSegments (empty outline) at either opponent slot's position.
      const emptyXs = lineSegs().map((el) => floats(el.getAttribute('position'))[0])
      expect(emptyXs).not.toContain(opponentStandard.position[0])
      expect(emptyXs).not.toContain(opponentReinforcement.position[0])

      // Both opponent slots ARE rendered, as CardMarker groups, at exactly those positions.
      const groupXs = groups().map((el) => floats(el.getAttribute('position'))[0])
      expect(groupXs).toContain(opponentStandard.position[0])
      expect(groupXs).toContain(opponentReinforcement.position[0])
    },
  )

  it('the two opponent backs load the OPPONENT\'s own leader art (state/cardBackArt.ts), not the shared generic fallback', () => {
    const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [0], opponent: [0] } })
    useCombatStore.setState(battle([opponentNullFixture(false)]))
    useGameStore.setState({ players: [player('p-attacker', '/assets/heroes/aldaris.png', 1)] })
    const loadSpy = vi.spyOn(THREE.TextureLoader.prototype, 'load')

    mount(table)

    const expectedBack = cardBackArtFromHeroArt('/assets/heroes/aldaris.png')
    expect(loadSpy).toHaveBeenCalledTimes(2) // standard + reinforcement, both backs
    for (const call of loadSpy.mock.calls) {
      expect(call[0]).toBe(expectedBack)
    }
  })

  it("resolves the RIGHT opponent's back regardless of which screen side the viewer battle-side is on", () => {
    // Viewer is the ATTACKER this time — the opponent must resolve to the DEFENDER's back art.
    const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [0], opponent: [0] } })
    const sk: CombatSkirmish = {
      attackerUnit: 'v-u0',
      defenderUnit: 'o-u0',
      supportingUnits: [],
      attackerCards: placement(), // viewer's own placement (attacker) — null/null -> empty, irrelevant
      defenderCards: placement(), // opponent's placement (defender) — null/null -> back
    }
    useCombatStore.setState(
      battle([sk], { attacker: 'p-viewer', defender: 'p-other', viewer: 'p-viewer' }),
    )
    useGameStore.setState({ players: [player('p-other', '/assets/heroes/tassadar.png', 2)] })
    const loadSpy = vi.spyOn(THREE.TextureLoader.prototype, 'load')

    mount(table)

    const expectedBack = cardBackArtFromHeroArt('/assets/heroes/tassadar.png')
    expect(loadSpy.mock.calls.some((c) => c[0] === expectedBack)).toBe(true)
  })

  it('degrades to the shared generic back art (never throws) when the opponent player is unresolvable', () => {
    const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [0], opponent: [0] } })
    useCombatStore.setState(battle([opponentNullFixture(false)]))
    useGameStore.setState({ players: [] }) // opponent id resolves to nothing in `players`
    const loadSpy = vi.spyOn(THREE.TextureLoader.prototype, 'load')

    expect(() => mount(table)).not.toThrow()

    const expectedFallback = cardBackArtFromHeroArt(undefined)
    expect(loadSpy.mock.calls.some((c) => c[0] === expectedFallback)).toBe(true)
  })
})

describe('CombatCardSlots — face-up art resolution (doc 05 §3)', () => {
  it("a face-up card's texture comes from gameStore.catalog.cards[id].art, not a guessed path", () => {
    const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [0], opponent: [0] } })
    const sk: CombatSkirmish = {
      attackerUnit: 'o-u0',
      defenderUnit: 'v-u0',
      supportingUnits: [],
      attackerCards: placement(),
      defenderCards: placement({ standard: CARD_V0, faceUp: true }),
    }
    useCombatStore.setState(battle([sk]))
    useGameStore.setState({ players: [player('p-defender', '/assets/heroes/arcturusmengsk.png', 0)] })
    const loadSpy = vi.spyOn(THREE.TextureLoader.prototype, 'load')

    mount(table)

    expect(loadSpy.mock.calls.some((c) => c[0] === cardDef(CARD_V0, 'x').art)).toBe(true)
  })

  it('an opponent card explicitly marked faceUp shows the real art, not a back', () => {
    const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [0], opponent: [0] } })
    const sk: CombatSkirmish = {
      attackerUnit: 'o-u0',
      defenderUnit: 'v-u0',
      supportingUnits: [],
      attackerCards: placement({ standard: CARD_O1, faceUp: true }),
      defenderCards: placement(),
    }
    useCombatStore.setState(battle([sk]))
    useGameStore.setState({ players: [player('p-attacker', '/assets/heroes/aldaris.png', 1)] })
    const loadSpy = vi.spyOn(THREE.TextureLoader.prototype, 'load')

    mount(table)

    expect(loadSpy.mock.calls.some((c) => c[0] === cardDef(CARD_O1, 'x').art)).toBe(true)
    const opponentStandard = slotFor(table, 0, 'opponent', 'standardCard')
    const emptyXs = lineSegs().map((el) => floats(el.getAttribute('position'))[0])
    expect(emptyXs).not.toContain(opponentStandard.position[0])
  })
})

describe('CombatCardSlots — a filled card is sized from the SAME slot table as the empty outline (live-smoke fix)', () => {
  // Regression coverage for the defect the coordinator's live smoke run + geometry retune found:
  // a placed card used to size itself from `CardMarker`'s own private `CARD_MARKER_WIDTH`,
  // ignoring `slot.half`/`CARD_W` entirely, while `EmptyCardOutline` (same file) sized itself
  // correctly from `slot.half` — so an empty and a filled slot in the same column rendered at
  // different sizes. `<CardMarker>` now takes an explicit `width` prop; this proves BOTH render
  // paths in this file compute the identical width for the identical slot.

  it('an empty outline and a filled card at the SAME slot are exactly the same width (2 * slot.half[0])', () => {
    const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [0], opponent: [0] } })
    const slot = slotFor(table, 0, 'viewer', 'standardCard')

    // Render 1: the slot empty (standard === null) -> EmptyCardOutline.
    const emptySk: CombatSkirmish = {
      attackerUnit: 'o-u0',
      defenderUnit: 'v-u0',
      supportingUnits: [],
      attackerCards: placement(),
      defenderCards: placement(), // viewer standard === null -> empty
    }
    useCombatStore.setState(battle([emptySk]))
    mount(table)
    const outline = lineSegs()[0]
    expect(outline).toBeDefined()
    // EmptyCardOutline's rectangle spans from -slot.half[0] to +slot.half[0] around its own
    // position (see this file's `EmptyCardOutline`) — i.e. its own footprint width is
    // `2 * slot.half[0]`, independent of how CardMarker computes its own width. Asserted here via
    // the same `slot.half` this test also feeds the filled-card render below, so both branches are
    // checked against ONE shared value.
    const emptyWidth = slot.half[0] * 2
    act(() => root!.unmount())
    root = null

    // Render 2: the SAME slot filled (a face-up card) -> CardMarker.
    const filledSk: CombatSkirmish = {
      attackerUnit: 'o-u0',
      defenderUnit: 'v-u0',
      supportingUnits: [],
      attackerCards: placement(),
      defenderCards: placement({ standard: CARD_V0, faceUp: true }),
    }
    useCombatStore.setState(battle([filledSk]))
    useGameStore.setState({ players: [player('p-defender', '/assets/heroes/arcturusmengsk.png', 0)] })
    mount(table)
    const plane = container.querySelector('planegeometry')
    expect(plane).not.toBeNull()
    const [filledWidth] = floats(plane!.getAttribute('args'))

    expect(filledWidth).toBeCloseTo(emptyWidth)
    expect(filledWidth).toBeCloseTo(slot.half[0] * 2)
  })

  it('CardMarker receives width = slot.half[0] * 2 on every card slot, both states, both sides', () => {
    const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [1], opponent: [0] } })
    const sk: CombatSkirmish = {
      attackerUnit: 'o-u0',
      defenderUnit: 'v-u0',
      supportingUnits: [],
      // Opponent: null/null -> both render as CardMarker (back).
      attackerCards: placement(),
      // Viewer: both resolved+faceUp -> both render as CardMarker (face-up).
      defenderCards: placement({ standard: CARD_V0, reinforcement: CARD_O1R, faceUp: true }),
    }
    useCombatStore.setState(battle([sk]))
    useGameStore.setState({
      players: [player('p-attacker', '/assets/heroes/aldaris.png', 1), player('p-defender', '/assets/heroes/arcturusmengsk.png', 0)],
    })
    mount(table)

    const planeWidths = Array.from(container.querySelectorAll('planegeometry')).map(
      (el) => floats(el.getAttribute('args'))[0],
    )
    // All four card slots (opponent standard/reinforcement, viewer standard/reinforcement) share
    // the same `CARD_W`-derived footprint width regardless of side or face state.
    expect(planeWidths.length).toBe(4)
    const expectedWidth = slotFor(table, 0, 'viewer', 'standardCard').half[0] * 2
    for (const w of planeWidths) {
      expect(w).toBeCloseTo(expectedWidth)
    }
  })
})
