/**
 * Everything in the build staging, drawn in one canvas. `stagingLayout.ts` decides where each piece
 * stands.
 *
 * A press that stays in place removes the piece. A press that moves starts the drag onto the map,
 * also when no Build order allows it yet: such a piece is only faded. The piece being dragged is
 * hidden here.
 */
import { useMemo } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { cardId } from '../../engine/types'
import type { Race, RaceBuildCosts } from '../../engine/types'
import {
  useBuildableNow,
  useBuildableTransportNow,
  useBuildableWorkersNow,
  useIsLiveMode,
} from '../../live/liveReact'
import { usePlacementStore } from '../../state/placementStore'
import { FACTION_BY_SLUG } from '../../state/factions'
import type { LeaderSlug } from '../../state/factions'
import { useGameStore } from '../../state/gameStore'
import { ownTechnologyCardId } from './ownTechnologyCard'
import { PieceLights } from '../common/staging/PieceLights'
import { ModelView } from './buildModels'
import type { BuildDragApi } from './buildDragApi'
import { useBuildStore } from './buildStore'
import { useStagingItemPress } from './placementDrag'
import { stagingUnitDraggability } from './stagingDraggability'
import { stagingSpots, type PieceSpot } from './stagingLayout'
import type { PlacedItem } from './buildComposition'
import { ErrorBoundary } from '../../shell/ErrorBoundary'

/** Opacity for a draggable-but-not-currently-legal parked unit — matches
 *  `BuildableUnits.css`'s `.hud-buildable-units__tile--inert` value exactly (the repo's existing
 *  disabled/hint vocabulary), not a new number tuned for this canvas. */
const INERT_OPACITY = 0.45

/** One parked model. Its own component so the per-item legality hook (`useBuildableNow`) is a
 *  legal hook call rather than one inside a `.map`. */
function ParkedItem({
  item,
  spot,
  race,
  color,
  leaderSlug,
  label,
  raceCosts,
  startDrag,
  onHoverItem,
}: {
  item: PlacedItem
  spot: PieceSpot
  race: Race
  color: string
  leaderSlug: LeaderSlug
  label: string
  raceCosts: RaceBuildCosts
  startDrag: BuildDragApi['startDrag']
  onHoverItem?: (id: string | null) => void
}) {
  const removeItem = useBuildStore((s) => s.removeItem)
  // `PlacementDrag` gained a variant with no `placedItemId` at all (an Event card's unit gift is
  // a `legal`-derived read, not a cart entry — `state/placementStore.ts`), so this read narrows
  // before reaching for the field.
  const draggedId = usePlacementStore((s) =>
    s.drag && 'placedItemId' in s.drag ? s.drag.placedItemId : null,
  )
  // The viewer's own wire `Faction`, derived from the leader slug this component already takes —
  // no new prop. Used ONLY to keep a name-resolved technology inside the viewer's own faction pool
  // (see the `technologyArt` selector below).
  const faction = FACTION_BY_SLUG[leaderSlug]
  const live = useIsLiveMode()
  // Presence check only — no client-side rulebook. Per-area/order/route legality stays with the
  // map's own `accepts`/legality checks at submit time.
  const buildableUnitNow = useBuildableNow(item.unitDefId ?? '')
  const buildableWorkersNowValue = useBuildableWorkersNow()
  const buildableTransportNowValue = useBuildableTransportNow()
  // `building`/`module`/`base` deliberately have NO presence-check here (unlike the three
  // pre-existing kinds) — a per-item "is this SPECIFIC upgrade/base legal right now" hook was
  // judged not worth the extra surface for a purely cosmetic inert-tint; these three kinds
  // always render at full opacity.
  const buildableNow =
    item.kind === 'unit'
      ? buildableUnitNow
      : item.kind === 'worker'
        ? buildableWorkersNowValue
        : item.kind === 'transport'
          ? buildableTransportNowValue
          : true
  const { draggable, legalNow } = stagingUnitDraggability({ live, kind: item.kind, buildableNow })
  // "Always allow, but show it's illegal": a draggable item with no legal command right now dims
  // to the SAME opacity `BuildableUnits.css`'s `.hud-buildable-units__tile--inert` uses, so the
  // vocabulary reads as one system rather than a second invented affordance.
  const opacity = draggable && !legalNow ? INERT_OPACITY : 1

  // `kind: 'building'` needs its track's printed name + the level actually on offer to resolve a
  // marker file (`buildingMarkerFileForLevel`) — both live only in the catalog, keyed by the
  // `BuildingDefId` this item carries; a stale/unknown id degrades to no marker (text/color only).
  const buildingEntry = useGameStore((s) =>
    item.buildingDefId ? s.catalog.buildings[item.buildingDefId] : undefined,
  )

  // `kind: 'technology'` — the art seam `buildModels.tsx`'s `ModelView` header pointed at:
  // resolve this item to a `CardId`, then read that id's `art` off the ordinary `catalog.cards`
  // map `technologyCardArtById` populates.
  const technologyArt = useGameStore((s) => {
    if (!item.technologyId) return undefined
    // `PlacedItem.technologyCardId` is a plain `number` (the cart is deliberately brand-free — see
    // `buildComposition.ts`); re-brand it here, at the one point it is used as a `Catalog.cards` key.
    const techCardId =
      item.technologyCardId !== undefined
        ? cardId(item.technologyCardId)
        : ownTechnologyCardId(item.technologyId, faction, s.catalog)
    return techCardId !== undefined ? s.catalog.cards[techCardId]?.art : undefined
  })

  const onPointerDown = useStagingItemPress({
    item,
    draggable,
    label,
    color,
    raceCosts,
    startDrag,
    onClick: removeItem,
  })

  if (draggedId === item.id) return null // in flight → shown on the map by BuildPlacementLayer

  return (
    <group
      onPointerDown={onPointerDown}
      onPointerOver={(e) => {
        e.stopPropagation()
        onHoverItem?.(item.id)
      }}
      onPointerOut={(e) => {
        e.stopPropagation()
        onHoverItem?.(null)
      }}
    >
      <mesh position={[spot.x, spot.cell.y, 0]}>
        <planeGeometry args={[spot.cell.width, spot.cell.height]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      <group
        position={[spot.x, spot.y, 0]}
        rotation={[(spot.elevationDeg * Math.PI) / 180, 0, 0]}
        scale={spot.scale}
      >
        <ModelView
          kind={item.kind}
          unitDefId={item.unitDefId}
          race={race}
          color={color}
          leaderSlug={leaderSlug}
          opacity={opacity}
          buildingName={buildingEntry?.printedName}
          level={buildingEntry?.level}
          moduleType={item.moduleDefId?.type}
          technologyArt={technologyArt}
        />
      </group>
    </group>
  )
}

type StagingProps = {
  items: PlacedItem[]
  race: Race
  color: string
  leaderSlug: LeaderSlug
  raceCosts: RaceBuildCosts
  /** A prop, because React context does not reach into the canvas. */
  startDrag: BuildDragApi['startDrag']
  /** Called with the piece under the pointer, or null once it leaves. */
  onHoverItem?: (id: string | null) => void
}

function StagedPieces({ items, ...shared }: StagingProps) {
  const { width, height } = useThree((s) => s.size)
  const spots = useMemo(() => stagingSpots(items, width, height), [items, width, height])
  return items.map((item, i) => {
    const spot = spots[i]
    return (
      spot && (
        <ParkedItem
          key={item.id}
          item={item}
          spot={spot}
          label={item.unitDefId ?? item.technologyId ?? item.kind}
          {...shared}
        />
      )
    )
  })
}

/** The lights are set up for pieces that stand upright; here the camera looks at them from above. */
const LIGHTS_TILT: [number, number, number] = [Math.PI / 4, 0, 0]

export function StagingCanvas(props: StagingProps) {
  return (
    <ErrorBoundary
      fallback={<p role="alert">The staged pieces could not be drawn. Reload the page.</p>}
    >
      <Canvas
        orthographic
        dpr={[1, 2]}
        camera={{ position: [0, 0, 1000], zoom: 1, near: 0.1, far: 2000 }}
      >
        <group rotation={LIGHTS_TILT}>
          <PieceLights />
        </group>
        <StagedPieces {...props} />
      </Canvas>
    </ErrorBoundary>
  )
}
