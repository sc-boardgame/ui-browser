/**
 * One planet: the World*.obj variant (selected by `directions`) with the planet marker
 * textured onto its top face, plus attachment tokens and a name label. Also registers
 * itself as a 'planet' drop target and handles planet-click -> camera focus (doc 04
 * §6.1/§6.4/§6.5).
 *
 * Black-background handling: the model's top-face UVs sample the disc art on the disc and
 * push the image's black corners onto the stub tips / outside the disc, so no black shows
 * on the DISC (doc 04 §6.1 option 1 — verified against the models; no luminance key
 * needed). The block sides/stubs get a neutral dark material.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { Text, useCursor } from '@react-three/drei'
import type { ThreeEvent } from '@react-three/fiber'
import type { PlanetId, PlanetState } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { gridToWorld, PLANET_DISC_RADIUS, worldModelUrl } from '../constants'
import {
  STUB_MATERIAL_COLOR,
  LABEL_SIZE,
  LABEL_COLOR,
  LABEL_OUTLINE_COLOR,
  TOKEN_Y,
  FOCUS_RING_COLOR,
  CLICK_TRAVEL_THRESHOLD_PX,
} from '../sceneConstants'
import { useWorldModel } from './useWorldModel'
import { useRegisterDropTarget } from '../dnd/registry'
import type { DropTarget, DragPayload } from '../dnd/types'
import { makeColorOf } from './ownerColor'
import { OrderSlots } from './tokens/OrderSlots'
import { UnitGroupTokens } from './tokens/UnitGroupTokens'
import { BaseMarker } from './tokens/BaseMarker'
import { ConquestChip } from './tokens/ConquestChip'
import { LABEL_Z } from './tokens/layout'

export function Planet({
  planet,
  name,
  faceArt,
}: {
  planet: PlanetState
  name: string
  faceArt: string
}) {
  const world = gridToWorld(planet.pos.x, planet.pos.z)
  // Model derived from directions (doc 04 §6.1). PlanetMeta.modelOverride is not used by
  // the fixtures; add it here later if a specific model is ever pinned.
  const url = useMemo(() => worldModelUrl(planet.directions), [planet.directions])
  const { topGeo, restGeo } = useWorldModel(url)

  const players = useGameStore((s) => s.players)
  const colorOf = useMemo(() => makeColorOf(players), [players])
  const moveUnitGroup = useGameStore((s) => s.moveUnitGroup)
  const setFocusTarget = useUiStore((s) => s.setFocusTarget)
  const selectedId = useUiStore((s) => s.selectedEntityId)
  const setSelectedEntityId = useUiStore((s) => s.setSelectedEntityId)

  const [hovered, setHovered] = useState(false)
  useCursor(hovered)

  // --- top-face texture (owned per-planet; loaded + disposed here, StrictMode-safe) ---
  const material = useMemo(
    () => new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.0 }),
    [],
  )
  useEffect(() => {
    let disposed = false
    let texture: THREE.Texture | null = null
    const loader = new THREE.TextureLoader()
    loader.load(faceArt, (tex) => {
      if (disposed) {
        tex.dispose()
        return
      }
      tex.colorSpace = THREE.SRGBColorSpace
      tex.anisotropy = 4
      texture = tex
      material.map = tex
      material.needsUpdate = true
    })
    return () => {
      disposed = true
      if (texture) {
        material.map = null
        texture.dispose()
      }
    }
  }, [faceArt, material])
  useEffect(() => () => material.dispose(), [material])

  // --- drop-target registration (planet accepts unit-group drops) ---
  const target = useMemo<DropTarget>(
    () => ({
      id: planet.id,
      kind: 'planet',
      worldAnchor: new THREE.Vector3(world.x, TOKEN_Y, world.z),
      accepts: (p: DragPayload) => p.kind === 'unitGroup',
      onDrop: (p: DragPayload) => {
        // Optimistic local move (doc 04 §5.2). TODO: engineClient.sendCommand(...).
        if (p.from) moveUnitGroup(p.id, p.from as PlanetId, planet.id)
      },
    }),
    [planet.id, world.x, world.z, moveUnitGroup],
  )
  useRegisterDropTarget(target)

  // --- click vs. drag-pan discrimination for planet-focus (doc 04 §6.5) ---
  const downAt = useRef<{ x: number; y: number } | null>(null)
  const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return
    downAt.current = { x: e.clientX, y: e.clientY }
  }
  const onPointerUp = (e: ThreeEvent<PointerEvent>) => {
    const d = downAt.current
    downAt.current = null
    if (!d) return
    const travel = Math.hypot(e.clientX - d.x, e.clientY - d.y)
    if (travel <= CLICK_TRAVEL_THRESHOLD_PX) {
      setFocusTarget({ x: world.x, z: world.z })
      setSelectedEntityId(planet.id)
    }
  }

  const focused = selectedId === planet.id

  return (
    <group
      position={[world.x, 0, world.z]}
      rotation={[0, planet.rotationY ?? 0, 0]}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerOver={(e) => {
        e.stopPropagation()
        setHovered(true)
      }}
      onPointerOut={() => setHovered(false)}
    >
      {/* textured disc top (+ stub tops) */}
      <mesh geometry={topGeo} material={material} />
      {/* block sides / bottom: neutral dark */}
      <mesh geometry={restGeo}>
        <meshStandardMaterial color={STUB_MATERIAL_COLOR} roughness={0.9} metalness={0.05} />
      </mesh>

      {focused && (
        <mesh position={[0, 0.24, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[PLANET_DISC_RADIUS * 1.02, PLANET_DISC_RADIUS * 1.14, 48]} />
          <meshBasicMaterial color={FOCUS_RING_COLOR} transparent opacity={0.6} />
        </mesh>
      )}

      {planet.orderSlots.length > 0 && <OrderSlots slots={planet.orderSlots} colorOf={colorOf} />}
      {planet.unitGroups.length > 0 && (
        <UnitGroupTokens planetId={planet.id} groups={planet.unitGroups} colorOf={colorOf} />
      )}
      {planet.base && <BaseMarker color={colorOf(planet.base.ownerId)} />}
      {planet.conquestMarker !== undefined && <ConquestChip value={planet.conquestMarker} />}

      <Text
        position={[0, TOKEN_Y, LABEL_Z]}
        rotation={[-Math.PI / 2, 0, 0]}
        fontSize={LABEL_SIZE}
        color={LABEL_COLOR}
        outlineWidth={LABEL_SIZE * 0.06}
        outlineColor={LABEL_OUTLINE_COLOR}
        anchorX="center"
        anchorY="middle"
      >
        {name}
      </Text>
    </group>
  )
}
