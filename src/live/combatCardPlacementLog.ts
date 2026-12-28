/**
 * combatCardPlacementLog — the **read-only** derivation of "does a card currently occupy this
 * exact slot" out of `consoleStore.eventTail`, scoped to the battle currently on screen. Sibling
 * of `skirmishRevealLog.ts`, built on the identical windowing/parsing/hazard shape; read that
 * file's header first for the pattern this one repeats rather than reinvents.
 */
import { useMemo } from 'react'
import type { LoggedEvent } from 'sc-console/core'
import { useConsoleStore } from '../console/consoleStore'
import type { CombatBattleSide } from '../state/combatTypes'
import { isLiveMode } from './liveMode'
import { withoutUndoneMoves } from './undoneMoves'

/** The wire's `CombatCardSlot` (`../ui-console/src/core/model/enums.ts:9`) — which of a side's two
 *  card slots an event concerns. Declared locally rather than imported for the same package-boundary
 *  discipline every other wire-shaped declaration in this repo follows. */
export type EngineCardSlot = 'STANDARD' | 'REINFORCEMENT'

/** `@kind`s this module folds — every event that can flip whether a slot is occupied. */
const PLACED_KINDS = new Set([
  'StandardCardPlaced',
  'ReinforcementCardPlaced',
  'CombatCardPlacedFromDeck',
])
const UNPLACED_KIND = 'CombatCardUnplaced'
/** Carries no `slot`: only a standard card can come from the deck. */
const RETURNED_TO_DECK_KIND = 'CombatCardReturnedToDeck'

/** The window's opening boundary — see `skirmishRevealLog.ts`'s header for why this specific event
 *  is the only stable per-battle boundary available once `OrderId` is redacted off everything else. */
const BATTLE_OPEN_KIND = 'OrderTokenPlacedInBattle'

/** The shared empty result — a stable identity, so a `useMemo` returning it never re-renders a
 *  consumer that only ever sees "nothing placed" (mock mode, and every pre-battle moment). */
const NO_PLACEMENTS: ReadonlyMap<string, boolean> = new Map()

function key(row: number, side: CombatBattleSide, slot: EngineCardSlot): string {
  return `${row}:${side}:${slot}`
}

/** A wire integer field: finite, safe, and non-negative — a `skirmishIndex` can never be anything
 *  else. Mirrors `skirmishRevealLog.ts#integer`'s exact contract. */
function nonNegativeInteger(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null
}

function engineSide(value: unknown): CombatBattleSide | null {
  return value === 'ATTACKER' || value === 'DEFENDER' ? value : null
}

function engineSlot(value: unknown): EngineCardSlot | null {
  return value === 'STANDARD' || value === 'REINFORCEMENT' ? value : null
}

/** One fold instruction, parsed from a single logged event. `occupied` is the delta this instruction
 *  applies to `(row, side, slot)`: `true` for a placement, `false` for a card taken back. */
export interface PlacementDelta {
  seq: number
  row: number
  side: CombatBattleSide
  slot: EngineCardSlot
  occupied: boolean
}

/**
 * One fold instruction parsed from a single logged event — total: any `LoggedEvent` in, a
 * `PlacementDelta` or `null` out. Never throws, never defaults a malformed field; a payload this
 * module cannot fully validate is dropped rather than guessed at, the same posture
 * `skirmishRevealLog.ts#parseSkirmishCardsRevealed` takes for its own payload.
 */
export function parsePlacementDelta(entry: LoggedEvent): PlacementDelta | null {
  const event = entry?.event
  if (typeof event !== 'object' || event === null) return null
  const kind = (event as Record<string, unknown>)['@kind']
  if (typeof kind !== 'string') return null

  const raw = event as Record<string, unknown>
  const row = nonNegativeInteger(raw.skirmishIndex)
  if (row === null) return null
  const side = engineSide(raw.side)
  if (side === null) return null
  const seq = nonNegativeInteger(entry.seq)
  if (seq === null) return null

  if (PLACED_KINDS.has(kind)) {
    // StandardCardPlaced/CombatCardPlacedFromDeck both occupy the STANDARD slot (`CBT-BG-120`/
    // `BTL-BG-080` — a deck-play IS the mandatory standard, never a reinforcement);
    // ReinforcementCardPlaced occupies REINFORCEMENT (`CBT-BG-130`). Neither event carries an
    // explicit `slot` field on the wire — which slot it is is implied by the event kind itself.
    const slot: EngineCardSlot = kind === 'ReinforcementCardPlaced' ? 'REINFORCEMENT' : 'STANDARD'
    return { seq, row, side, slot, occupied: true }
  }
  if (kind === RETURNED_TO_DECK_KIND) return { seq, row, side, slot: 'STANDARD', occupied: false }
  if (kind === UNPLACED_KIND) {
    const slot = engineSlot(raw.slot)
    if (slot === null) return null
    return { seq, row, side, slot, occupied: false }
  }
  return null
}

/**
 * Every card slot's occupied/unoccupied state for the battle currently open (or, under the
 * terminal latch, the battle most recently open), keyed by `` `${skirmishIndex}:${side}:${slot}`
 * ``.
 */
export function currentBattleCardPlacements(
  events: readonly LoggedEvent[],
): ReadonlyMap<string, boolean> {
  if (events.length === 0) return NO_PLACEMENTS
  const ordered = withoutUndoneMoves([...events].sort((a, b) => a.seq - b.seq))

  let windowStart = -1
  for (let i = ordered.length - 1; i >= 0; i--) {
    if (ordered[i]?.event?.['@kind'] === BATTLE_OPEN_KIND) {
      windowStart = i + 1
      break
    }
  }
  // Fail closed: no boundary, no attribution, nothing known placed.
  if (windowStart < 0) return NO_PLACEMENTS

  const result = new Map<string, boolean>()
  for (let i = windowStart; i < ordered.length; i++) {
    const delta = parsePlacementDelta(ordered[i]!)
    if (delta === null) continue // wrong kind, or malformed — degrade, never throw
    result.set(key(delta.row, delta.side, delta.slot), delta.occupied)
  }
  return result.size === 0 ? NO_PLACEMENTS : result
}

/**
 * Look up whether a slot is occupied, defaulting to `false` (unoccupied) for a key the fold never
 * touched — the same "no news ⇒ unplaced" reading `combatCardFace()`'s `placed` parameter expects.
 */
export function isCardPlaced(
  placements: ReadonlyMap<string, boolean>,
  row: number,
  side: CombatBattleSide,
  slot: EngineCardSlot,
): boolean {
  return placements.get(key(row, side, slot)) ?? false
}

/** The React seam: the current battle's occupied-slot map, or the empty map outside live mode. */
export function useCurrentBattleCardPlacements(): ReadonlyMap<string, boolean> {
  const live = useConsoleStore((s) => isLiveMode({ activeSeat: s.activeSeat, mapLive: s.mapLive }))
  const events = useConsoleStore((s) => s.eventTail)
  return useMemo(() => (live ? currentBattleCardPlacements(events) : NO_PLACEMENTS), [live, events])
}
