import { beforeEach, describe, expect, it } from 'vitest'
import {
  getPlacementGround,
  setPlacementGround,
  usePlacementStore,
  type PendingUnit,
  // [Iteration 11, M7] Added for the appended `'grantedUnit'` block at the bottom of this file.
  type PlacementDrag,
} from './placementStore'

const pending = (over: Partial<Omit<PendingUnit, 'id'>> = {}): Omit<PendingUnit, 'id'> => ({
  unitDefId: 'marine',
  uiPlanetId: 'tarsonis',
  areaIndex: 1,
  world: { x: 3, z: -4 },
  ...over,
})

describe('placementStore drag lifecycle', () => {
  beforeEach(() => {
    usePlacementStore.setState({ drag: null, pending: [] })
    setPlacementGround(null)
  })

  it('starts with no drag and no pending units', () => {
    expect(usePlacementStore.getState().drag).toBeNull()
    expect(usePlacementStore.getState().pending).toEqual([])
  })

  it('startDrag records the whole in-flight descriptor; endDrag clears it', () => {
    const drag = {
      kind: 'unit' as const,
      placedItemId: 'placed-7',
      unitDefId: 'siegetank',
      label: 'Siege Tank',
      origin: { x: 0.25, y: 0.75 },
    }
    usePlacementStore.getState().startDrag(drag)
    expect(usePlacementStore.getState().drag).toEqual(drag)

    usePlacementStore.getState().endDrag()
    expect(usePlacementStore.getState().drag).toBeNull()
  })

  it('a second startDrag replaces the first (one placement in flight at a time)', () => {
    usePlacementStore.getState().startDrag({
      kind: 'unit',
      placedItemId: 'a',
      unitDefId: 'marine',
      label: 'Marine',
      origin: { x: 0, y: 0 },
    })
    usePlacementStore.getState().startDrag({
      kind: 'unit',
      placedItemId: 'b',
      unitDefId: 'ghost',
      label: 'Ghost',
      origin: { x: 1, y: 1 },
    })
    // [Iteration 11, M7] Narrowed on `kind` first: `PlacementDrag` now has a member with no
    // `placedItemId` at all (see the `'grantedUnit'` variant), so the bare field read no longer
    // typechecks against the whole union.
    const drag = usePlacementStore.getState().drag
    expect(drag?.kind === 'unit' ? drag.placedItemId : null).toBe('b')
  })

  it('a worker/transport drag carries a captured cost instead of a unitDefId', () => {
    usePlacementStore.getState().startDrag({
      kind: 'worker',
      placedItemId: 'placed-9',
      label: 'Worker',
      origin: { x: 0.1, y: 0.2 },
      cost: { crystal: 1, gas: 0 },
    })
    const drag = usePlacementStore.getState().drag
    expect(drag?.kind).toBe('worker')
    expect(drag && 'cost' in drag ? drag.cost : undefined).toEqual({ crystal: 1, gas: 0 })
  })
})

describe('placementStore pending units', () => {
  beforeEach(() => {
    usePlacementStore.setState({ drag: null, pending: [] })
  })

  it('addPending returns the generated id and appends an entry carrying it', () => {
    const id = usePlacementStore.getState().addPending(pending())
    const entries = usePlacementStore.getState().pending
    expect(entries).toHaveLength(1)
    expect(entries[0].id).toBe(id)
    expect(entries[0]).toMatchObject(pending())
  })

  it('stores the RAW WORLD ground point unchanged (conversion happens at render time)', () => {
    usePlacementStore.getState().addPending(pending({ world: { x: -12.5, z: 8.25 } }))
    expect(usePlacementStore.getState().pending[0].world).toEqual({ x: -12.5, z: 8.25 })
  })

  it('ids are `pending-<n>`, unique and monotonically increasing — no RNG', () => {
    const a = usePlacementStore.getState().addPending(pending())
    const b = usePlacementStore.getState().addPending(pending())
    const c = usePlacementStore.getState().addPending(pending())
    for (const id of [a, b, c]) expect(id).toMatch(/^pending-\d+$/)
    const n = (id: string) => Number(id.slice('pending-'.length))
    expect(n(b)).toBe(n(a) + 1)
    expect(n(c)).toBe(n(b) + 1)
  })

  it('ids keep increasing across removals (a reused id could reap the wrong entry)', () => {
    const a = usePlacementStore.getState().addPending(pending())
    usePlacementStore.getState().removePending(a)
    const b = usePlacementStore.getState().addPending(pending())
    expect(b).not.toBe(a)
  })

  it('removePending drops exactly the named entry and leaves the rest', () => {
    const a = usePlacementStore.getState().addPending(pending({ unitDefId: 'marine' }))
    const b = usePlacementStore.getState().addPending(pending({ unitDefId: 'ghost' }))
    usePlacementStore.getState().removePending(a)
    const entries = usePlacementStore.getState().pending
    expect(entries.map((e) => e.id)).toEqual([b])
    expect(entries[0].unitDefId).toBe('ghost')
  })

  it('removePending with an unknown id is a no-op', () => {
    usePlacementStore.getState().addPending(pending())
    usePlacementStore.getState().removePending('pending-does-not-exist')
    expect(usePlacementStore.getState().pending).toHaveLength(1)
  })

  it('clearPending drops every entry (the build overlay unmount safety net)', () => {
    usePlacementStore.getState().addPending(pending())
    usePlacementStore.getState().addPending(pending())
    usePlacementStore.getState().clearPending()
    expect(usePlacementStore.getState().pending).toEqual([])
  })

  it('addPending never mutates the previous array (zustand identity change)', () => {
    usePlacementStore.getState().addPending(pending())
    const before = usePlacementStore.getState().pending
    usePlacementStore.getState().addPending(pending())
    expect(usePlacementStore.getState().pending).not.toBe(before)
    expect(before).toHaveLength(1)
  })
})

describe('placement ground ref (deliberately OUTSIDE zustand)', () => {
  beforeEach(() => {
    usePlacementStore.setState({ drag: null, pending: [] })
    setPlacementGround(null)
  })

  it('round-trips the last written value', () => {
    expect(getPlacementGround()).toBeNull()
    setPlacementGround({ x: 1.5, z: -2.5 })
    expect(getPlacementGround()).toEqual({ x: 1.5, z: -2.5 })
    setPlacementGround(null)
    expect(getPlacementGround()).toBeNull()
  })

  it('writing it does NOT touch store state — that is the whole point (no setState per move)', () => {
    const before = usePlacementStore.getState()
    setPlacementGround({ x: 9, z: 9 })
    expect(usePlacementStore.getState()).toBe(before)
  })
})

// ── Iteration 11, M7: the `'grantedUnit'` variant (doc `.../iteration11/03-resolution-kinds/ ─────
//    01-gainUnits.md` §3) ───────────────────────────────────────────────────────────────────────
// Appended block; nothing above is touched.

describe("PlacementDrag 'grantedUnit' (iteration 11 M7)", () => {
  beforeEach(() => {
    usePlacementStore.setState({ drag: null, pending: [] })
  })

  it('round-trips every field, and carries NEITHER a placedItemId NOR a cost', () => {
    const drag: PlacementDrag = {
      kind: 'grantedUnit',
      cardId: 1_000_020,
      optionIndex: 1,
      label: '2× Marine + 1× Siege Tank',
      unitDefIds: ['terran_marine', 'terran_marine', 'terran_siege_tank'],
      origin: { x: 12, y: 34 },
    }
    usePlacementStore.getState().startDrag(drag)
    expect(usePlacementStore.getState().drag).toEqual(drag)

    // The two absences are the design, not an omission: a grant is not paid for, and the staging
    // tile is a `legal`-derived READ with no cart entry behind it — so a rejected submit has
    // nothing to restore. See the variant's own doc comment.
    const stored = usePlacementStore.getState().drag!
    expect('placedItemId' in stored).toBe(false)
    expect('cost' in stored).toBe(false)

    usePlacementStore.getState().endDrag()
    expect(usePlacementStore.getState().drag).toBeNull()
  })

  it('accepts an EMPTY unitDefIds list — an unresolvable model is a real, honest state', () => {
    // No live catalog (or a unit this repo ships no model for) ⇒ no ghost rather than a guessed
    // one. `06-open-questions.md` Q2: never guess a unit type from an option index.
    usePlacementStore.getState().startDrag({
      kind: 'grantedUnit',
      cardId: 1_000_020,
      optionIndex: 0,
      label: 'Option 1',
      unitDefIds: [],
      origin: { x: 0, y: 0 },
    })
    const drag = usePlacementStore.getState().drag
    expect(drag?.kind).toBe('grantedUnit')
    expect(drag?.kind === 'grantedUnit' && drag.unitDefIds).toEqual([])
  })

  it('replaces a build-cart drag, like every other kind (one placement in flight at a time)', () => {
    usePlacementStore.getState().startDrag({
      kind: 'unit',
      placedItemId: 'a',
      unitDefId: 'marine',
      label: 'Marine',
      origin: { x: 0, y: 0 },
    })
    usePlacementStore.getState().startDrag({
      kind: 'grantedUnit',
      cardId: 1_000_021,
      optionIndex: 2,
      label: '1× Zealot',
      unitDefIds: ['protoss_zealot'],
      origin: { x: 1, y: 1 },
    })
    expect(usePlacementStore.getState().drag?.kind).toBe('grantedUnit')
  })
})

// ── Iteration 11, M6b: `'building'`/`'module'` gain `funding` (doc `.../iteration11/
//    03-resolution-kinds/09-purchaseBuildingOrModule.md`) ───────────────────────────────────────
// Appended block; nothing above is touched.

describe("PlacementDrag 'building'/'module' funding fork (iteration 11 M6b)", () => {
  beforeEach(() => {
    usePlacementStore.setState({ drag: null, pending: [] })
  })

  it("a 'building' drag round-trips funding: 'eventCard' alongside its pre-existing fields", () => {
    const drag: PlacementDrag = {
      kind: 'building',
      placedItemId: 'placed-1',
      buildingDefId: 'terran_barracks_2',
      label: 'Barracks',
      origin: { x: 0.2, y: 0.4 },
      cost: { crystal: 2, gas: 0 },
      funding: 'eventCard',
    }
    usePlacementStore.getState().startDrag(drag)
    expect(usePlacementStore.getState().drag).toEqual(drag)
  })

  it("a 'module' drag round-trips funding: 'eventCard' alongside its pre-existing fields", () => {
    const drag: PlacementDrag = {
      kind: 'module',
      placedItemId: 'placed-2',
      moduleDefId: { race: 'terran', type: 'SUPPLY' },
      label: 'Supply Depot',
      origin: { x: 0.5, y: 0.5 },
      cost: { crystal: 0, gas: 0 },
      funding: 'eventCard',
    }
    usePlacementStore.getState().startDrag(drag)
    expect(usePlacementStore.getState().drag).toEqual(drag)
  })

  it("omitting funding on a 'building'/'module' drag is the pre-M6b shape — byte-identical", () => {
    usePlacementStore.getState().startDrag({
      kind: 'building',
      placedItemId: 'placed-3',
      buildingDefId: 'terran_shipyard',
      label: 'Shipyard',
      origin: { x: 0, y: 0 },
      cost: { crystal: 3, gas: 0 },
    })
    const drag = usePlacementStore.getState().drag
    expect(drag && 'funding' in drag).toBe(false)
  })
})
