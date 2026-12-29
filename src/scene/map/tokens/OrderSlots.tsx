/**
 * Order-marker stack: N order markers pile up at ONE exact planet-local point over the painted
 * lower-left hexagon graphic. Unlike area/route anchors there is no radial spread — every marker
 * shares the same (x, z) and differs only in stack height (+Y), so they read as a physical pile.
 *
 * The printed hexagon has a different position AND size on every tile, so the pile is placed and
 * scaled per planet (`orderSlotGeometry.ts`), never by one shared constant.
 */
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { capTextureSize } from '../../lib/cappedTexture'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { useFrame, useLoader } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import type { Direction, OrderSlot, PlanetId } from '../../../engine/types'
import { useGameStore } from '../../../state/gameStore'
import { handleOrderStackClick } from '../../../live/liveGestures'
import {
  useLiveOrderReveal,
  useOrderStackClickable,
  usePendingOrderReveal,
} from '../../../live/liveReact'
import { effectiveOrderKind } from '../../../live/projection/orderRevealSignal'
import type { Effect } from '../../../live/fx/fxStore'
import { motionOn } from '../../../state/motionPref'
import { TokenMotion } from '../../fx/TokenMotion'
import { TOKEN_Y, ORDER_MARKER_STACK_DY } from '../../sceneConstants'
import { worldModelUrl } from '../../constants'
import { useWorldModel } from '../useWorldModel'
import { orderStackY } from './layout'
import { orderSlotPlacement } from './orderSlotGeometry'
import {
  DEFAULT_ORDER_MARKER_LEADER,
  orderMarkerArt,
  orderMarkerKindsOf,
  orderMarkerLeaderSlug,
  orderMarkerPose,
  type OrderMarkerKind,
  type OrderMarkerLeader,
} from './orderMarkerAssets'

const HEXAGON_OBJ = '/assets/models/hexagon.obj'

/** Reveal-flip duration (seconds). ~0.4s reads as a deliberate physical flip without feeling slow. */
const ORDER_FLIP_DURATION = 0.42
/** How far the token is lifted while it turns, so that its edge clears the pile. */
const ORDER_FLIP_LIFT = 0.55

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

const preparedTextures = new WeakSet<THREE.Texture>()

/** Correct colour space and size cap. Once per texture: they are shared, and each pass uploads. */
function prepareOrderTexture(texture: THREE.Texture): THREE.Texture {
  if (preparedTextures.has(texture)) return texture
  preparedTextures.add(texture)
  const t = capTextureSize(texture)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  t.needsUpdate = true
  return t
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

/**
 * The order faces of every leader in the game, by `orderMarkerArt` path. All at once, because a
 * stack that needed another one later would vanish while it loads. They are shared, never copied.
 */
function useOrderTextures(): ReadonlyMap<string, THREE.Texture> {
  const players = useGameStore((s) => s.players)
  const slugs = players.map((p) => orderMarkerLeaderSlug(p.heroArt))
  const leaderKey = [...new Set(slugs)].join(' ') || DEFAULT_ORDER_MARKER_LEADER
  const urls = useMemo(() => {
    const leaders = leaderKey.split(' ') as OrderMarkerLeader[]
    const faces = leaders.flatMap((leader) =>
      orderMarkerKindsOf(leader).flatMap((kind) => [
        orderMarkerArt(leader, kind),
        orderMarkerArt(leader, kind, true),
      ]),
    )
    return [...new Set(faces)]
  }, [leaderKey])
  const textures = useLoader(THREE.TextureLoader, urls)
  return useMemo(
    () => new Map(urls.map((url, i) => [url, prepareOrderTexture(textures[i]!)])),
    [urls, textures],
  )
}

export function OrderMarkerStack({
  planetId,
  slots,
  directions,
  modelUrl,
}: {
  planetId: PlanetId
  slots: OrderSlot[]
  /** Same two props `PlanetModel` picks the planet's model by. */
  directions: Direction[]
  modelUrl?: string
}) {
  const geo = useHexagonGeometry()
  // Mock mode: always false → unchanged.
  const clickable = useOrderStackClickable(planetId)
  const topIndex = slots.length - 1
  const players = useGameStore((s) => s.players)
  // The reveal JOIN. `pendingReveal` is the VIEW's own "an order is revealed and awaiting
  // resolution right now" — the authority for WHETHER anything is revealed, and `null` outside
  // the Execution Phase. `topSignal` is the redacted event log's "the reveal happened at THIS
  // planet" — the one fact the view cannot carry, and never a claim of revealed-ness by itself.
  const pendingReveal = usePendingOrderReveal()
  const topSignal = useLiveOrderReveal(planetId)

  // Each slot's owner -> leader slug. A stack can (rarely) hold orders from more than one owner,
  // so this is a per-owner map, not one fixed leader.
  const leaderByOwner = useMemo(() => {
    const map = new Map<string, OrderMarkerLeader>()
    for (const slot of slots) {
      if (map.has(slot.ownerId)) continue
      const owner = players.find((pl) => pl.id === slot.ownerId)
      map.set(slot.ownerId, orderMarkerLeaderSlug(owner?.heroArt))
    }
    return map
  }, [slots, players])

  const textures = useOrderTextures()

  const { uvTransform } = useWorldModel(modelUrl ?? worldModelUrl(directions))
  const placement = useMemo(
    () => orderSlotPlacement(planetId, uvTransform),
    [planetId, uvTransform],
  )
  return (
    <group position={[placement.x, 0, placement.z]}>
      {slots.map((slot, i) => {
        const isTopClickable = i === topIndex && clickable
        const leader = leaderByOwner.get(slot.ownerId) ?? DEFAULT_ORDER_MARKER_LEADER
        const viewKind = slot.kind ?? 'unknown'
        // Prefer the view's own kind once it has resolved; otherwise, for the top slot only,
        // grant the reveal when the view's own pending reveal and this planet's live event
        // signal AGREE with each other and with this slot's owner.
        const kind = effectiveOrderKind(
          viewKind,
          slot.ownerId,
          pendingReveal,
          i === topIndex ? topSignal : undefined,
        )
        // A kind the view doesn't name yet comes from the pending reveal, and so does this.
        const special = viewKind === 'unknown' ? pendingReveal?.special : slot.special
        return (
          <TokenMotion
            key={slot.id}
            id={slot.id}
            drawnScale={placement.scale}
            position={[0, orderStackY(i, TOKEN_Y, ORDER_MARKER_STACK_DY), 0]}
          >
            <OrderMarker
              geo={geo}
              leader={leader}
              kind={kind}
              revealedTex={textures.get(orderMarkerArt(leader, kind, special))}
              backTex={textures.get(orderMarkerArt(leader, 'unknown'))}
              scale={placement.scale}
              isTopClickable={isTopClickable}
              onClick={
                isTopClickable
                  ? (e: ThreeEvent<PointerEvent>) => {
                      if (
                        handleOrderStackClick(planetId, {
                          x: e.nativeEvent.clientX,
                          y: e.nativeEvent.clientY,
                        })
                      ) {
                        e.stopPropagation()
                      }
                    }
                  : undefined
              }
            />
          </TokenMotion>
        )
      })}
    </group>
  )
}

/**
 * One order marker on the hexagon prism, with the reveal FLIP animation (user request #3) and
 * the leader-aware face-down orientation (user request #2). The DISCRETE target — face-down vs
 * revealed — lives in the `kind` prop; the CONTINUOUS interpolation lives in refs advanced from
 * `useFrame`, never per-frame React state.
 */
function OrderMarker({
  geo,
  leader,
  kind,
  revealedTex,
  backTex,
  scale,
  isTopClickable,
  onClick,
}: {
  geo: THREE.BufferGeometry
  leader: OrderMarkerLeader
  kind: OrderMarkerKind
  revealedTex: THREE.Texture | undefined
  backTex: THREE.Texture | undefined
  scale: number
  isTopClickable: boolean
  onClick: ((e: ThreeEvent<PointerEvent>) => void) | undefined
}) {
  const meshRef = useRef<THREE.Mesh>(null)
  const matRef = useRef<THREE.MeshStandardMaterial>(null)
  const flipRef = useRef<FlipState>({ active: false, elapsed: 0, swapped: false })
  const prevKindRef = useRef<OrderMarkerKind>(kind)

  // Two quaternions: `restQuat` is the correct rest pose for the CURRENT kind (face-down back
  // pose when kind==='unknown', revealed icon pose otherwise) — used for the static render AND
  // as the flip's END pose; `faceDownQuat` is the face-down pose, used as the flip's START pose.
  const { faceDownQuat, restQuat } = useMemo(() => {
    const eDown = orderMarkerPose(leader, 'unknown')
    const eRest = orderMarkerPose(leader, kind)
    return {
      faceDownQuat: new THREE.Quaternion().setFromEuler(
        new THREE.Euler(eDown[0], eDown[1], eDown[2]),
      ),
      restQuat: new THREE.Quaternion().setFromEuler(new THREE.Euler(eRest[0], eRest[1], eRest[2])),
    }
  }, [leader, kind])

  // Detect the face-down → revealed transition for THIS slot (compare to the previous render's
  // kind, held in a ref). Arming here — during render, mutating only refs — is the derived-from-
  // props ref pattern; a StrictMode double-invoke just re-arms to the same start state, harmlessly.
  if (prevKindRef.current === 'unknown' && kind !== 'unknown') {
    flipRef.current = { active: motionOn(), elapsed: 0, swapped: false }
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
      mesh.position.y = ORDER_FLIP_LIFT * 4 * t * (1 - t)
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
        mesh.position.y = 0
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
      scale={scale}
      // Stop the pointer-down from arming the planet's focus-click (Planet.tsx reads pointerdown→up
      // travel), so revealing an order doesn't also refocus the camera.
      onPointerDown={
        isTopClickable ? (e: ThreeEvent<PointerEvent>) => e.stopPropagation() : undefined
      }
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

const GHOST_LIFT = 1.1
/** Shares of the ghost's life: it turns, stays readable, then rises and shrinks away. */
const GHOST_TURNED_AT = 0.32
const GHOST_LEAVES_AT = 0.72

/** An order token that has done its work: it shows what it was and leaves the board. Also covers the
 *  orders another player reveals and finishes before this client has drawn them face up. */
export function OrderGhost({
  effect,
  progress,
}: {
  effect: Extract<Effect, { kind: 'order' }>
  progress: () => number | null
}) {
  const { at, piece, orderKind, special } = effect
  const geo = useHexagonGeometry()
  const leader = orderMarkerLeaderSlug(piece.heroArt)
  const textures = useOrderTextures()
  const backTex = textures.get(orderMarkerArt(leader, 'unknown'))
  const faceTex = textures.get(orderMarkerArt(leader, orderKind, special))
  const poses = useMemo(
    () =>
      [piece.orderKind ?? 'unknown', orderKind].map((kind) =>
        new THREE.Quaternion().setFromEuler(new THREE.Euler(...orderMarkerPose(leader, kind))),
      ) as [THREE.Quaternion, THREE.Quaternion],
    [leader, piece.orderKind, orderKind],
  )
  const turns = (piece.orderKind ?? 'unknown') !== orderKind
  const groupRef = useRef<THREE.Group>(null)
  const meshRef = useRef<THREE.Mesh>(null)
  const matRef = useRef<THREE.MeshStandardMaterial>(null)

  useFrame(() => {
    const group = groupRef.current
    const mesh = meshRef.current
    const mat = matRef.current
    if (!group || !mesh || !mat) return
    const t = progress() ?? 0
    const turn = turns ? Math.min(1, t / GHOST_TURNED_AT) : 1
    mesh.quaternion.slerpQuaternions(poses[0], poses[1], easeInOut(turn))
    const map = turn >= 0.5 ? faceTex : backTex
    if (map && mat.map !== map) {
      mat.map = map
      mat.needsUpdate = true
    }
    const leave = Math.max(0, (t - GHOST_LEAVES_AT) / (1 - GHOST_LEAVES_AT))
    group.position.y =
      TOKEN_Y + ORDER_MARKER_STACK_DY + ORDER_FLIP_LIFT * easeInOut(turn) + GHOST_LIFT * leave ** 2
    // A little larger while it can be read.
    group.scale.setScalar(Math.max(0.001, (1 + 0.25 * turn) * (1 - leave)))
  })

  return (
    <group ref={groupRef} position={[at.x, TOKEN_Y, at.z]} rotation={[0, at.yaw, 0]}>
      <mesh ref={meshRef} geometry={geo} scale={at.scale} raycast={noRaycast}>
        <meshStandardMaterial ref={matRef} roughness={0.55} metalness={0} />
      </mesh>
    </group>
  )
}

/** The ghost never catches a press meant for the pile under it. */
const noRaycast = () => null
