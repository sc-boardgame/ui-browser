/**
 * eventCardTargeting — the impure-but-SYNCHRONOUS read layer between the pure classifier and the
 * map (iteration 12, M1; doc `.../iteration12/02-architecture.md` §2).
 *
 * ── One function, so the highlight can never promise what the click then refuses ──────────────
 * `docs/ui-element-hookup-guide.md` §5.2 states the rule and this module is its fourth instance
 * (after `unitDropCandidates`, `liveAcceptsSetupUnitDrop`, `liveAcceptsGrantedUnitDrop`): the ring
 * that lights up an area and the handler that accepts a click on it are the SAME presence check
 * over the SAME `legal`-derived target list. Every predicate below is a one-line wrapper over
 * {@link eventCardCommandForAreaClick} and friends, and the highlight hooks (M2/M3, in
 * `liveReact.ts`) call those exact functions rather than a parallel derivation.
 *
 * ── Never cached, never in React state (hazard H7) ───────────────────────────────────────────
 * Every function here reads `useLiveStore.getState()` / `useEventCardPlayStore.getState()` at call
 * time. A target list held in React state survives a re-seed that withdrew the offer, so the
 * highlight would keep promising a click the server has already stopped accepting. Reading
 * synchronously means an offer withdrawn under the player's hand goes dark in the same frame the
 * click stops being accepted.
 *
 * ── No legality is re-derived here, or anywhere downstream of here ───────────────────────────
 * The engine already crossed every printed option with every eligible board position and re-ran
 * each through `Decider.decide` before offering it. So *"may this go here"* is answered entirely
 * by whether a matching command is in `legal`. **No capacity, ownership, adjacency or limit test
 * appears in this file** — the same negative property `liveAcceptsGrantedUnitDrop` is documented
 * and tested for.
 *
 * ── ids: `ProjectionIndex`, never a parser (`07-implementation-seams.md` §2) ─────────────────
 * A click arrives in UI ids; a candidate carries WIRE ids. The mapping between them already exists
 * on `ProjectionIndex` and is reached exactly the way the shipped gestures reach it. In particular
 * an `AreaResourceCardId` is **matched, never constructed**: each candidate's own `planet` is
 * mapped forward to a ui planet id and compared against the clicked `(uiPlanetId, areaIndex)`, so
 * the clicked area NAMES a candidate that already exists and the command carrying it is submitted
 * by reference. Building one client-side would be constructing part of a command — the thing the
 * hookup guide §3.1 forbids, and the reason every test here asserts `toBe`.
 *
 * ── A note for M2/M3, on the import cycle you are about to create ────────────────────────────
 * This module imports `liveLabelCtx`/`liveModeActive` from `liveGestures.ts`. When M2/M3 add their
 * click handlers to `liveGestures.ts` and import the predicates below, that becomes a module cycle
 * — and it is a **call-time** cycle only (both sides use each other's function declarations inside
 * function bodies, never at module-init time), which ESM resolves correctly. **Do not "fix" it by
 * copying `liveLabelCtx` into this file**: two label contexts is exactly how the row and the map
 * come to disagree about which candidate a click named.
 */
import type { Command } from 'sc-console/core'
import type { CardId } from '../engine/types'
import { topFrame } from 'sc-console/core'
import { useGameStore } from '../state/gameStore'
import { useLiveStore } from './liveStore'
import { liveLabelCtx, liveModeActive } from './liveGestures'
import { eventCardPlayPlan } from './eventCardPlay'
import type { EventCardComposeSession, EventCardPlayPlan, EventCardTargetOption } from './eventCardPlay'
import { useEventCardPlayStore } from './hud/eventCardPlayStore'
import { wireEventCardId } from './projection/projectCatalog'
import type { EventCardBoardTargetKind } from './eventCardTargets'

/**
 * What the board is being asked for right now. `compose` is `null` when one click submits.
 *
 * [Iteration 12, M4b] Typed as the FULL {@link EventCardComposeSession} (`{min, max, model,
 * confirm}`), not just its `{min, max}` stub — M4's plan already carries the richer shape through
 * here (object literals widen fine), but M1's own `{min,max}` annotation hid `model`/`confirm` from
 * every reader of this type. The click handler needs `compose.max` (H6) and the eventual Confirm
 * press needs `compose.confirm` to stay the SAME closure `composePlanFor` built — re-deriving either
 * from a narrower view of this object is exactly how hazard H10 gets reintroduced.
 */
export interface ActiveEventCardTargets {
  targetKind: EventCardBoardTargetKind
  /** Every pointable option, each carrying its offered `legal` element by reference. */
  targets: readonly EventCardTargetOption[]
  compose: EventCardComposeSession | null
}

/**
 * The plan for whichever card the tray currently has selected, read synchronously — the
 * store-reading twin of `liveReact.ts`'s `useEventCardPlayOptions` hook.
 *
 * The two derive the same answer from the same four inputs, deliberately and separately: the hook
 * exists to re-render a React tree, this function exists to answer a pointer event on a `<mesh>`
 * with no render in between. Sharing one would mean either a hook the gesture layer cannot call or
 * a subscription the map does not need. **That they agree is a PROPERTY, not an assumption** —
 * `eventCardTargeting.test.ts` asserts it directly, the same way `liveMode.test.ts` pins
 * `isLiveMode` against `sessionWiring`'s re-expression of it.
 *
 * Which `@type` is classified follows the hook's own rule and for the hook's own reason: while the
 * engine has parked a drawn card at `DrawnForImmediateExecution(me)`, the only legal continuation
 * is `ResolveDrawnEventCard` naming that exact card, so a selection ON the pending card classifies
 * as that and everything else as `PlayEventCard`. This is not a client-side pre-empt of anything:
 * the classifier still asks `legal`, and if `legal` offers nothing the answer is "not offered".
 */
export function selectedEventCardPlan(): EventCardPlayPlan | null {
  if (!liveModeActive()) return null
  const { legal, wireView } = useLiveStore.getState()
  if (!legal || !wireView) return null
  const top = topFrame(wireView)
  if (top === undefined || top['@kind'] !== 'RegroupingFrame' || top.step !== 'PLAY_EVENT_CARDS') return null
  const selectedCardId = useEventCardPlayStore.getState().selectedCardId
  if (selectedCardId === null) return null
  const { eventCardsInHand, pendingEventCardResolution } = useGameStore.getState().localPlayer
  const pending = pendingEventCardResolution ?? null
  const isPending = pending !== null && pending === selectedCardId
  if (!isPending && !(eventCardsInHand ?? []).includes(selectedCardId)) return null
  const card = wireEventCardId(selectedCardId)
  if (card === undefined) return null
  const labelCtx = liveLabelCtx()
  return eventCardPlayPlan({
    legal,
    card,
    type: isPending ? 'ResolveDrawnEventCard' : 'PlayEventCard',
    def: labelCtx.catalog?.eventCardDef(card),
    labelCtx,
  })
}

/**
 * Every board target the currently-selected event card offers RIGHT NOW, or `null` when the board
 * is not the input surface (nothing selected, a bucket-A card, an unwired target kind, …).
 *
 * This is the single source both the highlight and the hit-test read. `null` while
 * `WIRED_TARGET_KINDS` is empty, which is M1's whole point.
 */
export function activeEventCardTargets(): ActiveEventCardTargets | null {
  const plan = selectedEventCardPlan()
  if (plan === null || plan.kind !== 'target') return null
  return { targetKind: plan.targetKind, targets: plan.targets, compose: plan.compose }
}

/**
 * The offered `legal` element AND the {@link EventCardTarget} it names, for a click on
 * `(uiPlanetId, areaIndex)` — or `null`.
 *
 * The `AreaResourceCardId`-is-matched-never-constructed seam (see this file's header): the
 * candidate's engine `PlanetId` is mapped FORWARD through `index.planetIdMap.toUi`, so an engine
 * planet the ui does not know simply never matches — it is not guessed at, and it is not parsed
 * back out of the clicked id.
 *
 * [Iteration 12, M4b] `eventCardCommandForAreaClick` below is a thin wrapper over this — the pair
 * (not just the command) is what a compose-mode click needs to hand to
 * `eventCardComposeStore.toggle`, and deriving both from the SAME loop is what keeps a single-click
 * submit and a composing accumulate from ever naming a different target for the same click.
 */
export function eventCardTargetOptionForAreaClick(
  uiPlanetId: string,
  areaIndex: number,
): EventCardTargetOption | null {
  const active = activeEventCardTargets()
  if (!active || active.targetKind !== 'area') return null
  const index = useLiveStore.getState().index
  if (!index) return null
  for (const option of active.targets) {
    const { target } = option
    if (target.kind !== 'area' || target.areaIndex !== areaIndex) continue
    if (index.planetIdMap.toUi(target.planet) !== uiPlanetId) continue
    return option
  }
  return null
}

/** The offered `legal` element a click on `(uiPlanetId, areaIndex)` would submit, or `null` —
 *  {@link eventCardTargetOptionForAreaClick}'s `command`, alone, for callers that never needed the
 *  target itself (the highlight predicate below, and every M2/M3-era single-click caller). */
export function eventCardCommandForAreaClick(uiPlanetId: string, areaIndex: number): Command | null {
  return eventCardTargetOptionForAreaClick(uiPlanetId, areaIndex)?.command ?? null
}

/**
 * The offered `legal` element a click on the ui route/snap id `uiRouteId` would submit, or `null`.
 *
 * Goes wire → ui via `index.uiRouteByRouteId` rather than ui → wire, for the same reason as the
 * area case: the candidate is the thing that exists, and the click is matched against it.
 */
export function eventCardCommandForRouteClick(uiRouteId: string): Command | null {
  const active = activeEventCardTargets()
  if (!active || active.targetKind !== 'route') return null
  const index = useLiveStore.getState().index
  if (!index) return null
  for (const { target, command } of active.targets) {
    if (target.kind !== 'route') continue
    if (index.uiRouteByRouteId.get(target.route) !== uiRouteId) continue
    return command
  }
  return null
}

/** The offered `legal` element a click on an in-play event card would submit, or `null`. Takes a
 *  UI `CardId` (what a rendered card carries) and converts it once, through the one inverse the
 *  projection exports — never by re-deriving the namespace offset. */
export function eventCardCommandForInPlayCard(uiCardId: CardId): Command | null {
  const active = activeEventCardTargets()
  if (!active || active.targetKind !== 'inPlayCard') return null
  const card = wireEventCardId(uiCardId)
  if (card === undefined) return null
  for (const { target, command } of active.targets) {
    if (target.kind === 'inPlayCard' && target.card === card) return command
  }
  return null
}

// ── the hot-path predicates: ONE per target kind, each a presence check over the above ────────
// These drive BOTH the ring/marker highlight and the click/drop acceptance. They exist as their
// own names (rather than callers writing `!== null`) so that a highlight hook and a click handler
// are visibly calling the same thing — the hookup guide §5.2 property, made greppable.

export function eventCardAcceptsAreaClick(uiPlanetId: string, areaIndex: number): boolean {
  return eventCardCommandForAreaClick(uiPlanetId, areaIndex) !== null
}

export function eventCardAcceptsRouteClick(uiRouteId: string): boolean {
  return eventCardCommandForRouteClick(uiRouteId) !== null
}

export function eventCardAcceptsInPlayCard(uiCardId: CardId): boolean {
  return eventCardCommandForInPlayCard(uiCardId) !== null
}
