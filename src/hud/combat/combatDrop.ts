/** combatDrop — PURE: which slots are candidates, and what a release does. */
import { focusSupportPosition } from './combatFocusLayout'
import { supportPosition, UNIT_SLOT_HALF, UNIT_SLOT_HALF_Z } from './combatSceneLayout'
import { actingSide, canAct, viewerBattleSide } from '../../state/combatModel'
import type {
  CombatDragPayload,
  CombatSide,
  CombatSlot,
  CombatSlotTable,
  CombatState,
} from './combatTypes'
import type { CardId } from '../../engine/types'
// Read-only: SELECTS from the server's own `legal` via the already-exported
// `matchUnplaceCombatCard` — never re-derives `decideUnplaceCombatCard`'s rule.
//
// ⚠ No `sc-console/core` import here, even for the `Command` type:
// `live/importBoundary.test.ts`'s phase-wide rule forbids `hud/**`/`scene/**` from naming that
// package directly.
import { matchUnplaceCombatCard } from '../../live/commandBridge'

/** `readonly Command[]` — derived, not imported, so this file never names `sc-console/core`
 *  directly (see the import comment above). */
type LegalCommands = Parameters<typeof matchUnplaceCombatCard>[0]

/** Whether `unitId` may be dropped on `slot` at all. */
export type CombatDropGate = (unitId: string, slot: CombatSlot) => boolean

/** What a release resolves to. */
export type CombatRelease =
  /** A unit HIT during `ESTABLISH_SKIRMISHES`: pair `unitId` onto `row`'s own-owner front line
   *  (`combatStore.pairSkirmish`). Same-row no-op is `pairSkirmish`'s own job, not this file's — see
   *  the header. */
  | { kind: 'pair'; unitId: string; row: number }
  /** A unit MISS during `ESTABLISH_SKIRMISHES`, unconditionally (`combatStore.unpairSkirmish`) — see
   *  the header's "front-line drag-origin type gap" section for why this does not need `from.kind`. */
  | { kind: 'unpair'; unitId: string }
  /** A unit HIT over a candidate, in any OTHER phase that offers unit candidates (today: only
   *  `ASSIGN_SUPPORT`). If `from.kind === 'support'` the unit leaves its old row in the SAME store
   *  update — never remove-then-add as two. Kept as the pre-wave-2 name (`assign`, not `pair`) since
   *  it still maps to `combatStore.assignSupport`, a different action from `pairSkirmish`. */
  | { kind: 'assign'; unitId: string; row: number }
  /** A unit MISS outside `ESTABLISH_SKIRMISHES`, having started from a support slot → back to the
   *  staging area (`combatStore.unassignSupport`). */
  | { kind: 'unassign'; unitId: string }
  /** A card HIT during `PLACE_COMBAT_CARDS`: place `cardId` into `row`'s acting-side `slot`
   *  (`combatStore.placeCombatCard`). */
  | { kind: 'placeCard'; cardId: CardId; row: number; slot: 'standard' | 'reinforcement' }
  /** A card MISS having started from an already-placed slot → back to the acting side's hand
   *  (`combatStore.unplaceCombatCard`). A card dragged from the HAND that misses has nowhere to
   *  "return" from (it never left the hand) — that case resolves to `none` below. */
  | { kind: 'returnCard'; row: number; slot: 'standard' | 'reinforcement' }
  /**
   * Released anywhere else. **Silent, no toast**: a miss here means "you released over empty
   * ground", which is not information — the candidate outlines already showed where the drops
   * were.
   */
  | { kind: 'none' }

/**
 * One prospective `support` slot for `row`, on `side` — the position ONE PAST whatever `side`
 * already has there, read off the real table (never re-derived from a separate count).
 */
function prospectiveSupportSlot(
  table: CombatSlotTable,
  row: number,
  side: CombatSlot['side'],
): CombatSlot {
  const existing = table.slots.filter(
    (s) => s.row === row && s.side === side && s.kind === 'support',
  ).length
  return {
    id: `sk${row}-${side}-support-${existing}`,
    row,
    side,
    kind: 'support',
    index: existing,
    position: table.focus
      ? focusSupportPosition(side, existing + 1, existing)
      : supportPosition(table, row, side, existing, existing),
    // Anisotropic, matching `combatSlots`' own `unitHalf` exactly (`combatSceneLayout.ts`'s THIRD
    // PASS) — a prospective slot's outline must have the same shape as the real one it previews, or
    // the candidate outline and the unit that lands in it visibly disagree.
    half: [UNIT_SLOT_HALF, UNIT_SLOT_HALF_Z],
  }
}

/**
 * Which screen side, if any, may drop a card onto a card slot RIGHT NOW — the card payload's
 * analogue of the unit payload's `gate`, and `candidateSlotsFor`'s/`CombatHands.tsx`'s shared
 * answer to "is card placement open at all".
 */
export function combatCardPlacementSide(state: CombatState): CombatSide | null {
  if (state.step === 'PLACE_COMBAT_CARDS') {
    const acting = actingSide(state)
    return acting !== null && canAct(state, acting) ? acting : null
  }
  if (state.step === 'RESOLVE_SKIRMISHES') {
    const viewerSide = viewerBattleSide(state)
    if (viewerSide === null) return null // spectator — never a drag source, either context
    const pending = state.pending
    if (!pending || pending['@kind'] !== 'SkirmishResolution') return null
    return pending.awaitingCancelReplacement.includes(viewerSide) ? 'viewer' : null
  }
  return null
}

/**
 * Mock mode's own-state answer to "is the ordinary step-6 window open for the viewer to drag a
 * placed card OUT of a slot right now" — the coarse, turn/step half of draggability.
 * `CombatCardSlots.tsx` combines this with the SLOT-specific half it already has in hand at the
 * render site (does this exact slot hold the viewer's own, non-deck-drawn card).
 */
export function combatCardUnplaceOpen(state: CombatState): boolean {
  return (
    state.step === 'PLACE_COMBAT_CARDS' && actingSide(state) === 'viewer' && canAct(state, 'viewer')
  )
}

/**
 * Live mode's own answer to the same question `combatCardUnplaceOpen` answers for mock: does the
 * server's own `legal` currently offer `UnplaceCombatCard` for exactly (`row`, `slotKind`)?
 */
export function combatCardUnplaceLegal(
  legal: LegalCommands | null,
  row: number,
  slotKind: 'standard' | 'reinforcement',
): boolean {
  if (!legal) return false
  return (
    matchUnplaceCombatCard(legal, {
      skirmishIndex: row,
      slot: slotKind === 'standard' ? 'STANDARD' : 'REINFORCEMENT',
    }).candidates.length > 0
  )
}

/**
 * The slots a given payload may be dropped on — the search space for `nearestSlot`, filtered
 * *before* the distance test.
 */
export function candidateSlotsFor(
  payload: CombatDragPayload,
  table: CombatSlotTable,
  state: CombatState,
  gate: CombatDropGate,
): CombatSlot[] {
  if (payload.kind === 'combatCard') {
    const acting = combatCardPlacementSide(state)
    if (acting === null) return []
    return table.slots.filter(
      (slot) =>
        (slot.kind === 'standardCard' || slot.kind === 'reinforcementCard') && slot.side === acting,
    )
  }

  // payload.kind === 'combatUnit'
  switch (state.step) {
    case 'ESTABLISH_SKIRMISHES':
      return table.slots.filter((slot) => slot.kind === 'frontline' && gate(payload.unitId, slot))

    case 'ASSIGN_SUPPORT': {
      const acting = actingSide(state)
      if (acting === null) return []
      const candidates: CombatSlot[] = []
      for (let row = 0; row < table.rowCount; row++) {
        if (table.focus && table.focus.row !== row) continue
        const prospective = prospectiveSupportSlot(table, row, acting)
        if (gate(payload.unitId, prospective)) candidates.push(prospective)
      }
      return candidates
    }

    default:
      // PLACE_COMBAT_CARDS / RESOLVE_SKIRMISHES / anything else: a combatUnit payload has
      // nowhere to land — those steps are not about units.
      return []
  }
}

/**
 * Doc 09 §3.3's release table, as one pure decision. `slot` is `nearestSlot`'s answer (`null` =
 * a miss).
 */
export function resolveCombatRelease(
  payload: CombatDragPayload,
  slot: CombatSlot | null,
  state: CombatState,
): CombatRelease {
  if (payload.kind === 'combatCard') {
    if (slot !== null) {
      const cardSlot: 'standard' | 'reinforcement' =
        slot.kind === 'standardCard' ? 'standard' : 'reinforcement'
      // Any OTHER hit (a different slot, or a hand-origin drop) falls through to the
      // unconditional `placeCard` below unchanged — point 2 explains why that stays
      // unconditional rather than being rerouted to `returnCard`.
      if (
        payload.from.kind === 'slot' &&
        payload.from.row === slot.row &&
        payload.from.slot === cardSlot
      ) {
        return { kind: 'none' }
      }
      if (payload.cardId === null) return { kind: 'none' }
      return { kind: 'placeCard', cardId: payload.cardId, row: slot.row, slot: cardSlot }
    }
    // A miss. A card dragged from an already-placed slot returns to the hand; one dragged straight
    // from the hand simply never left it, so there is nothing to undo.
    if (payload.from.kind === 'slot') {
      return { kind: 'returnCard', row: payload.from.row, slot: payload.from.slot }
    }
    return { kind: 'none' }
  }

  // payload.kind === 'combatUnit'
  if (slot !== null) {
    // A hit during ESTABLISH_SKIRMISHES pairs the front line; `combatStore.pairSkirmish` re-derives
    // the unit's CURRENT position from `state` itself, so this needs no `from` at all (see header).
    if (state.step === 'ESTABLISH_SKIRMISHES') {
      return { kind: 'pair', unitId: payload.unitId, row: slot.row }
    }
    // Any other phase offering unit candidates today (ASSIGN_SUPPORT) keeps the pre-wave-2 shape:
    // `combatStore.assignSupport` already does the remove-then-add / same-row no-op in one update.
    return { kind: 'assign', unitId: payload.unitId, row: slot.row }
  }

  // A miss. During ESTABLISH_SKIRMISHES this is UNCONDITIONALLY an unpair attempt — see the header's
  // "front-line drag-origin type gap" section for why `combatStore.unpairSkirmish`'s own no-op
  // absorbs the case where the drag actually started from staging (never paired -> no-op).
  if (state.step === 'ESTABLISH_SKIRMISHES') {
    return { kind: 'unpair', unitId: payload.unitId }
  }
  // Outside that step, where the drag STARTED decides the fallback (unchanged from part one): a
  // support-origin miss returns to staging; anything else (staging-origin, or a phase with no
  // candidates at all) is a silent no-op.
  if (payload.from.kind === 'support') return { kind: 'unassign', unitId: payload.unitId }
  return { kind: 'none' }
}
