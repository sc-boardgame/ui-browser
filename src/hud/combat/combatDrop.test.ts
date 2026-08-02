/**
 * combatDrop.test.ts — Iteration 8 part one, milestone D.2 (doc 04 §4, §6; doc 07 §3's D.2 row).
 *
 * What this file proves:
 *  - `candidateSlotsFor`: viewer-side-only, one prospective slot per row, appended after whatever
 *    that row's viewer side already has (never counting the opponent's supporters), and totally —
 *    `rowCount === 0` returns `[]` without throwing.
 *  - `resolveCombatRelease`: every row of doc 04 §6's release table, including the opponent-side
 *    and `rowCount === 0` cases as MISSES rather than crashes, plus the boundary/between-rows/
 *    asymmetric cases doc 04 §8 names explicitly.
 *  - A negative control: a rule that ignores `side` when building candidates disagrees with the
 *    real one on a stated, non-zero number of cases — proof the side filter is actually load-bearing
 *    and not vacuously true.
 *  - An integration case with `state/combatStore.ts` (A.2, already landed): resolving a hit onto the
 *    row a unit is already in and applying it produces a REFERENTIALLY unchanged store state, not
 *    just a deep-equal one.
 *
 * Doc 08 §5.2 / this suite's sibling `combatSceneLayout.test.ts`'s header record the H5 hazard this
 * follows: Iteration 7 shipped a geometry bug whose fixture only ever exercised the identity case.
 * So `rowCount`, per-row supporter counts and which side/row a payload starts from are varied
 * throughout, not held at one symmetric default.
 */
import { describe, expect, it, vi } from 'vitest'
import {
  COMBAT_SNAP_RADIUS,
  FRONTLINE_X,
  ROW_PITCH,
  SUPPORT_PITCH,
  combatSlots,
  nearestSlot,
  rowZ,
} from './combatSceneLayout'
import { candidateSlotsFor, resolveCombatRelease } from './combatDrop'
import type {
  CombatDragPayload,
  CombatLayoutInput,
  CombatSlot,
  CombatSlotTable,
  CombatUnitDragPayload,
} from './combatTypes'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import type { CombatSkirmish, CombatState, CombatUnit } from './combatTypes'
import type { CardId } from '../../engine/types'

// -------------------------------------------------------------------------------------------
// Helpers
// -------------------------------------------------------------------------------------------

/** [Wave 2, W2.0 skeleton] Typed against the UNIT arm specifically, not the whole union — spreading
 *  a `Partial<CombatDragPayload>` over a union member widens `kind` back to the union and loses the
 *  discriminant. F.4 owns this file and adds a card-payload builder beside this one. */
function payload(overrides: Partial<CombatUnitDragPayload> = {}): CombatUnitDragPayload {
  return {
    kind: 'combatUnit',
    unitId: 'u1',
    from: { kind: 'staging' },
    unitDefId: 'MARINE',
    color: '#ff0000',
    ...overrides,
  }
}

function table(
  rowCount: number,
  viewerCounts: number[] = [],
  opponentCounts: number[] = [],
): CombatSlotTable {
  const input: CombatLayoutInput = {
    rowCount,
    supportCounts: { viewer: viewerCounts, opponent: opponentCounts },
  }
  return combatSlots(input)
}

/** The exact position `candidateSlotsFor` SHOULD produce for row `row` when the viewer side
 *  already has `existing` supporters there — written against the same constants the module itself
 *  imports, since the constants' own correctness is `combatSceneLayout.test.ts`'s job, not this
 *  file's; what THIS file must catch is candidateSlotsFor picking the wrong row/side/index. */
function expectedCandidateX(existing: number): number {
  return FRONTLINE_X + SUPPORT_PITCH * (existing + 1)
}

// -------------------------------------------------------------------------------------------
// candidateSlotsFor
// -------------------------------------------------------------------------------------------

describe('candidateSlotsFor', () => {
  it('returns one viewer-side prospective slot per row when no one has supporters yet', () => {
    const t = table(3)
    const candidates = candidateSlotsFor(payload(), t)

    expect(candidates).toHaveLength(3)
    expect(candidates.every((c) => c.side === 'viewer' && c.kind === 'support')).toBe(true)
    expect(candidates.map((c) => c.row)).toEqual([0, 1, 2])
    for (const c of candidates) {
      expect(c.index).toBe(0)
      expect(c.position[0]).toBeCloseTo(expectedCandidateX(0))
      expect(c.position[2]).toBeCloseTo(rowZ(c.row, 3))
    }
  })

  it('appends after whatever the row already has, per row, independently', () => {
    // Row 0 has 2 viewer supporters already; row 1 has 0; row 2 has 1.
    const t = table(3, [2, 0, 1])
    const candidates = candidateSlotsFor(payload(), t)

    expect(candidates.map((c) => c.index)).toEqual([2, 0, 1])
    expect(candidates[0].position[0]).toBeCloseTo(expectedCandidateX(2))
    expect(candidates[1].position[0]).toBeCloseTo(expectedCandidateX(0))
    expect(candidates[2].position[0]).toBeCloseTo(expectedCandidateX(1))
  })

  it('counts only the VIEWER side, ignoring the opponent supporter count on the same row', () => {
    // Row 0: 1 viewer supporter, 4 opponent supporters. A candidate that (wrongly) counted the
    // opponent's supporters would land at a completely different index/x.
    const t = table(1, [1], [4])
    const candidates = candidateSlotsFor(payload(), t)

    expect(candidates).toHaveLength(1)
    expect(candidates[0].index).toBe(1)
    expect(candidates[0].position[0]).toBeCloseTo(expectedCandidateX(1))
  })

  it('produces candidates for a payload dragged FROM a support row too (bidirectional gesture)', () => {
    const t = table(2, [1, 0])
    const candidates = candidateSlotsFor(payload({ from: { kind: 'support', row: 0 } }), t)
    expect(candidates).toHaveLength(2)
  })

  it('is TOTAL: rowCount === 0 returns [] and does not throw', () => {
    const t = table(0)
    expect(t.rowCount).toBe(0)
    expect(() => candidateSlotsFor(payload(), t)).not.toThrow()
    expect(candidateSlotsFor(payload(), t)).toEqual([])
  })

  it('returns [] for a combatCard payload (fails closed, not open)', () => {
    // [Wave 2, W2.0 skeleton] This case used to fabricate the "hypothetical future kind" with an
    // `as unknown as` cast, because only one kind existed. `'combatCard'` is REAL now (doc 10 §1),
    // so the cast is gone and this is a genuinely-typed payload. F.4 owns this file and replaces
    // this expectation with doc 10 §2.1's card-slot candidates for `PLACE_COMBAT_CARDS`.
    const t = table(3)
    const cardPayload: CombatDragPayload = {
      kind: 'combatCard',
      cardId: 1 as CardId,
      from: { kind: 'hand' },
      art: null,
      color: '#ff0000',
    }
    expect(candidateSlotsFor(cardPayload, t)).toEqual([])
  })
})

// -------------------------------------------------------------------------------------------
// resolveCombatRelease — doc 04 §6's table, row for row
// -------------------------------------------------------------------------------------------

describe('resolveCombatRelease — doc 04 §6 release table', () => {
  it('row 1: a hit assigns to that slot\'s row', () => {
    const slot: CombatSlot = {
      id: 'sk2-viewer-support-0',
      row: 2,
      side: 'viewer',
      kind: 'support',
      index: 0,
      position: [1.05, 0, -1.05],
      half: [0.22, 0.22],
    }
    const result = resolveCombatRelease(payload({ unitId: 'u9' }), slot)
    expect(result).toEqual({ kind: 'assign', unitId: 'u9', row: 2 })
  })

  it('row 1 variant: a hit assigns even when the drag started from ANOTHER support row — the ' +
    'store, not this function, does the remove-then-add', () => {
    const slot: CombatSlot = {
      id: 'sk2-viewer-support-0',
      row: 2,
      side: 'viewer',
      kind: 'support',
      index: 0,
      position: [1.05, 0, -1.05],
      half: [0.22, 0.22],
    }
    const result = resolveCombatRelease(
      payload({ unitId: 'u9', from: { kind: 'support', row: 0 } }),
      slot,
    )
    expect(result).toEqual({ kind: 'assign', unitId: 'u9', row: 2 })
  })

  it('row 2: a miss started from staging snaps back silently (kind: none)', () => {
    const result = resolveCombatRelease(payload({ from: { kind: 'staging' } }), null)
    expect(result).toEqual({ kind: 'none' })
  })

  it('row 3: a miss started from a support row returns to staging (kind: unassign)', () => {
    const result = resolveCombatRelease(
      payload({ unitId: 'u5', from: { kind: 'support', row: 1 } }),
      null,
    )
    expect(result).toEqual({ kind: 'unassign', unitId: 'u5' })
  })

  it('row 4: the opponent\'s half has no candidate slots, so a release there is a plain miss', () => {
    const t = table(3)
    const candidates = candidateSlotsFor(payload(), t)
    // A point sitting exactly where an opponent support slot WOULD be, mirrored across x = 0.
    const opponentPoint = { x: -expectedCandidateX(0), z: rowZ(1, 3) }
    const slot = nearestSlot(opponentPoint, candidates, COMBAT_SNAP_RADIUS)
    expect(slot).toBeNull()

    expect(resolveCombatRelease(payload({ from: { kind: 'staging' } }), slot)).toEqual({
      kind: 'none',
    })
    expect(
      resolveCombatRelease(payload({ unitId: 'u2', from: { kind: 'support', row: 0 } }), slot),
    ).toEqual({ kind: 'unassign', unitId: 'u2' })
  })

  it('row 5: pointercancel / pointer-leaves-window is a miss — same code path as any other null ' +
    'slot, regardless of WHY the slot came back null', () => {
    expect(resolveCombatRelease(payload({ from: { kind: 'staging' } }), null)).toEqual({
      kind: 'none',
    })
  })

  it('rowCount === 0: the whole pipeline is a miss and never throws', () => {
    const t = table(0)
    expect(() => {
      const candidates = candidateSlotsFor(payload(), t)
      const slot = nearestSlot({ x: 0, z: 0 }, candidates, COMBAT_SNAP_RADIUS)
      resolveCombatRelease(payload(), slot)
    }).not.toThrow()

    const candidates = candidateSlotsFor(payload(), t)
    const slot = nearestSlot({ x: 0, z: 0 }, candidates, COMBAT_SNAP_RADIUS)
    expect(slot).toBeNull()
    expect(resolveCombatRelease(payload({ from: { kind: 'staging' } }), slot)).toEqual({
      kind: 'none',
    })
  })

  it('release exactly AT the snap-radius boundary is a hit (nearestSlot uses <=)', () => {
    const t = table(1)
    const candidates = candidateSlotsFor(payload(), t)
    const target = candidates[0]
    // Displace along x only, exactly COMBAT_SNAP_RADIUS away.
    const boundaryPoint = { x: target.position[0] + COMBAT_SNAP_RADIUS, z: target.position[2] }
    const slot = nearestSlot(boundaryPoint, candidates, COMBAT_SNAP_RADIUS)
    expect(slot?.id).toBe(target.id)

    // One float tick beyond the boundary is a miss.
    const justBeyond = { x: target.position[0] + COMBAT_SNAP_RADIUS + 1e-6, z: target.position[2] }
    expect(nearestSlot(justBeyond, candidates, COMBAT_SNAP_RADIUS)).toBeNull()
  })

  it('a release exactly between two rows breaks the tie toward the earlier (farther) row', () => {
    const t = table(2)
    const candidates = candidateSlotsFor(payload(), t)
    const [row0, row1] = candidates
    // Both candidates share the same x (neither row has any supporters yet); a point straight
    // between them in z is equidistant from both.
    expect(row0.position[0]).toBeCloseTo(row1.position[0])
    const midpoint = { x: row0.position[0], z: (row0.position[2] + row1.position[2]) / 2 }
    expect(Math.abs(midpoint.z - row0.position[2])).toBeCloseTo(ROW_PITCH / 2)

    const slot = nearestSlot(midpoint, candidates, COMBAT_SNAP_RADIUS)
    // Tie-break favours the earlier array entry — row 0, per candidateSlotsFor's ascending order.
    expect(slot?.id).toBe(row0.id)

    // Nudged toward row 1 resolves to row 1 instead.
    const towardRow1 = { x: row0.position[0], z: midpoint.z + 0.05 * Math.sign(row1.position[2] - row0.position[2]) }
    const slot2 = nearestSlot(towardRow1, candidates, COMBAT_SNAP_RADIUS)
    expect(slot2?.id).toBe(row1.id)
  })

  it('asymmetric supporter counts: the row with more viewer supporters has a farther-out candidate', () => {
    const t = table(2, [3, 0])
    const candidates = candidateSlotsFor(payload(), t)
    expect(Math.abs(candidates[0].position[0])).toBeGreaterThan(Math.abs(candidates[1].position[0]))

    // A release right at row 0's real (farther-out) candidate position still resolves to row 0,
    // not to row 1's much-closer-to-centre candidate.
    const slot = nearestSlot(
      { x: candidates[0].position[0], z: candidates[0].position[2] },
      candidates,
      COMBAT_SNAP_RADIUS,
    )
    expect(slot?.id).toBe(candidates[0].id)
  })

  it('a unit dragged from a support slot back toward empty ground near staging is a miss -> unassign', () => {
    const t = table(2, [1, 0])
    const candidates = candidateSlotsFor(payload({ from: { kind: 'support', row: 0 } }), t)
    // Far away from every candidate.
    const slot = nearestSlot({ x: 20, z: 20 }, candidates, COMBAT_SNAP_RADIUS)
    expect(slot).toBeNull()
    expect(
      resolveCombatRelease(payload({ unitId: 'u1', from: { kind: 'support', row: 0 } }), slot),
    ).toEqual({ kind: 'unassign', unitId: 'u1' })
  })
})

// -------------------------------------------------------------------------------------------
// Negative control — a rule that ignores `side` when building candidates
// -------------------------------------------------------------------------------------------

/** The WRONG rule: builds a prospective slot for BOTH sides instead of the viewer's alone. If this
 *  agreed with `candidateSlotsFor` everywhere, the side filter would be provably doing nothing. */
function candidateSlotsForIgnoringSide(
  _payload: CombatDragPayload,
  t: CombatSlotTable,
): CombatSlot[] {
  const out: CombatSlot[] = []
  for (const side of ['viewer', 'opponent'] as const) {
    const sign = side === 'viewer' ? 1 : -1
    for (let row = 0; row < t.rowCount; row++) {
      const existing = t.slots.filter(
        (s) => s.row === row && s.side === side && s.kind === 'support',
      ).length
      out.push({
        id: `sk${row}-${side}-support-${existing}-WRONG`,
        row,
        side,
        kind: 'support',
        index: existing,
        position: [sign * expectedCandidateX(existing), 0, rowZ(row, t.rowCount)],
        half: [0.22, 0.22],
      })
    }
  }
  return out
}

describe('negative control: a side-blind candidate rule disagrees on the opponent half', () => {
  it('disagrees on exactly the opponent-side points, and agrees everywhere else tested', () => {
    const rowCount = 3
    const t = table(rowCount)
    const correctCandidates = candidateSlotsFor(payload(), t)
    const wrongCandidates = candidateSlotsForIgnoringSide(payload(), t)

    // A grid spanning both halves of the field across all three rows, plus genuinely empty ground.
    const points: { x: number; z: number }[] = []
    for (let row = 0; row < rowCount; row++) {
      const z = rowZ(row, rowCount)
      points.push({ x: expectedCandidateX(0), z }) // viewer candidate — both rules should hit
      points.push({ x: -expectedCandidateX(0), z }) // opponent candidate — only the wrong rule hits
    }
    points.push({ x: 0, z: 0 }) // empty ground between the sides — both should miss
    points.push({ x: 50, z: 50 }) // far away — both should miss

    let disagreements = 0
    const disagreeingPoints: { x: number; z: number }[] = []
    for (const p of points) {
      const correct = nearestSlot(p, correctCandidates, COMBAT_SNAP_RADIUS)
      const wrong = nearestSlot(p, wrongCandidates, COMBAT_SNAP_RADIUS)
      const correctHit = correct !== null
      const wrongHit = wrong !== null
      if (correctHit !== wrongHit) {
        disagreements++
        disagreeingPoints.push(p)
      }
    }

    // Exactly the 3 opponent-side points disagree (one per row); every viewer-side and empty-ground
    // point agrees. A test that found 0 disagreements here would mean the side filter is inert.
    expect(disagreements).toBe(3)
    expect(disagreeingPoints).toEqual(
      Array.from({ length: rowCount }, (_, row) => ({ x: -expectedCandidateX(0), z: rowZ(row, rowCount) })),
    )
  })
})

// -------------------------------------------------------------------------------------------
// Integration: resolveCombatRelease + state/combatStore.ts — referential no-op on re-drop
// -------------------------------------------------------------------------------------------

function unit(id: string, owner: string): CombatUnit {
  return { id, owner, unitDefId: 'MARINE', race: 'terran', assist: false }
}

function cards() {
  return { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false }
}

function skirmish(supportingUnits: string[] = []): CombatSkirmish {
  return {
    attackerUnit: 'a-front',
    defenderUnit: 'd-front',
    supportingUnits,
    attackerCards: cards(),
    defenderCards: cards(),
  }
}

function miniBattle(): CombatState {
  return {
    ...EMPTY_COMBAT_STATE,
    open: true,
    attacker: 'p1',
    defender: 'p2',
    viewer: 'p2',
    skirmishes: [skirmish(['d-support-0']), skirmish([])],
    units: {
      'a-front': unit('a-front', 'p1'),
      'd-front': unit('d-front', 'p2'),
      'd-support-0': unit('d-support-0', 'p2'),
      'd-staging-0': unit('d-staging-0', 'p2'),
    },
    staging: { viewer: ['d-staging-0'], opponent: [] },
  }
}

describe('integration: resolveCombatRelease feeding state/combatStore.ts', () => {
  const INITIAL_SNAPSHOT = useCombatStore.getState()

  it('re-dropping onto the row a unit is already in is referentially a no-op end to end', () => {
    useCombatStore.setState(INITIAL_SNAPSHOT, true)
    useCombatStore.getState().openCombat(miniBattle())
    const before = useCombatStore.getState()

    const t = table(2, [1, 0])
    // Drag d-support-0 (currently row 0's sole supporter) and release back over row 0's candidate.
    const candidates = candidateSlotsFor(
      payload({ unitId: 'd-support-0', from: { kind: 'support', row: 0 } }),
      t,
    )
    const dropSlot = nearestSlot(
      { x: candidates[0].position[0], z: candidates[0].position[2] },
      candidates,
      COMBAT_SNAP_RADIUS,
    )
    expect(dropSlot?.row).toBe(0)

    const release = resolveCombatRelease(
      payload({ unitId: 'd-support-0', from: { kind: 'support', row: 0 } }),
      dropSlot,
    )
    expect(release).toEqual({ kind: 'assign', unitId: 'd-support-0', row: 0 })

    const listener = vi.fn()
    const unsubscribe = useCombatStore.subscribe(listener)
    if (release.kind === 'assign') {
      useCombatStore.getState().assignSupport(release.unitId, release.row)
    }
    unsubscribe()

    expect(listener).not.toHaveBeenCalled()
    expect(useCombatStore.getState()).toBe(before)
  })

  it('resolving a genuine move (different row) DOES change the store — contrast case', () => {
    useCombatStore.setState(INITIAL_SNAPSHOT, true)
    useCombatStore.getState().openCombat(miniBattle())
    const before = useCombatStore.getState()

    const release = resolveCombatRelease(
      payload({ unitId: 'd-support-0', from: { kind: 'support', row: 0 } }),
      { id: 'sk1-viewer-support-0', row: 1, side: 'viewer', kind: 'support', index: 0, position: [1.55, 0, 0], half: [0.22, 0.22] },
    )
    expect(release).toEqual({ kind: 'assign', unitId: 'd-support-0', row: 1 })

    if (release.kind === 'assign') {
      useCombatStore.getState().assignSupport(release.unitId, release.row)
    }
    const after = useCombatStore.getState()
    expect(after).not.toBe(before)
    expect(after.skirmishes[0].supportingUnits).not.toContain('d-support-0')
    expect(after.skirmishes[1].supportingUnits).toContain('d-support-0')
  })

  it('resolving a miss-from-support and applying unassignSupport moves the unit back to staging', () => {
    useCombatStore.setState(INITIAL_SNAPSHOT, true)
    useCombatStore.getState().openCombat(miniBattle())

    const release = resolveCombatRelease(
      payload({ unitId: 'd-support-0', from: { kind: 'support', row: 0 } }),
      null,
    )
    expect(release).toEqual({ kind: 'unassign', unitId: 'd-support-0' })

    if (release.kind === 'unassign') {
      useCombatStore.getState().unassignSupport(release.unitId)
    }
    const state = useCombatStore.getState()
    expect(state.staging.viewer).toContain('d-support-0')
    expect(state.skirmishes[0].supportingUnits).not.toContain('d-support-0')
  })
})
