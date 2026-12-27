/** Moves the pieces of the battle view; where they stand is decided by the components around these. */
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { easeOut, now } from '../../live/fx/motions'
import { useCurrentBattleSkirmishReveals } from '../../live/skirmishRevealLog'
import { motionOn } from '../../state/motionPref'
import { CardMarker } from '../common/CardMarker'
import {
  CARD_TURN_MS,
  clashStart,
  fallAt,
  firstShown,
  IMPACT_MS,
  noteReveals,
  openTable,
  strikeAt,
  useClashStore,
} from './combatClash'
import { FRONTLINE_X } from './combatSceneLayout'
import type { CombatSlotTable } from './combatTypes'

const ENTER_MS = 280
const ENTER_HEIGHT = 0.7
/** How much of the way to the middle a front unit strikes. */
const STRIKE_REACH = 0.62
/** White rays inside a ring in the attack colour: readable on every battlefield. */
const IMPACT_COLORS = ['#ffffff', '#ff5c40']
const noRaycast = () => null

const X_AXIS = new THREE.Vector3(1, 0, 0)
const Y_AXIS = new THREE.Vector3(0, 1, 0)
const placeInverse = new THREE.Quaternion()
const turn = new THREE.Quaternion()
const offset = new THREE.Vector3()

type Place = [number, number, number]

/**
 * A unit inside the group that places it (`place`, `rotation`): drops in, slides to a new slot,
 * strikes in a clash and falls over when it is destroyed.
 */
export function CombatUnitMotion({
  unitId,
  row,
  front,
  place,
  rotation,
  children,
}: {
  unitId: string
  row: number
  front: boolean
  place: Place
  /** `[tilt, facing, 0]` of the group around this one. */
  rotation: Place
  children: ReactNode
}) {
  const inner = useRef<THREE.Group>(null)
  const [x, y, z] = place
  const [tilt, facing] = rotation
  const from = useRef<{ place: Place | null; at: number } | null>(null)
  const last = useRef<Place | null>(null)
  const fell = useRef<{ tilt: number; at: number }>({ tilt, at: -Infinity })

  const pose = () => {
    const g = inner.current
    if (!g?.quaternion) return
    const at = now()
    offset.set(0, 0, 0)
    if (from.current) {
      const t = Math.min(1, (at - from.current.at) / ENTER_MS)
      const left = 1 - easeOut(t)
      const old = from.current.place
      if (old) offset.set((old[0] - x) * left, (old[1] - y) * left, (old[2] - z) * left)
      else offset.y = ENTER_HEIGHT * left
      if (t >= 1) from.current = null
    }
    const start = clashStart(row)
    if (front) offset.x -= x * STRIKE_REACH * strikeAt(start, at)
    const standing = tilt === 0 ? 1 : 1 - fallAt(Math.max(fell.current.at, start + IMPACT_MS), at)
    placeInverse.setFromAxisAngle(X_AXIS, tilt)
    placeInverse.multiply(turn.setFromAxisAngle(Y_AXIS, facing)).invert()
    g.position.copy(offset.applyQuaternion(placeInverse))
    g.quaternion
      .copy(placeInverse)
      .multiply(turn.setFromAxisAngle(X_AXIS, tilt * (1 - standing)))
      .multiply(turn.setFromAxisAngle(Y_AXIS, facing))
  }

  useLayoutEffect(() => {
    const entering = last.current === null && firstShown(unitId)
    if (motionOn()) {
      if (last.current === null) from.current = entering ? { place: null, at: now() } : null
      else if (last.current.some((v, i) => v !== [x, y, z][i]))
        from.current = { place: last.current, at: now() }
      if (fell.current.tilt !== tilt) fell.current = { tilt, at: now() }
    }
    last.current = [x, y, z]
    pose()
  })
  useFrame(pose)

  return <group ref={inner}>{children}</group>
}

/** A card on the table: drops in when it is placed and turns over when its other side is shown. */
export function CombatCardMotion({
  slotId,
  row,
  textureUrl,
  fallbackColor,
  width,
}: {
  slotId: string
  row: number
  textureUrl: string | null
  fallbackColor: string
  width: number
}) {
  const card = useRef<THREE.Group>(null)
  const [turning, setTurning] = useState<{ from: string | null; to: string | null; at: number }>({
    from: textureUrl,
    to: textureUrl,
    at: -Infinity,
  })
  if (turning.to !== textureUrl)
    setTurning({ from: turning.to, to: textureUrl, at: motionOn() ? now() : -Infinity })
  const placedAt = useRef<number | null>(null)
  const old = useRef<THREE.Group>(null)

  const pose = () => {
    const g = card.current
    if (!g?.position) return
    const at = now()
    placedAt.current ??= firstShown(slotId) && motionOn() ? at : -Infinity
    const drop = 1 - easeOut(Math.min(1, (at - placedAt.current) / ENTER_MS))
    const start = Math.max(turning.at, turning.at === -Infinity ? -Infinity : clashStart(row))
    const t = Math.min(1, Math.max(0, (at - start) / CARD_TURN_MS))
    g.position.y = ENTER_HEIGHT * drop + Math.sin(t * Math.PI) * width * 0.5
    g.rotation.z = t < 0.5 ? t * Math.PI : (t - 1) * Math.PI
    g.visible = t >= 0.5
    const back = old.current
    if (!back) return
    back.visible = t < 0.5
    back.position.y = g.position.y
    back.rotation.z = g.rotation.z
  }
  useLayoutEffect(pose)
  useFrame(pose)

  return (
    <>
      <group ref={card}>
        <CardMarker textureUrl={textureUrl} fallbackColor={fallbackColor} width={width} />
      </group>
      {turning.from !== turning.to && (
        <group ref={old}>
          <CardMarker textureUrl={turning.from} fallbackColor={fallbackColor} width={width} />
        </group>
      )}
    </>
  )
}

const RAYS = 12
const IMPACT_LIFE_MS = 420
const rayPose = new THREE.Object3D()

/** The flash where the two front units meet. */
function Impact({ start, z }: { start: number; z: number }) {
  const rays = useRef<THREE.InstancedMesh>(null)
  const ring = useRef<THREE.Mesh>(null)
  const materials = useMemo(
    () =>
      IMPACT_COLORS.map(
        (color) =>
          new THREE.MeshBasicMaterial({
            color,
            transparent: true,
            depthWrite: false,
            toneMapped: false,
            side: THREE.DoubleSide,
          }),
      ),
    [],
  )
  useLayoutEffect(() => () => materials.forEach((m) => m.dispose()), [materials])
  useFrame(() => {
    const t = (now() - start - IMPACT_MS) / IMPACT_LIFE_MS
    const shown = t >= 0 && t < 1
    if (rays.current) rays.current.visible = shown
    if (ring.current) ring.current.visible = shown
    if (!shown || !rays.current || !ring.current) return
    const out = easeOut(t)
    for (let i = 0; i < RAYS; i++) {
      const angle = (i / RAYS) * Math.PI * 2
      const reach = FRONTLINE_X * (0.15 + (0.5 + (i % 3) * 0.16) * out)
      rayPose.position.set(Math.cos(angle) * reach, 0.3, Math.sin(angle) * reach)
      rayPose.rotation.set(0, -angle, 0)
      rayPose.scale.set(0.36 * (1 - t), 0.06, 0.06)
      rayPose.updateMatrix()
      rays.current.setMatrixAt(i, rayPose.matrix)
    }
    rays.current.instanceMatrix.needsUpdate = true
    ring.current.scale.setScalar(FRONTLINE_X * (0.2 + 0.6 * out))
    for (const m of materials) m.opacity = 1 - t * t
  })
  return (
    <group position={[0, 0, z]}>
      <instancedMesh
        ref={rays}
        args={[undefined, undefined, RAYS]}
        material={materials[0]}
        visible={false}
        frustumCulled={false}
        raycast={noRaycast}
      >
        <boxGeometry />
      </instancedMesh>
      <mesh
        ref={ring}
        material={materials[1]}
        position={[0, 0.28, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        visible={false}
        raycast={noRaycast}
      >
        <ringGeometry args={[0.82, 1, 40]} />
      </mesh>
    </group>
  )
}

/** Watches the reveals and draws the impacts. */
export function CombatClashes({ table }: { table: CombatSlotTable }) {
  const reveals = useCurrentBattleSkirmishReveals()
  const seenBattle = useRef(false)
  useLayoutEffect(openTable, [])
  useLayoutEffect(() => {
    noteReveals(reveals, !seenBattle.current)
    seenBattle.current = true
  }, [reveals])
  const clashes = useClashStore((s) => s.clashes)
  return (
    <>
      {[...clashes].map(([row, { seq, start }]) => {
        const slot = table.slots.find((s) => s.row === row && s.kind === 'frontline')
        if (!slot || start === -Infinity) return null
        return <Impact key={seq} start={start} z={slot.position[2]} />
      })}
    </>
  )
}
