/**
 * eventCardTargeting — the impure-but-SYNCHRONOUS read layer between the pure classifier and the
 * map.
 */
import { topFrame } from 'sc-console/core'
import type { Command, EventCardId, ResolutionBearingCommand } from 'sc-console/core'
import type { CardId } from '../engine/types'
import { useGameStore } from '../state/gameStore'
import { useLiveStore } from './liveStore'
import { liveLabelCtx, liveModeActive } from './liveGestures'
import { eventCardPlayPlan } from './eventCardPlay'
import type {
  EventCardComposeSession,
  EventCardPlayPlan,
  EventCardTargetOption,
} from './eventCardPlay'
import { useEventCardPlayStore } from './hud/eventCardPlayStore'
import { wireEventCardId } from './projection/projectCatalog'
import { eventCardTargetKey } from './eventCardTargets'
import type { EventCardBoardTargetKind, EventCardTarget } from './eventCardTargets'
import { zAxisSnapId } from './projection/galaxyLayout'
import type { ProjectionIndex } from './projection/projectView'
import { useEventCardComposeStore } from './hud/eventCardComposeStore'

/** What the board is being asked for right now. `compose` is `null` when one click submits. */
export interface ActiveEventCardTargets {
  targetKind: EventCardBoardTargetKind
  /** Every pointable option, each carrying its offered `legal` element by reference. */
  targets: readonly EventCardTargetOption[]
  compose: EventCardComposeSession | null
}

/**
 * The plan for whichever card the tray currently has selected, read synchronously — the
 * store-reading twin of `liveReact.ts`'s `useEventCardPlayOptions` hook.
 */
export function selectedEventCardPlan(): EventCardPlayPlan | null {
  if (!liveModeActive()) return null
  const { legal, wireView } = useLiveStore.getState()
  if (!legal || !wireView) return null
  const top = topFrame(wireView)
  if (top === undefined || top['@kind'] !== 'RegroupingFrame' || top.step !== 'PLAY_EVENT_CARDS')
    return null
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
 * Every board target the currently-selected event card offers RIGHT NOW, or `null` when the
 * board is not the input surface (nothing selected, a bucket-A card, an unwired target kind, …).
 */
export function activeEventCardTargets(): ActiveEventCardTargets | null {
  const plan = selectedEventCardPlan()
  if (plan === null || plan.kind !== 'target') return null
  return { targetKind: plan.targetKind, targets: plan.targets, compose: plan.compose }
}

/**
 * The offered `legal` element AND the {@link EventCardTarget} it names, for a click on
 * `(uiPlanetId, areaIndex)` — or `null`.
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

/**
 * The offered `legal` element a click on `(uiPlanetId, areaIndex)` would submit, or `null` —
 * {@link eventCardTargetOptionForAreaClick}'s `command`, alone, for callers that never needed
 * the target itself.
 */
export function eventCardCommandForAreaClick(
  uiPlanetId: string,
  areaIndex: number,
): Command | null {
  return eventCardTargetOptionForAreaClick(uiPlanetId, areaIndex)?.command ?? null
}

/**
 * The offered `legal` element a click on the ui route/snap id `uiRouteId` would submit, or
 * `null`.
 *
 * Resolves the clicked id through `index.routeIdByUiRoute`, which knows BOTH ends of a z-axis
 * route; `uiRouteByRouteId` names only the major end, so comparing against it made a click on
 * the minor end match nothing (#28).
 */
export function eventCardCommandForRouteClick(uiRouteId: string): Command | null {
  const active = activeEventCardTargets()
  if (!active || active.targetKind !== 'route') return null
  const index = useLiveStore.getState().index
  if (!index) return null
  const route = index.routeIdByUiRoute.get(uiRouteId)
  if (route === undefined) return null
  for (const { target, command } of active.targets) {
    if (target.kind !== 'route') continue
    if (target.route !== route) continue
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

// ── the hot-path predicates: ONE per target kind, each a presence check over the above ──
// These drive BOTH the ring/marker highlight and the click/drop acceptance.

export function eventCardAcceptsAreaClick(uiPlanetId: string, areaIndex: number): boolean {
  return eventCardCommandForAreaClick(uiPlanetId, areaIndex) !== null
}

export function eventCardAcceptsRouteClick(uiRouteId: string): boolean {
  return eventCardCommandForRouteClick(uiRouteId) !== null
}

export function eventCardAcceptsInPlayCard(uiCardId: CardId): boolean {
  return eventCardCommandForInPlayCard(uiCardId) !== null
}

// Nothing above this line is touched.

/** One end of a z-axis route, as `SwapZAxisRouteEndpointsChoice` names it. */
type RouteEndTarget = Extract<EventCardTarget, { kind: 'routeEnd' }>

/**
 * The ui snappoint id (`zaxis-<planet>-<direction>`) one wire route END renders at, or
 * `undefined` when that end has no placed planet (and therefore no snappoint) — see this
 * section's header for why the minor end cannot come out of `uiRouteByRouteId`.
 */
export function uiSnapIdForRouteEnd(
  index: ProjectionIndex,
  route: number,
  majorEnd: boolean,
): string | undefined {
  const geometry = index.layout?.zAxisRoutes?.find((g) => g.id === route)
  if (!geometry) return undefined
  const majorSnap = index.uiRouteByRouteId.get(route)
  const snaps = geometry.ends.map((e) => zAxisSnapId(e.uiPlanetId, e.direction))
  return majorEnd ? snaps.find((s) => s === majorSnap) : snaps.find((s) => s !== majorSnap)
}

/** The engine `EventCardId` of the card the tray currently has selected, or `undefined` — the same
 *  one-line conversion `selectedEventCardPlan` above does, through the one exported inverse. */
function selectedWireCard(): EventCardId | undefined {
  const selectedCardId = useEventCardPlayStore.getState().selectedCardId
  return selectedCardId === null ? undefined : wireEventCardId(selectedCardId)
}

/**
 * Every `{a, b}` route-end pair the offered candidates actually printed for the selected card,
 * read back off each DISTINCT carrier command's own resolution entries. Filtered by `entry.key
 * === card`, so a batch offering two Navigation Error copies contributes only the selected
 * copy's pairs.
 */
function offeredSwapEndPairs(
  active: ActiveEventCardTargets,
): { a: RouteEndTarget; b: RouteEndTarget }[] {
  const card = selectedWireCard()
  if (card === undefined) return []
  const pairs: { a: RouteEndTarget; b: RouteEndTarget }[] = []
  const seenCarriers = new Set<Command>()
  const seenPairs = new Set<string>()
  for (const { command } of active.targets) {
    if (seenCarriers.has(command)) continue
    seenCarriers.add(command)
    for (const entry of (command as unknown as ResolutionBearingCommand).resolutions ?? []) {
      if (entry.key !== card) continue
      if (entry.value['@kind'] !== 'SwapZAxisRouteEndpointsChoice') continue
      const a: RouteEndTarget = {
        kind: 'routeEnd',
        route: entry.value.routeA,
        majorEnd: entry.value.routeAMajorEnd,
      }
      const b: RouteEndTarget = {
        kind: 'routeEnd',
        route: entry.value.routeB,
        majorEnd: entry.value.routeBMajorEnd,
      }
      const key = `${eventCardTargetKey(a)}|${eventCardTargetKey(b)}`
      if (seenPairs.has(key)) continue
      seenPairs.add(key)
      pairs.push({ a, b })
    }
  }
  return pairs
}

/** Adds `target` to `out` unless an end with the same {@link eventCardTargetKey} is already there. */
function pushDistinctEnd(out: RouteEndTarget[], seen: Set<string>, target: RouteEndTarget): void {
  const key = eventCardTargetKey(target)
  if (seen.has(key)) return
  seen.add(key)
  out.push(target)
}

/**
 * **THE one function** for Navigation Error: every route end the board should highlight AND
 * accept a click on, right now.
 * - **nothing picked** — every end any offered candidate names;
 * - **one picked** — that end (a repeat click un-picks it, `eventCardComposeStore.toggle`) plus
 *   every end some offered candidate pairs it with.
 * - **both picked** — only the two picked ends, so the only remaining board gesture is
 *   un-picking one.
 */
export function eventCardRouteEndTargets(): readonly RouteEndTarget[] {
  const active = activeEventCardTargets()
  if (!active || active.targetKind !== 'routeEnd') return []
  const picked = useEventCardComposeStore
    .getState()
    .picked.filter((t): t is RouteEndTarget => t.kind === 'routeEnd')
  const pairs = offeredSwapEndPairs(active)
  const out: RouteEndTarget[] = []
  const seen = new Set<string>()
  if (picked.length === 0) {
    for (const { a, b } of pairs) {
      pushDistinctEnd(out, seen, a)
      pushDistinctEnd(out, seen, b)
    }
    return out
  }
  for (const end of picked) pushDistinctEnd(out, seen, end)
  if (picked.length >= 2) return out
  const firstKey = eventCardTargetKey(picked[0]!)
  for (const { a, b } of pairs) {
    if (eventCardTargetKey(a) === firstKey) pushDistinctEnd(out, seen, b)
    else if (eventCardTargetKey(b) === firstKey) pushDistinctEnd(out, seen, a)
  }
  return out
}

/**
 * The route END a click on the ui snappoint `uiSnapId` would pick, or `null`. Goes wire → ui (the
 * candidate is the thing that exists and the click is matched against it), exactly as
 * {@link eventCardCommandForRouteClick} does one gesture over — never ui → wire, and never by
 * parsing `zaxis-<planet>-<direction>` back into its parts.
 */
export function eventCardRouteEndTargetForClick(uiSnapId: string): RouteEndTarget | null {
  const index = useLiveStore.getState().index
  if (!index) return null
  for (const end of eventCardRouteEndTargets()) {
    if (uiSnapIdForRouteEnd(index, end.route, end.majorEnd) === uiSnapId) return end
  }
  return null
}

/** The hot-path predicate — the `routeEnd` sibling of `eventCardAcceptsRouteClick` above, and the
 *  one both the ring highlight and the click acceptance call. */
export function eventCardAcceptsRouteEndClick(uiSnapId: string): boolean {
  return eventCardRouteEndTargetForClick(uiSnapId) !== null
}
