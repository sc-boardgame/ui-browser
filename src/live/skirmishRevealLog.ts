/**
 * skirmishRevealLog — the **read-only** derivation of `RedactedEvent.SkirmishCardsRevealed` out
 * of `consoleStore.eventTail`, scoped to the battle currently on screen.
 */
import { useMemo } from 'react'
import type { LoggedEvent, UnitId, UnitLossCause } from 'sc-console/core'
import { cardId } from '../engine/types'
import type { CardId } from '../engine/types'
import { useConsoleStore } from '../console/consoleStore'
import { isLiveMode } from './liveMode'
import { combatUnitId } from './projection/projectBattle'

/** `RedactedEvent['@kind']` for the reveal itself — `EVENT_KINDS`'s `'SkirmishCardsRevealed'`
 *  (`../ui-console/src/core/model/events.ts:84`). */
const REVEAL_KIND = 'SkirmishCardsRevealed'

/** `RedactedEvent['@kind']` for the window's opening boundary. `RedactedEvent.OrderTokenPlacedInBattle
 *  (PlanetId planet, int areaIndex, PlayerId attacker, PlayerId defender)` — the attacker's order
 *  token entering the contested area, i.e. `BTL-BG-020` Step 1, the first event of any battle.
 *  Only its PRESENCE is read here, never its fields: it is a positional boundary, not a payload. */
const BATTLE_OPEN_KIND = 'OrderTokenPlacedInBattle'

/**
 * One side's revealed cards and frozen values — a parsed, validated mirror of
 * `RedactedEvent.SkirmishCardsRevealed.SideResult` (`RedactedEvent.java:703-706`).
 *
 * `standard` is non-nullable: the wire component is a bare `CardId`, not an `Optional`, because
 * `BTL-BG-100` requires a standard card in every skirmish that reaches resolution.
 */
export interface RevealedSkirmishSide {
  standard: CardId
  reinforcement: CardId | null
  reinforcementEligible: boolean
  majorUsed: boolean
  finalAttack: number
  finalHealth: number
}

/** One parsed `SkirmishCardsRevealed`, keyed to its row by `skirmishIndex`. Sides are on the
 *  ENGINE axis (`ATTACKER`/`DEFENDER`) — mapping to the screen's `viewer`/`opponent` axis is the
 *  renderer's job (`state/combatModel.ts` owns that bridge), never this module's. */
export interface SkirmishReveal {
  /** The event-log `seq` this reveal was observed at — higher is newer, last-wins. */
  seq: number
  /** `skirmishIndex` — the skirmish row, stable across the window. */
  row: number
  attacker: RevealedSkirmishSide
  defender: RevealedSkirmishSide
}

/** The shared empty result — a stable identity, so a `useMemo` returning it never re-renders a
 *  consumer that only ever sees "no reveals" (mock mode, and every pre-battle moment). */
const NO_REVEALS: ReadonlyMap<number, SkirmishReveal> = new Map()

/** A wire integer field: a finite, safe integer and nothing else. `typeof x === 'number'` alone
 *  would accept `NaN`, `Infinity` and `3.5`, any of which would index a card catalog to
 *  `undefined` and render a fallback-coloured rectangle that looks like a real card. */
function integer(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) ? value : null
}

/** A wire `CardId` field. Ids id-unwrap to bare scalars on the wire (`CardId(47)` → `47`,
 *  `api-reference.md:1483`), so this is `integer` plus the non-negativity every real `CardId` has. */
function wireCardId(value: unknown): CardId | null {
  const n = integer(value)
  return n !== null && n >= 0 ? cardId(n) : null
}

/**
 * Parse one `SideResult` — total: any shape in, a `RevealedSkirmishSide` or `null` out.
 *
 * ALL SIX components must be present and correctly typed.
 */
export function parseRevealedSide(value: unknown): RevealedSkirmishSide | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const raw = value as Record<string, unknown>

  const standard = wireCardId(raw.standard)
  if (standard === null) return null

  // `Optional<CardId>` → value or `null` on the wire. An explicit `null` is the empty Optional
  // and is accepted; `undefined` (an ABSENT key) is a REJECTION, not an empty Optional — the
  // codec always emits the key, so a missing one means the shape changed under us, which is
  // exactly the `CardPlacement.faceUp` failure mode this parser exists to prevent.
  let reinforcement: CardId | null = null
  if (raw.reinforcement !== null) {
    reinforcement = wireCardId(raw.reinforcement)
    if (reinforcement === null) return null
  }

  if (typeof raw.reinforcementEligible !== 'boolean') return null
  if (typeof raw.majorUsed !== 'boolean') return null

  const finalAttack = integer(raw.finalAttack)
  const finalHealth = integer(raw.finalHealth)
  if (finalAttack === null || finalHealth === null) return null

  return {
    standard,
    reinforcement,
    reinforcementEligible: raw.reinforcementEligible,
    majorUsed: raw.majorUsed,
    finalAttack,
    finalHealth,
  }
}

/**
 * Parse one logged event as a `SkirmishCardsRevealed` — total: any `LoggedEvent` in, a
 * `SkirmishReveal` or `null` out. A different `@kind`, a malformed `skirmishIndex`, or either
 * side failing `parseRevealedSide` all yield `null`; nothing throws, and nothing is defaulted.
 */
export function parseSkirmishCardsRevealed(entry: LoggedEvent): SkirmishReveal | null {
  const event = entry?.event
  if (typeof event !== 'object' || event === null) return null
  if (event['@kind'] !== REVEAL_KIND) return null

  const row = integer((event as Record<string, unknown>).skirmishIndex)
  if (row === null || row < 0) return null

  const attacker = parseRevealedSide((event as Record<string, unknown>).attacker)
  if (attacker === null) return null
  const defender = parseRevealedSide((event as Record<string, unknown>).defender)
  if (defender === null) return null

  const seq = integer(entry.seq)
  if (seq === null) return null

  return { seq, row, attacker, defender }
}

/**
 * Every `SkirmishCardsRevealed` belonging to the battle currently open (or, under the terminal
 * latch, the battle most recently open), keyed by skirmish row.
 * 1. **backwards** to the most recent `OrderTokenPlacedInBattle`, which opens the window.
 * 2. **forwards** from that boundary, parsing every reveal and letting the newest win per row.
 */
export function currentBattleSkirmishReveals(
  events: readonly LoggedEvent[],
): ReadonlyMap<number, SkirmishReveal> {
  const result = new Map<number, SkirmishReveal>()
  for (const entry of currentBattleEvents(events)) {
    const reveal = parseSkirmishCardsRevealed(entry)
    if (reveal === null) continue // wrong kind, or malformed — degrade, never throw
    result.set(reveal.row, reveal) // ascending seq ⇒ last write wins (see header: Cancel replacement)
  }
  return result.size === 0 ? NO_REVEALS : result
}

/** The current battle's events, oldest first; none if its opening is no longer in the log. */
function currentBattleEvents(events: readonly LoggedEvent[]): readonly LoggedEvent[] {
  const ordered = [...events].sort((a, b) => a.seq - b.seq)

  for (let i = ordered.length - 1; i >= 0; i--) {
    if (ordered[i]?.event?.['@kind'] === BATTLE_OPEN_KIND) return ordered.slice(i + 1)
  }
  // Fail closed: no boundary, no attribution.
  return []
}

/** One side of one skirmish, as a key for {@link currentBattleTrappedCloaks}. */
export const skirmishSideKey = (row: number, side: string): string => `${row}:${side}`

const NO_TRAPPED: ReadonlySet<string> = new Set()

/** The skirmish sides of the current battle that lost a cloaked unit because no area had room for it. */
export function currentBattleTrappedCloaks(events: readonly LoggedEvent[]): ReadonlySet<string> {
  const trapped = currentBattleEvents(events)
    .map((entry) => entry.event)
    .filter((event) => event?.['@kind'] === 'CloakWithdrawalImpossible')
    .map((event) => skirmishSideKey(Number(event.skirmishIndex), String(event.side)))
  return trapped.length === 0 ? NO_TRAPPED : new Set(trapped)
}

const NO_LOSSES: ReadonlyMap<string, UnitLossCause> = new Map()

/**
 * Why units were destroyed, by combat unit id. The battle itself says so too, but it is gone once
 * its last skirmish ends it. Needs no opening, like {@link currentBattleResult}: it is only asked
 * about units that are known to be destroyed, and the newest event wins.
 */
export function currentBattleLosses(
  events: readonly LoggedEvent[],
): ReadonlyMap<string, UnitLossCause> {
  const result = new Map<string, UnitLossCause>()
  for (const { event } of [...events].sort((a, b) => a.seq - b.seq)) {
    if (event?.['@kind'] === BATTLE_OPEN_KIND) result.clear()
    if (event?.['@kind'] === 'UnitDestroyed' && event.cause)
      result.set(combatUnitId(event.unit as UnitId), event.cause as UnitLossCause)
  }
  return result.size === 0 ? NO_LOSSES : result
}

export type BattleResult = 'ATTACKER' | 'DEFENDER' | 'NOBODY'

/** Who holds the area after each way a battle can end. */
const RESULT_OF: Readonly<Record<string, BattleResult>> = {
  ATTACKER_WINS: 'ATTACKER',
  ATTACKER_WINS_BY_DEFENDER_ASSIST: 'ATTACKER',
  DEFENDER_WINS_BY_SURVIVAL: 'DEFENDER',
  BOTH_SURVIVE: 'DEFENDER',
  MUTUAL_DESTRUCTION: 'NOBODY',
}

/** Who holds the area after the last battle in the log, or null while that is open. Needs no opening:
 *  after a reload in the middle of a battle the log starts later than it. */
export function currentBattleResult(events: readonly LoggedEvent[]): BattleResult | null {
  const last = [...events]
    .sort((a, b) => b.seq - a.seq)
    .find(({ event }) =>
      [BATTLE_OPEN_KIND, 'BattleOutcomeDetermined'].includes(event?.['@kind'] as string),
    )
  return RESULT_OF[String(last?.event.outcome)] ?? null
}

/** The React seam: the current battle's reveals, or the empty map outside live mode. */
export function useCurrentBattleSkirmishReveals(): ReadonlyMap<number, SkirmishReveal> {
  const live = useConsoleStore((s) => isLiveMode({ activeSeat: s.activeSeat, mapLive: s.mapLive }))
  const events = useConsoleStore((s) => s.eventTail)
  return useMemo(() => (live ? currentBattleSkirmishReveals(events) : NO_REVEALS), [live, events])
}

export function useCurrentBattleTrappedCloaks(): ReadonlySet<string> {
  const live = useConsoleStore((s) => isLiveMode({ activeSeat: s.activeSeat, mapLive: s.mapLive }))
  const events = useConsoleStore((s) => s.eventTail)
  return useMemo(() => (live ? currentBattleTrappedCloaks(events) : NO_TRAPPED), [live, events])
}

export function useCurrentBattleLosses(): ReadonlyMap<string, UnitLossCause> {
  const live = useConsoleStore((s) => isLiveMode({ activeSeat: s.activeSeat, mapLive: s.mapLive }))
  const events = useConsoleStore((s) => s.eventTail)
  return useMemo(() => (live ? currentBattleLosses(events) : NO_LOSSES), [live, events])
}

export function useCurrentBattleResult(): BattleResult | null {
  const live = useConsoleStore((s) => isLiveMode({ activeSeat: s.activeSeat, mapLive: s.mapLive }))
  const events = useConsoleStore((s) => s.eventTail)
  return useMemo(() => (live ? currentBattleResult(events) : null), [live, events])
}
