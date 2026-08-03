/**
 * skirmishRevealLog — the **read-only** derivation of `RedactedEvent.SkirmishCardsRevealed` out of
 * `consoleStore.eventTail`, scoped to the battle currently on screen.
 *
 * Iteration 10, milestone "resolved skirmish cards stay visible and revealed" (plan doc
 * `iteration10/01-resolution-and-pending.md`, rows 6/7 of §"only on the event stream" and row 14 of
 * the hazard table). The maintainer: *"When skirmishes are resolved, the cards just disappear —
 * this is wrong, they should stay and be revealed for all players."*
 *
 * ## Why this file has to exist at all — the cards genuinely leave the game state
 *
 * Verified in `rulesEngine`, at file:line, before a byte of this was written:
 *
 * | Claim | Where | What it actually says |
 * |---|---|---|
 * | Resolution EMPTIES both `CardPlacement`s | `engine/reduce/applier/BattleApplier.java:221-238`, esp. `:233` | `new Skirmish(…, Skirmish.CardPlacement.empty(), Skirmish.CardPlacement.empty())` — both sides, same fold |
 * | The reveal fold is a no-op | `BattleApplier.java:203-207` | `applySkirmishCardsRevealed` is literally `return state;` |
 * | The outcome fold is a no-op | `BattleApplier.java:78-80` | `applyBattleOutcomeDetermined` is literally `return state;` |
 * | The reveal is UNREDACTED | `engine/view/EventRedactor.java:239-241` + `:267-273` | `toRedactedSideResult` copies `standard`/`reinforcement`/`reinforcementEligible`/`majorUsed`/`finalAttack`/`finalHealth` verbatim for **every** viewer; its own javadoc: *"`BTL-BG-150`: `Event.SkirmishCardsRevealed.SideResult` is public to every viewer."* |
 * | The payload's shape | `engine/event/Event.java:1709-1710` + `:1725-1727`; `engine/view/RedactedEvent.java:696-707` | `SkirmishCardsRevealed(OrderId order, int skirmishIndex, SideResult attacker, SideResult defender)`; `SideResult(CardId standard, Optional<CardId> reinforcement, boolean reinforcementEligible, boolean majorUsed, int finalAttack, int finalHealth)` |
 *
 * So there is **no `PlayerView`, ever**, in which a resolved skirmish's card ids appear — the ids
 * exist only on the event stream, and the engine already intends them to be public to everyone.
 * "Revealed for all players" is therefore not a new policy this file invents; it is the policy
 * `EventRedactor` already implements, finally read by a client.
 *
 * ## ⚠⚠ THE HAZARD — this must never become a second writer of game state
 *
 * The hookup guide §2.4 forbids a second writer, and `live/liveWiring.ts` inherits *"no client-side
 * event folding"* wholesale. The enforceable line, from the plan:
 *
 * > **Nothing from the log may be an input to a gesture, a gate, a projection, or any store write
 * > but its own — specifically, never write a revealed `CardId` back into `CombatState` to "make
 * > the board show it."**
 *
 * This module is therefore:
 *
 *  - **Pure.** `(events) → Map`. No store of its own, no `setState` anywhere, nothing folded.
 *  - **Import-poor by construction.** It imports `sc-console/core` types, `engine/types`,
 *    `consoleStore`, `liveMode` and `react` — and nothing else. It cannot reach `combatStore`,
 *    `projectBattle`, `legalCache`, `liveGestures` or `commandBridge` because it does not import
 *    them.
 *  - **Consumed by exactly ONE file** — `hud/combat/CombatCardSlots.tsx`, the renderer — and only
 *    to choose a texture. Nothing else may import it.
 *
 * All three are pinned by `describe('⚠⚠ THE GUARD …')` in `skirmishRevealLog.test.ts`, which scans
 * `src/**` at test time rather than trusting a comment. If a future milestone wants these ids for a
 * gate or a projection, that test fails first and the argument happens before the code lands.
 *
 * ## ⚠ The second hazard — `RedactedEvent` is an untyped bag, checked by nothing
 *
 * `../ui-console/src/core/model/events.ts:5-8` types it `{'@kind': string; [field: string]:
 * unknown}`, and `wireManifest.test.ts` diffs event **names only, never fields** — the identical
 * coverage hole that let `CardPlacement.faceUp` be wrong for an entire iteration with a confident
 * wrong value. Reading `e.attacker.finalAttack` off that bag has nothing checking it across three
 * repos.
 *
 * So `parseSkirmishCardsRevealed` below is **total and validating**: unknown shape in → a typed
 * `SkirmishReveal` or `null`, never a silently-wrong number. It is deliberately **all-or-nothing**
 * over all six `SideResult` components, not just the two card ids the renderer reads: if
 * `finalAttack` is a string, the payload is not the record we think it is, and `standard` cannot be
 * trusted either. A partial payload is a rejection, not a defaulted field — there is no `?? 0` and
 * no truthiness test anywhere below (a genuine `finalAttack: 0` is a perfectly ordinary value and
 * must parse, which is exactly what `??`/`||` would have quietly turned into a fallback).
 *
 * ## Windowing — how a reveal is keyed to a battle at all
 *
 * Redaction **drops the `OrderId`** from every battle event (`RedactedEvent.java:696` against
 * `Event.java:1709`), so a reveal cannot be keyed to a battle from the event alone. The mitigation
 * is the plan's, and it is sound: `RedactedEvent.OrderTokenPlacedInBattle(planet, areaIndex,
 * attacker, defender)` retains the battle's identity, and at most one `BattleFrame` is ever open
 * (it is stack position 0). So the window is *"everything at or after the most recent
 * `OrderTokenPlacedInBattle`."*
 *
 * > ### CORRECTION (this milestone) — the window must NOT be closed at `BattleConcluded`
 * >
 * > The plan states the rule as *"the `seq` window from the most recent matching
 * > `OrderTokenPlacedInBattle` **up to the matching `BattleConcluded`**."* Closing the window there
 * > is wrong for the thing this milestone exists to make visible. The terminal-latch work landing
 * > alongside this one keeps `<CombatViewport>` mounted **after** the battle concludes (before it,
 * > resolving the last skirmish cascaded steps 7→8→9→conclude inside one command response and the
 * > viewport vanished instantly). A window that ends at `BattleConcluded` would blank every card in
 * > the one view the latch exists to give the player time to read.
 * >
 * > The `BattleConcluded` bound is also **unnecessary** for the leak it was meant to prevent. A new
 * > battle always opens with its own `OrderTokenPlacedInBattle`, which is strictly newer than the
 * > previous battle's; scanning backwards for the most recent one therefore excludes the previous
 * > battle's reveals the instant the next battle starts, without ever consulting `BattleConcluded`.
 * > The single boundary is both sufficient and strictly better. `BattleConcluded` is not read by
 * > this module at all.
 *
 * **Skirmish indices are stable across that window**, which is what makes a bare `skirmishIndex`
 * safe to use as a key. `SkirmishUnpaired` (`applySkirmishUnpaired`, `BattleApplier.java:111-113`)
 * is the only event that removes a row and therefore renumbers the ones after it — and
 * `BattleDecider` refuses it outside `BattleStep.ESTABLISH_SKIRMISHES` (`:670-673`, Step 4), which
 * is strictly before Step 7 emits any reveal. `SkirmishPaired` only appends (`:103-106`,
 * `skirmishes().plus(…)`), so it never shifts an existing index either.
 *
 * **A row's reveal is last-wins.** `continueSkirmishResolution` (`BattleDecider.java:1229-1240`) is
 * shared by `ResolveSkirmish`'s straight-through path and its Cancel-replacement continuation, so
 * one skirmish can emit `SkirmishCardsRevealed` more than once; the newest reflects the final card
 * set, and that is the one kept.
 *
 * ## ⚠ Failing closed when the window's own boundary has been evicted
 *
 * `consoleStore.eventTail` is a ring buffer capped at 200 (`consoleStore.ts:53`, `:245-253`). A
 * long battle can outrun that cap and evict its own `OrderTokenPlacedInBattle`. When no boundary is
 * found at all, this module returns **nothing** — not "everything in the tail." Under-showing is
 * invisible (it is exactly today's behaviour: a resolved row renders no card), whereas showing a
 * previous battle's cards on the current battle's board is precisely the leak the acceptance
 * criteria forbid. The same reasoning covers the rehydrated-from-`localStorage` tail: a restored
 * tail either still contains the boundary, in which case it is correct, or it does not, in which
 * case it shows nothing.
 *
 * ## ⚠ `eventTail` is NOT per-seat, and that is fine HERE specifically
 *
 * `resetView` deliberately leaves `eventTail` alone (`consoleStore.ts:177-184`): the feed is *"a
 * single, monotonic, seq-deduped accumulation across every seat's stream for the whole
 * connection."* For most event kinds that cross-seat accumulation would be a hazard, because a
 * redacted event says different things to different viewers. **`SkirmishCardsRevealed` is the one
 * class of event for which it is provably harmless**: `EventRedactor.java:239-241` does not consult
 * `viewer` at all, so every seat's stream carries byte-identical payloads and there is no "whose
 * copy is this" question to get wrong. A seat switch mid-battle keeps the reveals already
 * accumulated, which is right — the cards are public to the new seat too.
 *
 * The one real consequence of the shared feed is a **dropped** reveal, not a wrong one:
 * `appendEvent`'s monotonic guard (`consoleStore.ts:247-248`) discards any event whose `seq` is not
 * strictly greater than the newest seen, so if two seats' SSE streams interleave, a reveal can be
 * dropped before it ever reaches this module. That degrades to "this row shows no card" — today's
 * behaviour, exactly — never to a wrong card. It is a pre-existing property of the feed that
 * affects the console narration identically; this module inherits it and does not make it worse.
 *
 * ## Mock mode
 *
 * There is no event stream in mock mode, so `useCurrentBattleSkirmishReveals()` returns the shared
 * empty map whenever `isLiveMode()` is false. This is a deliberate gate, not an incidental one: the
 * tail survives disconnection (only `connect()` clears it), so a user who plays live and then opens
 * the mock board would otherwise see a real game's revealed cards overlaid on fixture skirmishes.
 * Mock keeps its existing behaviour in full — `combatStore.resolveSkirmish`'s own prototype
 * deviation still clears the row, and a resolved mock row still renders nothing.
 */
import { useMemo } from 'react'
import type { LoggedEvent } from 'sc-console/core'
import { cardId } from '../engine/types'
import type { CardId } from '../engine/types'
import { useConsoleStore } from '../console/consoleStore'
import { isLiveMode } from './liveMode'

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
 * `BTL-BG-100` requires a standard card in every skirmish that reaches resolution. `reinforcement`
 * is `Optional<CardId>` on the wire and therefore `CardId | null` here (the catalog codec's
 * *"**Optional** → value or `null`"* rule, `rulesEngine/docs/api-reference.md:1485`).
 *
 * `reinforcementEligible`/`majorUsed`/`finalAttack`/`finalHealth` are carried even though the
 * renderer reads only the two ids: they are what makes the parse a shape CHECK rather than a
 * two-field grab (see this module's header), and they are the natural next thing a battle log would
 * display. Nothing may fold them into game state.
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
  /** `skirmishIndex` — the skirmish row, stable across the window (see this module's header). */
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
 * ALL SIX components must be present and correctly typed. A missing or wrong-typed component means
 * this is not the record we think it is, so no part of it is trusted — see this module's header for
 * why an all-or-nothing parse is the fail-safe choice rather than an over-strict one.
 */
export function parseRevealedSide(value: unknown): RevealedSkirmishSide | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const raw = value as Record<string, unknown>

  const standard = wireCardId(raw.standard)
  if (standard === null) return null

  // `Optional<CardId>` → value or `null` on the wire. An explicit `null` is the empty Optional and
  // is accepted; `undefined` (an ABSENT key) is a REJECTION, not an empty Optional — the codec
  // always emits the key, so a missing one means the shape changed under us, which is exactly the
  // `CardPlacement.faceUp` failure mode this parser exists to prevent. `undefined` falls into the
  // branch below and fails `wireCardId`, so absence and wrong-type reject through one path.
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
 * `SkirmishReveal` or `null` out. A different `@kind`, a malformed `skirmishIndex`, or either side
 * failing `parseRevealedSide` all yield `null`; nothing throws, and nothing is defaulted.
 *
 * Exported so the parse contract is unit-testable directly against captured payloads, independently
 * of the windowing above it.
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
 *
 * Pure: `(events) → Map`. Two passes over a `seq`-sorted copy —
 *
 *  1. **backwards** to the most recent `OrderTokenPlacedInBattle`, which opens the window. No such
 *     event in the tail ⇒ the window's boundary has been evicted (or no battle has started this
 *     session) ⇒ **empty map**, never "whatever reveals happen to be lying around."
 *  2. **forwards** from that boundary, parsing every reveal and letting the newest win per row.
 *
 * The `seq` sort is mandatory, not stylistic — `consoleStore.eventTail` merges the POST
 * /api/commands response with the SSE stream and guarantees seq-dedup but **not arrival order**
 * (`consoleStore.ts:245-253`), and a positional window is order-sensitive in a way "keep the max"
 * is not. `orderRevealSignal.ts:160` sorts for the same reason and states it as a rule.
 */
export function currentBattleSkirmishReveals(
  events: readonly LoggedEvent[],
): ReadonlyMap<number, SkirmishReveal> {
  if (events.length === 0) return NO_REVEALS
  const ordered = [...events].sort((a, b) => a.seq - b.seq)

  let windowStart = -1
  for (let i = ordered.length - 1; i >= 0; i--) {
    if (ordered[i]?.event?.['@kind'] === BATTLE_OPEN_KIND) {
      windowStart = i + 1
      break
    }
  }
  // Fail closed: no boundary, no attribution, no reveals. See this module's header.
  if (windowStart < 0) return NO_REVEALS

  const result = new Map<number, SkirmishReveal>()
  for (let i = windowStart; i < ordered.length; i++) {
    const reveal = parseSkirmishCardsRevealed(ordered[i]!)
    if (reveal === null) continue // wrong kind, or malformed — degrade, never throw
    result.set(reveal.row, reveal) // ascending seq ⇒ last write wins (see header: Cancel replacement)
  }
  return result.size === 0 ? NO_REVEALS : result
}

/**
 * The React seam: the current battle's reveals, or the empty map outside live mode.
 *
 * **DISPLAY ONLY.** The single legitimate consumer is `hud/combat/CombatCardSlots.tsx`, which uses
 * the ids to pick a card texture and nothing else. See this module's header for the hazard this
 * restriction exists under, and `skirmishRevealLog.test.ts`'s guard block for what enforces it.
 *
 * The mode gate is inside the hook rather than at the call site so no future consumer can forget it
 * (see the header's "Mock mode"). `eventTail` is replaced by a fresh array on every append
 * (`consoleStore.ts:249`), so the `useMemo` recomputes exactly when the feed changes and not
 * otherwise. `isLiveMode` is read through `liveMode.ts` directly rather than through
 * `liveReact.ts`'s `useIsLiveMode()` — same value, one fewer module coupled to this one.
 */
export function useCurrentBattleSkirmishReveals(): ReadonlyMap<number, SkirmishReveal> {
  const live = useConsoleStore((s) => isLiveMode({ activeSeat: s.activeSeat, mapLive: s.mapLive }))
  const events = useConsoleStore((s) => s.eventTail)
  return useMemo(
    () => (live ? currentBattleSkirmishReveals(events) : NO_REVEALS),
    [live, events],
  )
}
