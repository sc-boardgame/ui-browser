/**
 * combatCardPlacementLog — the **read-only** derivation of "does a card currently occupy this
 * exact slot" out of `consoleStore.eventTail`, scoped to the battle currently on screen. Sibling of
 * `skirmishRevealLog.ts`, built on the identical windowing/parsing/hazard shape; read that file's
 * header first for the pattern this one repeats rather than reinvents.
 *
 * ## Why this file exists — the maintainer's correction
 *
 * `combatCardFace.ts`'s honesty rule used to assume that a non-own `cardId === null` on a redactable
 * frame is ALWAYS ambiguous between "not placed" and "placed but redacted," because
 * `PlayerView.of`'s `withoutHiddenBattleCards` nulls a hidden id before `CombatState` ever reaches
 * the client. The maintainer corrected the premise: *"the player IS able to see if the opposite
 * player has placed cards or not — they just cannot see the card's face."*
 *
 * That is true, and provably so, but not from `CombatState` alone — it requires the event stream.
 * Verified against the engine directly, file:line, before a byte of this was written:
 *
 * | Event | Where | What stays public |
 * |---|---|---|
 * | `StandardCardPlaced` | `engine/view/RedactedEvent.java:643-646` | `player`, `side`,
 *   `skirmishIndex`, `faceUp` — only `card` is `Optional<CardId>` |
 * | `ReinforcementCardPlaced` | `RedactedEvent.java:649-652` | same shape as above |
 * | `CombatCardUnplaced` | `RedactedEvent.java:655-658` | `player`, `side`, `skirmishIndex`, `slot`
 *   — only `card` is `Optional<CardId>` |
 * | `CombatCardPlacedFromDeck` | `RedactedEvent.java:666-670` | `player`, `side`, `skirmishIndex` —
 *   only `standardCard` is `Optional<CardId>` (blind draw: hidden from everyone, including the
 *   player who drew it, until reveal) |
 *
 * `engine/view/EventRedactor.java:215-229` confirms which viewers get the `Optional` filled
 * (`placed.player().equals(viewer) || placed.faceUp()`) — a non-owning, non-faceUp viewer still
 * receives the event, just with the id blanked. So the FACT of a placement (which side, which
 * skirmish, which slot) is public to every viewer, always; only the card's IDENTITY is protected,
 * exactly as the maintainer said. The wire mirror (`../ui-console/src/core/model/events.ts:80-83`,
 * `../ui-console/src/core/format/event.ts:418-447`) matches the engine record field-for-field — see
 * this task's own report for the full mirror-accuracy check.
 *
 * `CombatState.skirmishes[i].attackerCards.standard` (the `BattleFrame` PROJECTION) cannot carry
 * this fact — `PlayerView.blanked()` (`engine/view/PlayerView.java:243-248`) nulls BOTH `standard`
 * and `reinforcement` outright for a hidden, non-faceUp placement, keeping only `standardFromDeck`
 * (not a general "something is placed" signal — see that method's own comment). So the fact has to
 * be reconstructed by folding the placement/unplacement EVENTS, which is what this module does.
 *
 * ## ⚠⚠ THE HAZARD — identical to `skirmishRevealLog.ts`'s, restated for this module
 *
 * This module is **pure** (`(events) → Map`), has **no store of its own**, and is consumed by
 * exactly one file: `hud/combat/CombatCardSlots.tsx`, which reads the resulting boolean and passes
 * it into `combatCardFace()`'s `placed` parameter — never into `combatStore`, never into a gesture,
 * gate, or projection. `combatCardPlacementLog.test.ts`'s own guard block pins this the same way
 * `skirmishRevealLog.test.ts`'s does for its sibling.
 *
 * ## Windowing, ordering, and fail-closed behaviour — identical policy to `skirmishRevealLog.ts`
 *
 * The window is *"everything at or after the most recent `OrderTokenPlacedInBattle`"* (redaction
 * drops `OrderId` from every battle event, so that is the only stable battle boundary available —
 * see `skirmishRevealLog.ts`'s header for the full argument, unchanged here). No boundary found ⇒
 * the empty result, never "whatever is lying around." Events are sorted by `seq` before folding,
 * for the same `consoleStore.eventTail` merge-order reason `skirmishRevealLog.ts` sorts.
 *
 * **Folding is last-write-wins per `(skirmishIndex, side, slot)`, forwards in `seq` order.** A
 * `StandardCardPlaced`/`ReinforcementCardPlaced`/`CombatCardPlacedFromDeck` sets that slot occupied;
 * a `CombatCardUnplaced` (`BTL-BG-070`, pulling a card back to hand) clears it. This is the one place
 * this module's fold is genuinely stateful in a way the reveal log's isn't (a reveal is terminal —
 * once revealed, never un-revealed; a placement can be placed, unplaced, and re-placed within one
 * battle), which is exactly why forward `seq` order matters here and not just "did an event of this
 * kind ever appear."
 *
 * A resolved/reset skirmish (`BattleApplier.applySkirmishResolved` clearing both `CardPlacement`s) is
 * NOT specially folded here: `CombatCardSlots.tsx` already renders nothing for a resolved row (via
 * `resolvedRows`/the reveal branch) before `combatCardFace()` — and therefore this module's answer —
 * is ever consulted for that row, so a stale "occupied" entry for an already-resolved row is
 * harmless dead data, the same "under-show, never mis-show" posture `skirmishRevealLog.ts` accepts
 * for its own edge cases.
 *
 * ## Mock mode
 *
 * There is no event stream in mock mode, so `useCurrentBattleCardPlacements()` returns the shared
 * empty map whenever `isLiveMode()` is false — identical gate to `skirmishRevealLog.ts`'s, for the
 * identical reason (a user who played live and then opened the mock board must not see a real
 * game's placements bleed onto fixture skirmishes). This is also harmless on the `combatCardFace()`
 * side regardless: `placed` is only ever consulted when `redactable` is true, and `redactable` is
 * `false` in mock mode.
 */
import { useMemo } from 'react'
import type { LoggedEvent } from 'sc-console/core'
import { useConsoleStore } from '../console/consoleStore'
import type { CombatBattleSide } from '../state/combatTypes'
import { isLiveMode } from './liveMode'

/** The wire's `CombatCardSlot` (`../ui-console/src/core/model/enums.ts:9`) — which of a side's two
 *  card slots an event concerns. Declared locally rather than imported for the same package-boundary
 *  discipline every other wire-shaped declaration in this repo follows. */
export type EngineCardSlot = 'STANDARD' | 'REINFORCEMENT'

/** `@kind`s this module folds — every event that can flip whether a slot is occupied. */
const PLACED_KINDS = new Set(['StandardCardPlaced', 'ReinforcementCardPlaced', 'CombatCardPlacedFromDeck'])
const UNPLACED_KIND = 'CombatCardUnplaced'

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
 *  applies to `(row, side, slot)`: `true` for a placement, `false` for `CombatCardUnplaced`. */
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
 *
 * Exported so the parse contract is unit-testable directly against captured payloads, independently
 * of the windowing/folding below it — the same shape `skirmishRevealLog.ts` exports its own parser
 * for.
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
  if (kind === UNPLACED_KIND) {
    const slot = engineSlot(raw.slot)
    if (slot === null) return null
    return { seq, row, side, slot, occupied: false }
  }
  return null
}

/**
 * Every card slot's occupied/unoccupied state for the battle currently open (or, under the terminal
 * latch, the battle most recently open), keyed by `` `${skirmishIndex}:${side}:${slot}` ``.
 *
 * Pure: `(events) → Map`. Same two-pass shape as `skirmishRevealLog.ts#currentBattleSkirmishReveals`
 * — backwards to find the window's boundary, then forwards folding each delta, last `seq` wins per
 * key. Unlike the reveal log, "last wins" here is not merely a tie-break for a duplicate emission —
 * it is the actual place-then-unplace-then-replace state machine `BTL-BG-070` describes.
 */
export function currentBattleCardPlacements(events: readonly LoggedEvent[]): ReadonlyMap<string, boolean> {
  if (events.length === 0) return NO_PLACEMENTS
  const ordered = [...events].sort((a, b) => a.seq - b.seq)

  let windowStart = -1
  for (let i = ordered.length - 1; i >= 0; i--) {
    if (ordered[i]?.event?.['@kind'] === BATTLE_OPEN_KIND) {
      windowStart = i + 1
      break
    }
  }
  // Fail closed: no boundary, no attribution, nothing known placed. See this module's header.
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

/**
 * The React seam: the current battle's occupied-slot map, or the empty map outside live mode.
 *
 * **DISPLAY ONLY**, matching `skirmishRevealLog.ts#useCurrentBattleSkirmishReveals`'s own contract:
 * the single legitimate consumer is `hud/combat/CombatCardSlots.tsx`, which reads the boolean and
 * feeds it straight into `combatCardFace()`'s `placed` parameter — nothing else. See this module's
 * header for the hazard this restriction exists under.
 */
export function useCurrentBattleCardPlacements(): ReadonlyMap<string, boolean> {
  const live = useConsoleStore((s) => isLiveMode({ activeSeat: s.activeSeat, mapLive: s.mapLive }))
  const events = useConsoleStore((s) => s.eventTail)
  return useMemo(
    () => (live ? currentBattleCardPlacements(events) : NO_PLACEMENTS),
    [live, events],
  )
}
