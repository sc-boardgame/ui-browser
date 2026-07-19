/**
 * Z-axis route markers (02 §5): the mockup's yellow half-circles that sit on dangling
 * planet stubs flagged in `zAxisStubs`. Replaces the old ConquestChip. Each is a TEXTURED
 * half-disc using /assets/z-axis/yellow.jpg (1024² RGB, no alpha — the painted half-circle
 * occupies the BOTTOM half of the image on a black background).
 *
 * Geometry: a CircleGeometry cap (thetaStart=π, thetaLength=π) laid flat. Its UVs already
 * map onto the image's bottom half (the painted half-circle), so the black top/corners are
 * never sampled — no square tile, no black key needed; a small UV inset trims the residual
 * black border. The base cap bulges its arc toward local −Z; the per-stub `rotationY` (pure,
 * tested in zAxis.ts) turns that arc to face OUTWARD along the stub — round side AWAY from the
 * planet, flat diameter edge toward it. (FIX 3: iteration 2 shipped this arc turned 180° the
 * wrong way — facing the planet — corrected via the +π half-turn in zAxisMarkerTransform.)
 * Planet-local child so position/rotationY compose with the planet group.
 */
import { useMemo } from 'react'
import * as THREE from 'three'
import { useLoader } from '@react-three/fiber'
import type { Direction } from '../../../engine/types'
import {
  TOKEN_Y,
  Z_AXIS_MARKER_RADIUS,
  Z_AXIS_TEX_INSET,
  SNAP_ANCHOR_COLOR,
} from '../../sceneConstants'
import { zAxisMarkerTransform } from '../zAxis'

const Z_AXIS_ART = '/assets/z-axis/yellow.jpg'

export function ZAxisMarker({ stubs }: { stubs: Direction[] }) {
  const tex = useLoader(THREE.TextureLoader, Z_AXIS_ART)
  useMemo(() => {
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = 4
    // Zoom slightly into the painted half-circle so the black JPG border is trimmed.
    const r = 1 - 2 * Z_AXIS_TEX_INSET
    tex.repeat.set(r, r)
    tex.offset.set(Z_AXIS_TEX_INSET, Z_AXIS_TEX_INSET)
    tex.needsUpdate = true
    return tex
  }, [tex])

  return (
    <group>
      {stubs.map((d) => {
        const t = zAxisMarkerTransform(d)
        return (
          <group key={d} position={[t.offset.x, TOKEN_Y, t.offset.z]} rotation={[0, t.rotationY, 0]}>
            {/* textured half-disc; arc bulges local −Z (=> outward after the +π rotationY) */}
            <mesh rotation={[-Math.PI / 2, 0, 0]}>
              <circleGeometry args={[Z_AXIS_MARKER_RADIUS, 48, Math.PI, Math.PI]} />
              <meshBasicMaterial map={tex} toneMapped={false} />
            </mesh>
            {/* the marker's own snappoint anchor, just inboard of the flat edge (local +Z,
                which rotationY maps toward the planet) */}
            <mesh
              position={[0, -0.01, Z_AXIS_MARKER_RADIUS * 0.32]}
              rotation={[-Math.PI / 2, 0, 0]}
            >
              <ringGeometry args={[Z_AXIS_MARKER_RADIUS * 0.14, Z_AXIS_MARKER_RADIUS * 0.22, 20]} />
              <meshBasicMaterial color={SNAP_ANCHOR_COLOR} transparent opacity={0.6} />
            </mesh>
          </group>
        )
      })}
    </group>
  )
}
