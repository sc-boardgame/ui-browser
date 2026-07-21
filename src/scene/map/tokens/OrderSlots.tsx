/**
 * Order-marker stack (02 §4 / FIX 2): N order markers pile up at ONE exact planet-local
 * point over the painted lower-left hexagon graphic. Unlike area/route anchors there is no
 * radial spread — every marker shares the same (x, z) and differs only in stack height (+Y),
 * so they read as a physical pile.
 *
 * FIX 2: each marker is the REAL order art on the real hexagon.obj (a thin hexagonal prism
 * lying flat in XZ — its top face reads flat from the camera). The order JPGs pack BOTH faces
 * of the token and hexagon.obj carries AUTHORED UVs mapping its top/bottom caps onto them, so
 * we just load the model + texture and trust the UVs (no owner tint anymore). Markers are
 * noticeably larger than the old primitive (ORDER_MARKER_SCALE) and centered on ORDER_HEX_LOCAL.
 */
import { useMemo } from 'react'
import * as THREE from 'three'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { useLoader } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import type { OrderSlot, PlanetId } from '../../../engine/types'
import { handleOrderStackClick } from '../../../live/liveGestures'
import { useOrderStackClickable } from '../../../live/liveReact'
import { PLANET_DISC_RADIUS } from '../../constants'
import {
  TOKEN_Y,
  ORDER_HEX_LOCAL,
  ORDER_MARKER_STACK_DY,
  ORDER_MARKER_SCALE,
} from '../../sceneConstants'
import { artToLocal } from '../areas'
import { orderStackY } from './layout'

const HEXAGON_OBJ = '/assets/models/hexagon.obj'

/** OrderSlot.kind -> order-marker art. 'mobilize'/'build'/'research' use the plain variants;
 *  'unknown' (and any missing kind) falls back to the neutral special-order face. Fixed order
 *  so the loaded-texture array can be indexed by kind. */
const ORDER_KIND_ART = {
  build: '/assets/markers/orders/build.jpg',
  mobilize: '/assets/markers/orders/mobilize.jpg',
  research: '/assets/markers/orders/research.jpg',
  unknown: '/assets/markers/orders/specialorder.jpg',
} as const satisfies Record<NonNullable<OrderSlot['kind']>, string>

const ORDER_KINDS = ['build', 'mobilize', 'research', 'unknown'] as const
const ORDER_URLS: string[] = ORDER_KINDS.map((k) => ORDER_KIND_ART[k])

/** First mesh geometry of the loaded OBJ, cached per url (shared across every planet; lives
 *  for the app lifetime like useWorldModel's split cache — StrictMode-safe, never re-created). */
const hexGeoCache = new Map<string, THREE.BufferGeometry>()
function useHexagonGeometry(): THREE.BufferGeometry {
  const obj = useLoader(OBJLoader, HEXAGON_OBJ)
  return useMemo(() => {
    const cached = hexGeoCache.get(HEXAGON_OBJ)
    if (cached) return cached
    let geo: THREE.BufferGeometry | null = null
    obj.traverse((child) => {
      const mesh = child as THREE.Mesh
      if (!geo && mesh.isMesh) geo = mesh.geometry as THREE.BufferGeometry
    })
    const result: THREE.BufferGeometry = geo ?? new THREE.BufferGeometry()
    hexGeoCache.set(HEXAGON_OBJ, result)
    return result
  }, [obj])
}

export function OrderMarkerStack({ planetId, slots }: { planetId: PlanetId; slots: OrderSlot[] }) {
  const geo = useHexagonGeometry()
  // Live mode: the TOP token becomes clickable when a legal RevealOrder (or, post-reveal, an
  // Execute/TakeEventCard follow-up) targets this planet. Mock mode: always false → unchanged.
  const clickable = useOrderStackClickable(planetId)
  const topIndex = slots.length - 1
  // Fixed, shared textures (cached by useLoader; StrictMode-safe). Correct color space set once.
  const textures = useLoader(THREE.TextureLoader, ORDER_URLS)
  const texByKind = useMemo(() => {
    const map = {} as Record<(typeof ORDER_KINDS)[number], THREE.Texture>
    ORDER_KINDS.forEach((k, i) => {
      const t = textures[i]
      t.colorSpace = THREE.SRGBColorSpace
      t.anisotropy = 4
      t.needsUpdate = true
      map[k] = t
    })
    return map
  }, [textures])

  // Exact snappoint over the painted hexagon (art space -> planet-local, §1.1 transform).
  const p = artToLocal(ORDER_HEX_LOCAL.u, ORDER_HEX_LOCAL.v, PLANET_DISC_RADIUS)
  return (
    <group position={[p.x, 0, p.z]}>
      {slots.map((slot, i) => {
        const isTopClickable = i === topIndex && clickable
        return (
          <mesh
            key={slot.id}
            geometry={geo}
            position={[0, orderStackY(i, TOKEN_Y, ORDER_MARKER_STACK_DY), 0]}
            scale={ORDER_MARKER_SCALE}
            // Stop the pointer-down from arming the planet's focus-click (Planet.tsx reads
            // pointerdown→up travel), so revealing an order doesn't also refocus the camera.
            onPointerDown={isTopClickable ? (e: ThreeEvent<PointerEvent>) => e.stopPropagation() : undefined}
            onClick={
              isTopClickable
                ? (e: ThreeEvent<PointerEvent>) => {
                    if (handleOrderStackClick(planetId, { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY })) {
                      e.stopPropagation()
                    }
                  }
                : undefined
            }
          >
            {/* real order art on the hexagon prism's authored UVs; flat top face reads from camera.
                A slight emissive lift marks the top token as clickable in live mode (placeholder). */}
            <meshStandardMaterial
              map={texByKind[slot.kind ?? 'unknown']}
              emissive={isTopClickable ? '#2f6f3f' : '#000000'}
              emissiveIntensity={isTopClickable ? 0.5 : 0}
              roughness={0.55}
              metalness={0.0}
            />
          </mesh>
        )
      })}
    </group>
  )
}
