/**
 * [Iteration 3, A5] The draggable route-marker token — a transport — that snaps onto route
 * snappoints (RouteMarkers.tsx) and z-axis stub snappoints (Stream B). Was a neutral
 * `[PLACEHOLDER]` hex-prism (`cylinderGeometry`); now the REAL transport asset: the coin model
 * (`coin8.obj`, via `useTransportModel`) textured with the owner's per-leader `transport.jpg`
 * (`transportArt.ts`). The coin is authored already lying flat in the X/Z plane (thin along Y),
 * so — unlike the old cylinder — no lie-flat rotation is needed; the only rotation knob is
 * `TRANSPORT_COIN_FLIP_X` (`sceneConstants.ts`), which picks which of the coin's two
 * (transport.jpg-textured) faces ends up facing up.
 *
 * Texture loading follows `Planet.tsx`'s per-instance texture effect exactly (load + dispose,
 * StrictMode-safe): a stable `useMemo`'d `MeshStandardMaterial` gets its `.map` set once the
 * `TextureLoader` resolves, with `colorSpace = SRGBColorSpace`, and both the texture and the
 * material are disposed on unmount / url change. `emissive`/`emissiveIntensity` (the hover/drop
 * highlight) are applied declaratively via a `<primitive>` wrapping that same material so they
 * stay reactive across renders without a second imperative effect.
 *
 * SHARED CONTRACT (owned by Stream A / this file, consumed by Stream B — see
 * docs/agents/tasks/iteration3/05-milestones-testing-acceptance.md §2):
 *
 *  - `DragKind`: `'routeMarker'` — added to the union in `src/scene/dnd/types.ts`, mirrored
 *    in `src/state/uiStore.ts`'s `DragKind`/`DragState` (the latter gained an optional
 *    `fromRoute?: string | null` alongside the existing `fromPlanet`, since a route-marker
 *    drag originates at a route snappoint, not a planet).
 *
 *  - This component's props: presentational only, mirrors `UnitModel`'s shape so `DragLayer`
 *    can render a floating look-alike copy via a ref (see `DragLayer.tsx`'s
 *    `switch (drag.kind)` branch for `'routeMarker'`) — now ALSO taking `leaderSlug` (the
 *    owner's leader identity, resolved by the caller via `leaderSlugFromHeroArt` from the
 *    marker's `heroArt`) so the right per-leader `transport.jpg` is picked. It does NOT take a
 *    routeId/entityId — the OWNING renderer (`RouteMarkers.tsx` today; a z-axis-stub registrar
 *    later) wraps it in a positioned `<group>` with its own `onPointerDown`, exactly like
 *    `UnitGroupTokens`/`UnitModel`:
 *      ```tsx
 *      <group position={[world.x, TOKEN_Y, world.z]} onPointerDown={onPointerDown}>
 *        <RouteMarkerToken leaderSlug={leaderSlugFromHeroArt(marker.heroArt)} />
 *      </group>
 *      ```
 *    `onPointerDown` (button 0, `e.stopPropagation()`) calls:
 *      `setDrag({ entityId: marker.id, kind: 'routeMarker', fromPlanet: null, fromRoute: marker.routeId })`
 *    where `marker.routeId` is the CURRENT route snappoint's own id (== that route's
 *    `RouteSnap.id` / DropTarget id, e.g. `route-<planetA>-<planetB>`, see `routes.ts`).
 *    While `drag?.entityId === marker.id` the owning renderer must hide the on-snap token
 *    (it is being shown by `DragLayer` instead) — same pattern as `UnitGroupTokens`.
 *
 *  - DropTarget shape (registered once per route snappoint, by the owning renderer):
 *      ```ts
 *      {
 *        id: <that route's own snap id>,       // e.g. RouteSnap.id — NOT a compound id
 *        kind: 'slot',
 *        worldAnchor: <snappoint world position>,
 *        accepts: (p: DragPayload) => p.kind === 'routeMarker',
 *        onDrop: (p: DragPayload) => {
 *          // Optimistic local move onto this route snappoint (prototype).
 *          // TODO: reconcile with server events.
 *          moveRouteMarker(p.id, <this route's own snap id>)
 *        },
 *      }
 *      ```
 *    Using the route's OWN snap id as the DropTargetId (unlike per-area planet targets,
 *    which use a compound `<planetId>#area<i>` id) lets `useDragToken.ts` resolve the drag
 *    origin with a direct registry lookup (`registry[drag.fromRoute]`), no fallback needed.
 *
 *  - Snap radius: reuse `DROP_SNAP_RADIUS` (`sceneConstants.ts`) — no new hit-test logic.
 *
 *  - Data path: markers are seeded via the optional `PlayerView.routeMarkers` field (fixture:
 *    `src/engine/fixtures/playerView.ts`; live: `projectView.ts`, from `state.transports`),
 *    held in `gameStore.routeMarkers`, and moved by `gameStore.moveRouteMarker(markerId,
 *    toRouteId)` (mirrors `moveUnitGroup`). Stream B's z-axis stub markers should reuse the
 *    SAME `routeMarkers`/`moveRouteMarker` mechanism (approach (b) in docs 05 §2) rather than
 *    inventing a second one.
 */
import { forwardRef, useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { loadCappedTexture } from '../../lib/cappedTexture'
import type { Group } from 'three'
import type { LeaderSlug } from '../../../state/factions'
import { TRANSPORT_COIN_FLIP_X } from '../../sceneConstants'
import { transportArt } from './transportArt'
import { useTransportModel } from './useTransportModel'

const COIN_MODEL_URL = '/assets/models/coin8.obj'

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

export const RouteMarkerToken = forwardRef<
  Group,
  RouteMarkerTokenProps & { position?: [number, number, number] }
>(function RouteMarkerToken(
  { leaderSlug, emissive = '#000000', emissiveIntensity = 0, position },
  ref,
) {
  const geometry = useTransportModel(COIN_MODEL_URL)
  const url = transportArt(leaderSlug)

  // --- coin texture (owned per-token; loaded + disposed here, StrictMode-safe) — follows
  // Planet.tsx's top-face texture effect exactly. ---
  const material = useMemo(
    () => new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.15 }),
    [],
  )
  useEffect(() => {
    let disposed = false
    let texture: THREE.Texture | null = null
    // Capped, not raw: this repo's committed art is scanned at print resolution and a texture
    // costs `w * h * 4` bytes on the GPU whatever its file size. See
    // `scene/lib/cappedTexture.ts` for the measured figures and the Android context loss they
    // caused. Same callback timing and same ownership as the `TextureLoader` pair this replaced.
    loadCappedTexture(url, (tex) => {
      if (disposed) {
        tex.dispose()
        return
      }
      tex.colorSpace = THREE.SRGBColorSpace
      tex.anisotropy = 4
      texture = tex
      material.map = tex
      material.needsUpdate = true
    })
    return () => {
      disposed = true
      if (texture) {
        material.map = null
        texture.dispose()
      }
    }
  }, [url, material])
  useEffect(() => () => material.dispose(), [material])

  return (
    <group ref={ref} position={position}>
      {/* Coin already lies flat in X/Z (thin along Y) — TRANSPORT_COIN_FLIP_X is the one knob
          that swaps which authored-UV cap (== which half of transport.jpg) faces up. */}
      <mesh geometry={geometry} rotation={[TRANSPORT_COIN_FLIP_X, 0, 0]}>
        <primitive
          object={material}
          attach="material"
          emissive={emissive}
          emissiveIntensity={emissiveIntensity}
        />
      </mesh>
    </group>
  )
})
