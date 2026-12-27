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
import { BaseMarker } from '../map/tokens/BaseMarker'
import { OrderGhost } from '../map/tokens/OrderSlots'
import { RouteMarkerToken } from '../map/tokens/RouteMarkerToken'
import { UnitModel } from '../map/tokens/UnitModel'
import { unitModelFor } from '../map/tokens/unitModelFor'

type EffectOf<K extends Effect['kind']> = Extract<Effect, { kind: K }>

/** Above the board and its tokens, so that a flat ring never sinks into a planet's face. */
const RING_Y = TOKEN_Y + 0.05
const RING_RADIUS = PLANET_DISC_RADIUS * 0.2
const LOSS_COLOR = new THREE.Color('#ff7a66')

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

const SHARDS = 14
const SHARD_SIZE = 0.13
const shardPose = new THREE.Object3D()

/** The lost piece stands until its turn, flashes and topples while shards of its colour fly off. */
function Loss({ effect }: { effect: EffectOf<'loss'> }) {
  const body = useRef<THREE.Group>(null)
  const shards = useRef<THREE.InstancedMesh>(null)
  const flights = useMemo(
    () =>
      Array.from({ length: SHARDS }, (_, i) => {
        const angle = (i / SHARDS) * Math.PI * 2 + (i % 3) * 0.3
        return { angle, reach: 0.7 + ((i * 7) % 5) * 0.16, lift: 0.8 + ((i * 5) % 4) * 0.3 }
      }),
    [],
  )
  useFrame(() => {
    const t = progress(effect)
    const g = body.current
    if (g && t !== null) {
      g.rotation.z = Math.min(1, t * 1.8) ** 2 * 1.35
      g.scale.setScalar(Math.max(0.001, t < 0.45 ? 1 : 1 - (t - 0.45) / 0.55))
      const glow = 1 - t
      g.traverse((o) => {
        const material = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined
        if (!material?.emissive) return
        material.emissive.copy(LOSS_COLOR)
        material.emissiveIntensity = glow
      })
    }
    const mesh = shards.current
    if (!mesh) return
    mesh.visible = t !== null
    if (t === null) return
    flights.forEach(({ angle, reach, lift }, i) => {
      const out = reach * easeOut(t) * 1.3
      shardPose.position.set(
        Math.cos(angle) * out,
        0.25 + lift * 4 * t * (1 - t) - 0.2 * t,
        Math.sin(angle) * out,
      )
      shardPose.rotation.set(t * 7 + i, t * 9 + i, 0)
      shardPose.scale.setScalar(SHARD_SIZE * (1 - t * t))
      shardPose.updateMatrix()
      mesh.setMatrixAt(i, shardPose.matrix)
    })
    mesh.instanceMatrix.needsUpdate = true
  })
  return (
    <group position={[effect.at.x, 0, effect.at.z]} rotation={[0, effect.at.yaw, 0]}>
      <group ref={body}>
        <LostPiece effect={effect} />
      </group>
      <instancedMesh
        ref={shards}
        args={[undefined, undefined, SHARDS]}
        position={[0, TOKEN_Y, 0]}
        visible={false}
        frustumCulled={false}
        raycast={noRaycast}
      >
        <tetrahedronGeometry args={[1]} />
        <meshBasicMaterial color={effect.color} toneMapped={false} />
      </instancedMesh>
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
          position={[0, TOKEN_Y, 0]}
          heroTokenArt={piece.hero ? heroTokenArtFromHeroArt(piece.heroArt) : undefined}
        />
      )
    case 'base':
      return <BaseMarker leaderSlug={leaderSlug} position={{ x: 0, z: 0 }} />
    case 'transport':
      return <RouteMarkerToken leaderSlug={leaderSlug} position={[0, TOKEN_Y, 0]} />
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
