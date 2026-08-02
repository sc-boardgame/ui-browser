/**
 * exampleBattle.test — the fixture is SELF-CONSISTENT (doc 06 §5, doc 07 §3 E.1):
 * `skirmishes.length === skirmishCount(...)`; every unit appears exactly once across
 * staging + front line + supporters (CBT-BG-070); every CardId resolves in the mock catalog;
 * viewer units land at positive x (asserted through `sideOfUnit`/the slot table, not by eyeballing).
 *
 * A fixture that violates one of these produces a layout that looks *almost* right and wastes a
 * review cycle — these assertions are what makes that impossible instead of merely unlikely.
 */
import { describe, expect, it } from 'vitest'
import type { CardId } from '../../../engine/types'
import { mockCatalog } from '../../../engine/fixtures/catalog'
import { mockPlayerView } from '../../../engine/fixtures/playerView'
import { skirmishCount, sideOfUnit, supportersBySide } from '../../../state/combatModel'
import {
  combatCameraDistance,
  combatPanLimit,
  combatSlots,
} from '../combatSceneLayout'
import type { CombatSide, CombatSlotTable, CombatState, CombatUnit } from '../combatTypes'
import { EXAMPLE_BATTLE, EXAMPLE_BATTLE_WIDE } from './exampleBattle'

// ---------------------------------------------------------------------------------------------
// A.3 availability probe — combatSceneLayout.ts's functions may still be `throw new Error('not
// implemented: A.3')` depending on scheduling (doc 08 §4 warns E.1 may start before A.3 lands).
// Computed once, at module load, so every guarded test below can decide without re-probing.
// ---------------------------------------------------------------------------------------------
let a3Available = true
try {
  combatSlots({ rowCount: 1, supportCounts: { viewer: [0], opponent: [0] } })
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
 *  line + every skirmish's supporters. */
function allReferencedUnitIds(state: CombatState): string[] {
  const ids: string[] = [...state.staging.viewer, ...state.staging.opponent]
  for (const sk of state.skirmishes) {
    // [Wave 2, W2.0 skeleton] `attackerUnit`/`defenderUnit` are now `string | null` — an unpaired
    // row references no unit on that side (doc 09 §3.2). F.3 owns this file and rebuilds both
    // fixtures to the start of a battle, where EVERY front line is null.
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
  const table: CombatSlotTable = combatSlots(layoutInputFor(state))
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
    })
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
    const table = combatSlots(layoutInputFor(state))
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
})

describe('EXAMPLE_BATTLE specifics', () => {
  it('has exactly 3 skirmish rows (doc 07 §7 step 3)', () => {
    expect(EXAMPLE_BATTLE.skirmishes.length).toBe(3)
  })

  it('both front lines are populated in every row', () => {
    for (const sk of EXAMPLE_BATTLE.skirmishes) {
      expect(sk.attackerUnit).toBeTruthy()
      expect(sk.defenderUnit).toBeTruthy()
    }
  })

  it('row 2 shows all three card states (doc 05 §3): a face-up viewer standard card, a missing viewer reinforcement (empty outline), and an opponent side that is null/null so it always renders as backs', () => {
    const row2 = EXAMPLE_BATTLE.skirmishes[2]
    expect(row2.defenderCards.standard).not.toBeNull()
    expect(row2.defenderCards.faceUp).toBe(true)
    expect(row2.defenderCards.reinforcement).toBeNull()
    expect(row2.attackerCards.standard).toBeNull()
    expect(row2.attackerCards.reinforcement).toBeNull()
  })

  it('a supporter is pre-placed before any drag happens, proving supportersBySide splits the flat list', () => {
    const row1Supporters = supportersBySide(EXAMPLE_BATTLE, 1)
    const total = row1Supporters.viewer.length + row1Supporters.opponent.length
    expect(total).toBeGreaterThan(0)
  })

  it('the viewer staging area has a unit left to drag (doc 07 §7 step 5)', () => {
    expect(EXAMPLE_BATTLE.staging.viewer.length).toBeGreaterThan(0)
  })

  it('opponent hand is a count only (4), never real CardIds', () => {
    expect(EXAMPLE_BATTLE.hands.opponentCount).toBe(4)
  })

  it('viewer hand has 5 real CardIds from the mock catalog', () => {
    expect(EXAMPLE_BATTLE.hands.viewer.length).toBe(5)
    for (const id of EXAMPLE_BATTLE.hands.viewer) {
      expect(mockCatalog.cards[id]).toBeDefined()
    }
  })

  a3It('combatPanLimit === 0 — the whole battlefield fits, so the pan rail does not render [A.3]', () => {
    expect(panLimitFor(EXAMPLE_BATTLE)).toBe(0)
  })
})

describe('EXAMPLE_BATTLE_WIDE specifics', () => {
  it('stacks eight supporters in one viewer row', () => {
    const wideRow = EXAMPLE_BATTLE_WIDE.skirmishes.find(
      (sk) => supportersBySide(EXAMPLE_BATTLE_WIDE, EXAMPLE_BATTLE_WIDE.skirmishes.indexOf(sk)).viewer.length === 8,
    )
    expect(wideRow).toBeDefined()
  })

  a3It(
    "the widest row's supporter count sits past the LIVE pan crossover with margin, and combatPanLimit > 0 — robust to the next geometry retune (doc 07 §8 R1), never a hardcoded count [A.3]",
    () => {
      const crossover = findPanCrossover(EXAMPLE_BATTLE_WIDE.skirmishes.length, ASPECT_16_9)
      const widest = maxSupportersInAnyRow(EXAMPLE_BATTLE_WIDE, 'viewer')
      // "Comfortably past", not flush against it — a small retune should not flip this back to 0.
      expect(widest).toBeGreaterThan(crossover)
      expect(panLimitFor(EXAMPLE_BATTLE_WIDE)).toBeGreaterThan(0)
    },
  )

  a3It('EXAMPLE_BATTLE (the default) stays below the same LIVE crossover, so its combatPanLimit is still 0 [A.3]', () => {
    const crossover = findPanCrossover(EXAMPLE_BATTLE.skirmishes.length, ASPECT_16_9)
    const widest = maxSupportersInAnyRow(EXAMPLE_BATTLE, 'viewer')
    expect(widest).toBeLessThan(crossover)
    expect(panLimitFor(EXAMPLE_BATTLE)).toBe(0)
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
