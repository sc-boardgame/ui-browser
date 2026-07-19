/**
 * Z-axis route markers (02 §5 / iteration 3 Stream B): the mockup's yellow half-circles that
 * cap dangling planet stubs flagged in `zAxisStubs`. Each is a TEXTURED half-disc using
 * /assets/z-axis/yellow.jpg (1024² RGB, no alpha).
 *
 * ASSET (verified by opening yellow.jpg): a yellow half-circle inscribed in the image's
 * BOTTOM half — flat/diameter edge on the vertical midline, arc bulging toward the image
 * bottom, with a ~0.05 black border all round; the TOP half is solid black.
 *
 * [B1] Texture ↔ geometry alignment is done with AUTHORED UVs (`zAxisHalfDiscUVs`, pure +
 * tested in zAxis.ts) rather than the old symmetric repeat/offset trim: the half-disc's
 * vertices are mapped straight onto the painted semicircle (bottom half, inset by
 * Z_AXIS_TEX_INSET), so the yellow fully fills the geometry and no black is ever sampled. The
 * texture keeps its default sampling (flipY=true, identity repeat/offset).
 *
 * [B2] The half-disc's flat edge sits on the stub SEAM at world STUB_REACH (see
 * `zAxisMarkerTransform`), arc bulging outward past the tip — it caps the route the way a
 * neighbouring planet's edge would. The base cap bulges its arc toward local −Z; the per-stub
 * `rotationY` (pure, tested) turns that arc OUTWARD along the stub (FIX 3, unchanged).
 *
 * [B3] Each stub also carries a world-space route DROP TARGET (`kind: 'slot'`, accepts
 * `routeMarker`) + an anchor ring + an initial placeholder RouteMarkerToken, reusing Stream
 * A5's shared route-marker contract verbatim (see RouteMarkerToken.tsx's header). This is a
 * <Planet> child, so token/ring positions are planet-local; the drop-target worldAnchor is
 * composed into WORLD space (planet world + rotationY), mirroring AreaMarkers.
 */
import { useMemo } from 'react'
import * as THREE from 'three'
import { useLoader } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import type { Direction, PlanetId } from '../../../engine/types'
import { useGameStore } from '../../../state/gameStore'
import { useUiStore } from '../../../state/uiStore'
import {
  TOKEN_Y,
  Z_AXIS_MARKER_RADIUS,
  Z_AXIS_MARKER_SEGMENTS,
  Z_AXIS_TEX_INSET,
  ROUTE_MARKER_RADIUS,
  SNAP_ANCHOR_COLOR,
} from '../../sceneConstants'
import { useRegisterDropTarget } from '../../dnd/registry'
import type { DropTarget, DragPayload } from '../../dnd/types'
import { zAxisMarkerTransform, zAxisHalfDiscUVs, zAxisSnappoints, type ZAxisSnap } from '../zAxis'
import { RouteMarkerToken } from './RouteMarkerToken'

const Z_AXIS_ART = '/assets/z-axis/yellow.jpg'

/** One z-axis stub's route drop target (world-space) — mirrors RouteMarkers' RouteDropTarget
 *  / AreaMarkers' AreaDropTarget. Renders nothing; the anchor ring is drawn by the parent. */
function ZAxisDropTarget({ snap }: { snap: ZAxisSnap }) {
  const moveRouteMarker = useGameStore((s) => s.moveRouteMarker)

  const target = useMemo<DropTarget>(
    () => ({
      id: snap.id,
      kind: 'slot',
      worldAnchor: new THREE.Vector3(snap.world.x, TOKEN_Y, snap.world.z),
      accepts: (p: DragPayload) => p.kind === 'routeMarker',
      onDrop: (p: DragPayload) => {
        // Optimistic local move onto this z-axis snappoint (prototype).
        // TODO: reconcile with server events.
        moveRouteMarker(p.id, snap.id)
      },
    }),
    [snap.id, snap.world.x, snap.world.z, moveRouteMarker],
  )
  useRegisterDropTarget(target)

  return null
}

export function ZAxisMarker({
  planetId,
  stubs,
  world,
  rotationY,
}: {
  planetId: PlanetId
  stubs: Direction[]
  world: { x: number; z: number }
  rotationY: number
}) {
  const tex = useLoader(THREE.TextureLoader, Z_AXIS_ART)
  useMemo(() => {
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = 4
    // Default sampling: authored UVs (below) already land inside the painted half-circle,
    // so no repeat/offset trim is needed (identity keeps flipY=true's bottom-half mapping).
    tex.needsUpdate = true
    return tex
  }, [tex])

  // Half-disc geometry with AUTHORED UVs (B1) — built once, reused by every stub.
  const geo = useMemo(() => {
    const g = new THREE.CircleGeometry(
      Z_AXIS_MARKER_RADIUS,
      Z_AXIS_MARKER_SEGMENTS,
      Math.PI,
      Math.PI,
    )
    g.setAttribute(
      'uv',
      new THREE.BufferAttribute(zAxisHalfDiscUVs(Z_AXIS_MARKER_SEGMENTS, Z_AXIS_TEX_INSET), 2),
    )
    return g
  }, [])

  // World-space snappoints (drop targets) + planet-local seam per stub (single source of
  // truth: zAxisMarkerTransform, via zAxisSnappoints).
  const snaps = useMemo(
    () => zAxisSnappoints(planetId, stubs, world, rotationY),
    [planetId, stubs, world, rotationY],
  )
  const snapById = useMemo(() => new Map(snaps.map((s) => [s.id, s])), [snaps])

  const routeMarkers = useGameStore((s) => s.routeMarkers)
  const drag = useUiStore((s) => s.drag)
  const setDrag = useUiStore((s) => s.setDrag)

  return (
    <group>
      {/* textured half-disc per stub — flat edge on the seam, arc outward (rotationY) */}
      {stubs.map((d) => {
        const t = zAxisMarkerTransform(d)
        return (
          <group
            key={d}
            position={[t.offset.x, TOKEN_Y, t.offset.z]}
            rotation={[0, t.rotationY, 0]}
          >
            <mesh geometry={geo} rotation={[-Math.PI / 2, 0, 0]}>
              <meshBasicMaterial map={tex} toneMapped={false} />
            </mesh>
          </group>
        )
      })}

      {/* one anchor ring per snappoint, at the seam (marker centre) */}
      {snaps.map((s) => (
        <mesh
          key={`ring-${s.id}`}
          position={[s.local.x, TOKEN_Y - 0.01, s.local.z]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <ringGeometry args={[ROUTE_MARKER_RADIUS * 0.55, ROUTE_MARKER_RADIUS, 6]} />
          <meshBasicMaterial color={SNAP_ANCHOR_COLOR} transparent opacity={0.65} />
        </mesh>
      ))}

      {/* world-space route drop targets (B3) */}
      {snaps.map((s) => (
        <ZAxisDropTarget key={`drop-${s.id}`} snap={s} />
      ))}

      {/* placeholder route-marker tokens currently sitting on this planet's z-axis snaps */}
      {routeMarkers.map((marker) => {
        const s = snapById.get(marker.routeId)
        if (!s) return null // not on one of this planet's z-axis snaps
        if (drag?.entityId === marker.id) return null // being dragged -> shown in DragLayer
        const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
          if (e.button !== 0) return
          e.stopPropagation() // do not start a pan
          setDrag({
            entityId: marker.id,
            kind: 'routeMarker',
            fromPlanet: null,
            fromRoute: marker.routeId,
          })
        }
        return (
          <group
            key={marker.id}
            position={[s.local.x, TOKEN_Y, s.local.z]}
            onPointerDown={onPointerDown}
          >
            <RouteMarkerToken />
          </group>
        )
      })}
    </group>
  )
}
