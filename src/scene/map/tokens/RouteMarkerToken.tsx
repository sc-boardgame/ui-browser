/**
 * The draggable route-marker token — a transport — that snaps onto route snappoints
 * (RouteMarkers.tsx) and z-axis stub snappoints. Was a neutral `[PLACEHOLDER]` hex-prism
 * (`cylinderGeometry`); now the REAL transport asset: the coin model (`coin8.obj`, via
 * `useTransportModel`) textured with the owner's per-leader `transport.jpg` (`transportArt.ts`).
 * - Snap radius: reuse `DROP_SNAP_RADIUS` (`sceneConstants.ts`) — no new hit-test logic.
 * - Data path: markers are seeded via the optional `PlayerView.routeMarkers` field (fixture:
 *   `src/engine/fixtures/playerView.ts`; live: `projectView.ts`, from `state.transports`), held
 *   in `gameStore.routeMarkers`, and moved by `gameStore.moveRouteMarker(markerId, toRouteId)`
 *   (mirrors `moveUnitGroup`).
 */
import { forwardRef } from 'react'
import type { Group } from 'three'
import type { LeaderSlug } from '../../../state/factions'
import { transportArt } from './transportArt'
import { CoinMarker } from './CoinMarker'

export interface RouteMarkerTokenProps {
  /** Owner's leader identity — picks which per-leader `transport.jpg` textures the coin.
   *  Resolve via `leaderSlugFromHeroArt(marker.heroArt)` (`src/state/factions.ts`), which
   *  already degrades a missing/unrecognized `heroArt` to `DEFAULT_LEADER_SLUG`, so this is
   *  never left to guess a fallback itself. */
  leaderSlug: LeaderSlug
  /** Optional emissive lift (e.g. when it is a hovered drop candidate). */
  emissive?: string
  emissiveIntensity?: number
}

/** The transport coin: `CoinMarker` (the shared `coin8.obj` + texture renderer, extracted from this
 *  component when the Brood War conquest-point and mind-control coins needed the same piece) with
 *  the owner's per-leader `transport.jpg`. */
export const RouteMarkerToken = forwardRef<
  Group,
  RouteMarkerTokenProps & { position?: [number, number, number] }
>(function RouteMarkerToken({ leaderSlug, emissive, emissiveIntensity, position }, ref) {
  return (
    <CoinMarker
      ref={ref}
      artUrl={transportArt(leaderSlug)}
      emissive={emissive}
      emissiveIntensity={emissiveIntensity}
      position={position}
    />
  )
})
