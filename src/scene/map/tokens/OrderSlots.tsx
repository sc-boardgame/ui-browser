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
 * [Reveal flip animation — user request #3] Revealing an order (a slot transitioning from
 * `kind: 'unknown'` to a revealed kind) no longer instantly swaps texture+pose. Each marker is now
 * its own `<OrderMarker>` component that owns a mesh ref and detects the face-down→revealed
 * transition per slot (comparing the current `kind` to the previous render's via a ref). On that
 * transition it runs a ~0.4s physical FLIP: a `useFrame` loop slerps the mesh quaternion from the
 * face-down rest pose to the revealed rest pose (both from `orderMarkerPose`), and swaps the
 * texture at the ~90° edge-on midpoint so the back→icon change is hidden (classic card flip). The
 * interpolation lives entirely in refs written from `useFrame` — NEVER per-frame React setState
 * (repo rule; same idiom as `DragLayer.tsx`/`CameraRig.tsx`). Static (non-revealing) and
 * already-revealed markers render at their rest pose with no animation, exactly as before.
 *
 * [Live-testing bug fix, defect #4 — "reveal doesn't play the flip, execute does"] The `kind`
 * this flip keys off used to come ONLY from `projectView.ts`'s `revealedSlotKinds`, whose
 * pre-execute attribution (`ExecutionFrame.revealed`, a bare `OrderId` with no `planet` field) is
 * ambiguous whenever the revealing owner has more than one order stack topped by their own token
 * — the ordinary case, not an edge case. In that (common) case the view-derived `kind` stays
 * `'unknown'` straight through reveal and only resolves once `Command.ExecuteOrder` pushes an
 * unambiguous `BuildFrame`/`MobilizeFrame`/`ResearchFrame` — so the flip, keyed on `kind` leaving
 * `'unknown'`, visibly fired at EXECUTE, never at reveal.
 *
 * [Regression fix #4 — "I placed an order in the planning phase and it was immediately revealed,
 * as a build order even though it was a research order… on some planets"] The first fix for
 * defect #4 let a per-planet `RedactedEvent.OrderRevealed` signal, scanned out of the growing
 * event tail, ASSERT revealed-ness on its own whenever the view's `kind` was `'unknown'`. That
 * signal was never retired, so any planet with an earlier reveal kept it forever and the NEXT
 * face-down order placed there rendered instantly revealed wearing the PREVIOUS order's type —
 * and, because the kind then resolved at PLACEMENT, the `'unknown'`→known transition was spent
 * before the player ever clicked reveal, so the flip regressed to firing at execute again. One
 * bug, both reported symptoms. `OrderMarkerStack` below now computes `kind` via the re-polarized
 * `effectiveOrderKind` (`live/projection/orderRevealSignal.ts`): the VIEW decides whether anything
 * is revealed (`ExecutionFrame.revealed`, via `usePendingOrderReveal` — `null` outside the
 * Execution Phase, so nothing can render revealed during Planning), and the event log only
 * supplies WHICH PLANET that view-reported reveal landed on. Signals are additionally retired from
 * the tail by `OrderPlaced`/`OrderReturned`/a new round. See that module's header for the full
 * rule.
 *
 * `ExecuteOrder` deliberately gets no special handling here: it emits no `OrderRevealed` of its
 * own, so by the time it lands, `kind` has already resolved and stays exactly the same value —
 * no second flip, no other visual change. That is the deliberate choice for what execute does
 * INSTEAD of flipping: nothing — the order was already shown revealed the moment it truly was.
 *
 * [Face-down orientation fix — user request #2] The face-down rest pose is now leader-aware: see
 * `orderMarkerPose`/`orderMarkerFaceDownSpinY` in `orderMarkerAssets.ts`. Leaders with an
 * asymmetric back cap (e.g. the Overmind's zerg face) get an in-plane 180° spin that rights it;
 * Mengsk's symmetric swirl is unaffected. The flip's two endpoints read from the same
 * `orderMarkerPose`, so animation and orientation stay consistent by construction.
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
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { capTextureSize } from '../../lib/cappedTexture'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { useFrame, useLoader } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import type { OrderSlot, PlanetId } from '../../../engine/types'
import { useGameStore } from '../../../state/gameStore'
import { handleOrderStackClick } from '../../../live/liveGestures'
import { useLiveOrderReveal, useOrderStackClickable, usePendingOrderReveal } from '../../../live/liveReact'
import { effectiveOrderKind } from '../../../live/projection/orderRevealSignal'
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
  orderMarkerPose,
  type OrderMarkerKind,
  type OrderMarkerLeader,
} from './orderMarkerAssets'

const HEXAGON_OBJ = '/assets/models/hexagon.obj'

/** Reveal-flip duration (seconds). ~0.4s reads as a deliberate physical flip without feeling slow. */
const ORDER_FLIP_DURATION = 0.42

/** Smoothstep ease-in-out on the normalized flip progress `t ∈ [0, 1]`. */
function easeInOut(t: number): number {
  return t * t * (3 - 2 * t)
}

/** Per-marker mutable flip state, held in a ref and advanced from `useFrame` (never React state). */
type FlipState = {
  active: boolean
  /** Elapsed seconds since the flip began. */
  elapsed: number
  /** Whether the back→icon texture swap has already fired (at the ~90° edge-on midpoint). */
  swapped: boolean
}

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
  // [Live-testing bug fix, defect #4 + its regression] The reveal JOIN (see
  // `live/projection/orderRevealSignal.ts`'s header for the full mechanism). `pendingReveal` is
  // the VIEW's own "an order is revealed and awaiting resolution right now" — the authority for
  // WHETHER anything is revealed, and `null` outside the Execution Phase. `topSignal` is the
  // redacted event log's "the reveal happened at THIS planet" — the one fact the view cannot
  // carry, and never a claim of revealed-ness by itself. Only meaningful for the TOP slot
  // (`RuleId EXEC_BG_020`: only a top-of-stack order reveals).
  const pendingReveal = usePendingOrderReveal()
  const topSignal = useLiveOrderReveal(planetId)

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
  //
  // ⚠ These are the LARGEST textures on the always-alive map canvas: the order-marker scans are
  // 2048² each, i.e. ~16.8 MB apiece on the GPU, and a four-player game loads three per leader —
  // ~200 MB before a single planet is drawn. `capTextureSize` (below, where the shared texture is
  // configured anyway) brings each to ~4 MB. See `scene/lib/cappedTexture.ts` for why that number
  // matters on a phone; it is idempotent, which is what makes it safe to apply to a `useLoader`-
  // cached object every render.
  const textures = useLoader(THREE.TextureLoader, urls)
  const texByLeaderKind = useMemo(() => {
    const map = new Map<OrderMarkerLeader, Record<(typeof ORDER_MARKER_KINDS)[number], THREE.Texture>>()
    leaders.forEach((leader, li) => {
      const kindMap = {} as Record<(typeof ORDER_MARKER_KINDS)[number], THREE.Texture>
      ORDER_MARKER_KINDS.forEach((k, ki) => {
        const t = capTextureSize(textures[li * ORDER_MARKER_KINDS.length + ki])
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
        const viewKind = slot.kind ?? 'unknown'
        // [Live-testing bug fix, defect #4 + its regression] Prefer the view's own kind once it
        // has resolved; otherwise, for the top slot only, grant the reveal when the view's own
        // pending reveal and this planet's live event signal AGREE with each other and with this
        // slot's owner. The kind rendered is always the VIEW's — the event only pins the planet —
        // so nothing can be shown revealed that the view doesn't independently call revealed
        // (notably: nothing at all during Planning). That makes the reveal-FLIP animation (keyed
        // off THIS value leaving 'unknown', in `OrderMarker` below) fire at the real reveal
        // moment, and only then.
        const kind = effectiveOrderKind(
          viewKind,
          slot.ownerId,
          pendingReveal,
          i === topIndex ? topSignal : undefined,
        )
        const kinds = texByLeaderKind.get(leader)
        return (
          <OrderMarker
            key={slot.id}
            geo={geo}
            leader={leader}
            kind={kind}
            revealedTex={kinds?.[kind]}
            backTex={kinds?.unknown}
            y={orderStackY(i, TOKEN_Y, ORDER_MARKER_STACK_DY)}
            isTopClickable={isTopClickable}
            onClick={
              isTopClickable
                ? (e: ThreeEvent<PointerEvent>) => {
                    if (handleOrderStackClick(planetId, { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY })) {
                      e.stopPropagation()
                    }
                  }
                : undefined
            }
          />
        )
      })}
    </group>
  )
}

/**
 * One order marker on the hexagon prism, with the reveal FLIP animation (user request #3) and the
 * leader-aware face-down orientation (user request #2). The DISCRETE target — face-down vs revealed
 * — lives in the `kind` prop; the CONTINUOUS interpolation lives in refs advanced from `useFrame`,
 * never per-frame React state (repo rule; see file header).
 *
 * `revealedTex` is the texture to show at rest for the CURRENT kind (the icon for a revealed order,
 * or — when `kind === 'unknown'` — the generic back, since `orderMarkerArt(leader,'unknown')` is
 * that leader's own back). `backTex` is always the face-down back; during a flip it's shown until
 * the ~90° edge-on midpoint, after which the icon (`revealedTex`) is swapped in.
 */
function OrderMarker({
  geo,
  leader,
  kind,
  revealedTex,
  backTex,
  y,
  isTopClickable,
  onClick,
}: {
  geo: THREE.BufferGeometry
  leader: OrderMarkerLeader
  kind: OrderMarkerKind
  revealedTex: THREE.Texture | undefined
  backTex: THREE.Texture | undefined
  y: number
  isTopClickable: boolean
  onClick: ((e: ThreeEvent<PointerEvent>) => void) | undefined
}) {
  const meshRef = useRef<THREE.Mesh>(null)
  const matRef = useRef<THREE.MeshStandardMaterial>(null)
  const flipRef = useRef<FlipState>({ active: false, elapsed: 0, swapped: false })
  const prevKindRef = useRef<OrderMarkerKind>(kind)

  // Two quaternions: `restQuat` is the correct rest pose for the CURRENT kind (face-down back pose
  // when kind==='unknown', revealed icon pose otherwise) — used for the static render AND as the
  // flip's END pose; `faceDownQuat` is the face-down pose, used as the flip's START pose. A flip
  // only ever runs on an 'unknown'→revealed transition, so at flip time restQuat is the revealed
  // pose. Recomputed only when leader/kind change — cheap and allocation-light.
  const { faceDownQuat, restQuat } = useMemo(() => {
    const eDown = orderMarkerPose(leader, 'unknown')
    const eRest = orderMarkerPose(leader, kind)
    return {
      faceDownQuat: new THREE.Quaternion().setFromEuler(new THREE.Euler(eDown[0], eDown[1], eDown[2])),
      restQuat: new THREE.Quaternion().setFromEuler(new THREE.Euler(eRest[0], eRest[1], eRest[2])),
    }
  }, [leader, kind])

  // Detect the face-down → revealed transition for THIS slot (compare to the previous render's
  // kind, held in a ref). Arming here — during render, mutating only refs — is the derived-from-
  // props ref pattern; a StrictMode double-invoke just re-arms to the same start state, harmlessly.
  if (prevKindRef.current === 'unknown' && kind !== 'unknown') {
    flipRef.current = { active: true, elapsed: 0, swapped: false }
  }
  prevKindRef.current = kind

  useFrame((_, delta) => {
    const mesh = meshRef.current
    if (!mesh) return
    const flip = flipRef.current
    const mat = matRef.current
    if (flip.active) {
      flip.elapsed += delta
      const t = Math.min(1, flip.elapsed / ORDER_FLIP_DURATION)
      mesh.quaternion.slerpQuaternions(faceDownQuat, restQuat, easeInOut(t))
      // Show the back until the ~90° edge-on midpoint, then swap to the icon so the change is hidden.
      if (!flip.swapped) {
        if (t >= 0.5) {
          if (mat && revealedTex && mat.map !== revealedTex) {
            mat.map = revealedTex
            mat.needsUpdate = true
          }
          flip.swapped = true
        } else if (mat && backTex && mat.map !== backTex) {
          mat.map = backTex
          mat.needsUpdate = true
        }
      }
      if (t >= 1) {
        flip.active = false
        mesh.quaternion.copy(restQuat)
      }
    } else {
      // Static: hold the rest pose + rest texture for the current kind (drives the first frame too,
      // so the leader-aware face-down orientation is correct before any animation). For a face-down
      // marker restQuat is the back pose and revealedTex is that leader's own back.
      mesh.quaternion.copy(restQuat)
      if (mat && revealedTex && mat.map !== revealedTex) {
        mat.map = revealedTex
        mat.needsUpdate = true
      }
    }
  })

  // The initial declarative texture is the back for a face-down marker (so the first drawn frame is
  // the back even before useFrame settles a flip); useFrame owns it thereafter. Non-flipping markers
  // resolve to `revealedTex` (== back when kind is 'unknown') on the very next frame.
  const initialTex = kind === 'unknown' ? backTex : revealedTex
  return (
    <mesh
      ref={meshRef}
      geometry={geo}
      position={[0, y, 0]}
      scale={ORDER_MARKER_SCALE}
      // Stop the pointer-down from arming the planet's focus-click (Planet.tsx reads pointerdown→up
      // travel), so revealing an order doesn't also refocus the camera.
      onPointerDown={isTopClickable ? (e: ThreeEvent<PointerEvent>) => e.stopPropagation() : undefined}
      onClick={onClick}
    >
      {/* Real order art on the hexagon prism's authored UVs, keyed by the order's OWNER's leader.
          Pose + texture are driven by useFrame above (flip animation on reveal; leader-aware
          face-down orientation via orderMarkerPose). A slight emissive lift marks the top token as
          clickable in live mode (placeholder). */}
      <meshStandardMaterial
        ref={matRef}
        map={initialTex}
        emissive="#000000"
        emissiveIntensity={0}
        roughness={0.55}
        metalness={0.0}
      />
    </mesh>
  )
}
