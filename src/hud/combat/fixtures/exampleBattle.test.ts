/**
 * exampleBattle.test — the fixture is SELF-CONSISTENT (doc 06 §5, doc 07 §3 E.1; rebuilt for wave 2's
 * item 1 by F.3): `skirmishes.length === skirmishCount(...)`; every unit appears exactly once across
 * staging + front line + supporters (CBT-BG-070); every CardId resolves in the mock catalog; viewer
 * units land at positive x (asserted through `sideOfUnit`/the slot table, not by eyeballing); and
 * (new this wave) nothing is placed at open, and the fixture's own stale `awaiting` does not fool
 * `actingBattleSide`/`actingSide` (doc 09 §1.2 — see the "stale awaiting" describe block below).
 *
 * A fixture that violates one of these produces a layout that looks *almost* right and wastes a
 * review cycle — these assertions are what makes that impossible instead of merely unlikely.
 */
import { describe, expect, it } from 'vitest'
import type { CardId } from '../../../engine/types'
import { mockCatalog } from '../../../engine/fixtures/catalog'
import { mockPlayerView } from '../../../engine/fixtures/playerView'
import {
  actingBattleSide,
  actingSide,
  skirmishCount,
  sideOfUnit,
  supportersBySide,
} from '../../../state/combatModel'
import {
  combatCameraDistance,
  combatPanLimit,
  combatSlots,
  SUPPORT_PITCH,
} from '../combatSceneLayout'
import { combatCardPlacementSide } from '../combatDrop'
import { COMBAT_STEP6_FIRST_PLACER } from '../combatTypes'
import type { CombatSide, CombatSlotTable, CombatState, CombatUnit } from '../combatTypes'
import { EXAMPLE_BATTLE, EXAMPLE_BATTLE_ATTACKER_VIEW, EXAMPLE_BATTLE_WIDE } from './exampleBattle'

/** An aspect wide enough that nothing has to move closer together. */
const ROOMY = 8

// ---------------------------------------------------------------------------------------------
// A.3 availability probe — combatSceneLayout.ts's functions may still be `throw new Error('not
// implemented: A.3')` depending on scheduling (doc 08 §4 warns E.1 may start before A.3 lands).
// Computed once, at module load, so every guarded test below can decide without re-probing.
// ---------------------------------------------------------------------------------------------
let a3Available = true
try {
  combatSlots({ rowCount: 1, supportCounts: { viewer: [0], opponent: [0] } }, ROOMY)
} catch (err) {
  if (err instanceof Error && err.message.includes('not implemented: A.3')) {
    a3Available = false
  } else {
    throw err
  }
}
const a3It = a3Available ? it : it.skip

function unitsByOwner(state: CombatState, owner: string): CombatUnit[] {
  return Object.values(state.units).filter((u) => u.owner === owner)
}

/** Every unit id the fixture references anywhere: staging (both sides) + every skirmish's front
 *  line + every skirmish's supporters. Wave 2 (item 1): for both fixtures at open, this is exactly
 *  `staging.viewer + staging.opponent` — every front line and every supporter list is empty — but
 *  the function still walks all three buckets so it keeps failing loudly if that ever stops holding. */
function allReferencedUnitIds(state: CombatState): string[] {
  const ids: string[] = [...state.staging.viewer, ...state.staging.opponent]
  for (const sk of state.skirmishes) {
    // `attackerUnit`/`defenderUnit` are `string | null` (doc 09 §3.2) — an unpaired row references
    // no unit on that side, and at open EVERY row is unpaired.
    if (sk.attackerUnit !== null) ids.push(sk.attackerUnit)
    if (sk.defenderUnit !== null) ids.push(sk.defenderUnit)
    ids.push(...sk.supportingUnits)
  }
  return ids
}

function layoutInputFor(state: CombatState) {
  const rowCount = state.skirmishes.length
  const supportCounts: Record<CombatSide, number[]> = { viewer: [], opponent: [] }
  for (let row = 0; row < rowCount; row++) {
    const bySide = supportersBySide(state, row)
    supportCounts.viewer.push(bySide.viewer.length)
    supportCounts.opponent.push(bySide.opponent.length)
  }
  return { rowCount, supportCounts }
}

const ASPECT_16_9 = 16 / 9

function panLimitFor(state: CombatState): number {
  const table: CombatSlotTable = combatSlots(layoutInputFor(state), ROOMY)
  const distance = combatCameraDistance(state.skirmishes.length)
  return combatPanLimit(table.halfExtentX, ASPECT_16_9, distance)
}

/**
 * The supporter count (on one side, in a battle where every row has that many) at which
 * `combatPanLimit` first turns positive, for a battle of `rowCount` rows at `aspect`. Same
 * technique `combatHalfExtent.test.ts`'s D.4 suite uses, so this file's "the wide fixture is wide
 * enough to pan" assertion is a relationship derived from the live geometry constants, never a
 * hardcoded supporter count — a geometry retune (A.3 has already done one) changes the number this
 * returns, not this function's correctness.
 */
function findPanCrossover(rowCount: number, aspect: number): number {
  const distance = combatCameraDistance(rowCount)
  for (let m = 0; m <= 60; m++) {
    const table = combatSlots({
      rowCount,
      supportCounts: { viewer: Array(rowCount).fill(m), opponent: Array(rowCount).fill(0) },
    }, ROOMY)
    if (combatPanLimit(table.halfExtentX, aspect, distance) > 0) return m
  }
  throw new Error(
    'findPanCrossover: combatPanLimit never exceeded 0 for m in [0, 60] — the geometry constants ' +
      'moved far enough that this scan range needs widening, not that the chain is broken.',
  )
}

function maxSupportersInAnyRow(state: CombatState, side: CombatSide): number {
  let max = 0
  for (let row = 0; row < state.skirmishes.length; row++) {
    max = Math.max(max, supportersBySide(state, row)[side].length)
  }
  return max
}

/**
 * Wave 2 (item 1, doc 09 §0): nothing may be placed in either fixture at open, so `combatPanLimit`
 * is `0` for BOTH at rest — see `exampleBattle.ts`'s own wave-2 CORRECTION for the full argument.
 * "Wide" is now a claim about the ROSTER, not the resting state: this builds a test-local variant
 * that pairs the first `rowCount` staged units of each side into the front line and stacks every
 * remaining viewer unit as a row-0 supporter — exactly the shape the pre-wave-2 `EXAMPLE_BATTLE_WIDE`
 * shipped pre-placed, reconstructed here instead of shipped at rest.
 *
 * Built directly as a plain `CombatState`, not driven through `combatStore`'s actions: F.2 (which
 * owns `pairSkirmish`/`confirmPhase`/the store's other new phase actions) had not landed as of this
 * milestone, and even once it has, routing a pure-geometry probe through six confirm-gated turns of
 * store actions would make a one-property assertion depend on five other milestones' code for no
 * benefit — `combatPanLimit` only reads `supportersBySide`, which only reads `supportingUnits` and
 * `owner`, never `attackerUnit`/`defenderUnit`, so pairing the front line here is cosmetic
 * completeness, not something the geometry chain actually needs.
 */
function arrangedForWidthTest(state: CombatState): CombatState {
  const rowCount = state.skirmishes.length
  const viewerIds = state.staging.viewer
  const opponentIds = state.staging.opponent
  const frontlineViewer = viewerIds.slice(0, rowCount)
  const leftoverViewer = viewerIds.slice(rowCount)
  const frontlineOpponent = opponentIds.slice(0, rowCount)

  const skirmishes = state.skirmishes.map((sk, i) => ({
    ...sk,
    attackerUnit: frontlineOpponent[i] ?? null, // OPPONENT is the ATTACKER in both fixtures
    defenderUnit: frontlineViewer[i] ?? null,
    supportingUnits: i === 0 ? leftoverViewer : [],
  }))

  return { ...state, staging: { viewer: [], opponent: [] }, skirmishes }
}

/**
 * CORRECTION (this task, following `combatSceneLayout.ts`'s THIRD/FOURTH-PASS support-slot-footprint
 * fix). `arrangedForWidthTest` above deliberately STACKS every leftover unit into row 0 — the right
 * shape for stress-testing "how wide can a row get", which is what `EXAMPLE_BATTLE_WIDE`'s own test
 * needs. Reusing that same worst-case-stacking construction on `EXAMPLE_BATTLE`'s much smaller roster
 * to argue "and see, a ROUTINE battle never needs to pan" quietly asserted a stronger claim than that:
 * "even the worst-case concentration of a small battle's leftovers never needs to pan." Once
 * `SUPPORT_PITCH`/`UNIT_SLOT_HALF` carry their real, measured value (they were unmeasured placeholders
 * before — see `combatSceneLayout.ts`'s THIRD PASS), that stronger claim is no longer true: 2 units
 * stacked into one row is now exactly at the live pan crossover for a 3-row battle at 16:9 (solved
 * exactly against the frozen camera in `combatSceneLayout.ts`'s FOURTH PASS — not a rounding accident,
 * and not fixable by picking a different `SUPPORT_PITCH` margin without shrinking the anti-overlap gap
 * to ~2 screen px, i.e. reintroducing the clip this whole fix exists to remove; see that file's own
 * comment for the pixel-level arithmetic).
 *
 * What DOES still hold, and is what a player actually experiences: `arrangementComplete`
 * (`state/combatModel.ts`, ported from `BattleQuery.arrangementComplete`) fixes `skirmishes.length`,
 * not how a player distributes their own leftover units across it — nothing forces them into one row.
 * This variant spreads them round-robin, one per row, instead: the shape a player choosing "support
 * assignment" naturally produces when nothing steers them toward stacking, and the shape
 * `unassignedSupportCandidates` (`BattleQuery.java`) offers with no row preference of its own.
 */
function arrangedNaturallyForWidthTest(state: CombatState): CombatState {
  const rowCount = state.skirmishes.length
  const viewerIds = state.staging.viewer
  const opponentIds = state.staging.opponent
  const frontlineViewer = viewerIds.slice(0, rowCount)
  const leftoverViewer = viewerIds.slice(rowCount)
  const frontlineOpponent = opponentIds.slice(0, rowCount)

  const supportingByRow: string[][] = Array.from({ length: rowCount }, () => [])
  leftoverViewer.forEach((id, i) => {
    supportingByRow[i % rowCount]!.push(id)
  })

  const skirmishes = state.skirmishes.map((sk, i) => ({
    ...sk,
    attackerUnit: frontlineOpponent[i] ?? null,
    defenderUnit: frontlineViewer[i] ?? null,
    supportingUnits: supportingByRow[i]!,
  }))

  return { ...state, staging: { viewer: [], opponent: [] }, skirmishes }
}

describe.each<[string, CombatState]>([
  ['EXAMPLE_BATTLE', EXAMPLE_BATTLE],
  ['EXAMPLE_BATTLE_WIDE', EXAMPLE_BATTLE_WIDE],
])('%s — fixture invariants', (_name, state) => {
  it('every referenced unit id resolves in units, with an owner that is attacker or defender (guards A.1 sideOfUnit/supportersBySide from throwing)', () => {
    for (const id of allReferencedUnitIds(state)) {
      const unit = state.units[id]
      expect(unit, `unit "${id}" must exist in state.units`).toBeDefined()
      expect([state.attacker, state.defender]).toContain(unit.owner)
    }
  })

  it('attacker and defender player ids both resolve in the mock players fixture (so B.6/B.2/C.4 render real colour, name and leader art, not a degraded fallback)', () => {
    const seededIds = mockPlayerView.players.map((p) => p.id as string)
    expect(seededIds).toContain(state.attacker)
    expect(seededIds).toContain(state.defender)
  })

  it('skirmishes.length === skirmishCount(attackerUnits, defenderUnits) — computed, not a literal', () => {
    const attackerUnits = unitsByOwner(state, state.attacker)
    const defenderUnits = unitsByOwner(state, state.defender)
    expect(attackerUnits.length).toBeGreaterThan(0)
    expect(defenderUnits.length).toBeGreaterThan(0)
    expect(state.skirmishes.length).toBe(skirmishCount(attackerUnits, defenderUnits))
  })

  it('every unit declared in units appears exactly once across staging + front line + supporters (CBT-BG-070)', () => {
    const referenced = allReferencedUnitIds(state)
    const declared = Object.keys(state.units)
    for (const id of declared) {
      const occurrences = referenced.filter((x) => x === id).length
      expect(occurrences, `unit "${id}" should appear exactly once, found ${occurrences}`).toBe(1)
    }
    // No id referenced that isn't declared, and no id referenced twice under a different guise.
    expect(referenced.length).toBe(declared.length)
    expect(new Set(referenced).size).toBe(referenced.length)
  })

  it('item 1: nothing is placed — every row is fully unpaired, unsupported and cardless', () => {
    for (const sk of state.skirmishes) {
      expect(sk.attackerUnit).toBeNull()
      expect(sk.defenderUnit).toBeNull()
      expect(sk.supportingUnits).toEqual([])
      for (const placement of [sk.attackerCards, sk.defenderCards]) {
        expect(placement.standard).toBeNull()
        expect(placement.reinforcement).toBeNull()
        expect(placement.faceUp).toBe(false)
      }
    }
  })

  it('item 1: every declared unit sits in its owner\'s staging area', () => {
    for (const id of Object.keys(state.units)) {
      const unit = state.units[id]
      const expectedSide: CombatSide = unit.owner === state.viewer ? 'viewer' : 'opponent'
      expect(state.staging[expectedSide]).toContain(id)
    }
  })

  it('step is ESTABLISH_SKIRMISHES, resolvedRows is empty (doc 09 §3, the flow\'s start)', () => {
    expect(state.step).toBe('ESTABLISH_SKIRMISHES')
    expect(state.resolvedRows).toEqual([])
  })

  it('no CardId appears anywhere in skirmishes; the viewer\'s hand is non-empty (something to drag once step 6 opens)', () => {
    for (const sk of state.skirmishes) {
      for (const placement of [sk.attackerCards, sk.defenderCards]) {
        expect(placement.standard).toBeNull()
        expect(placement.reinforcement).toBeNull()
      }
    }
    expect(state.hands.viewer.length).toBeGreaterThan(0)
  })

  it('every placed and hand CardId resolves in the mock catalog', () => {
    const ids: CardId[] = [...state.hands.viewer]
    for (const sk of state.skirmishes) {
      for (const placement of [sk.attackerCards, sk.defenderCards]) {
        if (placement.standard !== null) ids.push(placement.standard)
        if (placement.reinforcement !== null) ids.push(placement.reinforcement)
      }
    }
    expect(ids.length).toBeGreaterThan(0)
    for (const id of ids) {
      expect(mockCatalog.cards[id], `CardId ${id} should resolve in mockCatalog.cards`).toBeDefined()
    }
  })

  it('the viewer is the DEFENDER, and every viewer-owned unit lands on the viewer side via sideOfUnit (README D3\'s real test — the screen never changes handedness)', () => {
    expect(state.viewer).toBe(state.defender)
    expect(state.viewer).not.toBe(state.attacker)
    for (const id of allReferencedUnitIds(state)) {
      const unit = state.units[id]
      const expectedSide: CombatSide = unit.owner === state.viewer ? 'viewer' : 'opponent'
      expect(sideOfUnit(state, id)).toBe(expectedSide)
    }
  })

  a3It('viewer front-line slots land at positive world x, opponent front-line slots at negative x [A.3]', () => {
    const table = combatSlots(layoutInputFor(arrangedForWidthTest(state)), ROOMY)
    const frontlineSlots = table.slots.filter((s) => s.kind === 'frontline')
    expect(frontlineSlots.length).toBeGreaterThan(0)
    for (const slot of frontlineSlots) {
      if (slot.side === 'viewer') {
        expect(slot.position[0]).toBeGreaterThan(0)
      } else {
        expect(slot.position[0]).toBeLessThan(0)
      }
    }
  })

  a3It('at open, before anything is placed, combatPanLimit is 0 — the board opens unpanned [A.3]', () => {
    expect(panLimitFor(state)).toBe(0)
  })
})

describe('EXAMPLE_BATTLE specifics', () => {
  it('has exactly 3 skirmish rows (doc 07 §7 step 3)', () => {
    expect(EXAMPLE_BATTLE.skirmishes.length).toBe(3)
  })

  it('the viewer staging area holds all 5 viewer units, ready to drag (doc 07 §7 step 5)', () => {
    expect(EXAMPLE_BATTLE.staging.viewer.length).toBe(5)
  })

  it('the opponent staging area holds all 3 opponent units', () => {
    expect(EXAMPLE_BATTLE.staging.opponent.length).toBe(3)
  })

  // CORRECTION (this task — maintainer requirement): `hands.opponent` (DEVIATION 5, wave 2's K.2)
  // is deleted — the hot seat it served no longer exists ("the current player is always on the
  // right"). This test used to also assert `hands.opponent` carried 4 real, catalog-resolving ids
  // for the hot seat to drag; it now only pins the count, which `CombatHands` has always rendered
  // from exclusively — see `CombatHands.test.tsx`'s own honesty-rule test for the render-side
  // guarantee.
  it('opponent hand renders as a count only (4) — no real CardIds behind it any more', () => {
    expect(EXAMPLE_BATTLE.hands.opponentCount).toBe(4)
    expect((EXAMPLE_BATTLE.hands as { opponent?: unknown }).opponent).toBeUndefined()
  })

  it('viewer hand has 5 real CardIds from the mock catalog', () => {
    expect(EXAMPLE_BATTLE.hands.viewer.length).toBe(5)
    for (const id of EXAMPLE_BATTLE.hands.viewer) {
      expect(mockCatalog.cards[id]).toBeDefined()
    }
  })

  it('modules are AIR_SUPPORT only on both sides (item 8, doc 10 §2.8)', () => {
    for (const side of ['viewer', 'opponent'] as const) {
      expect(EXAMPLE_BATTLE.modules[side].length).toBeGreaterThan(0)
      for (const m of EXAMPLE_BATTLE.modules[side]) {
        expect(m.type).toBe('AIR_SUPPORT')
      }
    }
  })

  describe('the fixture\'s own stale `awaiting` does not fool actingBattleSide/actingSide (doc 09 §1.2 — the negative control this fixture exists to ship)', () => {
    it('awaiting is the deliberately stale DEFENDER, not the correct ATTACKER', () => {
      expect(EXAMPLE_BATTLE.awaiting).toBe('DEFENDER')
    })

    it('actingBattleSide/actingSide read ATTACKER/opponent from step alone, despite awaiting saying DEFENDER', () => {
      expect(EXAMPLE_BATTLE.step).toBe('ESTABLISH_SKIRMISHES')
      expect(actingBattleSide(EXAMPLE_BATTLE)).toBe('ATTACKER')
      expect(actingSide(EXAMPLE_BATTLE)).toBe('opponent')
    })

    it('a naive reader of awaiting alone would get this fixture WRONG — proving the control is live, not vacuous', () => {
      expect(EXAMPLE_BATTLE.awaiting).not.toBe(actingBattleSide(EXAMPLE_BATTLE))
    })
  })

  a3It('combatPanLimit === 0 at open — the whole battlefield fits, so the pan rail does not render [A.3]', () => {
    expect(panLimitFor(EXAMPLE_BATTLE)).toBe(0)
  })
})

describe('EXAMPLE_BATTLE_WIDE specifics', () => {
  it('carries a larger viewer roster than EXAMPLE_BATTLE (11 vs 5 units), all staged, none placed', () => {
    expect(EXAMPLE_BATTLE_WIDE.staging.viewer.length).toBe(11)
    expect(EXAMPLE_BATTLE.staging.viewer.length).toBe(5)
    // 3 front-line-eligible + 8 leftover (arrangedForWidthTest stacks the leftover as supporters).
    expect(EXAMPLE_BATTLE_WIDE.staging.viewer.length - EXAMPLE_BATTLE_WIDE.skirmishes.length).toBe(8)
    expect(EXAMPLE_BATTLE_WIDE.skirmishes.every((sk) => sk.supportingUnits.length === 0)).toBe(true)
  })

  it('combatPanLimit === 0 at open, same as EXAMPLE_BATTLE — nothing is placed on either fixture yet', () => {
    expect(panLimitFor(EXAMPLE_BATTLE_WIDE)).toBe(0)
  })

  a3It(
    "once arranged, the wide fixture's roster stacks 8 supporters in one viewer row, past the LIVE pan crossover with margin, and combatPanLimit > 0 — robust to the next geometry retune (doc 07 §8 R1), never a hardcoded count [A.3]",
    () => {
      const arranged = arrangedForWidthTest(EXAMPLE_BATTLE_WIDE)
      const crossover = findPanCrossover(arranged.skirmishes.length, ASPECT_16_9)
      const widest = maxSupportersInAnyRow(arranged, 'viewer')
      expect(widest).toBe(8)
      // "Comfortably past", not flush against it — a small retune should not flip this back to 0.
      expect(widest).toBeGreaterThan(crossover)
      expect(panLimitFor(arranged)).toBeGreaterThan(0)
    },
  )

  a3It(
    // CORRECTION (this task): this test used to claim `combatPanLimit` stays 0 here. It no longer
    // does, and that is the honest result of `combatSceneLayout.ts`'s support-slot footprint fix, not
    // a test that needs to catch up with new behaviour — see `arrangedNaturallyForWidthTest`'s own
    // header comment for the full argument. What's asserted now: the worst-case STACKED arrangement
    // sits (not "was pushed past", sits) exactly at the live crossover, and needs only a SMALL,
    // bounded pan — not the unbounded blowout `EXAMPLE_BATTLE_WIDE`'s own sibling test exercises.
    "EXAMPLE_BATTLE's narrower roster, worst-case STACKED into one row, now sits exactly at the live crossover and needs a small, bounded pan — not zero, and not unbounded [A.3]",
    () => {
      const arranged = arrangedForWidthTest(EXAMPLE_BATTLE)
      const crossover = findPanCrossover(arranged.skirmishes.length, ASPECT_16_9)
      const widest = maxSupportersInAnyRow(arranged, 'viewer')
      // AT the crossover, not past it — this is the edge, not a blowout. If a future retune pushes
      // this to `widest > crossover` by more than one supporter's worth, that is worth a fresh look;
      // this assertion pins it to "right at the line" rather than silently drifting further.
      expect(widest).toBe(crossover)
      const limit = panLimitFor(arranged)
      expect(limit).toBeGreaterThan(0)
      // Bounded: less than the width of a single extra support slot, i.e. a nudge, not a redesign.
      expect(limit).toBeLessThan(SUPPORT_PITCH)
    },
  )

  a3It(
    "EXAMPLE_BATTLE's narrower roster, arranged the way a player actually would (spare units spread across rows, not piled into one), needs NO panning — the invariant the test above used to claim, correctly scoped [A.3]",
    () => {
      const arranged = arrangedNaturallyForWidthTest(EXAMPLE_BATTLE)
      const crossover = findPanCrossover(arranged.skirmishes.length, ASPECT_16_9)
      const widest = maxSupportersInAnyRow(arranged, 'viewer')
      expect(widest).toBeLessThan(crossover)
      expect(panLimitFor(arranged)).toBe(0)
    },
  )
})

// ---------------------------------------------------------------------------------------------
// EXAMPLE_BATTLE_ATTACKER_VIEW (this task) — derived from EXAMPLE_BATTLE with the viewer moved to
// the attacker's seat, to unblock mock-mode step 6 (see exampleBattle.ts's own CORRECTION for the
// full diagnosis). NOT folded into the describe.each above: that block's "the viewer is the
// DEFENDER" test (README D3) is specific to EXAMPLE_BATTLE/EXAMPLE_BATTLE_WIDE and would fail here
// on purpose — this fixture's whole point is the opposite assignment.
// ---------------------------------------------------------------------------------------------
describe('EXAMPLE_BATTLE_ATTACKER_VIEW — derived from EXAMPLE_BATTLE, viewer moved to the attacker seat (this task)', () => {
  it('battle-axis fields (attacker/defender/units/skirmishes/step/awaiting/planetId/areaIndex) are untouched from EXAMPLE_BATTLE', () => {
    expect(EXAMPLE_BATTLE_ATTACKER_VIEW.attacker).toBe(EXAMPLE_BATTLE.attacker)
    expect(EXAMPLE_BATTLE_ATTACKER_VIEW.defender).toBe(EXAMPLE_BATTLE.defender)
    expect(EXAMPLE_BATTLE_ATTACKER_VIEW.units).toBe(EXAMPLE_BATTLE.units)
    expect(EXAMPLE_BATTLE_ATTACKER_VIEW.skirmishes).toEqual(EXAMPLE_BATTLE.skirmishes)
    expect(EXAMPLE_BATTLE_ATTACKER_VIEW.step).toBe(EXAMPLE_BATTLE.step)
    expect(EXAMPLE_BATTLE_ATTACKER_VIEW.awaiting).toBe(EXAMPLE_BATTLE.awaiting)
    expect(EXAMPLE_BATTLE_ATTACKER_VIEW.planetId).toBe(EXAMPLE_BATTLE.planetId)
    expect(EXAMPLE_BATTLE_ATTACKER_VIEW.areaIndex).toBe(EXAMPLE_BATTLE.areaIndex)
    expect(EXAMPLE_BATTLE_ATTACKER_VIEW.resolvedRows).toEqual(EXAMPLE_BATTLE.resolvedRows)
  })

  it('the viewer is the ATTACKER, not the defender — the whole point of this fixture, and EXAMPLE_BATTLE itself is unaffected', () => {
    expect(EXAMPLE_BATTLE_ATTACKER_VIEW.viewer).toBe(EXAMPLE_BATTLE_ATTACKER_VIEW.attacker)
    expect(EXAMPLE_BATTLE_ATTACKER_VIEW.viewer).not.toBe(EXAMPLE_BATTLE_ATTACKER_VIEW.defender)
    expect(EXAMPLE_BATTLE.viewer).toBe(EXAMPLE_BATTLE.defender) // untouched (D3)
  })

  it('every referenced unit resolves, with an owner that is attacker or defender (guards sideOfUnit/supportersBySide from throwing)', () => {
    for (const id of allReferencedUnitIds(EXAMPLE_BATTLE_ATTACKER_VIEW)) {
      const unit = EXAMPLE_BATTLE_ATTACKER_VIEW.units[id]
      expect(unit, `unit "${id}" must exist in units`).toBeDefined()
      expect([EXAMPLE_BATTLE_ATTACKER_VIEW.attacker, EXAMPLE_BATTLE_ATTACKER_VIEW.defender]).toContain(
        unit.owner,
      )
      // Never throws:
      expect(() => sideOfUnit(EXAMPLE_BATTLE_ATTACKER_VIEW, id)).not.toThrow()
    }
  })

  it('every declared unit appears exactly once across staging + front line + supporters (CBT-BG-070), no dangling ids', () => {
    const referenced = allReferencedUnitIds(EXAMPLE_BATTLE_ATTACKER_VIEW)
    const declared = Object.keys(EXAMPLE_BATTLE_ATTACKER_VIEW.units)
    expect(referenced.length).toBe(declared.length)
    expect(new Set(referenced).size).toBe(referenced.length)
    for (const id of declared) expect(referenced).toContain(id)
  })

  it('staging is the exact swap of EXAMPLE_BATTLE.staging, and every unit sits on the staging side sideOfUnit says it should', () => {
    expect(EXAMPLE_BATTLE_ATTACKER_VIEW.staging.viewer).toEqual(EXAMPLE_BATTLE.staging.opponent)
    expect(EXAMPLE_BATTLE_ATTACKER_VIEW.staging.opponent).toEqual(EXAMPLE_BATTLE.staging.viewer)
    for (const id of Object.keys(EXAMPLE_BATTLE_ATTACKER_VIEW.units)) {
      const unit = EXAMPLE_BATTLE_ATTACKER_VIEW.units[id]
      const expectedSide: CombatSide =
        unit.owner === EXAMPLE_BATTLE_ATTACKER_VIEW.viewer ? 'viewer' : 'opponent'
      expect(sideOfUnit(EXAMPLE_BATTLE_ATTACKER_VIEW, id)).toBe(expectedSide)
      expect(EXAMPLE_BATTLE_ATTACKER_VIEW.staging[expectedSide]).toContain(id)
    }
  })

  it('modules are the exact swap of EXAMPLE_BATTLE.modules, and stay race-consistent with the units staged on each screen side', () => {
    expect(EXAMPLE_BATTLE_ATTACKER_VIEW.modules.viewer).toEqual(EXAMPLE_BATTLE.modules.opponent)
    expect(EXAMPLE_BATTLE_ATTACKER_VIEW.modules.opponent).toEqual(EXAMPLE_BATTLE.modules.viewer)
    for (const side of ['viewer', 'opponent'] as const) {
      const raceOnSide = new Set(
        EXAMPLE_BATTLE_ATTACKER_VIEW.staging[side].map(
          (id) => EXAMPLE_BATTLE_ATTACKER_VIEW.units[id].race,
        ),
      )
      for (const m of EXAMPLE_BATTLE_ATTACKER_VIEW.modules[side]) {
        expect(raceOnSide.has(m.race)).toBe(true)
      }
    }
  })

  it("hands.viewer (the attacker's hand) carries real CardIds that resolve in the mock catalog, counted from EXAMPLE_BATTLE.hands.opponentCount", () => {
    expect(EXAMPLE_BATTLE_ATTACKER_VIEW.hands.viewer.length).toBe(EXAMPLE_BATTLE.hands.opponentCount)
    expect(EXAMPLE_BATTLE_ATTACKER_VIEW.hands.viewer.length).toBeGreaterThan(0)
    for (const id of EXAMPLE_BATTLE_ATTACKER_VIEW.hands.viewer) {
      expect(mockCatalog.cards[id], `CardId ${id} should resolve in mockCatalog.cards`).toBeDefined()
    }
  })

  it("hands.opponentCount (the defender's hand, now hidden) is counted from EXAMPLE_BATTLE.hands.viewer's length, with no real ids leaked", () => {
    expect(EXAMPLE_BATTLE_ATTACKER_VIEW.hands.opponentCount).toBe(EXAMPLE_BATTLE.hands.viewer.length)
    expect((EXAMPLE_BATTLE_ATTACKER_VIEW.hands as { opponent?: unknown }).opponent).toBeUndefined()
  })

  it('skirmishes.length still matches skirmishCount(...) — the battle-axis unit counts are unchanged from EXAMPLE_BATTLE', () => {
    const attackerUnits = unitsByOwner(EXAMPLE_BATTLE_ATTACKER_VIEW, EXAMPLE_BATTLE_ATTACKER_VIEW.attacker)
    const defenderUnits = unitsByOwner(EXAMPLE_BATTLE_ATTACKER_VIEW, EXAMPLE_BATTLE_ATTACKER_VIEW.defender)
    expect(EXAMPLE_BATTLE_ATTACKER_VIEW.skirmishes.length).toBe(skirmishCount(attackerUnits, defenderUnits))
  })

  it('nothing is placed — same as EXAMPLE_BATTLE, since skirmishes/step/resolvedRows carried over unchanged', () => {
    for (const sk of EXAMPLE_BATTLE_ATTACKER_VIEW.skirmishes) {
      expect(sk.attackerUnit).toBeNull()
      expect(sk.defenderUnit).toBeNull()
      expect(sk.supportingUnits).toEqual([])
    }
    expect(EXAMPLE_BATTLE_ATTACKER_VIEW.step).toBe('ESTABLISH_SKIRMISHES')
  })

  describe("unblocks the mock-mode step 6 deadlock — this task's diagnosis, pinned", () => {
    function atStep6(state: CombatState): CombatState {
      return { ...state, step: 'PLACE_COMBAT_CARDS', awaiting: COMBAT_STEP6_FIRST_PLACER }
    }

    it('EXAMPLE_BATTLE itself is undriveable at step 6 — the acting side is the opponent, never a drag source (the deadlock)', () => {
      const state = atStep6(EXAMPLE_BATTLE)
      expect(actingBattleSide(state)).toBe(COMBAT_STEP6_FIRST_PLACER)
      expect(actingSide(state)).toBe('opponent')
      expect(combatCardPlacementSide(state)).not.toBe('viewer')
    })

    it("EXAMPLE_BATTLE_ATTACKER_VIEW is genuinely driveable at step 6 — the acting side is the viewer, whose hand has real cards to drag", () => {
      const state = atStep6(EXAMPLE_BATTLE_ATTACKER_VIEW)
      expect(actingBattleSide(state)).toBe(COMBAT_STEP6_FIRST_PLACER)
      expect(actingSide(state)).toBe('viewer')
      expect(combatCardPlacementSide(state)).toBe('viewer')
      expect(state.hands.viewer.length).toBeGreaterThan(0)
    })
  })
})

if (!a3Available) {
  // Not a test — a loud, greppable note in the run output about why the A.3-guarded tests above
  // were skipped, per this milestone's instructions ("say so clearly in your report").
  // eslint-disable-next-line no-console
  console.warn(
    '[exampleBattle.test.ts] combatSceneLayout.ts functions still throw "not implemented: A.3" — ' +
      'positive-x-via-slot-table and combatPanLimit tests were skipped. Re-run once A.3 lands.',
  )
}
