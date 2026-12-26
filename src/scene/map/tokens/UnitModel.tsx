/**
 * Presentational single-unit token: the real per-race `.obj` model (marine / zealot /
 * zergling), painted solid in the owner's faction color. Replaces the placeholder box-chip
 * `UnitChip` (deleted once this landed) — same shared-by-on-planet-token-and-drag-layer shape.
 *
 * Renders exactly ONE unit instance — a `UnitGroup` with `count: N` is expanded into N
 * separate `<UnitModel>`s by `UnitGroupTokens` (see `unitInstances.ts`), each laid out via
 * `clusterLayout.ts`'s `clusterOffsets` so they don't overlap. There is no count label: the
 * unit count is now conveyed purely by how many models are on the ground.
 *
 * The OBJs have no usable textures, so faction identity is conveyed purely by
 * `meshStandardMaterial.color` (+ optional emissive lift for a hovered drop candidate,
 * matching `UnitChip`'s contract).
 *
 * `scale` (default 1) applies `unitModelScale`'s per-unit-type size multiplier on top of
 * `useUnitModel`'s uniform `UNIT_MODEL_HEIGHT` normalization. It is applied to an INNER group
 * wrapping just the mesh, not the outer positioned `group` — the normalized geometry's base
 * already sits at local y=0 (`unitModelTransform`), so scaling around that same origin grows/
 * shrinks the model from the ground up, keeping it planted at the outer group's position.
 *
 * [Hover name tooltip] `name`, when passed, arms a hover affordance: `UnitModel` owns its own
 * `hovered` boolean (a discrete per-instance UI concern, not game state — no reason to lift it
 * into `UnitGroupTokens`, which stays occupied with drag/layout only) and renders the name in a
 * small drei `<Html>` pill anchored just above the model while hovered. The pointer handlers sit
 * on the INNER scaled group (matching the mesh's own hit-test footprint) and `stopPropagation`
 * so hovering a unit doesn't also read as hovering the planet disc beneath it; the `<Html>` itself
 * is a sibling of that scaled group (not a child), so its position is computed in already-scaled
 * world units (`UNIT_MODEL_HEIGHT * scale`) rather than needing to un-scale itself to compensate
 * for an ancestor's `scale`. Omitting `name` (e.g. `DebugUnitTokens`' fixture tokens, or any
 * future caller that doesn't want the affordance) skips the handlers entirely — no dead
 * hover state for tokens that never show a tooltip.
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
import { useLongPressHover } from '../../dnd/longPressHover'

/** Vertical gap (world units) between the model's own rendered top and the hover-name tooltip
 *  anchored above it. Local to this file (not `sceneConstants.ts`) — nothing else needs it. */
const TOOLTIP_Y_PADDING = 0.15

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
  /** Material opacity, 0..1. Defaults to 1 (fully opaque — every existing caller is unaffected).
   *  [Iteration 4 follow-up] `StagingCanvas`'s inert/warning tint for a draggable-but-not-legal
   *  parked unit is the one caller passing < 1; `transparent` is derived from this rather than a
   *  separate prop so a caller can't set one without the other. */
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
}

export const UnitModel = forwardRef<Group, UnitModelProps & { position?: [number, number, number] }>(
  function UnitModel(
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
    },
    ref,
  ) {
    const geometry = useUnitModel(modelUrl)
    const tokenRadius = useMemo(
      () => (heroTokenArt || mindControlArt ? heroTokenRadius(geometry.getAttribute('position')?.array) : 0),
      [geometry, heroTokenArt, mindControlArt],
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

    // [Iteration 13, M5] Touch/pen has no hover — `handlePointerOver`/`handlePointerOut` above
    // already fire natively on `onPointerOver`/`onPointerOut` for a mouse (and, via R3F's
    // raycast-on-move, at first contact for touch/pen too), unchanged. This hook adds the gated
    // long-press trigger for `pointerType !== 'mouse'` (cancelled by a drag past
    // `CLICK_TRAVEL_THRESHOLD_PX` — H5) that calls the SAME two callbacks — attached only when
    // `name` is set, exactly like the pre-existing handlers above (no dead hover state for a
    // token that never shows a tooltip).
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
          {heroTokenArt && (
            <group position={mcLift ? [0, mcLift, 0] : undefined}>
              <HeroTokenBase artUrl={heroTokenArt} radius={tokenRadius} opacity={opacity} />
            </group>
          )}
          <mesh
            geometry={geometry}
            position={heroTokenArt || mcLift ? [0, mcLift + (heroTokenArt ? HERO_TOKEN_THICKNESS : 0), 0] : undefined}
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
  },
)
