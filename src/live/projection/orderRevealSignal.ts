/**
 * The AUTHORITATIVE per-planet order-reveal signal, derived from the live redacted event log
 * (`consoleStore.eventTail`) rather than the wire *view* snapshot — [live-testing bug fix,
 * defect #4] "reveal doesn't play the flip animation, execute does."
 *
 * **The mechanism.** `OrderSlots.tsx`'s reveal-FLIP animation fires when a slot's `kind`
 * transitions from `'unknown'` to a revealed kind (see that file's header). That `kind` comes
 * from `projectView.ts`'s `revealedSlotKinds()`, which has exactly two ways to learn a face-down
 * order's real type:
 *   1. `BuildFrame`/`MobilizeFrame` in the flow stack — carries `planet` directly. Unambiguous,
 *      but only appears once `Command.ExecuteOrder` has already committed the order (`RuleId
 *      EXEC_BG_030`+): this is EXECUTE, not reveal.
 *   2. `ExecutionFrame.revealed` (a bare wire `OrderId` — engine `engine/state/OrderId.java`
 *      carries `(owner, type, special, index)`, no `planet`) — the genuine pre-execute REVEAL
 *      window. Since the id has no planet, `revealedSlotKinds`'s `uniqueTopTokenPlanet` guesses
 *      it from "the one planet where `owner`'s token is on top" — which only resolves when that
 *      owner has EXACTLY ONE such planet. A player who placed more than one order this round (the
 *      ordinary case, not an edge case — Planning places one order per turn, typically several
 *      per round) has more than one, so the guess is ambiguous and `revealedSlotKinds` leaves the
 *      slot `'unknown'` "until execution" (see that function's own doc comment). The slot's `kind`
 *      then jumps straight from `'unknown'` to revealed at path (1) — i.e. the FIRST time the UI
 *      ever learns the type is when it starts executing, so that's when the flip fires. Reveal
 *      itself is invisible to the view-derived `kind` in exactly the common case.
 *
 * **The fix.** `RedactedEvent.OrderRevealed` (`rulesEngine`
 * `engine/view/RedactedEvent.java`: `record OrderRevealed(PlayerId owner, OrderType type,
 * PlanetId planet, boolean special)`) carries `planet` directly — it is the authoritative,
 * unambiguous per-planet reveal signal the wire *view* snapshot doesn't have room for. It already
 * flows into the client via `consoleStore.eventTail` (`sc-console/core`'s `LoggedEvent[]`, fed by
 * both the POST /api/commands response and the SSE stream). This module extracts "the newest
 * `OrderRevealed` seen per ui planet id" from that log so `OrderSlots.tsx` can use it as an
 * OVERRIDE for the top slot's effective kind whenever the view's own `kind` hasn't resolved yet —
 * making the flip (and the icon it flips to) land at the real reveal moment instead of waiting for
 * execute. `Command.ExecuteOrder` deliberately emits no `OrderRevealed` of its own (it emits
 * `BuildingStarted`/`MobilizationStarted`/`ResearchStarted`), so once a slot's effective kind has
 * resolved via this signal, execute naturally does nothing further to it — no second flip.
 *
 * Pure: `(events) -> Map`. No React, no store access. `RedactedEvent`'s wire shape is untyped
 * (`{'@kind': string; [field: string]: unknown}` — sc-console/core's own formatter-friendly
 * contract), so every field read here is guarded; a malformed/unrecognized entry is skipped, never
 * thrown (matches every other module in this layer).
 *
 * **Known bound (documented, not chased further):** the map keeps only the NEWEST reveal per
 * planet, with no way to tell whether it still describes the CURRENT top order — an event carries
 * no order id/index to correlate against. `OrderSlots.tsx` only trusts this override while the
 * view's own `kind` is still `'unknown'` AND the event's owner matches the current top slot's
 * owner, which closes the gap for Build/Mobilize orders (their execute always passes through the
 * unambiguous `BuildFrame`/`MobilizeFrame` checkpoint, which supersedes/retires the override before
 * the slot could be reused). The one narrow residual: a Research order (which has no such
 * checkpoint — `decideExecuteOrder` resolves it atomically, no frame pushed) resolved and replaced
 * by a NEW face-down order from the very same owner at the very same planet, before the view ever
 * independently resolved the old one. Rare, and no worse than today's status quo of never showing
 * research reveals at all for an ambiguous owner.
 */
import type { LoggedEvent } from 'sc-console/core'
import { engineToUiPlanetId } from './planetIdMap'

/** Wire `OrderType` → the UI `OrderSlot.kind` a revealed order of that type renders as (mirrors
 *  `projectView.ts`'s own `ORDER_TYPE_TO_KIND` — kept as a separate literal since this module
 *  reads the wire `type` string off an untyped `RedactedEvent`, not a typed `WireOrderType`). */
const WIRE_ORDER_TYPE_TO_KIND: Readonly<Record<string, 'build' | 'mobilize' | 'research'>> = {
  BUILD: 'build',
  MOBILIZE: 'mobilize',
  RESEARCH: 'research',
}

export interface OrderRevealSignal {
  /** The event log `seq` this reveal was observed at — higher is newer. */
  seq: number
  /** The engine `PlayerId` who revealed the order (raw wire string, matches `OrderSlot.ownerId`
   *  once wrapped by `playerId()`). */
  ownerId: string
  /** The revealed order's real kind, straight from `RedactedEvent.OrderRevealed.type`. */
  kind: 'build' | 'mobilize' | 'research'
}

/**
 * The newest `OrderRevealed` event per ui planet id, from a live redacted-event log. Later
 * entries (by `seq`) win — a planet's top order can be revealed, resolved, and a new one revealed
 * again later in the same session, and only the latest matters for "what should the top slot show
 * right now."
 */
export function latestOrderRevealByUiPlanet(
  events: readonly LoggedEvent[],
): ReadonlyMap<string, OrderRevealSignal> {
  const result = new Map<string, OrderRevealSignal>()
  for (const { seq, event } of events) {
    if (event['@kind'] !== 'OrderRevealed') continue
    const enginePlanet = event.planet
    const owner = event.owner
    const type = event.type
    if (typeof enginePlanet !== 'string' || typeof owner !== 'string' || typeof type !== 'string') {
      continue // malformed/redacted-away — degrade, never throw (this layer's convention)
    }
    const uiId = engineToUiPlanetId(enginePlanet)
    if (!uiId) continue // unknown planet — same "skip, don't guess" discipline as projectView.ts
    const kind = WIRE_ORDER_TYPE_TO_KIND[type]
    if (!kind) continue // unrecognized order type — degrade
    const prev = result.get(uiId)
    if (prev === undefined || seq > prev.seq) {
      result.set(uiId, { seq, ownerId: owner, kind })
    }
  }
  return result
}

export type EffectiveOrderKind = 'unknown' | 'build' | 'mobilize' | 'research'

/**
 * The kind a slot should actually render as — preferring the wire *view*'s own derivation
 * (`viewKind`, `projectView.ts`'s `revealedSlotKinds`) whenever it has already resolved, and
 * falling back to the authoritative event-derived `reveal` signal only while the view still says
 * `'unknown'` AND `reveal`'s owner matches this slot's owner. `RuleId EXEC_BG_020`: only the TOP
 * slot of a planet's order stack is ever revealed/executed, so callers should only ever pass a
 * defined `reveal` for the top slot of each stack — every other slot should pass `undefined`
 * unconditionally (this function has no way to enforce that itself, being pure/context-free).
 *
 * This is what makes `OrderSlots.tsx`'s reveal-FLIP animation (which fires on a slot's rendered
 * kind transitioning from `'unknown'` to a revealed kind) land at the actual reveal moment instead
 * of the later execute moment `viewKind` alone would wait for — see this module's header for the
 * full mechanism. `Command.ExecuteOrder` emits no `OrderRevealed` of its own, so once a slot's
 * effective kind has resolved via `reveal`, execute changes nothing further about it (no second
 * flip) — by design, not by omission.
 */
export function effectiveOrderKind(
  viewKind: EffectiveOrderKind,
  ownerId: string,
  reveal: OrderRevealSignal | undefined,
): EffectiveOrderKind {
  if (viewKind !== 'unknown') return viewKind
  if (reveal && reveal.ownerId === ownerId) return reveal.kind
  return 'unknown'
}
