/**
 * Presentational single-unit token: the real per-race `.obj` model (marine / zealot / zergling),
 * painted solid in the owner's faction color. Replaces the placeholder box-chip `UnitChip`
 * (deleted once this landed) — same shared-by-on-planet-token-and-drag-layer shape.
 */
import { Suspense, forwardRef, useMemo, useState } from 'react'
import type { Group } from 'three'
import type { ThreeEvent } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import { useUnitModel } from './useUnitModel'
import { HeroTokenBase } from './HeroTokenBase'
import { HERO_TOKEN_THICKNESS, heroTokenRadius } from './heroTokenGeometry'
import { CoinMarker } from './CoinMarker'
import { MIND_CONTROL_UNDER_HERO_MARGIN, mindControlCoin } from './boardTokenGeometry'
import { UNIT_MODEL_HEIGHT } from '../../sceneConstants'
import type { ScenarioItem } from '../../../engine/types'
import { ScenarioItemMarker } from './FlatTokenMarker'
import { useLongPressHover } from '../../dnd/longPressHover'

/** Vertical gap (world units) between the model's own rendered top and the hover-name tooltip
 *  anchored above it. Local to this file (not `sceneConstants.ts`) — nothing else needs it. */
const TOOLTIP_Y_PADDING = 0.15

/** A carried scenario item: its centre above the figure, leaned towards the camera, a bit smaller. */
const CARRIED_ITEM_GAP = 0.3
const CARRIED_ITEM_TILT = Math.PI / 5
const CARRIED_ITEM_SCALE = 0.75

/** Just above the ground, so that the two don't flicker. */
const RING_LIFT = 0.02

export interface UnitModelProps {
  modelUrl: string
  color: string
  /** Optional emissive lift (e.g. when it is a hovered drop candidate). */
  emissive?: string
  emissiveIntensity?: number
  /** Per-unit-type size multiplier (`unitModelScale`), applied around the grounded (y=0) base.
   *  Defaults to 1 (no change). */
  scale?: number
  /** Display name shown in a small pill tooltip while this instance is hovered. Omit to skip
   *  the hover affordance entirely (no pointer handlers attached, no tooltip ever rendered). */
  name?: string
  /**
   * Material opacity, 0..1. Defaults to 1 (fully opaque — every existing caller is unaffected).
   *
   * `StagingCanvas`'s inert/warning tint for a draggable-but-not-legal parked unit is the one
   * caller passing < 1; `transparent` is derived from this rather than a separate prop so a
   * caller can't set one without the other.
   */
  opacity?: number
  /** Set for a HERO: the owner's hero-token art (`OwnerVisuals.heroTokenArt`). The figure is drawn
   *  standing on that round token (`HeroTokenBase.tsx`, sc-boardgame/ui-browser#101). Omit for an
   *  ordinary unit. */
  heroTokenArt?: string
  /** Set for a unit under Brood War Mind Control (`KEY-BW-260`): the CONTROLLER's mind-control
   *  marker (`OwnerVisuals.mindControlArt`). Drawn as a coin under the figure — and under its hero
   *  token, a size larger, if it is also a hero — sized from the figure's own base like the hero
   *  token, so the rim always shows (`boardTokenGeometry.ts`'s `mindControlCoin`). */
  mindControlArt?: string
  /** Colour of a ring around the base, for a unit that custom rules give another unit's figure. */
  ring?: string
  /** The scenario item the unit carries, held up over its head so that everybody sees who has it. */
  item?: ScenarioItem
}

type Props = UnitModelProps & { position?: [number, number, number] }

/** A model that is needed for the first time loads by itself, without blanking the rest of the map. */
export const UnitModel = forwardRef<Group, Props>(function UnitModel(props, ref) {
  return (
    <Suspense fallback={null}>
      <LoadedUnitModel ref={ref} {...props} />
    </Suspense>
  )
})

const LoadedUnitModel = forwardRef<Group, Props>(function LoadedUnitModel(
  {
    modelUrl,
    color,
    emissive = '#000000',
    emissiveIntensity = 0,
    scale = 1,
    name,
    position,
    opacity = 1,
    heroTokenArt,
    mindControlArt,
    ring,
    item,
  },
  ref,
) {
  const geometry = useUnitModel(modelUrl)
  const tokenRadius = useMemo(
    () =>
      heroTokenArt || mindControlArt || ring
        ? heroTokenRadius(geometry.getAttribute('position')?.array)
        : 0,
    [geometry, heroTokenArt, mindControlArt, ring],
  )
  const mcCoin = mindControlArt
    ? mindControlCoin(tokenRadius * (heroTokenArt ? MIND_CONTROL_UNDER_HERO_MARGIN : 1))
    : null
  const mcLift = mcCoin?.lift ?? 0
  const [hovered, setHovered] = useState(false)

  const handlePointerOver = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    setHovered(true)
  }
  const handlePointerOut = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    setHovered(false)
  }

  // Touch/pen has no hover — `handlePointerOver`/`handlePointerOut` above already fire
  // natively on `onPointerOver`/`onPointerOut` for a mouse (and, via R3F's raycast-on-move, at
  // first contact for touch/pen too), unchanged.
  const longPressHover = useLongPressHover<ThreeEvent<PointerEvent>>({
    onHoverStart: handlePointerOver,
    onHoverEnd: handlePointerOut,
  })

  return (
    <group ref={ref} position={position}>
      <group
        scale={scale}
        onPointerOver={name ? handlePointerOver : undefined}
        onPointerOut={name ? handlePointerOut : undefined}
        onPointerDown={name ? longPressHover.onPointerDown : undefined}
        onPointerMove={name ? longPressHover.onPointerMove : undefined}
        onPointerUp={name ? longPressHover.onPointerUp : undefined}
        onPointerCancel={name ? longPressHover.onPointerCancel : undefined}
        onPointerLeave={name ? longPressHover.onPointerLeave : undefined}
      >
        {mindControlArt && mcCoin && (
          <Suspense fallback={null}>
            <CoinMarker artUrl={mindControlArt} scale={mcCoin.scale} />
          </Suspense>
        )}
        {ring && (
          <mesh position={[0, RING_LIFT, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[tokenRadius * 0.9, tokenRadius * 1.15, 40]} />
            <meshBasicMaterial color={ring} transparent={opacity < 1} opacity={opacity} />
          </mesh>
        )}
        {heroTokenArt && (
          <group position={mcLift ? [0, mcLift, 0] : undefined}>
            <HeroTokenBase artUrl={heroTokenArt} radius={tokenRadius} opacity={opacity} />
          </group>
        )}
        <mesh
          geometry={geometry}
          position={
            heroTokenArt || mcLift
              ? [0, mcLift + (heroTokenArt ? HERO_TOKEN_THICKNESS : 0), 0]
              : undefined
          }
        >
          <meshStandardMaterial
            color={color}
            emissive={emissive}
            emissiveIntensity={emissiveIntensity}
            roughness={0.5}
            metalness={0.15}
            transparent={opacity < 1}
            opacity={opacity}
          />
        </mesh>
      </group>
      {item && (
        <group
          position={[0, UNIT_MODEL_HEIGHT * scale + CARRIED_ITEM_GAP, 0]}
          rotation={[CARRIED_ITEM_TILT, 0, 0]}
        >
          <ScenarioItemMarker item={item} scale={CARRIED_ITEM_SCALE} />
        </group>
      )}
      {name && hovered && (
        <Html
          center
          position={[0, UNIT_MODEL_HEIGHT * scale + TOOLTIP_Y_PADDING, 0]}
          style={{
            pointerEvents: 'none',
            whiteSpace: 'nowrap',
            padding: '2px 8px',
            borderRadius: 4,
            background: 'var(--plate)',
            color: 'var(--text)',
            fontSize: 13,
            fontFamily: 'var(--font-text)',
            userSelect: 'none',
          }}
        >
          {name}
        </Html>
      )}
    </group>
  )
})
