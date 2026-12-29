/**
 * The per-planet order-reveal JOIN: **the wire *view* decides whether anything is revealed at
 * all; the redacted event log only supplies the one fact the view structurally cannot carry —
 * WHICH PLANET.** Two pure derivations plus the function that combines them.
 */
import type { LoggedEvent, PlayerView as WirePlayerView } from 'sc-console/core'
import { withoutUndoneMoves } from '../undoneMoves'
import { engineToUiPlanetId } from './planetIdMap'

/** Wire `OrderType` → the UI `OrderSlot.kind` a revealed order of that type renders as (mirrors
 *  `projectView.ts`'s own `ORDER_TYPE_TO_KIND` — kept as a separate literal since this module
 *  reads the wire `type` string off an untyped `RedactedEvent`, not a typed `WireOrderType`). */
const WIRE_ORDER_TYPE_TO_KIND: Readonly<Record<string, RevealedOrderKind>> = {
  BUILD: 'build',
  MOBILIZE: 'mobilize',
  RESEARCH: 'research',
  STAR: 'star',
}

export type EffectiveOrderKind = 'unknown' | 'build' | 'mobilize' | 'research' | 'star'
export type RevealedOrderKind = Exclude<EffectiveOrderKind, 'unknown'>

export interface OrderRevealSignal {
  /** The event log `seq` this reveal was observed at — higher is newer. */
  seq: number
  /** The engine `PlayerId` who revealed the order (raw wire string, matches `OrderSlot.ownerId`
   *  once wrapped by `playerId()`). */
  ownerId: string
  /** The revealed order's kind, from `RedactedEvent.OrderRevealed.type`. */
  kind: RevealedOrderKind
}

/**
 * Every redacted event that RETIRES a planet's reveal signal, because it proves the revealed
 * token that signal described is no longer the planet's top order.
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
 * - `PlanningPhaseBegan` — `PLAN-BG-010`/`RND-BG-020`: a fresh round's Planning Phase.
 * - `GameEnded` — nothing from the finished game can describe a later board.
 */
const GLOBAL_RETIRING_EVENTS: ReadonlySet<string> = new Set(['PlanningPhaseBegan', 'GameEnded'])

/**
 * The LIVE (still-applicable) `OrderRevealed` signal per ui planet id, from a redacted event
 * log.
 *
 * A signal therefore never outlives its order, and a planet that merely had *some* order
 * revealed at *some* point in the session carries nothing.
 */
export function liveOrderRevealSignals(
  events: readonly LoggedEvent[],
): ReadonlyMap<string, OrderRevealSignal> {
  const result = new Map<string, OrderRevealSignal>()
  const ordered = withoutUndoneMoves([...events].sort((a, b) => a.seq - b.seq))
  for (const { seq, event } of ordered) {
    const kindTag = event['@kind']
    if (typeof kindTag !== 'string') continue // malformed — degrade, never throw

    if (GLOBAL_RETIRING_EVENTS.has(kindTag)) {
      result.clear()
      continue
    }

    if (PLANET_SCOPED_RETIRING_EVENTS.has(kindTag)) {
      const uiId = uiPlanetOf(event.planet)
      // An unreadable planet field means we cannot tell WHICH signal to retire.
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
  /** `ExecutionFrame.revealed.special`. */
  special: boolean
}

/**
 * The reveal the wire view is reporting as open right now, or `null` when it reports none.
 *
 * Read straight off `ExecutionFrame.revealed` (`engine/state/Frame.java`: *"`revealed`, when
 * present, is the order `current` has revealed this turn and is still awaiting resolution…;
 * empty means `current`'s only legal act is `Command.RevealOrder`"*).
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
    return { ownerId: revealed.owner, kind, special: revealed.special }
  }
  return null
}

/**
 * The kind a slot should actually render as.
 *
 * `RuleId EXEC_BG_020`: only the TOP slot of a planet's order stack is ever revealed/executed,
 * so callers must pass a defined `signal` only for the top slot of each stack and `undefined`
 * for every other slot (this function is pure/context-free and cannot enforce that itself).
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
