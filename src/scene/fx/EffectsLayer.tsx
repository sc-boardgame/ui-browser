/** Draws `live/fx/fxStore.ts` on the map: rings, trails, pieces that are lost, spent order tokens. */
import { Suspense, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { useFxStore, type Anchor, type Effect } from '../../live/fx/fxStore'
import { arcHeight, easeOut, now, spotOf } from '../../live/fx/motions'
import { motionOn } from '../../state/motionPref'
import { leaderSlugFromHeroArt, RACE_BY_SLUG, heroTokenArtFromHeroArt } from '../../state/factions'
import { PLANET_DISC_RADIUS } from '../constants'
import { TOKEN_Y } from '../sceneConstants'
import { GroundFinder } from './GroundFinder'
import { MoveArrowTracker } from './MoveArrowTracker'
import { lossPose, type PieceSize } from './lossPose'
import { BaseMarker } from '../map/tokens/BaseMarker'
import { OrderGhost } from '../map/tokens/OrderSlots'
import { RouteMarkerToken } from '../map/tokens/RouteMarkerToken'
import { UnitModel } from '../map/tokens/UnitModel'
import { unitModelFor } from '../map/tokens/unitModelFor'

type EffectOf<K extends Effect['kind']> = Extract<Effect, { kind: K }>

/** Above the board and its tokens, so that a flat ring never sinks into a planet's face. */
const RING_Y = TOKEN_Y + 0.05
const RING_RADIUS = PLANET_DISC_RADIUS * 0.2

function resolve(anchor: Anchor): { x: number; z: number } | undefined {
  return 'token' in anchor ? spotOf(anchor.token) : anchor
}

/** 0..1 through the effect, or null while it still waits. */
function progress(effect: Effect): number | null {
  const at = now()
  return at < effect.start ? null : Math.min(1, (at - effect.start) / effect.duration)
}

/** Effects are light, not board pieces: they never catch a press meant for what is under them. */
const noRaycast = () => null

function Ring({ effect }: { effect: EffectOf<'ring'> }) {
  const mesh = useRef<THREE.Mesh>(null)
  const material = useRef<THREE.MeshBasicMaterial>(null)
  useFrame(() => {
    if (!mesh.current || !material.current) return
    const t = progress(effect)
    const at = t === null ? undefined : resolve(effect.at)
    mesh.current.visible = at !== undefined
    if (t === null || !at) return
    const grown = motionOn() ? 0.35 + 0.95 * easeOut(t) : 1
    mesh.current.position.set(at.x, RING_Y, at.z)
    mesh.current.scale.setScalar(RING_RADIUS * effect.size * grown)
    material.current.opacity = 0.95 * (1 - t * t)
  })
  return (
    <mesh ref={mesh} rotation={[-Math.PI / 2, 0, 0]} visible={false} raycast={noRaycast}>
      <ringGeometry args={[0.8, 1, 48]} />
      <meshBasicMaterial
        ref={material}
        color={effect.color}
        transparent
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
  )
}

const TRAIL_SEGMENTS = 32
const TRAIL_WIDTH = 0.16

/** A ribbon along the arc the pieces fly, drawn out behind them and then fading. */
function Trail({ effect }: { effect: EffectOf<'trail'> }) {
  const mesh = useRef<THREE.Mesh>(null)
  const material = useRef<THREE.MeshBasicMaterial>(null)
  const built = useRef<string | null>(null)
  const geometry = useMemo(() => {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array((TRAIL_SEGMENTS + 1) * 6), 3),
    )
    const index: number[] = []
    for (let i = 0; i < TRAIL_SEGMENTS; i++) {
      const a = i * 2
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
    geo.setIndex(index)
    return geo
  }, [])
  useFrame(() => {
    if (!mesh.current || !material.current) return
    const t = progress(effect)
    const to = t === null ? undefined : resolve(effect.to)
    mesh.current.visible = to !== undefined
    if (t === null || !to) return
    const key = `${to.x} ${to.z}`
    if (built.current !== key) {
      built.current = key
      shapeTrail(geometry, effect.from, to)
    }
    const drawn = Math.min(1, t / 0.62)
    geometry.setDrawRange(0, Math.ceil(TRAIL_SEGMENTS * easeOut(drawn)) * 6)
    material.current.opacity = 0.7 * Math.min(1, (1 - t) / 0.38)
  })
  return (
    <mesh ref={mesh} geometry={geometry} visible={false} frustumCulled={false} raycast={noRaycast}>
      <meshBasicMaterial
        ref={material}
        color={effect.color}
        transparent
        depthWrite={false}
        toneMapped={false}
        side={THREE.DoubleSide}
      />
    </mesh>
  )
}

function shapeTrail(
  geometry: THREE.BufferGeometry,
  from: { x: number; z: number },
  to: { x: number; z: number },
): void {
  const positions = geometry.getAttribute('position') as THREE.BufferAttribute
  const dx = to.x - from.x
  const dz = to.z - from.z
  const length = Math.hypot(dx, dz) || 1
  const height = arcHeight(length)
  for (let i = 0; i <= TRAIL_SEGMENTS; i++) {
    const t = i / TRAIL_SEGMENTS
    // Thin where it starts, so that the direction can still be read when the pieces have landed.
    const half = (TRAIL_WIDTH * (0.25 + 0.75 * t)) / 2
    const x = from.x + dx * t
    const z = from.z + dz * t
    const y = RING_Y + height * 4 * t * (1 - t)
    positions.setXYZ(i * 2, x - (dz / length) * half, y, z + (dx / length) * half)
    positions.setXYZ(i * 2 + 1, x + (dz / length) * half, y, z - (dx / length) * half)
  }
  positions.needsUpdate = true
}

/** What a piece on `TOKEN_Y` has to sink besides its own thickness to be under the 0.2-high disc. */
const GROUND_GAP = 0.03
const bounds = new THREE.Box3()

/** Measured upright and unturned, in the size it is drawn; null while its model still loads. */
function measure(piece: THREE.Group): PieceSize | null {
  bounds.makeEmpty()
  piece.updateWorldMatrix(true, true)
  const toPiece = piece.matrixWorld.clone().invert()
  piece.traverse((o) => {
    const { geometry } = o as THREE.Mesh
    if (!geometry) return
    if (!geometry.boundingBox) geometry.computeBoundingBox()
    const box = geometry.boundingBox!.clone().applyMatrix4(o.matrixWorld).applyMatrix4(toPiece)
    bounds.union(box)
  })
  if (bounds.isEmpty()) return null
  return { half: Math.max(-bounds.min.x, bounds.max.x), height: bounds.max.y }
}

/** The lost piece stands until its turn. A figure then falls over; everything sinks and is gone. */
function Loss({ effect }: { effect: EffectOf<'loss'> }) {
  const body = useRef<THREE.Group>(null)
  const size = useRef<PieceSize | null>(null)
  useFrame(() => {
    const t = progress(effect)
    const g = body.current
    if (!g || t === null) return
    size.current ??= measure(g)
    if (!size.current) return
    const pose = lossPose(t, size.current, effect.piece.kind === 'unit', GROUND_GAP)
    g.rotation.z = pose.roll
    g.position.set(pose.x, TOKEN_Y + pose.y, 0)
    g.visible = t < 1
  })
  return (
    <group position={[effect.at.x, 0, effect.at.z]} rotation={[0, effect.at.yaw, 0]}>
      <group ref={body} position={[0, TOKEN_Y, 0]}>
        <LostPiece effect={effect} />
      </group>
    </group>
  )
}

function LostPiece({ effect }: { effect: EffectOf<'loss'> }) {
  const { piece, color } = effect
  const leaderSlug = leaderSlugFromHeroArt(piece.heroArt)
  switch (piece.kind) {
    case 'unit':
      return (
        <UnitModel
          modelUrl={unitModelFor(piece.unitDefId, RACE_BY_SLUG[leaderSlug]).url}
          color={color}
          scale={effect.at.scale}
          heroTokenArt={piece.hero ? heroTokenArtFromHeroArt(piece.heroArt) : undefined}
        />
      )
    case 'base':
      return (
        // `BaseMarker` lifts itself onto the ground.
        <group position={[0, -TOKEN_Y, 0]}>
          <BaseMarker leaderSlug={leaderSlug} position={{ x: 0, z: 0 }} />
        </group>
      )
    case 'transport':
      return <RouteMarkerToken leaderSlug={leaderSlug} />
    default:
      return null
  }
}

function EffectView({ effect }: { effect: Effect }) {
  switch (effect.kind) {
    case 'ring':
      return <Ring effect={effect} />
    case 'trail':
      return <Trail effect={effect} />
    case 'loss':
      return <Loss effect={effect} />
    case 'order':
      return <OrderGhost effect={effect} progress={() => progress(effect)} />
  }
}

export function EffectsLayer() {
  const effects = useFxStore((s) => s.effects)
  return (
    <group name="effects">
      <GroundFinder />
      <MoveArrowTracker />
      {effects.map((effect) => (
        <Suspense key={effect.id} fallback={null}>
          <EffectView effect={effect} />
        </Suspense>
      ))}
    </group>
  )
}
