/**
 * Order-marker stack (02 §4 / FIX 2): N order markers pile up at ONE exact planet-local
 * point over the painted lower-left hexagon graphic. Unlike area/route anchors there is no
 * radial spread — every marker shares the same (x, z) and differs only in stack height (+Y),
 * so they read as a physical pile.
 *
 * FIX 2: each marker is the REAL order art on the real hexagon.obj (a thin hexagonal prism
 * lying flat in XZ — its top face reads flat from the camera). The order JPGs pack BOTH faces
 * of the token and hexagon.obj carries AUTHORED UVs mapping its top/bottom caps onto them, so
 * we just load the model + texture and trust the UVs. Markers are noticeably larger than the
 * old primitive (ORDER_MARKER_SCALE) and centered on ORDER_HEX_LOCAL.
 *
 * [Live-testing bug fix] Every order marker used to show ARCTURUS MENGSK's art regardless of
 * the order's actual owner (only his leader folder had ever been copied by prep-assets.mjs).
 * Fixed: the texture set is now picked per SLOT by that slot's own owner's leader — resolved
 * via `orderMarkerLeaderSlug(owner.heroArt)` (`orderMarkerAssets.ts`; leaders of the same race
 * do NOT share art, verified with `cmp`, so this is keyed by leader, not race). A stack can
 * (rarely) hold orders from more than one owner, so we load every DISTINCT leader's texture set
 * referenced by the current `slots`, not just one fixed set.
 *
 * [Regression fix] That same pass ALSO re-keyed face-down (`kind: 'unknown'` — ALL orders in
 * live mode) to a per-leader `defend.jpg`, which broke every order marker's rendering: `defend.jpg`
 * is a DIFFERENT token's art (672x280, two round faces side by side), not a hexagon.obj-shaped
 * double-cap texture, so it slices into nonsense on this model's UVs — see `orderMarkerAssets.ts`'s
 * header comment for the full visual diagnosis. Face-down now uses the single shared
 * `specialorder.jpg` (`ORDER_MARKER_UNKNOWN_ART`) for every leader — the same texture every order
 * marker rendered before either live-testing pass.
 */
import { useMemo } from 'react'
import * as THREE from 'three'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { useLoader } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import type { OrderSlot, PlanetId } from '../../../engine/types'
import { useGameStore } from '../../../state/gameStore'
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
import {
  DEFAULT_ORDER_MARKER_LEADER,
  ORDER_MARKER_KINDS,
  orderMarkerArt,
  orderMarkerLeaderSlug,
  type OrderMarkerLeader,
} from './orderMarkerAssets'

const HEXAGON_OBJ = '/assets/models/hexagon.obj'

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
  const players = useGameStore((s) => s.players)

  // Each slot's owner -> leader slug (via heroArt, see header comment). A stack can (rarely)
  // hold orders from more than one owner, so this is a per-owner map, not one fixed leader.
  const leaderByOwner = useMemo(() => {
    const map = new Map<string, OrderMarkerLeader>()
    for (const slot of slots) {
      if (map.has(slot.ownerId)) continue
      const owner = players.find((pl) => pl.id === slot.ownerId)
      map.set(slot.ownerId, orderMarkerLeaderSlug(owner?.heroArt))
    }
    return map
  }, [slots, players])

  // Load every DISTINCT leader's texture set this stack actually references (never empty in
  // practice — Planet.tsx only mounts this when slots.length > 0 — the default-leader fallback
  // guards useLoader against an empty url list regardless).
  const leaders = useMemo(() => {
    const distinct = Array.from(new Set(leaderByOwner.values())).sort()
    return distinct.length > 0 ? distinct : [DEFAULT_ORDER_MARKER_LEADER]
  }, [leaderByOwner])
  const urls = useMemo(
    () => leaders.flatMap((leader) => ORDER_MARKER_KINDS.map((k) => orderMarkerArt(leader, k))),
    [leaders],
  )
  // Fixed-per-leader-set, shared textures (cached by useLoader; StrictMode-safe). Correct color
  // space set once.
  const textures = useLoader(THREE.TextureLoader, urls)
  const texByLeaderKind = useMemo(() => {
    const map = new Map<OrderMarkerLeader, Record<(typeof ORDER_MARKER_KINDS)[number], THREE.Texture>>()
    leaders.forEach((leader, li) => {
      const kindMap = {} as Record<(typeof ORDER_MARKER_KINDS)[number], THREE.Texture>
      ORDER_MARKER_KINDS.forEach((k, ki) => {
        const t = textures[li * ORDER_MARKER_KINDS.length + ki]
        t.colorSpace = THREE.SRGBColorSpace
        t.anisotropy = 4
        t.needsUpdate = true
        kindMap[k] = t
      })
      map.set(leader, kindMap)
    })
    return map
  }, [leaders, textures])

  // Exact snappoint over the painted hexagon (art space -> planet-local, §1.1 transform).
  const p = artToLocal(ORDER_HEX_LOCAL.u, ORDER_HEX_LOCAL.v, PLANET_DISC_RADIUS)
  return (
    <group position={[p.x, 0, p.z]}>
      {slots.map((slot, i) => {
        const isTopClickable = i === topIndex && clickable
        const leader = leaderByOwner.get(slot.ownerId) ?? DEFAULT_ORDER_MARKER_LEADER
        const tex = texByLeaderKind.get(leader)?.[slot.kind ?? 'unknown']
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
            {/* real order art on the hexagon prism's authored UVs, keyed by the order's OWNER's
                leader; flat top face reads from camera. A slight emissive lift marks the top
                token as clickable in live mode (placeholder). */}
            <meshStandardMaterial
              map={tex}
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
