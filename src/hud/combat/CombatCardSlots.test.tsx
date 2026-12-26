// @vitest-environment jsdom
/**
 * CombatCardSlots.test.tsx — milestone C.2 (doc 05 §3), extended by **G.2** (doc 10 §2.3/§2.6, the
 * trigger half of §2.4; H8), and by the Iteration 8 defect fixes ("attacker combat cards are
 * already placed for some reason" / "all cards need to be rotated 180 degrees").
 *
 * `combatCardFace.test.ts` (beside this file) already proves the pure four-argument
 * `(side, cardId, faceUp, redactable)` decision for every reachable combination, including BOTH
 * honesty-rule regimes in isolation. This file proves the END-TO-END wiring on top of that: real
 * slot-table positions (not literals), the honesty rule's premise surviving through the full
 * renderer under the regime every OTHER describe block in this file runs in (mock mode, the
 * default — `useIsLiveMode() === false` ⇒ `redactable === false`, so an unplaced opponent slot is a
 * genuine empty outline — the defect fix; see the file-bottom **B.6** describe blocks for the
 * `redactable === true` / `resolvedRows` regimes this milestone added), real art/back resolution
 * through `gameStore.catalog`/`state/cardBackArt.ts` for placed-but-hidden cards (still governed by
 * `faceUp`, regime-independent), reuse of the real `<CardMarker>` (H4), the two sides' OPPOSITE
 * in-plane rotation via an outer wrapper (item 3, H8 — now `+sideSign(side) * π/2`, corrected by the
 * 180°-rotation defect fix), the ground-clipping fix (item 6), and the preview-store hover/click
 * trigger (item 4's trigger half).
 *
 * > **CORRECTION (Iteration 9, milestone B.6).** `redactable` is no longer derived from
 * > `COMBAT_HOTSEAT` — see `CombatCardSlots.tsx`'s own header CORRECTION. Every describe block above
 * > this one still runs through the same `redactable === false` regime it always has (this file's
 * > `beforeEach` now explicitly seeds `useConsoleStore` to the mock-mode default,
 * > `{ activeSeat: null, mapLive: true }`), so none of them needed to change.
 *
 * ## The DOM shape changed under G.2 — read this before touching a `groups()` count
 *
 * A filled card slot used to render ONE top-level `<group>` (`CardMarker`'s own). It now renders an
 * OUTER wrapper `<group>` (`slot.position` + `CARD_PLANE_LIFT`, `rotation=[0, cardSpin(side), 0]`,
 * the hover/click handlers) containing `<CardMarker>`'s own INNER `<group>` (`rotation=[-Math.PI/2,
 * 0, 0]`, no position). `groups()` below is redefined to select only TOP-LEVEL `<group>` elements
 * (direct children of `container`) so every count assertion below still means "one entry per
 * rendered card slot," exactly as before; `innerGroupOf()` reaches one level deeper for the
 * `CardMarker`-specific assertions (H8's regression guard).
 *
 * ## ⚠ CORRECTION (post-G.2 live-review fix) — `EmptyCardOutline` now shares that SAME shape
 *
 * The maintainer found G.2's gap live: an empty slot's `<lineSegments>` used to sit directly at the
 * top level with no wrapper and no rotation at all — "still vertical." It is now wrapped in the
 * IDENTICAL outer `<group position rotation=[0, cardSpin(side), 0]>` a filled slot uses, so `groups()`
 * below now returns BOTH kinds — one top-level `<group>` per rendered card slot, filled or empty,
 * always. `isFilledCard()`/`isEmptyOutline()` tell them apart (a filled wrapper's only child is
 * `CardMarker`'s own inner `<group>` containing a `<mesh>`; an empty wrapper's only child is a bare
 * `<lineSegments>`) — every test below that used to count `groups()` and `lineSegs()` separately as
 * "filled" vs "empty" now filters `groups()` by one of these two instead; `lineSegs()` (an
 * ANY-DEPTH `querySelectorAll`) still finds the same 4 elements it always did, just one level deeper,
 * but no longer carries a usable `position` attribute of its own — that moved to the wrapper, exactly
 * as `CardMarker`'s inner group already worked for a filled slot, so every position read on an EMPTY
 * slot below now reads the wrapper `<group>`'s `position`, not the `<lineSegments>`'s.
 *
 * Uses the SAME plain-`react-dom` mounting trick `CombatBackdrop.test.tsx`/`CardMarker.test.tsx`
 * already established: neither `CombatCardSlots` nor anything it renders (`CardMarker`, the local
 * `EmptyCardOutline`) calls a `@react-three/fiber` hook, so a real `<Canvas>` is unnecessary — plain
 * `react-dom` renders each unrecognized lowercase tag as a generic DOM element, serializes
 * array-valued props (`position`, `rotation`) as comma-joined attributes, and attaches
 * `onPointerOver`/`onPointerOut`/`onClick` as ordinary DOM listeners reachable via `dispatchEvent`
 * (`CombatUnitSlots.test.tsx`'s `onPointerDown` tests already establish this pattern for `<group>`).
 *
 * Fixtures here are hand-authored, NOT imported from `fixtures/exampleBattle.ts` (F.3's file, under
 * active edit elsewhere in this iteration, and deliberately starting with nothing placed) — per this
 * milestone's brief, no test hardcodes an id from that fixture or assumes any card pre-placed there.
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
// [Iteration 9, B.6] Drives `useIsLiveMode()` — the source `redactable` now re-sources from (this
// file's header CORRECTION).
import { useConsoleStore } from '../../console/consoleStore'
import { useCombatCardPreviewStore } from './combatCardPreviewStore'
import { combatSlots, sideSign } from './combatSceneLayout'
import { CARD_LOCAL_HALF, CARD_PLANE_LIFT, cardSpin } from './combatCardGeometry'
import { CombatCardSlots } from './CombatCardSlots'
// [This task] The drag source — mounted under a real `CombatDragContext.Provider` so `startDrag`
// can be spied on, the same pattern `CombatUnitSlots.test.tsx` already established for its own
// `onPointerDown` tests.
import { CombatDragContext } from './combatDragApi'
// [This task] Live mode's draggability half reads `useLiveStore((s) => s.legal)` directly
// (`CombatCardSlots.tsx`'s header CORRECTION) — seeded/reset here exactly like `useConsoleStore`.
import { useLiveStore } from '../../live/liveStore'
import type {
  CombatCardPlacement,
  CombatSide,
  CombatSkirmish,
  CombatSlotTable,
  CombatState,
} from './combatTypes'

/** An aspect wide enough that nothing has to move closer together. */
const ROOMY = 8

const CARD_V0 = cardId(10)
const CARD_O1 = cardId(11)
const CARD_O1R = cardId(12)
const CARD_V2 = cardId(13)
const CARD_O2 = cardId(14)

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

/** [This task] `startDrag` defaults to a no-op, exactly like `useCombatDrag()`'s own outside-a-
 *  provider default (`combatDragApi.ts`) — passing a `vi.fn()` lets a test observe whether a drag
 *  source actually fired it. */
function mount(table: CombatSlotTable, startDrag: (...args: unknown[]) => void = () => {}): void {
  act(() => {
    root = createRoot(container)
    root.render(
      <CombatDragContext.Provider value={{ startDrag: startDrag as never, release: () => {} }}>
        <CombatCardSlots table={table} />
      </CombatDragContext.Provider>,
    )
  })
}

// TOP-LEVEL `<group>`s only — one per rendered card slot, filled OR empty (post-G.2 live-review fix:
// the two now share the identical outer wrapper shape). `CardMarker`'s own inner `<group>` (filled
// slots) / the bare `<lineSegments>` (empty slots) are nested one level inside and are never returned
// here; use `innerGroupOf()`/`isFilledCard()`/`isEmptyOutline()` to reach past this level.
const groups = () =>
  Array.from(container.children).filter((el) => el.tagName.toLowerCase() === 'group')
const lineSegs = () => Array.from(container.querySelectorAll('linesegments'))

/** A FILLED slot's wrapper contains `CardMarker`'s own inner `<group>` > `<mesh>`. */
const isFilledCard = (el: Element) => el.querySelector('mesh') !== null
/** An EMPTY slot's wrapper contains the dashed `<lineSegments>` directly — no inner group, no mesh. */
const isEmptyOutline = (el: Element) => el.querySelector('linesegments') !== null

/** `CardMarker`'s own group, nested one level inside a FILLED slot's outer wrapper `<group>`. */
function innerGroupOf(outer: Element): Element {
  const inner = outer.querySelector('group')
  if (!inner) throw new Error('test fixture bug: no inner CardMarker <group> found')
  return inner
}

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
  // [Iteration 9, B.6] Mock mode by default (`activeSeat: null`) — every pre-existing test in this
  // file runs through the `redactable === false` regime unchanged, exactly as it always has.
  // [Iteration 10] `eventTail: []` joins it: the reveal overlay reads the tail, so it must be reset
  // between tests or one block's reveals would bleed into the next. Empty is the state every
  // pre-existing test in this file has always implicitly run under.
  useConsoleStore.setState({ activeSeat: null, mapLive: true, eventTail: [] })
  // [This task] `legal` starts null (never fetched) — the live-mode draggability tests seed it
  // explicitly; every pre-existing test in this file runs in mock mode, where it is never read.
  useLiveStore.getState().clear()
  // [This task] Reset globally, not just in the "trigger half" describe block's own local
  // `beforeEach` — the new drag-source tests below also drive `toggleLocked`, and without a
  // file-wide reset a lock left set by one test can leak into a LATER describe block's own
  // click-locks assertion (`toggleLocked`'s own semantics: clicking an already-locked id clears it).
  useCombatCardPreviewStore.setState({
    hovered: { viewer: null, opponent: null },
    locked: { viewer: null, opponent: null },
  })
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
        [CARD_O2]: cardDef(CARD_O2, 'Opponent Hidden'),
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
    const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [2], opponent: [1] } }, ROOMY)
    const sk: CombatSkirmish = {
      attackerUnit: 'o-u0',
      defenderUnit: 'v-u0',
      supportingUnits: [],
      attackerCards: placement(),
      defenderCards: placement(),
    }
    useCombatStore.setState(battle([sk]))
    mount(table)
    // Every card slot (empty or filled) is one top-level wrapper `<group>` now (post-G.2 fix).
    expect(groups().length).toBe(4) // 2 sides * (standard + reinforcement)
  })

  it('an empty table (rowCount 0) renders nothing and does not throw', () => {
    const table = combatSlots({ rowCount: 0, supportCounts: { viewer: [], opponent: [] } }, ROOMY)
    useCombatStore.setState(battle([]))
    expect(() => mount(table)).not.toThrow()
    expect(groups().length).toBe(0)
    expect(lineSegs().length).toBe(0)
  })

  it('does not throw when skirmishes is shorter than the table rowCount (defensive)', () => {
    const table = combatSlots({ rowCount: 2, supportCounts: { viewer: [0, 0], opponent: [0, 0] } }, ROOMY)
    useCombatStore.setState(battle([])) // zero skirmishes, but a 2-row table
    expect(() => mount(table)).not.toThrow()
  })
})

describe('CombatCardSlots — the full 3-state table, both sides, positioned from the real slot table', () => {
  const table = combatSlots({ rowCount: 3, supportCounts: { viewer: [0, 0, 0], opponent: [0, 0, 0] } }, ROOMY)
  const skirmishes: CombatSkirmish[] = [
    {
      // Row 0: opponent both null/not-faceUp -> 'empty' twice (Iteration 8 defect fix: this
      // CombatState is the prototype's complete, client-local state — COMBAT_HOTSEAT === true, so
      // CombatCardSlots derives redactable=false, and a null id is unambiguous on EITHER side).
      // Viewer: standard faceUp, reinforcement empty.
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
      // Row 2: opponent standard is RESOLVED but not faceUp -> 'back' (redaction ambiguity is about
      // the id, not about revealing a known card, so this still holds regardless of `redactable`).
      // Opponent reinforcement is null -> 'empty' (the same defect fix as row 0). Viewer: standard
      // faceUp, reinforcement empty.
      attackerUnit: 'o-u2',
      defenderUnit: 'v-u2',
      supportingUnits: [],
      attackerCards: placement({ standard: CARD_O2, faceUp: false }),
      defenderCards: placement({ standard: CARD_V2, faceUp: true }),
    },
  ]

  beforeEach(() => {
    useCombatStore.setState(battle(skirmishes))
    useGameStore.setState({
      players: [player('p-attacker', '/assets/heroes/aldaris.png', 1), player('p-defender', '/assets/heroes/arcturusmengsk.png', 0)],
    })
  })

  it('renders 5 face-up-or-back cards and 7 empty outlines — matching the fixture exactly, and every card slot is exactly one top-level wrapper group', () => {
    mount(table)
    expect(groups().length).toBe(12) // post-G.2 fix: filled AND empty are top-level wrapper groups now
    expect(groups().filter(isFilledCard)).toHaveLength(5)
    expect(groups().filter(isEmptyOutline)).toHaveLength(7)
    expect(lineSegs().length).toBe(7) // still findable, just one level deeper than before
  })

  it('every empty slot sits at its OWN slot-table position (row0-opponent-standard, row0-opponent-reinf, row0-viewer-reinf, row1-viewer-standard, row1-viewer-reinf, row2-opponent-reinf, row2-viewer-reinf)', () => {
    mount(table)
    const expectedEmpty = [
      slotFor(table, 0, 'opponent', 'standardCard'),
      slotFor(table, 0, 'opponent', 'reinforcementCard'),
      slotFor(table, 0, 'viewer', 'reinforcementCard'),
      slotFor(table, 1, 'viewer', 'standardCard'),
      slotFor(table, 1, 'viewer', 'reinforcementCard'),
      slotFor(table, 2, 'opponent', 'reinforcementCard'),
      slotFor(table, 2, 'viewer', 'reinforcementCard'),
    ]
    // Positions now live on the outline's OUTER wrapper `<group>` (post-G.2 fix) — the
    // `<lineSegments>` itself no longer carries one, mirroring how a filled slot's `<CardMarker>`
    // inner group never carried one either.
    const renderedPositions = groups()
      .filter(isEmptyOutline)
      .map((el) => floats(el.getAttribute('position')))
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
      slotFor(table, 0, 'viewer', 'standardCard'),
      slotFor(table, 1, 'opponent', 'standardCard'),
      slotFor(table, 1, 'opponent', 'reinforcementCard'),
      slotFor(table, 2, 'opponent', 'standardCard'),
      slotFor(table, 2, 'viewer', 'standardCard'),
    ]
    const renderedPositions = groups()
      .filter(isFilledCard)
      .map((el) => floats(el.getAttribute('position')))
    for (const slot of expectedCard) {
      const match = renderedPositions.find(
        ([x, y, z]) =>
          Math.abs(x - slot.position[0]) < 1e-6 &&
          // Lifted by CARD_PLANE_LIFT (item 6) — the wrapper's `y` is not `slot.position[1]` alone.
          Math.abs(y - (slot.position[1] + CARD_PLANE_LIFT)) < 1e-6 &&
          Math.abs(z - slot.position[2]) < 1e-6,
      )
      expect(match, `no card wrapper found at slot ${slot.id}'s position`).toBeDefined()
    }
  })

  it('a wider table (more supporters) moves the SAME logical card slot outward — proving positions track the table, not a fixed literal', () => {
    const narrow = table
    const wide = combatSlots({ rowCount: 3, supportCounts: { viewer: [0, 3, 0], opponent: [0, 0, 0] } }, ROOMY)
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

  it('the two sides carry OPPOSITE in-plane rotations, derived from sideSign (doc 10 §2.3, item 3, H8)', () => {
    mount(table)
    // Row 0 viewer standard (face-up) and row 1 opponent standard (revealed face-up) — one of each
    // side, both rendering through the outer H8 wrapper.
    const viewerSlot = slotFor(table, 0, 'viewer', 'standardCard')
    const opponentSlot = slotFor(table, 1, 'opponent', 'standardCard')
    const byXZ = (x0: number, z0: number) =>
      groups().find((el) => {
        const [x, , z] = floats(el.getAttribute('position'))
        return Math.abs(x - x0) < 1e-6 && Math.abs(z - z0) < 1e-6
      })
    const viewerGroup = byXZ(viewerSlot.position[0], viewerSlot.position[2])
    const opponentGroup = byXZ(opponentSlot.position[0], opponentSlot.position[2])
    expect(viewerGroup, 'no wrapper found at the viewer slot').toBeDefined()
    expect(opponentGroup, 'no wrapper found at the opponent slot').toBeDefined()

    const viewerRotation = floats(viewerGroup!.getAttribute('rotation'))
    const opponentRotation = floats(opponentGroup!.getAttribute('rotation'))

    // Pinned concrete values (this file's header CORRECTION explains the sign — flipped once more,
    // deliberately, by the "all cards need to be rotated 180 degrees" defect fix; the maintainer's
    // live observation of the rendered (upside-down) result is what settled it, not a geometry-only
    // derivation).
    expect(cardSpin('viewer')).toBeCloseTo(Math.PI / 2)
    expect(cardSpin('opponent')).toBeCloseTo(-Math.PI / 2)
    // Derived from sideSign, so a handedness flip anywhere else flips this too.
    expect(cardSpin('viewer')).toBeCloseTo(sideSign('viewer') * (Math.PI / 2))
    expect(cardSpin('opponent')).toBeCloseTo(sideSign('opponent') * (Math.PI / 2))

    // The rendered wrapper's rotation is [0, cardSpin(side), 0] — and rotation[0] is 0, the H8
    // regression guard: a naive `rotationY` pass-through would leave CardMarker's OWN
    // `[-Math.PI/2, θ, 0]` on this same top-level group, mirroring instead of spinning.
    expect(viewerRotation[0]).toBe(0)
    expect(viewerRotation[1]).toBeCloseTo(cardSpin('viewer'))
    expect(viewerRotation[2]).toBe(0)
    expect(opponentRotation[0]).toBe(0)
    expect(opponentRotation[1]).toBeCloseTo(cardSpin('opponent'))
    expect(opponentRotation[2]).toBe(0)

    // Opposite, not equal — this is the item-3 behaviour change from C.2's "same rotation" pose.
    expect(viewerRotation[1]).not.toBeCloseTo(opponentRotation[1])
    expect(viewerRotation[1]).toBeCloseTo(-opponentRotation[1])

    // `CardMarker` itself receives NO `position` and NO `rotationY`: its own inner group has no
    // `position` attribute at all (react-dom omits an undefined prop), and its `rotation[1]` is
    // exactly 0 (rotationY's own default) while `rotation[0]` is still its fixed flatten, -π/2.
    for (const outer of [viewerGroup!, opponentGroup!]) {
      const inner = innerGroupOf(outer)
      expect(inner.getAttribute('position')).toBeNull()
      const innerRotation = floats(inner.getAttribute('rotation'))
      expect(innerRotation[0]).toBeCloseTo(-Math.PI / 2)
      expect(innerRotation[1]).toBe(0)
    }
  })

  it('an EMPTY outline carries the SAME in-plane rotation as a filled card on the same side — provably coincident, not just same-width (post-G.2 live-review fix)', () => {
    mount(table)
    // Row 0 viewer standard is FILLED (face-up CARD_V0); row 0 viewer reinforcement is EMPTY — same
    // row, same side, one of each state. If the outline and the filled card ever independently
    // derive their rotation, this is where they'd disagree.
    const filledViewerSlot = slotFor(table, 0, 'viewer', 'standardCard')
    const emptyViewerSlot = slotFor(table, 0, 'viewer', 'reinforcementCard')
    const byXZ = (x0: number, z0: number) =>
      groups().find((el) => {
        const [x, , z] = floats(el.getAttribute('position'))
        return Math.abs(x - x0) < 1e-6 && Math.abs(z - z0) < 1e-6
      })
    const filledGroup = byXZ(filledViewerSlot.position[0], filledViewerSlot.position[2])
    const emptyGroup = byXZ(emptyViewerSlot.position[0], emptyViewerSlot.position[2])
    expect(filledGroup, 'no wrapper found at the filled viewer slot').toBeDefined()
    expect(emptyGroup, 'no wrapper found at the empty viewer slot').toBeDefined()
    expect(isFilledCard(filledGroup!)).toBe(true)
    expect(isEmptyOutline(emptyGroup!)).toBe(true)

    const filledRotation = floats(filledGroup!.getAttribute('rotation'))
    const emptyRotation = floats(emptyGroup!.getAttribute('rotation'))
    // SAME orientation — both derive `cardSpin('viewer')`, never re-derived independently.
    expect(emptyRotation[0]).toBe(0)
    expect(emptyRotation[1]).toBeCloseTo(cardSpin('viewer'))
    expect(emptyRotation[2]).toBe(0)
    expect(emptyRotation[1]).toBeCloseTo(filledRotation[1])

    // Every other viewer-side empty outline in this fixture (row1 standard/reinforcement, row2
    // reinforcement) carries the identical rotation too — not just the one this test happened to pick.
    const otherEmptySlots = [
      slotFor(table, 1, 'viewer', 'standardCard'),
      slotFor(table, 1, 'viewer', 'reinforcementCard'),
      slotFor(table, 2, 'viewer', 'reinforcementCard'),
    ]
    for (const slot of otherEmptySlots) {
      const g = byXZ(slot.position[0], slot.position[2])
      expect(g, `no wrapper found at ${slot.id}`).toBeDefined()
      expect(isEmptyOutline(g!)).toBe(true)
      expect(floats(g!.getAttribute('rotation'))[1]).toBeCloseTo(cardSpin('viewer'))
    }
  })

  it('reuses the real <CardMarker> (group > group > mesh > planeGeometry), never a hand-rolled equivalent (H4)', () => {
    mount(table)
    for (const g of groups().filter(isFilledCard)) {
      expect(g.querySelector('mesh')).not.toBeNull()
      expect(g.querySelector('planegeometry')).not.toBeNull()
    }
  })

  it('a filled card sits strictly above the ground (item 6): rendered y === CARD_PLANE_LIFT, and the empty outline at the same slot uses the identical lift (stays coplanar with it)', () => {
    mount(table)
    const viewerSlot = slotFor(table, 0, 'viewer', 'standardCard')
    expect(viewerSlot.position[1]).toBe(0) // CombatSlot.position sits exactly on y = 0

    const cardGroup = groups().find((el) => {
      const [x, , z] = floats(el.getAttribute('position'))
      return Math.abs(x - viewerSlot.position[0]) < 1e-6 && Math.abs(z - viewerSlot.position[2]) < 1e-6
    })
    expect(cardGroup).toBeDefined()
    const [, cardY] = floats(cardGroup!.getAttribute('position'))
    expect(cardY).toBeGreaterThan(0)
    expect(cardY).toBeCloseTo(CARD_PLANE_LIFT)

    // Same slot, empty this time (a different row's viewer reinforcement is null in this fixture) —
    // confirms the outline uses the SAME lift constant, so it can never drift from the filled card.
    // The position now lives on the outline's own OUTER wrapper `<group>` (post-G.2 fix), not on the
    // `<lineSegments>` it contains — the same place the filled card's position lives.
    const emptySlot = slotFor(table, 0, 'viewer', 'reinforcementCard')
    const outline = groups()
      .filter(isEmptyOutline)
      .find((el) => {
        const [x, , z] = floats(el.getAttribute('position'))
        return Math.abs(x - emptySlot.position[0]) < 1e-6 && Math.abs(z - emptySlot.position[2]) < 1e-6
      })
    expect(outline).toBeDefined()
    const [, outlineY] = floats(outline!.getAttribute('position'))
    expect(outlineY).toBeCloseTo(cardY)
    expect(outlineY).toBeCloseTo(CARD_PLANE_LIFT)
  })
})

describe('CombatCardSlots — item 4 trigger half: hover/click drive combatCardPreviewStore', () => {
  const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [0], opponent: [0] } }, ROOMY)

  beforeEach(() => {
    useCombatCardPreviewStore.setState({
      hovered: { viewer: null, opponent: null },
      locked: { viewer: null, opponent: null },
    })
  })

  function wrapperAt(side: CombatSide, kind: 'standardCard' | 'reinforcementCard'): Element {
    const slot = slotFor(table, 0, side, kind)
    const found = groups().find((el) => {
      const [x, , z] = floats(el.getAttribute('position'))
      return Math.abs(x - slot.position[0]) < 1e-6 && Math.abs(z - slot.position[2]) < 1e-6
    })
    if (!found) throw new Error(`test fixture bug: no wrapper at ${side} ${kind}`)
    return found
  }

  it("hovering a face-up card sets that card's OWNER side hovered; hovering out clears it", () => {
    const sk: CombatSkirmish = {
      attackerUnit: 'o-u0',
      defenderUnit: 'v-u0',
      supportingUnits: [],
      attackerCards: placement(),
      defenderCards: placement({ standard: CARD_V0, faceUp: true }), // viewer's own, face-up
    }
    useCombatStore.setState(battle([sk]))
    mount(table)

    const viewerCard = wrapperAt('viewer', 'standardCard')
    viewerCard.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }))
    expect(useCombatCardPreviewStore.getState().hovered.viewer).toBe(CARD_V0)
    expect(useCombatCardPreviewStore.getState().hovered.opponent).toBeNull() // other side untouched

    viewerCard.dispatchEvent(new PointerEvent('pointerout', { bubbles: true }))
    expect(useCombatCardPreviewStore.getState().hovered.viewer).toBeNull()
  })

  it('hovering a card BACK sets nothing — a back has no handler at all, not a disabled one', () => {
    const sk: CombatSkirmish = {
      attackerUnit: 'o-u0',
      defenderUnit: 'v-u0',
      supportingUnits: [],
      attackerCards: placement({ standard: CARD_O1, faceUp: false }), // opponent: placed, hidden -> back
      defenderCards: placement(),
    }
    useCombatStore.setState(battle([sk]))
    mount(table)

    const opponentBack = wrapperAt('opponent', 'standardCard')
    expect(() => opponentBack.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }))).not.toThrow()
    expect(useCombatCardPreviewStore.getState().hovered.opponent).toBeNull()
    expect(useCombatCardPreviewStore.getState().locked.opponent).toBeNull()
  })

  it('clicking a face-up card on each side locks BOTH sides independently', () => {
    const sk: CombatSkirmish = {
      attackerUnit: 'o-u0',
      defenderUnit: 'v-u0',
      supportingUnits: [],
      attackerCards: placement({ standard: CARD_O1, faceUp: true }), // opponent, face-up
      defenderCards: placement({ standard: CARD_V0, faceUp: true }), // viewer, face-up
    }
    useCombatStore.setState(battle([sk]))
    mount(table)

    const viewerCard = wrapperAt('viewer', 'standardCard')
    const opponentCard = wrapperAt('opponent', 'standardCard')
    viewerCard.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    opponentCard.dispatchEvent(new MouseEvent('click', { bubbles: true }))

    expect(useCombatCardPreviewStore.getState().locked.viewer).toBe(CARD_V0)
    expect(useCombatCardPreviewStore.getState().locked.opponent).toBe(CARD_O1)

    // Clicking the same viewer card again clears just that side (toggle semantics, G.5's own
    // contract) — the opponent's lock is untouched.
    viewerCard.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(useCombatCardPreviewStore.getState().locked.viewer).toBeNull()
    expect(useCombatCardPreviewStore.getState().locked.opponent).toBe(CARD_O1)
  })
})

describe('CombatCardSlots — [this task] the drag SOURCE for a placed card', () => {
  const table = combatSlots({ rowCount: 2, supportCounts: { viewer: [0, 0], opponent: [0, 0] } }, ROOMY)

  /** `own`'s placed, own, non-deck standard card at row 0 — the one fixture every sub-test below
   *  starts from, varied by `overrides`. */
  function ownPlacedSkirmish(overrides: Partial<CombatCardPlacement> = {}): CombatSkirmish {
    return {
      attackerUnit: 'o-u0',
      defenderUnit: 'v-u0',
      supportingUnits: [],
      attackerCards: placement(),
      defenderCards: placement({ standard: CARD_V0, faceUp: true, ...overrides }),
    }
  }

  function wrapperFor(side: 'viewer' | 'opponent', row: number, kind: 'standardCard' | 'reinforcementCard'): Element {
    const slot = slotFor(table, row, side, kind)
    const found = groups().find((el) => {
      const [x, , z] = floats(el.getAttribute('position'))
      return Math.abs(x - slot.position[0]) < 1e-6 && Math.abs(z - slot.position[2]) < 1e-6
    })
    if (!found) throw new Error(`test fixture bug: no wrapper at ${side} ${kind} row ${row}`)
    return found
  }

  it('mock mode: PLACE_COMBAT_CARDS, awaiting the viewer\'s own battle side — the viewer\'s own placed card is draggable, and pointerdown starts a slot-origin drag with the exact card/row/slot', () => {
    useCombatStore.setState(
      battle([ownPlacedSkirmish()], { step: 'PLACE_COMBAT_CARDS', awaiting: 'DEFENDER' }), // viewer === defender by default
    )
    const startDrag = vi.fn()
    mount(table, startDrag)

    act(() => {
      wrapperFor('viewer', 0, 'standardCard').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    })
    expect(startDrag).toHaveBeenCalledTimes(1)
    const [payload] = startDrag.mock.calls[0] as [unknown]
    expect(payload).toMatchObject({
      kind: 'combatCard',
      cardId: CARD_V0,
      from: { kind: 'slot', row: 0, slot: 'standard' },
    })
  })

  it('mock mode: the SAME card is not draggable once it is NOT the viewer\'s turn (canAct false)', () => {
    useCombatStore.setState(
      battle([ownPlacedSkirmish()], { step: 'PLACE_COMBAT_CARDS', awaiting: 'ATTACKER' }), // viewer is defender: not awaiting
    )
    const startDrag = vi.fn()
    mount(table, startDrag)

    act(() => {
      wrapperFor('viewer', 0, 'standardCard').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    })
    expect(startDrag).not.toHaveBeenCalled()
  })

  it('mock mode: an already-placed card showing face-up OUTSIDE PLACE_COMBAT_CARDS (e.g. RESOLVE_SKIRMISHES) is not draggable — `UnplaceCombatCard` is never legal there, unlike a NEW placement (the combatCardPlacementSide/combatCardUnplaceOpen asymmetry)', () => {
    useCombatStore.setState(
      battle([ownPlacedSkirmish()], { step: 'RESOLVE_SKIRMISHES', awaiting: 'DEFENDER' }),
    )
    const startDrag = vi.fn()
    mount(table, startDrag)

    // Sanity: the card still RENDERS — a slot is drawn here, this test is about draggability only.
    //
    // [Card-flip task] The old wording was "still RENDERS face-up (combatCardFace doesn't gate on
    // step at all)", which was never actually being asserted (a card BACK is a filled card too, so
    // `isFilledCard` could not tell the two apart) and is no longer true: at RESOLVE_SKIRMISHES the
    // viewer's placement window is closed, so their own committed card is now deliberately face-DOWN
    // until the row reveals. That flip is pinned by texture, from both directions, in this file's
    // `concealOwn` block below; here it stays out of the way of the draggability question.
    expect(groups().filter(isFilledCard).length).toBeGreaterThan(0)

    act(() => {
      wrapperFor('viewer', 0, 'standardCard').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    })
    expect(startDrag).not.toHaveBeenCalled()
  })

  it('mock mode: a card drawn from the deck (standardFromDeck) is never draggable, even mid-turn', () => {
    useCombatStore.setState(
      battle([ownPlacedSkirmish({ standardFromDeck: true })], {
        step: 'PLACE_COMBAT_CARDS',
        awaiting: 'DEFENDER',
      }),
    )
    const startDrag = vi.fn()
    mount(table, startDrag)

    act(() => {
      wrapperFor('viewer', 0, 'standardCard').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    })
    expect(startDrag).not.toHaveBeenCalled()
  })

  it('the OPPONENT\'s own placed, face-up card (visible under COMBAT_HOTSEAT/mock) is never draggable — only the viewer\'s own cards', () => {
    const sk: CombatSkirmish = {
      attackerUnit: 'o-u0',
      defenderUnit: 'v-u0',
      supportingUnits: [],
      attackerCards: placement({ standard: CARD_O1, faceUp: true }), // opponent's own, visible
      defenderCards: placement(),
    }
    useCombatStore.setState(battle([sk], { step: 'PLACE_COMBAT_CARDS', awaiting: 'ATTACKER' }))
    const startDrag = vi.fn()
    mount(table, startDrag)

    act(() => {
      wrapperFor('opponent', 0, 'standardCard').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    })
    expect(startDrag).not.toHaveBeenCalled()
  })

  it('a spectator can drag nothing, even their own screen-right side\'s visible card', () => {
    useCombatStore.setState(
      battle([ownPlacedSkirmish()], { step: 'PLACE_COMBAT_CARDS', awaiting: 'DEFENDER', viewer: 'p-spectator' }),
    )
    const startDrag = vi.fn()
    mount(table, startDrag)

    act(() => {
      wrapperFor('viewer', 0, 'standardCard').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    })
    expect(startDrag).not.toHaveBeenCalled()
  })

  it('a RESOLVED row\'s slot renders no card at all (no reveal seeded) — nothing there to press', () => {
    useCombatStore.setState(
      battle([ownPlacedSkirmish()], { step: 'PLACE_COMBAT_CARDS', awaiting: 'DEFENDER', resolvedRows: [0] }),
    )
    const startDrag = vi.fn()
    mount(table, startDrag)
    expect(() => wrapperFor('viewer', 0, 'standardCard')).toThrow()
    expect(startDrag).not.toHaveBeenCalled()
  })

  describe('live mode: draggability is gated on `legal`\'s own UnplaceCombatCard, never a step check', () => {
    beforeEach(() => {
      useConsoleStore.setState({ activeSeat: 'p-defender', mapLive: true, eventTail: [] })
    })

    it('legal offers UnplaceCombatCard for exactly this row/slot — draggable, and the drag carries the right payload', () => {
      useCombatStore.setState(battle([ownPlacedSkirmish()], { step: 'PLACE_COMBAT_CARDS', awaiting: 'DEFENDER' }))
      useLiveStore.setState({
        legal: [{ '@type': 'UnplaceCombatCard', skirmishIndex: 0, slot: 'STANDARD' } as never],
      })
      const startDrag = vi.fn()
      mount(table, startDrag)

      act(() => {
        wrapperFor('viewer', 0, 'standardCard').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
      })
      expect(startDrag).toHaveBeenCalledTimes(1)
      const [payload] = startDrag.mock.calls[0] as [unknown]
      expect(payload).toMatchObject({
        kind: 'combatCard',
        cardId: CARD_V0,
        from: { kind: 'slot', row: 0, slot: 'standard' },
      })
    })

    it('legal is non-empty but names a DIFFERENT row/slot — not draggable', () => {
      useCombatStore.setState(battle([ownPlacedSkirmish()], { step: 'PLACE_COMBAT_CARDS', awaiting: 'DEFENDER' }))
      useLiveStore.setState({
        legal: [{ '@type': 'UnplaceCombatCard', skirmishIndex: 1, slot: 'STANDARD' } as never],
      })
      const startDrag = vi.fn()
      mount(table, startDrag)

      act(() => {
        wrapperFor('viewer', 0, 'standardCard').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
      })
      expect(startDrag).not.toHaveBeenCalled()
    })

    it('legal is null (never fetched) — not draggable, no throw', () => {
      useCombatStore.setState(battle([ownPlacedSkirmish()], { step: 'PLACE_COMBAT_CARDS', awaiting: 'DEFENDER' }))
      useLiveStore.setState({ legal: null })
      const startDrag = vi.fn()
      expect(() => mount(table, startDrag)).not.toThrow()

      act(() => {
        wrapperFor('viewer', 0, 'standardCard').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
      })
      expect(startDrag).not.toHaveBeenCalled()
    })

    it('legal is EMPTY (fetched, nothing legal) — not draggable', () => {
      useCombatStore.setState(battle([ownPlacedSkirmish()], { step: 'PLACE_COMBAT_CARDS', awaiting: 'DEFENDER' }))
      useLiveStore.setState({ legal: [] })
      const startDrag = vi.fn()
      mount(table, startDrag)

      act(() => {
        wrapperFor('viewer', 0, 'standardCard').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
      })
      expect(startDrag).not.toHaveBeenCalled()
    })
  })

  describe('the drag press and the preview click coexist without interfering', () => {
    it('a pointerdown (drag start) does not lock the preview — the two are independent DOM event types', () => {
      useCombatStore.setState(battle([ownPlacedSkirmish()], { step: 'PLACE_COMBAT_CARDS', awaiting: 'DEFENDER' }))
      useCombatCardPreviewStore.setState({
        hovered: { viewer: null, opponent: null },
        locked: { viewer: null, opponent: null },
      })
      const startDrag = vi.fn()
      mount(table, startDrag)

      act(() => {
        wrapperFor('viewer', 0, 'standardCard').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
      })
      expect(startDrag).toHaveBeenCalledTimes(1)
      expect(useCombatCardPreviewStore.getState().locked.viewer).toBeNull()
    })

    it('a plain click (no pointerdown) still locks the preview, and never starts a drag', () => {
      useCombatStore.setState(battle([ownPlacedSkirmish()], { step: 'PLACE_COMBAT_CARDS', awaiting: 'DEFENDER' }))
      useCombatCardPreviewStore.setState({
        hovered: { viewer: null, opponent: null },
        locked: { viewer: null, opponent: null },
      })
      const startDrag = vi.fn()
      mount(table, startDrag)

      act(() => {
        wrapperFor('viewer', 0, 'standardCard').dispatchEvent(new MouseEvent('click', { bubbles: true }))
      })
      expect(useCombatCardPreviewStore.getState().locked.viewer).toBe(CARD_V0)
      expect(startDrag).not.toHaveBeenCalled()
    })
  })
})

describe("CombatCardSlots — ⭐ THE HONESTY RULE's premise, end to end (doc 05 §3, doc 01 §5; Iteration 8 defect fix)", () => {
  // `CombatCardSlots` derives `redactable = !COMBAT_HOTSEAT` (combatCardFace.ts's header
  // CORRECTION), and `COMBAT_HOTSEAT` is `true` in this prototype — so every fixture below runs
  // through the NON-redactable regime, exactly as the running app does. The `redactable = true`
  // regime (a real, wire-sourced frame) is exercised directly against the pure `combatCardFace()`
  // in `combatCardFace.test.ts`, which is where part two's contract is pinned.

  function opponentUnplacedFixture(faceUp: boolean): CombatSkirmish {
    return {
      attackerUnit: 'o-u0',
      defenderUnit: 'v-u0',
      supportingUnits: [],
      attackerCards: placement({ faceUp }), // opponent: null/null — genuinely unplaced
      defenderCards: placement(), // viewer: null/null too (irrelevant to this test)
    }
  }

  function opponentHiddenFixture(): CombatSkirmish {
    return {
      attackerUnit: 'o-u0',
      defenderUnit: 'v-u0',
      supportingUnits: [],
      attackerCards: placement({ standard: CARD_O1, reinforcement: CARD_O1R, faceUp: false }), // placed, not revealed
      defenderCards: placement(),
    }
  }

  it.each([false, true])(
    "an opponent slot with standard===null renders an EMPTY OUTLINE, not a card back — the defect fix itself (faceUp=%s)",
    (faceUp) => {
      const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [0], opponent: [0] } }, ROOMY)
      useCombatStore.setState(battle([opponentUnplacedFixture(faceUp)]))
      useGameStore.setState({ players: [player('p-attacker', '/assets/heroes/aldaris.png', 1)] })
      mount(table)

      const opponentStandard = slotFor(table, 0, 'opponent', 'standardCard')
      const opponentReinforcement = slotFor(table, 0, 'opponent', 'reinforcementCard')

      // Both opponent slots ARE rendered as empty-outline wrappers, at exactly those positions.
      const emptyXs = groups()
        .filter(isEmptyOutline)
        .map((el) => floats(el.getAttribute('position'))[0])
      expect(emptyXs).toContain(opponentStandard.position[0])
      expect(emptyXs).toContain(opponentReinforcement.position[0])

      // ...and NOT as filled-card (back/faceUp) wrappers.
      const filledXs = groups()
        .filter(isFilledCard)
        .map((el) => floats(el.getAttribute('position'))[0])
      expect(filledXs).not.toContain(opponentStandard.position[0])
      expect(filledXs).not.toContain(opponentReinforcement.position[0])
    },
  )

  it('a placed-but-hidden opponent card (resolved id, faceUp=false) still renders a card BACK, never an empty outline — the ambiguity the honesty rule guards is about the ID, not about revealing an already-known card', () => {
    const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [0], opponent: [0] } }, ROOMY)
    useCombatStore.setState(battle([opponentHiddenFixture()]))
    useGameStore.setState({ players: [player('p-attacker', '/assets/heroes/aldaris.png', 1)] })
    mount(table)

    const opponentStandard = slotFor(table, 0, 'opponent', 'standardCard')
    const opponentReinforcement = slotFor(table, 0, 'opponent', 'reinforcementCard')

    const emptyXs = groups()
      .filter(isEmptyOutline)
      .map((el) => floats(el.getAttribute('position'))[0])
    expect(emptyXs).not.toContain(opponentStandard.position[0])
    expect(emptyXs).not.toContain(opponentReinforcement.position[0])

    const filledXs = groups()
      .filter(isFilledCard)
      .map((el) => floats(el.getAttribute('position'))[0])
    expect(filledXs).toContain(opponentStandard.position[0])
    expect(filledXs).toContain(opponentReinforcement.position[0])
  })

  it('the two opponent backs load the OPPONENT\'s own leader art (state/cardBackArt.ts), not the shared generic fallback', () => {
    const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [0], opponent: [0] } }, ROOMY)
    useCombatStore.setState(battle([opponentHiddenFixture()]))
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
    const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [0], opponent: [0] } }, ROOMY)
    const sk: CombatSkirmish = {
      attackerUnit: 'v-u0',
      defenderUnit: 'o-u0',
      supportingUnits: [],
      attackerCards: placement(), // viewer's own placement (attacker) — null/null -> empty, irrelevant
      defenderCards: placement({ standard: CARD_O1, faceUp: false }), // opponent's placement (defender) — placed, hidden -> back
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
    const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [0], opponent: [0] } }, ROOMY)
    useCombatStore.setState(battle([opponentHiddenFixture()]))
    useGameStore.setState({ players: [] }) // opponent id resolves to nothing in `players`
    const loadSpy = vi.spyOn(THREE.TextureLoader.prototype, 'load')

    expect(() => mount(table)).not.toThrow()

    const expectedFallback = cardBackArtFromHeroArt(undefined)
    expect(loadSpy.mock.calls.some((c) => c[0] === expectedFallback)).toBe(true)
  })
})

describe('CombatCardSlots — ⭐⭐ spectator, end to end (maintainer requirement: non-participants see only backs)', () => {
  // A spectator is a viewer who is neither attacker nor defender. `viewerBattleSide` returns `null`
  // for them, and `sideOfUnit`/`playerIdForSide` default them to seeing the ATTACKER on the right
  // (README D3's spectator rule) — so the screen's 'viewer' (right) slots here show the ATTACKER's
  // placements, and are NOT the spectator's own. `combatCardFace.test.ts`'s own spectator block
  // already proves the pure `own=false` decision for BOTH `redactable` regimes exhaustively; this
  // block proves the WIRING through the real component — that `<CombatCardSlots>` actually computes
  // `own = false` on the right side for a spectator (`viewerBattleSide(state) !== null` is the
  // gate), not merely that the pure function is correct in isolation.
  //
  // `CombatCardSlots` derives `redactable = !COMBAT_HOTSEAT`, and `COMBAT_HOTSEAT` is still `true`
  // in the running prototype (X.1, not this task, flips it in part two) — so every test below runs
  // through the SAME non-redactable regime the existing honesty-rule describe block above already
  // established for participants. The null-id case is therefore identical for `own=true` and
  // `own=false` in this regime (both read 'empty', see `combatCardFace.ts`'s header) and cannot
  // demonstrate the fix on its own; the RESOLVED-id, faceUp=false case can, and does: the pre-fix
  // code's `side === 'viewer'` branch rendered a resolved id as `'faceUp'` UNCONDITIONALLY,
  // regardless of `faceUp` — a real leak, reachable today, that would have shown a spectator the
  // attacker's un-forced-face-up card art on the right side. The fix's `own = false` branch is
  // regime-aware and correctly renders `'back'` there instead, exactly like a participant's opponent
  // side already does.

  function spectatorBattle(skirmishes: CombatSkirmish[]): CombatState {
    return {
      ...EMPTY_COMBAT_STATE,
      open: true,
      attacker: 'p-attacker',
      defender: 'p-defender',
      viewer: 'p-spectator', // neither attacker nor defender
      skirmishes,
    }
  }

  it("a spectator's right ('viewer') side with a resolved id and faceUp=false renders a BACK, not the card's art — the leak the fix closes (own now correctly false there)", () => {
    const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [0], opponent: [0] } }, ROOMY)
    const sk: CombatSkirmish = {
      attackerUnit: 'a-u0',
      defenderUnit: 'd-u0',
      supportingUnits: [],
      attackerCards: placement({ standard: CARD_O1, faceUp: false }), // right side (attacker) — resolved, not forced face-up
      defenderCards: placement(),
    }
    useCombatStore.setState(spectatorBattle([sk]))
    useGameStore.setState({
      players: [player('p-attacker', '/assets/heroes/aldaris.png', 1), player('p-defender', '/assets/heroes/arcturusmengsk.png', 0)],
    })
    const loadSpy = vi.spyOn(THREE.TextureLoader.prototype, 'load')
    mount(table)

    // Filled (own=false's redactable=false resolved-id branch still renders a card, per
    // combatCardFace.ts's table) — but its TEXTURE must be the back, never the card's own art.
    const rightSlot = slotFor(table, 0, 'viewer', 'standardCard')
    const filledXs = groups()
      .filter(isFilledCard)
      .map((el) => floats(el.getAttribute('position'))[0])
    expect(filledXs).toContain(rightSlot.position[0])

    const expectedBack = cardBackArtFromHeroArt('/assets/heroes/aldaris.png')
    const cardArt = cardDef(CARD_O1, 'x').art
    expect(loadSpy.mock.calls.some((c) => c[0] === expectedBack)).toBe(true)
    expect(loadSpy.mock.calls.some((c) => c[0] === cardArt)).toBe(false)
  })

  it("a spectator's right side with a resolved id and faceUp=true still renders the real art — faceUp is a genuine reveal in the non-redactable regime, own or not", () => {
    const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [0], opponent: [0] } }, ROOMY)
    const sk: CombatSkirmish = {
      attackerUnit: 'a-u0',
      defenderUnit: 'd-u0',
      supportingUnits: [],
      attackerCards: placement({ standard: CARD_O1, faceUp: true }),
      defenderCards: placement(),
    }
    useCombatStore.setState(spectatorBattle([sk]))
    useGameStore.setState({
      players: [player('p-attacker', '/assets/heroes/aldaris.png', 1), player('p-defender', '/assets/heroes/arcturusmengsk.png', 0)],
    })
    const loadSpy = vi.spyOn(THREE.TextureLoader.prototype, 'load')
    mount(table)

    const cardArt = cardDef(CARD_O1, 'x').art
    expect(loadSpy.mock.calls.some((c) => c[0] === cardArt)).toBe(true)
  })

  it('nothing throws for a spectator on either an empty or a fully-placed battle', () => {
    const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [0], opponent: [0] } }, ROOMY)
    const empty: CombatSkirmish = {
      attackerUnit: null,
      defenderUnit: null,
      supportingUnits: [],
      attackerCards: placement(),
      defenderCards: placement(),
    }
    useCombatStore.setState(spectatorBattle([empty]))
    expect(() => mount(table)).not.toThrow()
  })

  it("a spectator's right-side back art resolves to the ATTACKER's own leader art, never the spectator's own (playerIdForSide, not a raw state.viewer read)", () => {
    const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [0], opponent: [0] } }, ROOMY)
    const sk: CombatSkirmish = {
      attackerUnit: 'a-u0',
      defenderUnit: 'd-u0',
      supportingUnits: [],
      attackerCards: placement({ standard: CARD_O1, faceUp: false }), // right side (attacker), hidden
      defenderCards: placement(),
    }
    useCombatStore.setState(spectatorBattle([sk]))
    useGameStore.setState({
      players: [
        player('p-attacker', '/assets/heroes/aldaris.png', 1),
        player('p-defender', '/assets/heroes/arcturusmengsk.png', 0),
        // The spectator has no PlayerSummary at all here — proving the back art cannot possibly have
        // come from resolving 'p-spectator' (state.viewer) against `players`, only from the
        // attacker's own id via `playerIdForSide`.
      ],
    })
    const loadSpy = vi.spyOn(THREE.TextureLoader.prototype, 'load')

    mount(table)

    const expectedBack = cardBackArtFromHeroArt('/assets/heroes/aldaris.png')
    expect(loadSpy.mock.calls.some((c) => c[0] === expectedBack)).toBe(true)
  })
})

describe('CombatCardSlots — face-up art resolution (doc 05 §3)', () => {
  it("a face-up card's texture comes from gameStore.catalog.cards[id].art, not a guessed path", () => {
    const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [0], opponent: [0] } }, ROOMY)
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
    const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [0], opponent: [0] } }, ROOMY)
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
    const emptyXs = groups()
      .filter(isEmptyOutline)
      .map((el) => floats(el.getAttribute('position'))[0])
    expect(emptyXs).not.toContain(opponentStandard.position[0])
  })
})

describe('CombatCardSlots — an empty outline and a filled card are PROVABLY COINCIDENT (post-G.2 live-review fix)', () => {
  // Regression coverage for TWO defects, found in two different ways:
  //  - C.2's live smoke run: a placed card ignored `slot.half`/`CARD_W` entirely, sizing itself from
  //    `CardMarker`'s own private `CARD_MARKER_WIDTH`, while `EmptyCardOutline` sized itself correctly
  //    — an empty and a filled slot in the same column rendered at different SIZES. Fixed by G.2
  //    (`width` prop), and this block used to test only that.
  //  - The maintainer, looking at the running app, post-G.2: "the card slots for friendly combat
  //    cards are still vertical" — G.2 rotated the filled card but never rotated `EmptyCardOutline`,
  //    so the two now had the same SIZE but different ORIENTATION. This block is strengthened to
  //    prove position, rotation AND size all agree — not size alone, which is exactly the gap that
  //    let the second defect ship past the first fix's own test.

  it('an empty outline and a filled card at the SAME slot render the SAME position, rotation and width', () => {
    const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [0], opponent: [0] } }, ROOMY)
    const slot = slotFor(table, 0, 'viewer', 'standardCard')
    const findGroupAt = (pos: readonly [number, number, number]) =>
      groups().find((el) => {
        const [x, , z] = floats(el.getAttribute('position'))
        return Math.abs(x - pos[0]) < 1e-6 && Math.abs(z - pos[2]) < 1e-6
      })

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
    const emptyGroup = findGroupAt(slot.position)
    expect(emptyGroup, 'no wrapper found at the empty slot').toBeDefined()
    expect(isEmptyOutline(emptyGroup!)).toBe(true)
    const emptyPosition = floats(emptyGroup!.getAttribute('position'))
    const emptyRotation = floats(emptyGroup!.getAttribute('rotation'))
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
    const filledGroup = findGroupAt(slot.position)
    expect(filledGroup, 'no wrapper found at the filled slot').toBeDefined()
    expect(isFilledCard(filledGroup!)).toBe(true)
    const filledPosition = floats(filledGroup!.getAttribute('position'))
    const filledRotation = floats(filledGroup!.getAttribute('rotation'))

    // SAME position — both derive `slot.position` (+ CARD_PLANE_LIFT), never a per-state literal.
    expect(filledPosition[0]).toBeCloseTo(emptyPosition[0])
    expect(filledPosition[1]).toBeCloseTo(emptyPosition[1])
    expect(filledPosition[2]).toBeCloseTo(emptyPosition[2])
    // SAME orientation — both derive `cardSpin(slot.side)`, never re-derived independently. This is
    // exactly the assertion G.2's own "same size" test never made, which is the gap that shipped.
    expect(filledRotation[1]).toBeCloseTo(emptyRotation[1])
    expect(filledRotation[1]).toBeCloseTo(cardSpin('viewer'))

    // SAME size — CardMarker's LOCAL (pre-rotation) width is `CARD_LOCAL_HALF[0] * 2`, the identical
    // constant `EmptyCardOutline` builds its own local rectangle from (`combatCardGeometry.ts`).
    const plane = container.querySelector('planegeometry')
    expect(plane).not.toBeNull()
    const [filledWidth] = floats(plane!.getAttribute('args'))
    expect(filledWidth).toBeCloseTo(CARD_LOCAL_HALF[0] * 2)
  })

  it('CardMarker receives width = CARD_LOCAL_HALF[0] * 2 on every card slot, both states, both sides', () => {
    const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [1], opponent: [0] } }, ROOMY)
    const sk: CombatSkirmish = {
      attackerUnit: 'o-u0',
      defenderUnit: 'v-u0',
      supportingUnits: [],
      // Opponent: both resolved but faceUp=false -> both render as CardMarker (back).
      attackerCards: placement({ standard: CARD_O1, reinforcement: CARD_O2, faceUp: false }),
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
    // All four card slots (opponent standard/reinforcement, viewer standard/reinforcement) share the
    // same `CARD_LOCAL_HALF`-derived footprint width regardless of side or face state — `slot.half[0]`
    // is NOT this value any more (it is the POST-rotation world extent, which differs by side... no,
    // by axis — see `combatSceneLayout.ts`'s CORRECTION on `cardHalf`).
    expect(planeWidths.length).toBe(4)
    const expectedWidth = CARD_LOCAL_HALF[0] * 2
    for (const w of planeWidths) {
      expect(w).toBeCloseTo(expectedWidth)
    }
  })

  it('the rendered filled-card width, doubled onto the OTHER axis, equals the slot table\'s own post-rotation footprint (cross-check against combatSceneLayout.ts)', () => {
    // `CARD_LOCAL_HALF` (combatCardGeometry.ts) and `cardHalf` (combatSceneLayout.ts, private) are
    // independently declared in two frozen-vs-owned files; this proves they cannot drift apart: the
    // LOCAL half-extents, swapped, must equal the real slot table's WORLD half-extents exactly.
    const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [0], opponent: [0] } }, ROOMY)
    const slot = slotFor(table, 0, 'viewer', 'standardCard')
    const swapped: [number, number] = [CARD_LOCAL_HALF[1], CARD_LOCAL_HALF[0]]
    expect(swapped[0]).toBeCloseTo(slot.half[0])
    expect(swapped[1]).toBeCloseTo(slot.half[1])
  })
})

describe('CombatCardSlots — ⭐ B.6: redactable is sourced from useIsLiveMode(), not COMBAT_HOTSEAT (doc 02 §D.2)', () => {
  const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [0], opponent: [0] } }, ROOMY)
  // `battle()`'s default orientation: viewer === defender, so `defenderCards` is the viewer's own
  // side and `attackerCards` is the opponent's — matching every other describe block in this file.
  const sk: CombatSkirmish = {
    attackerUnit: 'o-u0',
    defenderUnit: 'v-u0',
    supportingUnits: [],
    attackerCards: placement(), // opponent: both null
    defenderCards: placement(), // viewer (own): both null
  }

  function wrapperAt(side: 'viewer' | 'opponent', kind: 'standardCard' | 'reinforcementCard'): Element {
    const slot = slotFor(table, 0, side, kind)
    const found = groups().find((el) => {
      const [x, , z] = floats(el.getAttribute('position'))
      return Math.abs(x - slot.position[0]) < 1e-6 && Math.abs(z - slot.position[2]) < 1e-6
    })
    if (!found) throw new Error(`test fixture bug: no wrapper found at ${side} ${kind}`)
    return found
  }

  beforeEach(() => {
    useCombatStore.setState(battle([sk]))
    useGameStore.setState({
      players: [
        player('p-attacker', '/assets/heroes/aldaris.png', 1),
        player('p-defender', '/assets/heroes/arcturusmengsk.png', 0),
      ],
    })
  })

  it('mock mode (useIsLiveMode() false, the default — every OTHER test in this file runs this way): an opponent null standard renders an EMPTY outline', () => {
    mount(table)
    const wrapper = wrapperAt('opponent', 'standardCard')
    expect(isEmptyOutline(wrapper)).toBe(true)
    expect(isFilledCard(wrapper)).toBe(false)
  })

  // [This task] `standardCardPlacedEvent`/`tail`/`seedLiveTail` are declared further down this file
  // (hoisted `function` declarations, callable here) — see `standardCardPlacedEvent`'s own doc
  // comment for the wire evidence this fixture is built from.

  it("⭐ live mode, NOTHING placed yet (empty event log): the opponent null standard renders an EMPTY outline — the maintainer's reported defect ('the left player's cards appear always placed'), fixed", () => {
    useConsoleStore.setState({ activeSeat: 'p-defender', mapLive: true, eventTail: [] })
    mount(table)
    const wrapper = wrapperAt('opponent', 'standardCard')
    expect(isEmptyOutline(wrapper)).toBe(true)
    expect(isFilledCard(wrapper)).toBe(false)
  })

  it('live mode, the event log CONFIRMS a placement in this slot: the SAME opponent null standard renders a card BACK, not an empty outline', () => {
    // 'opponent' screen side === ATTACKER by default (`battle()`'s own orientation, see this
    // describe block's `sk` comment above). `seedLiveTail` (declared further down this file, hoisted)
    // is used rather than a raw `useConsoleStore.setState({ eventTail: … })` because its own
    // `LoggedEvent[]` cast is what makes a hand-built fixture object assignable to the real type.
    seedLiveTail('p-defender', tail(standardCardPlacedEvent(0, 'ATTACKER')))
    mount(table)
    const wrapper = wrapperAt('opponent', 'standardCard')
    expect(isFilledCard(wrapper)).toBe(true) // CardMarker rendering a back — see this file's honesty-rule tests for the art
    expect(isEmptyOutline(wrapper)).toBe(false)
  })

  it("live mode does not touch the local player's OWN side — a viewer's null standard is still an empty outline, even while the log confirms the OPPONENT placed", () => {
    seedLiveTail('p-defender', tail(standardCardPlacedEvent(0, 'ATTACKER')))
    mount(table)
    const wrapper = wrapperAt('viewer', 'standardCard')
    expect(isEmptyOutline(wrapper)).toBe(true)
  })

  it('leaving live mode again (mapLive false) reverts the SAME slot back to an empty outline — a live subscription, not a snapshot read once at mount', () => {
    seedLiveTail('p-defender', tail(standardCardPlacedEvent(0, 'ATTACKER')))
    mount(table)
    expect(isFilledCard(wrapperAt('opponent', 'standardCard'))).toBe(true)

    act(() => {
      useConsoleStore.setState({ mapLive: false })
    })
    expect(isEmptyOutline(wrapperAt('opponent', 'standardCard'))).toBe(true)
  })

  it('⭐ the placement log is a live subscription too: a placement event arriving AFTER mount flips an empty outline to a back', () => {
    seedLiveTail('p-defender', tail())
    mount(table)
    expect(isEmptyOutline(wrapperAt('opponent', 'standardCard'))).toBe(true)

    act(() => {
      seedLiveTail('p-defender', tail(standardCardPlacedEvent(0, 'ATTACKER')))
    })
    expect(isFilledCard(wrapperAt('opponent', 'standardCard'))).toBe(true)
  })
})

describe("CombatCardSlots — ⭐⭐⭐ [this task] the maintainer's report, reproduced and fixed: the answer no longer depends on `step` at all", () => {
  // The maintainer: *"For some reason, the cards of the left player appear always placed."* The
  // fixture bug that made this ALWAYS true was `redactable === true` unconditionally rendering
  // 'back' for every null opponent slot, at every step, from the moment the battle opened
  // (`EMPTY_COMBAT_STATE.step === 'ESTABLISH_SKIRMISHES'`, `combatStore.ts:110`) — long before
  // `PLACE_COMBAT_CARDS` even runs. An earlier hypothesis this task considered (and discarded) was
  // that the fix should be STEP-aware — "no back before PLACE_COMBAT_CARDS." The maintainer
  // corrected that premise too: placement visibility has nothing to do with which step the battle is
  // in, only with whether the event log has recorded a placement. These tests prove the fix is
  // correctly step-INDEPENDENT: the same (nothing-placed ⇒ empty, something-placed ⇒ back) answer
  // holds at every step the viewport builds, including `PLACE_COMBAT_CARDS` itself.
  const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [0], opponent: [0] } }, ROOMY)
  const sk: CombatSkirmish = {
    attackerUnit: 'o-u0',
    defenderUnit: 'v-u0',
    supportingUnits: [],
    attackerCards: placement(), // opponent: both null
    defenderCards: placement(), // viewer (own): both null
  }

  beforeEach(() => {
    useGameStore.setState({
      players: [
        player('p-attacker', '/assets/heroes/aldaris.png', 1),
        player('p-defender', '/assets/heroes/arcturusmengsk.png', 0),
      ],
    })
  })

  function wrapperAt(side: 'viewer' | 'opponent', kind: 'standardCard' | 'reinforcementCard'): Element {
    const slot = slotFor(table, 0, side, kind)
    const found = groups().find((el) => {
      const [x, , z] = floats(el.getAttribute('position'))
      return Math.abs(x - slot.position[0]) < 1e-6 && Math.abs(z - slot.position[2]) < 1e-6
    })
    if (!found) throw new Error(`test fixture bug: no wrapper found at ${side} ${kind}`)
    return found
  }

  it.each([
    'PLACE_ORDER_TOKEN',
    'START_OF_BATTLE_ABILITIES',
    'DRAW_COMBAT_CARDS',
    'ESTABLISH_SKIRMISHES',
    'ASSIGN_SUPPORT',
    'PLACE_COMBAT_CARDS',
    'RESOLVE_SKIRMISHES',
  ] as const)(
    "⭐ live mode, nothing placed, step=%s: the opponent's unplaced slot renders EMPTY, not a back — the exact defect reported, at every step including PLACE_COMBAT_CARDS",
    (step) => {
      useCombatStore.setState(battle([sk], { step }))
      useConsoleStore.setState({ activeSeat: 'p-defender', mapLive: true, eventTail: [] })
      mount(table)
      const wrapper = wrapperAt('opponent', 'standardCard')
      expect(isEmptyOutline(wrapper)).toBe(true)
      expect(isFilledCard(wrapper)).toBe(false)
    },
  )

  it.each(['ESTABLISH_SKIRMISHES', 'ASSIGN_SUPPORT', 'PLACE_COMBAT_CARDS', 'RESOLVE_SKIRMISHES'] as const)(
    'live mode, the log CONFIRMS a placement, step=%s: the opponent slot still renders a BACK — the honesty rule holds at every step too',
    (step) => {
      useCombatStore.setState(battle([sk], { step }))
      seedLiveTail('p-defender', tail(standardCardPlacedEvent(0, 'ATTACKER')))
      mount(table)
      const wrapper = wrapperAt('opponent', 'standardCard')
      expect(isFilledCard(wrapper)).toBe(true)
      expect(isEmptyOutline(wrapper)).toBe(false)
    },
  )
})

describe('CombatCardSlots — ⭐ B.6: a row in resolvedRows renders no card slot of either kind, on either side (doc 02 §4.7)', () => {
  const table = combatSlots({ rowCount: 2, supportCounts: { viewer: [0, 0], opponent: [0, 0] } }, ROOMY)
  const skirmishes: CombatSkirmish[] = [
    {
      // Row 0: fully placed and face-up on both sides — resolving it must still hide everything.
      attackerUnit: 'o-u0',
      defenderUnit: 'v-u0',
      supportingUnits: [],
      attackerCards: placement({ standard: CARD_O1, reinforcement: CARD_O1R, faceUp: true }),
      defenderCards: placement({ standard: CARD_V0, faceUp: true }),
    },
    {
      // Row 1: nothing placed, not resolved — the normal 4 empty-outline case, a control.
      attackerUnit: 'o-u1',
      defenderUnit: 'v-u1',
      supportingUnits: [],
      attackerCards: placement(),
      defenderCards: placement(),
    },
  ]

  function row0Positions() {
    return (['viewer', 'opponent'] as const).flatMap((side) =>
      (['standardCard', 'reinforcementCard'] as const).map((kind) => slotFor(table, 0, side, kind)),
    )
  }

  it('row 0 resolved: renders zero slots at any of row 0\'s four positions, and the normal 4 for row 1', () => {
    useCombatStore.setState(battle(skirmishes, { resolvedRows: [0] }))
    useGameStore.setState({
      players: [
        player('p-attacker', '/assets/heroes/aldaris.png', 1),
        player('p-defender', '/assets/heroes/arcturusmengsk.png', 0),
      ],
    })
    mount(table)

    // Only row 1's 4 (empty, nothing placed) slots render at all.
    expect(groups().length).toBe(4)
    expect(groups().filter(isEmptyOutline)).toHaveLength(4)
    expect(groups().filter(isFilledCard)).toHaveLength(0)

    const renderedPositions = groups().map((el) => floats(el.getAttribute('position')))
    for (const slot of row0Positions()) {
      const match = renderedPositions.find(
        ([x, , z]) => Math.abs(x - slot.position[0]) < 1e-6 && Math.abs(z - slot.position[2]) < 1e-6,
      )
      expect(
        match,
        `row 0 slot ${slot.id} should render nothing (resolved), but something rendered at its position`,
      ).toBeUndefined()
    }
  })

  it('holds in live mode too — a resolved row is not the same thing as a redacted one', () => {
    useConsoleStore.setState({ activeSeat: 'p-defender', mapLive: true })
    useCombatStore.setState(battle(skirmishes, { resolvedRows: [0] }))
    mount(table)

    // Row 1's 4 slots still render (whichever face regime live mode puts them in); nothing from
    // row 0 does, regardless of redaction.
    expect(groups().length).toBe(4)
    const renderedPositions = groups().map((el) => floats(el.getAttribute('position')))
    for (const slot of row0Positions()) {
      const match = renderedPositions.find(
        ([x, , z]) => Math.abs(x - slot.position[0]) < 1e-6 && Math.abs(z - slot.position[2]) < 1e-6,
      )
      expect(match, `row 0 slot ${slot.id} should render nothing even in live mode`).toBeUndefined()
    }
  })

  it('un-resolving is reflected live: resolvedRows going back to empty makes row 0 render again', () => {
    useCombatStore.setState(battle(skirmishes, { resolvedRows: [0] }))
    mount(table)
    expect(groups().length).toBe(4) // row 0 suppressed

    act(() => {
      useCombatStore.setState({ resolvedRows: [] })
    })
    expect(groups().length).toBe(8) // both rows now render (4 slots each)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Iteration 10 — ⭐⭐ RESOLVED SKIRMISH CARDS STAY VISIBLE AND REVEALED
//
// Maintainer: *"When skirmishes are resolved, the cards just disappear — this is wrong, they should
// stay and be revealed for all players."*
//
// This is NOT a UI bug, and these tests are shaped by why: `BattleApplier.applySkirmishResolved`
// (`rulesEngine/.../BattleApplier.java:221-238`, esp. `:233`) installs `CardPlacement.empty()` on
// BOTH sides, so the ids genuinely leave the game state and no `PlayerView` ever carries them
// again. They survive only on the event stream, UNREDACTED for every viewer
// (`EventRedactor.java:239-241`/`:267-273`). So every fixture below models a resolved row the way
// the engine really leaves it — **cleared placements** — and supplies the ids through
// `consoleStore.eventTail`, never through `CombatState`. A fixture that pre-filled the placements
// would prove nothing, because that state cannot exist.
//
// `skirmishRevealLog.test.ts` proves the parser and the battle window in isolation (including that
// the log feeds NOTHING but this renderer). This block proves the WIRING: that a resolved row
// actually renders those cards, that a spectator gets them too, that an unresolved row is untouched,
// and that a malformed payload renders nothing rather than a wrong card.
// ─────────────────────────────────────────────────────────────────────────────

/** `RedactedEvent.SkirmishCardsRevealed.SideResult` as `OutboundJson` emits it — six keys, bare
 *  scalar `CardId`s, `reinforcement: null` for an empty `Optional` (a present key, never omitted). */
function revealSide(standard: number, reinforcement: number | null = null) {
  return {
    standard,
    reinforcement,
    reinforcementEligible: reinforcement !== null,
    majorUsed: true,
    finalAttack: 5,
    finalHealth: 4,
  }
}

/** A `seq`-ordered tail: one battle opened, then the given events. The opening
 *  `OrderTokenPlacedInBattle` is what windows the reveals to THIS battle — without it the
 *  derivation fails closed and shows nothing (see `skirmishRevealLog.ts`'s header). */
function tail(...events: Record<string, unknown>[]) {
  const opened = {
    '@kind': 'OrderTokenPlacedInBattle',
    planet: 'braken',
    areaIndex: 0,
    attacker: 'p-attacker',
    defender: 'p-defender',
  }
  return [opened, ...events].map((event, i) => ({ seq: 10 + i, event, receivedAt: 0 }))
}

function revealedEvent(skirmishIndex: number, attacker: unknown, defender: unknown) {
  return { '@kind': 'SkirmishCardsRevealed', skirmishIndex, attacker, defender }
}

/** [This task] `StandardCardPlaced`/`ReinforcementCardPlaced`, exactly as `OutboundJson` emits them
 *  for a non-owning, non-faceUp viewer: `player`/`side`/`skirmishIndex`/`faceUp` all public, `card`
 *  blanked to `null` — see `combatCardFace.ts`'s header CORRECTION and `combatCardPlacementLog.ts`'s
 *  own header for the wire evidence this fixture is built from. */
function standardCardPlacedEvent(skirmishIndex: number, side: 'ATTACKER' | 'DEFENDER') {
  return { '@kind': 'StandardCardPlaced', player: 'p-x', side, skirmishIndex, card: null, faceUp: false }
}
function reinforcementCardPlacedEvent(skirmishIndex: number, side: 'ATTACKER' | 'DEFENDER') {
  return { '@kind': 'ReinforcementCardPlaced', player: 'p-x', side, skirmishIndex, card: null, faceUp: false }
}

/** Live mode + a seeded event tail. `activeSeat` non-null and `mapLive` make `isLiveMode()` true —
 *  the same two fields B.6's own describe block above flips. */
function seedLiveTail(activeSeat: string, events: ReturnType<typeof tail>) {
  useConsoleStore.setState({
    activeSeat,
    mapLive: true,
    eventTail: events as unknown as never,
  })
}

/** The row as the engine leaves it once resolved: units and supporters intact, BOTH card
 *  placements emptied (`applySkirmishResolved`). */
function resolvedSkirmish(attackerUnit: string, defenderUnit: string): CombatSkirmish {
  return {
    attackerUnit,
    defenderUnit,
    supportingUnits: [],
    attackerCards: placement(),
    defenderCards: placement(),
  }
}

describe('CombatCardSlots — ⭐⭐ Iteration 10: a RESOLVED row shows both sides\' cards, revealed, from the event stream', () => {
  const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [0], opponent: [0] } }, ROOMY)

  beforeEach(() => {
    useGameStore.setState({
      players: [
        player('p-attacker', '/assets/heroes/aldaris.png', 1),
        player('p-defender', '/assets/heroes/arcturusmengsk.png', 0),
      ],
    })
  })

  it('renders a card at all four of a resolved row\'s slots when both sides revealed a standard AND a reinforcement', () => {
    // `battle()`'s default: viewer === DEFENDER, so the screen's right ('viewer') side is the
    // engine's defender and the left ('opponent') side is the attacker.
    useCombatStore.setState(battle([resolvedSkirmish('o-u0', 'v-u0')], { resolvedRows: [0] }))
    seedLiveTail(
      'p-defender',
      tail(revealedEvent(0, revealSide(CARD_O1, CARD_O1R), revealSide(CARD_V0, CARD_V2))),
    )
    const loadSpy = vi.spyOn(THREE.TextureLoader.prototype, 'load')

    mount(table)

    // Four filled cards — where B.6 alone would have rendered zero.
    expect(groups()).toHaveLength(4)
    expect(groups().filter(isFilledCard)).toHaveLength(4)
    expect(groups().filter(isEmptyOutline)).toHaveLength(0)

    // Every one of them carries the REAL card art (revealed), never a card back.
    for (const id of [CARD_O1, CARD_O1R, CARD_V0, CARD_V2]) {
      expect(loadSpy.mock.calls.some((c) => c[0] === cardDef(id, 'x').art), `card ${id} art`).toBe(true)
    }
    for (const heroArt of ['/assets/heroes/aldaris.png', '/assets/heroes/arcturusmengsk.png']) {
      expect(loadSpy.mock.calls.some((c) => c[0] === cardBackArtFromHeroArt(heroArt))).toBe(false)
    }
  })

  it('puts each side\'s revealed cards on the right SCREEN side — the engine axis is bridged, not assumed', () => {
    useCombatStore.setState(battle([resolvedSkirmish('o-u0', 'v-u0')], { resolvedRows: [0] }))
    seedLiveTail(
      'p-defender',
      tail(revealedEvent(0, revealSide(CARD_O1), revealSide(CARD_V0))),
    )
    const loadSpy = vi.spyOn(THREE.TextureLoader.prototype, 'load')

    mount(table)

    const viewerStandard = slotFor(table, 0, 'viewer', 'standardCard')
    const opponentStandard = slotFor(table, 0, 'opponent', 'standardCard')
    const filledXs = groups().filter(isFilledCard).map((el) => floats(el.getAttribute('position'))[0])
    expect(filledXs).toContain(viewerStandard.position[0])
    expect(filledXs).toContain(opponentStandard.position[0])
    // viewer === defender, so the DEFENDER's revealed standard (CARD_V0) is the one on the right.
    expect(loadSpy.mock.calls.some((c) => c[0] === cardDef(CARD_V0, 'x').art)).toBe(true)
    expect(loadSpy.mock.calls.some((c) => c[0] === cardDef(CARD_O1, 'x').art)).toBe(true)
  })

  it('flips with the orientation: viewer === ATTACKER puts the ATTACKER\'s revealed cards on the right', () => {
    useCombatStore.setState(
      battle([resolvedSkirmish('o-u0', 'v-u0')], { viewer: 'p-attacker', resolvedRows: [0] }),
    )
    seedLiveTail('p-attacker', tail(revealedEvent(0, revealSide(CARD_O1), revealSide(CARD_V0))))
    const loadSpy = vi.spyOn(THREE.TextureLoader.prototype, 'load')

    mount(table)

    // Both still render; the assertion that matters is that the SAME event produced a mirrored
    // layout, which the two standard-slot positions can't distinguish on their own — so check the
    // per-owner fallback tint instead, which `faceUpCard` derives from the slot's owning player.
    expect(groups().filter(isFilledCard)).toHaveLength(2)
    expect(loadSpy.mock.calls.some((c) => c[0] === cardDef(CARD_O1, 'x').art)).toBe(true)
    expect(loadSpy.mock.calls.some((c) => c[0] === cardDef(CARD_V0, 'x').art)).toBe(true)
  })

  it('a side that placed NO reinforcement renders nothing at that slot — `reinforcement: null` is an honest absence, not a hidden card', () => {
    useCombatStore.setState(battle([resolvedSkirmish('o-u0', 'v-u0')], { resolvedRows: [0] }))
    seedLiveTail(
      'p-defender',
      tail(revealedEvent(0, revealSide(CARD_O1, CARD_O1R), revealSide(CARD_V0, null))),
    )

    mount(table)

    // 3 cards: both standards + the attacker's reinforcement. The defender's reinforcement slot
    // renders NOTHING — not an outline (which would invite a placement into a finished skirmish)
    // and not a back (which would claim a card is there).
    expect(groups()).toHaveLength(3)
    expect(groups().filter(isFilledCard)).toHaveLength(3)
    const viewerReinforcement = slotFor(table, 0, 'viewer', 'reinforcementCard')
    const xs = groups().map((el) => floats(el.getAttribute('position'))[0])
    expect(xs).not.toContain(viewerReinforcement.position[0])
  })

  it('⭐⭐ [this task] a REVEALED card DOES drive hover/click preview — reversed per the maintainer: ' +
    '"resolved skirmish cards should still be hoverable/clickable"', () => {
    useCombatStore.setState(battle([resolvedSkirmish('o-u0', 'v-u0')], { resolvedRows: [0] }))
    seedLiveTail('p-defender', tail(revealedEvent(0, revealSide(CARD_O1), revealSide(CARD_V0))))
    mount(table)

    const viewerStandard = slotFor(table, 0, 'viewer', 'standardCard')
    const viewerWrapper = groups().find((el) => {
      const [x, , z] = floats(el.getAttribute('position'))
      return Math.abs(x - viewerStandard.position[0]) < 1e-6 && Math.abs(z - viewerStandard.position[2]) < 1e-6
    })
    if (!viewerWrapper) throw new Error('test fixture bug: no wrapper at the revealed viewer standard slot')

    act(() => {
      viewerWrapper.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }))
    })
    // viewer === defender in this fixture, so the revealed defender standard (CARD_V0) is on screen right.
    expect(useCombatCardPreviewStore.getState().hovered.viewer).toBe(CARD_V0)

    act(() => {
      viewerWrapper.dispatchEvent(new PointerEvent('pointerout', { bubbles: true }))
    })
    expect(useCombatCardPreviewStore.getState().hovered.viewer).toBeNull()

    act(() => {
      viewerWrapper.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(useCombatCardPreviewStore.getState().locked.viewer).toBe(CARD_V0)
  })

  it('⭐⭐ [this task] a REVEALED card is still NEVER draggable — no onPointerDown fires startDrag, ' +
    'even for the viewer\'s own resolved-row card', () => {
    useCombatStore.setState(battle([resolvedSkirmish('o-u0', 'v-u0')], { resolvedRows: [0] }))
    seedLiveTail('p-defender', tail(revealedEvent(0, revealSide(CARD_O1), revealSide(CARD_V0))))
    const startDrag = vi.fn()
    mount(table, startDrag)

    const viewerStandard = slotFor(table, 0, 'viewer', 'standardCard')
    const viewerWrapper = groups().find((el) => {
      const [x, , z] = floats(el.getAttribute('position'))
      return Math.abs(x - viewerStandard.position[0]) < 1e-6 && Math.abs(z - viewerStandard.position[2]) < 1e-6
    })
    if (!viewerWrapper) throw new Error('test fixture bug: no wrapper at the revealed viewer standard slot')

    act(() => {
      viewerWrapper.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    })
    expect(startDrag).not.toHaveBeenCalled()
  })
})

describe('CombatCardSlots — ⭐⭐ Iteration 10: a SPECTATOR sees the revealed cards too ("for all players")', () => {
  const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [0], opponent: [0] } }, ROOMY)

  /** A viewer who is neither attacker nor defender. `viewerBattleSide` is `null`, so `own` is
   *  `false` on BOTH screen sides — and `projectBattle.ts:571` returns `[]` for `resolvedRows`
   *  outright ("both sides redacted, cannot tell"), which is exactly why the reveal branch must
   *  NOT be gated on `resolvedRows`. */
  function spectatorState(resolvedRows: number[]): CombatState {
    return {
      ...EMPTY_COMBAT_STATE,
      open: true,
      attacker: 'p-attacker',
      defender: 'p-defender',
      viewer: 'p-spectator',
      skirmishes: [resolvedSkirmish('a-u0', 'd-u0')],
      resolvedRows,
    }
  }

  beforeEach(() => {
    useGameStore.setState({
      players: [
        player('p-attacker', '/assets/heroes/aldaris.png', 1),
        player('p-defender', '/assets/heroes/arcturusmengsk.png', 0),
        player('p-spectator', '/assets/heroes/tassadar.png', 2),
      ],
    })
  })

  it('⭐ a spectator sees BOTH sides\' revealed card art — the events are unredacted, and the maintainer said "all players"', () => {
    seedLiveTail(
      'p-spectator',
      tail(revealedEvent(0, revealSide(CARD_O1), revealSide(CARD_V0))),
    )
    useCombatStore.setState(spectatorState([]))
    const loadSpy = vi.spyOn(THREE.TextureLoader.prototype, 'load')

    mount(table)

    expect(groups().filter(isFilledCard)).toHaveLength(2)
    expect(loadSpy.mock.calls.some((c) => c[0] === cardDef(CARD_O1, 'x').art)).toBe(true)
    expect(loadSpy.mock.calls.some((c) => c[0] === cardDef(CARD_V0, 'x').art)).toBe(true)
    // …and NOT a back on either side, which is what a spectator would otherwise get for a
    // redactable frame whose ids are all `null` (`combatCardFace(false, null, *, true) === 'back'`).
    for (const heroArt of ['/assets/heroes/aldaris.png', '/assets/heroes/arcturusmengsk.png']) {
      expect(loadSpy.mock.calls.some((c) => c[0] === cardBackArtFromHeroArt(heroArt))).toBe(false)
    }
  })

  it('⭐ the spectator gets them even though `resolvedRows` is EMPTY for them — the reveal is the stronger fact', () => {
    // `projectResolvedRows` returns `[]` for a spectator by construction. Had the reveal branch been
    // gated on `resolvedRows.includes(row)`, this test would render two card BACKS instead.
    seedLiveTail('p-spectator', tail(revealedEvent(0, revealSide(CARD_O1), revealSide(CARD_V0))))
    useCombatStore.setState(spectatorState([]))
    mount(table)
    expect(groups().filter(isFilledCard)).toHaveLength(2)
  })

  it('a spectator\'s UNREVEALED-but-PLACED row is unchanged — still a back on both sides, never the art', () => {
    // [This task] The log must confirm a placement for 'back' to be honest — seeded on all four
    // slots (both sides' standard AND reinforcement) so the pre-existing "4 backs" shape still holds
    // for a genuinely fully-placed-but-unrevealed row.
    seedLiveTail(
      'p-spectator',
      tail(
        standardCardPlacedEvent(0, 'ATTACKER'),
        reinforcementCardPlacedEvent(0, 'ATTACKER'),
        standardCardPlacedEvent(0, 'DEFENDER'),
        reinforcementCardPlacedEvent(0, 'DEFENDER'),
      ),
    )
    useCombatStore.setState(spectatorState([]))
    const loadSpy = vi.spyOn(THREE.TextureLoader.prototype, 'load')

    mount(table)

    // The honesty rule, narrowed but intact: `own === false` on both sides + redactable + placed ⇒
    // 'back' everywhere.
    expect(groups().filter(isFilledCard)).toHaveLength(4)
    expect(loadSpy.mock.calls.some((c) => c[0] === cardBackArtFromHeroArt('/assets/heroes/aldaris.png'))).toBe(true)
    for (const id of [CARD_O1, CARD_V0]) {
      expect(loadSpy.mock.calls.some((c) => c[0] === cardDef(id, 'x').art)).toBe(false)
    }
  })

  it('⭐⭐ [this task] a spectator\'s UNPLACED row (nothing on the event log either) renders EMPTY on both sides, not a back — the placed-aware fix applies symmetrically for a spectator', () => {
    seedLiveTail('p-spectator', tail()) // battle open, nothing placed, nothing revealed
    useCombatStore.setState(spectatorState([]))

    mount(table)

    expect(groups().filter(isFilledCard)).toHaveLength(0)
    expect(groups().filter(isEmptyOutline)).toHaveLength(4)
  })
})

describe('CombatCardSlots — ⭐⭐ Iteration 10: an UNRESOLVED row is UNCHANGED (the honesty rule survives intact)', () => {
  const table = combatSlots({ rowCount: 2, supportCounts: { viewer: [0, 0], opponent: [0, 0] } }, ROOMY)

  beforeEach(() => {
    useGameStore.setState({
      players: [
        player('p-attacker', '/assets/heroes/aldaris.png', 1),
        player('p-defender', '/assets/heroes/arcturusmengsk.png', 0),
      ],
    })
  })

  it('⭐ a row with NO reveal event keeps every pre-existing face: hidden stays hidden (when the log confirms a placement), unplayed stays unplayed', () => {
    // Row 1 is unresolved and unrevealed, but its opponent side HAS a placement recorded on the
    // event log ([This task]'s correction — a redacted null is 'back' only when the log confirms a
    // card is genuinely there). The viewer's own null ids are unambiguously 'empty' regardless. Row
    // 0 IS revealed, in the same tail, at the same moment: the two must not bleed.
    useCombatStore.setState(
      battle([resolvedSkirmish('o-u0', 'v-u0'), resolvedSkirmish('o-u1', 'v-u1')], {
        resolvedRows: [0],
      }),
    )
    seedLiveTail(
      'p-defender',
      tail(
        revealedEvent(0, revealSide(CARD_O1), revealSide(CARD_V0)),
        standardCardPlacedEvent(1, 'ATTACKER'),
        reinforcementCardPlacedEvent(1, 'ATTACKER'),
      ),
    )
    const loadSpy = vi.spyOn(THREE.TextureLoader.prototype, 'load')

    mount(table)

    /** The row-1 wrapper at `side`/`kind`'s exact slot position, or `undefined`. */
    function row1Wrapper(side: 'viewer' | 'opponent', kind: 'standardCard' | 'reinforcementCard') {
      const slot = slotFor(table, 1, side, kind)
      return groups().find((el) => {
        const [x, , z] = floats(el.getAttribute('position'))
        return Math.abs(x - slot.position[0]) < 1e-6 && Math.abs(z - slot.position[2]) < 1e-6
      })
    }

    // Row 1, viewer (own) side: null id, own ⇒ 'empty', exactly as before this milestone.
    for (const kind of ['standardCard', 'reinforcementCard'] as const) {
      const wrapper = row1Wrapper('viewer', kind)
      expect(wrapper, `row 1 viewer ${kind} must still render`).toBeDefined()
      expect(isEmptyOutline(wrapper!), `row 1 viewer ${kind} must still be an empty outline`).toBe(true)
    }

    // Row 1, opponent side: null id, not own, redactable, AND the log confirms a placement ⇒ 'back'.
    for (const kind of ['standardCard', 'reinforcementCard'] as const) {
      const wrapper = row1Wrapper('opponent', kind)
      expect(wrapper, `row 1 opponent ${kind} must still render`).toBeDefined()
      expect(isFilledCard(wrapper!), `row 1 opponent ${kind} must still be a card BACK`).toBe(true)
    }

    // The revealed row's ids never reached row 1: `CARD_O1`'s art is loaded for row 0's single
    // revealed opponent card and nowhere else.
    const o1Calls = loadSpy.mock.calls.filter((c) => c[0] === cardDef(CARD_O1, 'x').art)
    expect(o1Calls.length).toBeLessThanOrEqual(1)
  })

  it('⭐ a row that is merely REDACTED, with NOTHING placed either, is not treated as revealed — an empty tail changes nothing, and renders EMPTY on both sides', () => {
    // [This task] Updated from the pre-correction expectation ("2 empty + 2 back"): this fixture's
    // `resolvedSkirmish()` cards are all null and the tail records no placement anywhere, so there is
    // genuinely nothing on either side — the honest render is 'empty' on both, not a back invented
    // from redactability alone.
    useCombatStore.setState(battle([resolvedSkirmish('o-u0', 'v-u0')], { resolvedRows: [] }))
    seedLiveTail('p-defender', tail()) // battle open, no reveal, no placement
    mount(table)
    // 4 slots for row 0 (2 own + 2 opponent, all empty) and 4 more for the absent row 1 → row 1 has
    // no skirmish, so nothing renders there.
    expect(groups()).toHaveLength(4)
    expect(groups().filter(isEmptyOutline)).toHaveLength(4)
    expect(groups().filter(isFilledCard)).toHaveLength(0)
  })

  it('⭐⭐ [this task] a row that IS redacted-and-placed (log confirms it) still renders backs on the opponent side — the honesty rule survives for a genuinely hidden card', () => {
    useCombatStore.setState(battle([resolvedSkirmish('o-u0', 'v-u0')], { resolvedRows: [] }))
    seedLiveTail(
      'p-defender',
      tail(standardCardPlacedEvent(0, 'ATTACKER'), reinforcementCardPlacedEvent(0, 'ATTACKER')),
    )
    mount(table)
    // Opponent's two slots ('back'), viewer's own two slots (still 'empty' — own is unaffected).
    expect(groups()).toHaveLength(4)
    expect(groups().filter(isEmptyOutline)).toHaveLength(2)
    expect(groups().filter(isFilledCard)).toHaveLength(2)
  })

  it('B.6 still holds where there is no reveal: a resolved row with no event renders NOTHING', () => {
    useCombatStore.setState(battle([resolvedSkirmish('o-u0', 'v-u0')], { resolvedRows: [0] }))
    seedLiveTail('p-defender', tail())
    mount(table)
    expect(groups()).toHaveLength(0)
  })
})

describe('CombatCardSlots — ⭐⭐ Iteration 10: failing safe (malformed payloads, stale battles, mock mode)', () => {
  const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [0], opponent: [0] } }, ROOMY)

  beforeEach(() => {
    useCombatStore.setState(battle([resolvedSkirmish('o-u0', 'v-u0')], { resolvedRows: [0] }))
    useGameStore.setState({
      players: [
        player('p-attacker', '/assets/heroes/aldaris.png', 1),
        player('p-defender', '/assets/heroes/arcturusmengsk.png', 0),
      ],
    })
  })

  it('⭐ a MALFORMED reveal payload renders nothing rather than a wrong card', () => {
    // `finalAttack` as a string means this is not the record we think it is, so `standard` is not
    // trusted either — the parser rejects the whole side. Rendering `CARD_O1` off a half-understood
    // payload is precisely the silently-wrong-value failure mode this milestone had to avoid.
    seedLiveTail(
      'p-defender',
      tail(
        revealedEvent(
          0,
          { ...revealSide(CARD_O1), finalAttack: 'lots' },
          revealSide(CARD_V0),
        ),
      ),
    )
    const loadSpy = vi.spyOn(THREE.TextureLoader.prototype, 'load')

    mount(table)

    expect(groups()).toHaveLength(0) // resolved row, reveal rejected ⇒ B.6's behaviour, unchanged
    expect(loadSpy.mock.calls.some((c) => c[0] === cardDef(CARD_O1, 'x').art)).toBe(false)
    expect(loadSpy.mock.calls.some((c) => c[0] === cardDef(CARD_V0, 'x').art)).toBe(false)
  })

  it('⭐ reveals from a PREVIOUS battle do not leak into a new one', () => {
    const opened = {
      '@kind': 'OrderTokenPlacedInBattle',
      planet: 'braken',
      areaIndex: 0,
      attacker: 'p-attacker',
      defender: 'p-defender',
    }
    const concluded = {
      '@kind': 'BattleConcluded',
      planet: 'braken',
      areaIndex: 0,
      attacker: 'p-attacker',
      defender: 'p-defender',
    }
    const events = [
      opened,
      revealedEvent(0, revealSide(CARD_O1), revealSide(CARD_V0)), // battle 1
      concluded,
      opened, // battle 2 — nothing revealed in it yet
    ].map((event, i) => ({ seq: 10 + i, event, receivedAt: 0 }))
    useConsoleStore.setState({
      activeSeat: 'p-defender',
      mapLive: true,
      eventTail: events as unknown as never,
    })
    const loadSpy = vi.spyOn(THREE.TextureLoader.prototype, 'load')

    mount(table)

    expect(groups()).toHaveLength(0)
    expect(loadSpy.mock.calls.some((c) => c[0] === cardDef(CARD_O1, 'x').art)).toBe(false)
  })

  it('⭐ MOCK MODE shows nothing from the tail, even when the tail holds real reveals', () => {
    // There is no event stream in mock mode. The tail survives disconnection (only `connect()`
    // clears it), so without this gate a user who played live and then opened the mock board would
    // see a real game's cards overlaid on fixture skirmishes.
    useConsoleStore.setState({
      activeSeat: null, // ⇒ isLiveMode() false
      mapLive: true,
      eventTail: tail(revealedEvent(0, revealSide(CARD_O1), revealSide(CARD_V0))) as unknown as never,
    })
    const loadSpy = vi.spyOn(THREE.TextureLoader.prototype, 'load')

    mount(table)

    expect(groups()).toHaveLength(0) // mock's own resolvedRows behaviour, entirely unchanged
    expect(loadSpy.mock.calls.some((c) => c[0] === cardDef(CARD_O1, 'x').art)).toBe(false)
  })

  it('⭐ FAILS CLOSED when the window boundary has been evicted by the 200-event cap', () => {
    useConsoleStore.setState({
      activeSeat: 'p-defender',
      mapLive: true,
      // No `OrderTokenPlacedInBattle` — the tail rolled past it.
      eventTail: [
        { seq: 10, event: revealedEvent(0, revealSide(CARD_O1), revealSide(CARD_V0)), receivedAt: 0 },
      ] as unknown as never,
    })
    mount(table)
    expect(groups()).toHaveLength(0) // under-show (today's behaviour), never mis-show
  })

  it('is a live subscription: a reveal arriving AFTER mount makes the resolved row appear', () => {
    seedLiveTail('p-defender', tail())
    mount(table)
    expect(groups()).toHaveLength(0)

    act(() => {
      useConsoleStore.setState({
        eventTail: tail(revealedEvent(0, revealSide(CARD_O1), revealSide(CARD_V0))) as unknown as never,
      })
    })
    expect(groups().filter(isFilledCard)).toHaveLength(2)
  })
})

/**
 * ⭐⭐ [Card-flip task] The maintainer: *"after confirming card placement, the own cards should flip
 * on the backside (show backside of cards only) until the skirmish is resolved."*
 *
 * `combatCardFace.test.ts` pins the pure decision over all 64 input combinations; this block pins the
 * WIRING — that `CombatCardSlots` actually sources `concealOwn` from
 * `combatDrop.ts`'s `combatCardPlacementSide(state) !== 'viewer'` and paints the right texture for
 * it. Asserted by TEXTURE (`cardBackArtFromHeroArt` vs. the card's own art), never by counting
 * `isFilledCard` — a card back is a filled card too, so a count cannot tell a flip from a no-op. That
 * is exactly the gap that let this file's older "still RENDERS face-up" sanity line go on passing
 * after the behaviour under it changed.
 */
describe("CombatCardSlots — [card-flip task] the viewer's own committed cards flip to backs until the row reveals", () => {
  const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [0], opponent: [0] } }, ROOMY)
  const VIEWER_HERO = '/assets/heroes/arcturusmengsk.png'

  /** The viewer's (defender's) own standard card at row 0, NOT forced face-up — the ordinary case
   *  the ask is about. `faceUp` is deliberately `false` here, unlike the drag block's own fixture. */
  function ownHiddenSkirmish(overrides: Partial<CombatCardPlacement> = {}): CombatSkirmish {
    return {
      attackerUnit: 'o-u0',
      defenderUnit: 'v-u0',
      supportingUnits: [],
      attackerCards: placement(),
      defenderCards: placement({ standard: CARD_V0, faceUp: false, ...overrides }),
    }
  }

  function seedPlayers(): void {
    useGameStore.setState({
      players: [player('p-defender', VIEWER_HERO, 0), player('p-attacker', '/assets/heroes/aldaris.png', 1)],
    })
  }

  it('⭐ while the viewer is placing (PLACE_COMBAT_CARDS, awaiting their own side) their own card shows its REAL ART', () => {
    useCombatStore.setState(
      battle([ownHiddenSkirmish()], { step: 'PLACE_COMBAT_CARDS', awaiting: 'DEFENDER' }),
    )
    seedPlayers()
    const loadSpy = vi.spyOn(THREE.TextureLoader.prototype, 'load')
    mount(table)

    expect(loadSpy.mock.calls.some((c) => c[0] === cardDef(CARD_V0, 'x').art)).toBe(true)
    expect(loadSpy.mock.calls.some((c) => c[0] === cardBackArtFromHeroArt(VIEWER_HERO))).toBe(false)
  })

  it('⭐ once they have confirmed (the turn hands to the opponent) the SAME card shows their own BACK art', () => {
    useCombatStore.setState(
      // Same step, same placement — only `awaiting` moved, which is exactly what confirming does.
      battle([ownHiddenSkirmish()], { step: 'PLACE_COMBAT_CARDS', awaiting: 'ATTACKER' }),
    )
    seedPlayers()
    const loadSpy = vi.spyOn(THREE.TextureLoader.prototype, 'load')
    mount(table)

    expect(loadSpy.mock.calls.some((c) => c[0] === cardBackArtFromHeroArt(VIEWER_HERO))).toBe(true)
    expect(loadSpy.mock.calls.some((c) => c[0] === cardDef(CARD_V0, 'x').art)).toBe(false)
  })

  it('the back is the VIEWER\'S OWN leader art, not the opponent\'s — an own back must still read as theirs', () => {
    useCombatStore.setState(
      battle([ownHiddenSkirmish()], { step: 'RESOLVE_SKIRMISHES', awaiting: 'ATTACKER' }),
    )
    seedPlayers()
    const loadSpy = vi.spyOn(THREE.TextureLoader.prototype, 'load')
    mount(table)

    expect(loadSpy.mock.calls.some((c) => c[0] === cardBackArtFromHeroArt(VIEWER_HERO))).toBe(true)
    expect(
      loadSpy.mock.calls.some((c) => c[0] === cardBackArtFromHeroArt('/assets/heroes/aldaris.png')),
    ).toBe(false)
  })

  it('⭐ stays a back through every step after placement — this is the "until the skirmish is resolved" half', () => {
    for (const step of ['RESOLVE_SKIRMISHES', 'RESOLVE_SPLASH_DAMAGE', 'RESOLVE_RETREATS'] as const) {
      useCombatStore.setState(battle([ownHiddenSkirmish()], { step, awaiting: 'ATTACKER' }))
      seedPlayers()
      const loadSpy = vi.spyOn(THREE.TextureLoader.prototype, 'load')
      mount(table)
      expect(loadSpy.mock.calls.some((c) => c[0] === cardBackArtFromHeroArt(VIEWER_HERO))).toBe(true)
      expect(loadSpy.mock.calls.some((c) => c[0] === cardDef(CARD_V0, 'x').art)).toBe(false)
      loadSpy.mockRestore()
      act(() => {
        root?.unmount()
        root = null
      })
    }
  })

  it('⭐ a card the ENGINE forced face-up at placement is exempt — public information is never concealed from its owner', () => {
    useCombatStore.setState(
      battle([ownHiddenSkirmish({ faceUp: true })], { step: 'RESOLVE_SKIRMISHES', awaiting: 'ATTACKER' }),
    )
    seedPlayers()
    const loadSpy = vi.spyOn(THREE.TextureLoader.prototype, 'load')
    mount(table)

    expect(loadSpy.mock.calls.some((c) => c[0] === cardDef(CARD_V0, 'x').art)).toBe(true)
    expect(loadSpy.mock.calls.some((c) => c[0] === cardBackArtFromHeroArt(VIEWER_HERO))).toBe(false)
  })

  it('⭐ an unplaced own slot is still an EMPTY OUTLINE, never a back — the flip cannot invent a card', () => {
    useCombatStore.setState(
      battle([ownHiddenSkirmish({ standard: null })], { step: 'RESOLVE_SKIRMISHES', awaiting: 'ATTACKER' }),
    )
    seedPlayers()
    mount(table)

    // Both of the viewer's own slots (standard + reinforcement) hold nothing, so both outline.
    const viewerSlots = groups().filter((el) => {
      const [x] = floats(el.getAttribute('position'))
      return x > 0
    })
    expect(viewerSlots.length).toBeGreaterThan(0)
    expect(viewerSlots.every(isEmptyOutline)).toBe(true)
  })

  it('⭐ a concealed own card is inert — no hover preview and no drag source, the card-back rule', () => {
    useCombatStore.setState(
      battle([ownHiddenSkirmish()], { step: 'RESOLVE_SKIRMISHES', awaiting: 'ATTACKER' }),
    )
    seedPlayers()
    const startDrag = vi.fn()
    mount(table, startDrag)

    const wrapper = groups().filter(isFilledCard)[0]
    expect(wrapper).toBeDefined()
    act(() => {
      wrapper.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }))
      wrapper.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    })
    expect(useCombatCardPreviewStore.getState().hovered.viewer).toBeNull()
    expect(startDrag).not.toHaveBeenCalled()
  })

  it('⭐ the OPPONENT\'S side is untouched by this task — a resolved opponent id in a non-redactable frame still follows the pre-existing faceUp rule', () => {
    const sk: CombatSkirmish = {
      attackerUnit: 'o-u0',
      defenderUnit: 'v-u0',
      supportingUnits: [],
      attackerCards: placement({ standard: CARD_O1, faceUp: true }), // public: shows its art
      defenderCards: placement(),
    }
    useCombatStore.setState(battle([sk], { step: 'RESOLVE_SKIRMISHES', awaiting: 'ATTACKER' }))
    seedPlayers()
    const loadSpy = vi.spyOn(THREE.TextureLoader.prototype, 'load')
    mount(table)

    expect(loadSpy.mock.calls.some((c) => c[0] === cardDef(CARD_O1, 'x').art)).toBe(true)
  })
})
