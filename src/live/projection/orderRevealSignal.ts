/**
 * The per-planet order-reveal JOIN: **the wire *view* decides whether anything is revealed at all;
 * the redacted event log only supplies the one fact the view structurally cannot carry — WHICH
 * PLANET.** Two pure derivations plus the function that combines them.
 *
 * ## Why a join at all (the original defect, #4: "reveal doesn't play the flip, execute does")
 *
 * `OrderSlots.tsx`'s reveal-FLIP animation fires when a slot's rendered `kind` transitions from
 * `'unknown'` to a revealed kind. That `kind` comes from `projectView.ts`'s `revealedSlotKinds`,
 * which has two ways to learn a face-down order's real type:
 *   1. `BuildFrame`/`MobilizeFrame`/`ResearchFrame` in the flow stack — each carries `planet` AND
 *      `order.type` directly. Unambiguous, but only present once `Command.ExecuteOrder` has
 *      already committed the order: this is EXECUTE, not reveal.
 *   2. `ExecutionFrame.revealed` — the genuine pre-execute REVEAL window. It is a bare wire
 *      `OrderId` (engine `engine/state/OrderId.java`: `(owner, type, special, index)`), so it
 *      names the revealing player and the revealed TYPE but carries **no planet**. The planet is
 *      public the instant the token flips face-up, but `PlayerView.orderStacks` is
 *      `PVector<RedactedOrder>` — owner only, no id — precisely so a face-down order's
 *      type↔planet binding is never leaked (`PLAN-BG-060`, `docs/architecture.md §6`). So the view
 *      alone can only GUESS the planet ("the one planet where `owner`'s token is on top"), which
 *      resolves only when that owner has exactly one such planet — not the ordinary case, since
 *      Planning places several orders per player per round.
 *
 * `RedactedEvent.OrderRevealed` (`rulesEngine` `engine/view/RedactedEvent.java`: `record
 * OrderRevealed(PlayerId owner, OrderType type, PlanetId planet, boolean special)`) carries
 * `planet`. It reaches the client through `consoleStore.eventTail`. That is the missing fact, and
 * the only one taken from it.
 *
 * ## The regression this file's previous shape caused, and the polarity fix
 *
 * The first version of this module derived a per-planet reveal map from the event tail and let it
 * ASSERT revealed-ness on its own whenever the view's `kind` was still `'unknown'`. A map built
 * from a monotonically-growing tail with no retirement is stale by construction: a planet that had
 * ANY order revealed at any point kept that signal **forever**. Placing a fresh face-down order on
 * such a planet during PLANNING therefore rendered it instantly revealed, wearing the PREVIOUS
 * order's type — the reported "I placed a research order on Abaddon in the planning phase and it
 * was immediately revealed as a build order… on Braken it happens as well" (planet-specific
 * exactly because only planets with a prior reveal carry a signal). And because the kind then
 * resolved at PLACEMENT, the `'unknown'` → known transition was spent before the player ever
 * clicked reveal — so the flip animation never fired at reveal either, which is the same user's
 * second report ("clicking an order to reveal still doesn't flip the marker; that only happens on
 * execute"). One bug, two symptoms.
 *
 * The polarity is now inverted, and the invariant is structural rather than heuristic:
 *
 *   **An event can only ever REFINE (supply the planet for) a reveal the view is independently
 *   reporting right now. It can never assert that anything is revealed.**
 *
 * Concretely, `effectiveOrderKind` returns a revealed kind only when ALL of these hold:
 *   - the view's own `kind` for the slot is still `'unknown'` (else the view wins outright), AND
 *   - the view's flow stack currently holds an `ExecutionFrame` with `revealed != null`
 *     (`pendingRevealFromView`) — i.e. the view itself says "a reveal is open right now", AND
 *   - that pending reveal's OWNER is this slot's owner, AND
 *   - a live (non-retired) `OrderRevealed` signal exists for THIS planet, AND
 *   - that signal's owner and kind both AGREE with the view's pending reveal.
 *
 * The kind returned is the VIEW's (`pendingReveal.kind`); the event contributes only the planet
 * match. Three consequences fall out for free:
 *   - **During Planning nothing is ever shown revealed.** A `PlanningFrame` is not an
 *     `ExecutionFrame`, so `pendingRevealFromView` is `null` and the whole branch is unreachable —
 *     which is the rule (`EXEC-BG-030`: revealing is an Execution-phase act; no `ExecutionFrame`,
 *     no revealed order). This alone kills the reported symptom.
 *   - **A signal cannot outlive its order**, because the gate is re-evaluated against the live
 *     view: the moment the order returns, `ExecutionFrame.revealed` clears and the override stops
 *     applying, whatever the tail still contains.
 *   - **Execute cannot re-flip.** `Command.ExecuteOrder` emits no `OrderRevealed`; it pushes
 *     `BuildFrame`/`MobilizeFrame`/`ResearchFrame`, which makes `revealedSlotKinds` resolve the
 *     SAME kind the reveal window was already showing. The rendered value never changes, so
 *     `OrderMarker`'s transition detector sees nothing.
 *
 * `liveOrderRevealSignals` additionally RETIRES signals from the tail itself (belt and braces, and
 * so the tail can never accumulate a signal that outlives the stack it described) — see its own
 * doc comment for the retiring events.
 *
 * Pure: `(events) -> Map`, `(wireView) -> pending | null`. No React, no store access.
 * `RedactedEvent`'s wire shape is untyped (`{'@kind': string; [field: string]: unknown}` —
 * sc-console/core's own formatter-friendly contract), so every field read here is guarded; a
 * malformed/unrecognized entry is skipped, never thrown (matches every other module in this layer).
 */
import type { LoggedEvent, PlayerView as WirePlayerView } from 'sc-console/core'
import { engineToUiPlanetId } from './planetIdMap'

/** Wire `OrderType` → the UI `OrderSlot.kind` a revealed order of that type renders as (mirrors
 *  `projectView.ts`'s own `ORDER_TYPE_TO_KIND` — kept as a separate literal since this module
 *  reads the wire `type` string off an untyped `RedactedEvent`, not a typed `WireOrderType`). */
const WIRE_ORDER_TYPE_TO_KIND: Readonly<Record<string, 'build' | 'mobilize' | 'research'>> = {
  BUILD: 'build',
  MOBILIZE: 'mobilize',
  RESEARCH: 'research',
}

export type EffectiveOrderKind = 'unknown' | 'build' | 'mobilize' | 'research'
export type RevealedOrderKind = Exclude<EffectiveOrderKind, 'unknown'>

export interface OrderRevealSignal {
  /** The event log `seq` this reveal was observed at — higher is newer. */
  seq: number
  /** The engine `PlayerId` who revealed the order (raw wire string, matches `OrderSlot.ownerId`
   *  once wrapped by `playerId()`). */
  ownerId: string
  /** The revealed order's kind, from `RedactedEvent.OrderRevealed.type`. Only ever used to
   *  CROSS-CHECK the view's own pending reveal — never as the rendered value on its own. */
  kind: RevealedOrderKind
}

/**
 * Every redacted event that RETIRES a planet's reveal signal, because it proves the revealed
 * token that signal described is no longer the planet's top order:
 *
 *  - `OrderPlaced(owner, planet)` — a fresh face-down token is now on top (`PLAN-BG-060`). This is
 *    the exact reported scenario: an order placed on a planet that had a revealed order earlier.
 *  - `PreemptiveActionUsed(player, card, planet)` / `UnexpectedActionUsed(...)` — M11.6's two
 *    bonus order placements, redacted exactly like an ordinary `OrderPlaced` (they name only the
 *    planet, the type staying face-down), so they change the stack identically.
 *  - `OrderReturned(owner, planet)` — `EXEC-BG-030`/`EXEC-BG-050`: the revealed token has left the
 *    planet entirely, whether it executed or was discarded for the Event-card option.
 *
 * (Retirement is keyed on the event's `planet` field, which all four carry.)
 */
const PLANET_SCOPED_RETIRING_EVENTS: ReadonlySet<string> = new Set([
  'OrderPlaced',
  'PreemptiveActionUsed',
  'UnexpectedActionUsed',
  'OrderReturned',
])

/**
 * Every redacted event that retires ALL signals at once, because the whole round (or game) they
 * belonged to is over:
 *
 *  - `PlanningPhaseBegan` — `PLAN-BG-010`/`RND-BG-020`: a fresh round's Planning Phase. Every
 *    order from the previous round has been returned; nothing revealed then describes anything
 *    now. This is also the first event of a NEW GAME's first round, so a session that starts a
 *    second game over the same (persisted, reload-surviving) `eventTail` is cleared here too.
 *  - `GameEnded` — nothing from the finished game can describe a later board.
 */
const GLOBAL_RETIRING_EVENTS: ReadonlySet<string> = new Set(['PlanningPhaseBegan', 'GameEnded'])

/**
 * The LIVE (still-applicable) `OrderRevealed` signal per ui planet id, from a redacted event log.
 *
 * Unlike a plain "newest per planet" scan, this is a forward pass **in `seq` order** that both
 * records reveals and RETIRES them again (`PLANET_SCOPED_RETIRING_EVENTS` /
 * `GLOBAL_RETIRING_EVENTS` above): a signal is dropped the moment a later event proves the token
 * it described is gone. A signal therefore never outlives its order, and a planet that merely had
 * *some* order revealed at *some* point in the session carries nothing.
 *
 * The pass sorts by `seq` rather than trusting array order — `consoleStore.eventTail` merges a
 * POST /api/commands response with the SSE stream and only guarantees seq-dedup, not arrival
 * order, and retirement (unlike "keep the max") is order-sensitive.
 *
 * This is deliberately only HALF the answer: the result must still be gated by
 * `pendingRevealFromView` through `effectiveOrderKind`, which is what makes the whole thing
 * correct rather than merely fresher (see this module's header).
 */
export function liveOrderRevealSignals(
  events: readonly LoggedEvent[],
): ReadonlyMap<string, OrderRevealSignal> {
  const result = new Map<string, OrderRevealSignal>()
  const ordered = [...events].sort((a, b) => a.seq - b.seq)
  for (const { seq, event } of ordered) {
    const kindTag = event['@kind']
    if (typeof kindTag !== 'string') continue // malformed — degrade, never throw

    if (GLOBAL_RETIRING_EVENTS.has(kindTag)) {
      result.clear()
      continue
    }

    if (PLANET_SCOPED_RETIRING_EVENTS.has(kindTag)) {
      const uiId = uiPlanetOf(event.planet)
      // An unreadable planet field means we cannot tell WHICH signal to retire. Clearing
      // everything is the safe degradation (under-showing a reveal is invisible; over-showing one
      // is the reported bug), and it can only ever happen on a malformed entry.
      if (uiId === undefined) result.clear()
      else result.delete(uiId)
      continue
    }

    if (kindTag !== 'OrderRevealed') continue
    const uiId = uiPlanetOf(event.planet)
    const owner = event.owner
    const type = event.type
    if (uiId === undefined || typeof owner !== 'string' || typeof type !== 'string') continue
    const kind = WIRE_ORDER_TYPE_TO_KIND[type]
    if (!kind) continue // unrecognized order type — degrade
    result.set(uiId, { seq, ownerId: owner, kind })
  }
  return result
}

/** A wire `planet` field → its ui/manifest planet id, or `undefined` when absent/unknown (the
 *  same "skip, don't guess" discipline `projectView.ts` uses for an unmapped planet). */
function uiPlanetOf(planet: unknown): string | undefined {
  if (typeof planet !== 'string') return undefined
  return engineToUiPlanetId(planet) ?? undefined
}

/** What the VIEW itself says about an order revealed and awaiting resolution right now. */
export interface PendingOrderReveal {
  /** `ExecutionFrame.revealed.owner` — the only player who can have a revealed order open. */
  ownerId: string
  /** `ExecutionFrame.revealed.type`, as a UI kind. This — not the event — is what actually gets
   *  rendered; the event only ever confirms WHICH planet it belongs to. */
  kind: RevealedOrderKind
}

/**
 * The reveal the wire view is reporting as open right now, or `null` when it reports none.
 *
 * Read straight off `ExecutionFrame.revealed` (`engine/state/Frame.java`: *"`revealed`, when
 * present, is the order `current` has revealed this turn and is still awaiting resolution…; empty
 * means `current`'s only legal act is `Command.RevealOrder`"*). There is exactly one
 * `ExecutionFrame` on the stack when the Execution Phase is running and none at any other time —
 * so this is `null` throughout Setup, Planning and Regrouping, which is the property that makes
 * "nothing is ever shown revealed during Planning" hold by construction rather than by check.
 *
 * NOTE it deliberately stays non-null while a `BuildFrame`/`MobilizeFrame`/`ResearchFrame` sits
 * ABOVE the `ExecutionFrame` (execution in progress): `revealed` is only cleared when the order is
 * returned. Suppressing it there would make the override blink off at the exact moment
 * `revealedSlotKinds` takes over, and since the view snapshot (`consoleStore.view`) and the
 * projected slots (`gameStore`, re-seeded asynchronously) are not guaranteed to land on the same
 * tick, that blink could surface as a spurious second flip — the very thing requirement 3 forbids.
 * Holding it lets the two overlap, so the rendered kind is continuous across the handover.
 */
export function pendingRevealFromView(wire: WirePlayerView | undefined): PendingOrderReveal | null {
  const stack = wire?.state?.flow?.stack
  if (!Array.isArray(stack)) return null
  for (const frame of stack) {
    if (frame['@kind'] !== 'ExecutionFrame') continue
    const revealed = frame.revealed
    if (!revealed) continue
    const kind = WIRE_ORDER_TYPE_TO_KIND[revealed.type]
    if (!kind) continue // unrecognized order type — degrade
    return { ownerId: revealed.owner, kind }
  }
  return null
}

/**
 * The kind a slot should actually render as.
 *
 * `viewKind` (`projectView.ts`'s `revealedSlotKinds`) always wins once it has resolved. Otherwise
 * the reveal is granted ONLY if the view's own `pendingReveal` and the planet's live `signal`
 * agree with each other and with this slot's owner — see this module's header for the full rule
 * and why every one of those conjuncts is load-bearing. The value returned in that case is the
 * VIEW's kind: the event's role is purely to identify the planet.
 *
 * `RuleId EXEC_BG_020`: only the TOP slot of a planet's order stack is ever revealed/executed, so
 * callers must pass a defined `signal` only for the top slot of each stack and `undefined` for
 * every other slot (this function is pure/context-free and cannot enforce that itself).
 */
export function effectiveOrderKind(
  viewKind: EffectiveOrderKind,
  ownerId: string,
  pendingReveal: PendingOrderReveal | null,
  signal: OrderRevealSignal | undefined,
): EffectiveOrderKind {
  if (viewKind !== 'unknown') return viewKind
  if (pendingReveal === null || signal === undefined) return 'unknown'
  if (pendingReveal.ownerId !== ownerId) return 'unknown'
  if (signal.ownerId !== ownerId) return 'unknown'
  if (signal.kind !== pendingReveal.kind) return 'unknown'
  return pendingReveal.kind
}
