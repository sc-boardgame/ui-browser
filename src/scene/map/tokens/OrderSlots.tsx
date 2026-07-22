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
 * old primitive (ORDER_MARKER_SCALE) and centered on ORDER_HEX_IMAGE_UV.
 *
 * [Fix: per-model UV drift] The pile's (x, z) used to come from a single fixed
 * `artToLocal(u, v, PLANET_DISC_RADIUS)`, which assumed every `World*.obj` connector variant
 * places the disc identically within its own top-face UV atlas. It doesn't (see
 * `topFaceUvTransform.ts`'s header) — each variant's UV↔local mapping has its own scale/offset,
 * so the same fixed formula landed correctly on at most one variant and increasingly wrong on
 * the rest, in a way correlated with connector type (exactly the reported symptom). The pile
 * now goes through `imageUvToLocal` with THIS planet's own `uvTransform` (from `useWorldModel`,
 * threaded down by `Planet.tsx`), so every connector variant gets its own correct conversion.
 *

 * [Live-testing bug fix] Every order marker used to show ARCTURUS MENGSK's art regardless of
 * the order's actual owner (only his leader folder had ever been copied by prep-assets.mjs).
 * Fixed: the texture set is now picked per SLOT by that slot's own owner's leader — resolved
 * via `orderMarkerLeaderSlug(owner.heroArt)` (`orderMarkerAssets.ts`; leaders of the same race
 * do NOT share art, verified with `cmp`, so this is keyed by leader, not race). A stack can
 * (rarely) hold orders from more than one owner, so we load every DISTINCT leader's texture set
 * referenced by the current `slots`, not just one fixed set.
 *
 * [Regression fix #1] That same pass ALSO re-keyed face-down (`kind: 'unknown'` — ALL orders in
 * live mode) to a per-leader `defend.jpg`, which broke every order marker's rendering:
 * `defend.jpg` is a DIFFERENT token's art (672x280, two round faces side by side), not a
 * hexagon.obj-shaped double-cap texture, so it slices into nonsense on this model's UVs.
 *
 * [Regression fix #2] The first fix for that fell back to the single shared
 * `arcturusmengsk/specialorder.jpg` for EVERY leader's face-down orders — which un-broke the
 * texture slicing but re-broke ownership: since ALL orders are face-down in live mode, every
 * marker on the map rendered Mengsk's red art again. Fixed by having face-down orders load that
 * SAME leader's own `build.jpg` (see `ORDER_MARKER_BACK_SOURCE_KIND` in `orderMarkerAssets.ts`)
 * — no new asset — and rotating that marker's mesh 180° about Z so hexagon.obj's OTHER cap (a
 * generic/leader-colored icon ALSO packed into every leader's own `build`/`mobilize`/`research`,
 * confirmed pixel-identical across a leader's own kinds via `magick compare`) faces the camera
 * instead of the type-icon cap. `hexagon.obj`'s 12 vertices are exactly mirror-symmetric under
 * x -> -x (the elongated hex's own line of symmetry, long axis X — see `ORDER_MARKER_SCALE`'s
 * comment), so `Rz(180°): (x,y,z) -> (-x,-y,z)` maps the vertex set onto itself: the footprint is
 * unchanged, and the previously-hidden cap becomes the one facing the camera, with the other cap
 * now genuinely occluded behind the solid prism body (not just back-face-culled), so no view
 * angle exposes it. (`Rx(180°)` — flip Y and Z — was tried and rejected first: `CameraRig.tsx`'s
 * camera treats world Z as screen-vertical here, not depth, so that rendered the shown cap
 * upside-down; `Rz(180°)` mirrors X — left/right — instead, which is right-side up.)
 *
 * [Regression fix #3, this pass] Fix #2 shipped the ROTATION BACKWARDS: it rotated face-down
 * orders and left revealed orders unrotated, on the assumption that hexagon.obj's default pose
 * shows the icon cap. That assumption was never actually verified and was wrong — a real
 * headless-Chromium screenshot of the running mock app (`npm run dev` + a temporary Playwright
 * driver against system Chromium) proved the OPPOSITE: Tarsonis's revealed `research` order
 * (unrotated) rendered Aldaris's GENERIC BACK glyph, and Vyctor V's face-down `unknown` order
 * (rotated) rendered Aldaris's BUILD ICON — exactly backwards, and exactly the reported symptom
 * ("tokens are now always revealed when placed" / "always shows the build icon", since
 * `ORDER_MARKER_BACK_SOURCE_KIND` is hardcoded to `'build'`, so a face-down order rendering the
 * icon cap always shows a build icon regardless of the order's true hidden type). Direct parsing
 * of `hexagon.obj` confirms WHY: the +Y cap (faces f3/f4, camera-facing when unrotated) has UV
 * `v` in the LOW half ([0.0047, 0.467]); three.js's default `Texture.flipY = true` (no override
 * anywhere in this codebase — grepped) makes low `v` sample the source JPG's BOTTOM raster rows,
 * which is where the generic-back art actually lives (confirmed separately by cropping the raw
 * JPGs) — not the top, where the icon lives. So the mapping is inverted from fix #2's assumption:
 * revealed kinds need the ROTATED pose to show their icon, and `'unknown'` needs the UNROTATED
 * pose to show the back. `orderMarkerRotationZ` (`orderMarkerAssets.ts`) now encodes this
 * screenshot-verified mapping directly, replacing the previous `FACE_UP_ROTATION`/
 * `FACE_DOWN_ROTATION`-by-`isOrderMarkerFaceDown` pair (whose NAMES baked in the wrong direction
 * and invited exactly this bug) with one function whose contract is the rotation angle itself,
 * not a "which way is up" label. The X-vs-Z axis choice and its left/right-mirror trade-off
 * (previous paragraph) are unaffected — only WHICH kind gets rotated changed.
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
import {
  TOKEN_Y,
  ORDER_MARKER_STACK_DY,
  ORDER_MARKER_SCALE,
} from '../../sceneConstants'
import { PLANET_DISC_RADIUS } from '../../constants'
import { artToLocal } from '../areas'
import { orderStackY } from './layout'

/** The painted order-marker hexagon's position on the planet disc, in art space (u = image
 *  right, v = image up), as a fraction of the disc radius — mapped to planet-local via
 *  `artToLocal` (x = u·R, z = −v·R). The disc is centered at the group origin with radius
 *  `PLANET_DISC_RADIUS` in EVERY `World*.obj` variant, so this disc-relative position is
 *  model-independent (unlike the reverted per-model image-UV attempt, which mislanded the
 *  marker — e.g. off the bottom edge — by conflating image-UV space with disc space). Tune
 *  these two fractions to sit the pile on the painted hexagon. */
const ORDER_HEX_LOCAL = { u: -0.5, v: -0.64 } as const
import {
  DEFAULT_ORDER_MARKER_LEADER,
  ORDER_MARKER_KINDS,
  orderMarkerArt,
  orderMarkerLeaderSlug,
  orderMarkerRotationZ,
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

export function OrderMarkerStack({
  planetId,
  slots,
}: {
  planetId: PlanetId
  slots: OrderSlot[]
}) {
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

  // Snappoint over the painted hexagon — disc-relative, model-independent (see ORDER_HEX_LOCAL).
  const p = artToLocal(ORDER_HEX_LOCAL.u, ORDER_HEX_LOCAL.v, PLANET_DISC_RADIUS)
  return (
    <group position={[p.x, 0, p.z]}>
      {slots.map((slot, i) => {
        const isTopClickable = i === topIndex && clickable
        const leader = leaderByOwner.get(slot.ownerId) ?? DEFAULT_ORDER_MARKER_LEADER
        const kind = slot.kind ?? 'unknown'
        const tex = texByLeaderKind.get(leader)?.[kind]
        return (
          <mesh
            key={slot.id}
            geometry={geo}
            position={[0, orderStackY(i, TOKEN_Y, ORDER_MARKER_STACK_DY), 0]}
            rotation={[0, 0, orderMarkerRotationZ(kind)]}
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
                leader; rotation.z is 0 (unrotated -> shows the generic back cap) for face-down
                orders and Math.PI (rotated -> shows the type-icon cap) for revealed ones — see
                orderMarkerRotationZ's doc comment for the screenshot evidence this is the right
                way round. A slight emissive lift marks the top token as clickable in live mode
                (placeholder). */}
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
