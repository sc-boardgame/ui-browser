/**
 * The staging's 3D content: ONE `<Canvas>` rendering every placed item as its real model at the
 * exact FREE-DROP position it was released at (no snapping). Each item's normalized (0..1)
 * parking coordinate is mapped to a world position — X across the area, the screen-vertical axis
 * onto world Z depth (top = far, bottom = near) so drops read as laid out on a receding ground.
 * - a release within the threshold is still the prototype's CLICK → `removeItem` (unchanged, and
 *   the only behaviour in mock mode);
 * - moving past it starts the parking→map placement drag, which ends in a real `BuildUnit`.
 */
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
import {
  STAGING_CAMERA_FOV,
  STAGING_CAMERA_POSITION,
  STAGING_CAMERA_TARGET,
  stagingGroundPoint,
  stagingModelScale,
} from './stagingLayout'
import type { PlacedItem } from './buildComposition'
import { ErrorBoundary } from '../../shell/ErrorBoundary'

/** Opacity for a draggable-but-not-currently-legal parked unit — matches
 *  `BuildableUnits.css`'s `.hud-buildable-units__tile--inert` value exactly (the repo's existing
 *  disabled/hint vocabulary), not a new number tuned for this canvas. */
const INERT_OPACITY = 0.45

/**
 * The live canvas aspect (width/height), read off R3F's own `size` so the ground mapping below
 * is recomputed whenever the panel is laid out or the window resized. Its own hook rather than
 * an inline `useThree` so `ParkedItem` reads as one line and the dependency is explicit.
 */
function useStagingAspect(): number {
  const size = useThree((s) => s.size)
  return size.height > 0 ? size.width / size.height : 1
}

/** One parked model. Its own component so the per-item legality hook (`useBuildableNow`) is a
 *  legal hook call rather than one inside a `.map`. */
function ParkedItem({
  item,
  race,
  color,
  leaderSlug,
  label,
  raceCosts,
  startDrag,
  onHoverItem,
}: {
  item: PlacedItem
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
  const aspect = useStagingAspect()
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
      {/*
       * Position on the OUTER group and scale on it too, leaving `<ModelView>` at its own local
       * origin: every kind's renderer is centred on (or standing at) that origin, so a uniform
       * scale about it grows the piece in place rather than sliding it off its drop point.
       */}
      <group
        position={stagingGroundPoint(item.x, item.y, aspect)}
        scale={stagingModelScale(item.kind)}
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

export function StagingCanvas({
  items,
  race,
  color,
  leaderSlug,
  raceCosts,
  startDrag,
  onHoverItem,
}: {
  items: PlacedItem[]
  race: Race
  color: string
  leaderSlug: LeaderSlug
  /**
   * The local player's race's flat build costs — needed to capture a worker/transport drag's
   * printed cost at drag-start.
   */
  raceCosts: RaceBuildCosts
  /** The build overlay's shared drag controller, read from context by `StagingModal` — see
   *  this file's header for why it is a prop and not a `useBuildDrag()` call in here. */
  startDrag: BuildDragApi['startDrag']
  /**
   * doc 03 §6 — fired with the hovered item's id, or `null` on leave. Optional: the DEFAULT
   * prototype behavior (no per-item cost chip) is unaffected when omitted.
   */
  onHoverItem?: (id: string | null) => void
}) {
  return (
    <ErrorBoundary
      fallback={<p role="alert">The staged pieces could not be drawn. Reload the page.</p>}
    >
      <Canvas
        dpr={[1, 2]}
        camera={{
          position: [...STAGING_CAMERA_POSITION],
          fov: STAGING_CAMERA_FOV,
          near: 0.01,
          far: 100,
        }}
        onCreated={({ camera }) => camera.lookAt(...STAGING_CAMERA_TARGET)}
      >
        <PieceLights />
        {items.map((item) => (
          <ParkedItem
            key={item.id}
            item={item}
            race={race}
            color={color}
            leaderSlug={leaderSlug}
            // A technology's own label is its printed design name (`techName`) — the only identity it
            // has. Ordering keeps every pre-existing kind on exactly the label it already had
            // (`unitDefId` is only ever set for `kind: 'unit'`).
            label={item.unitDefId ?? item.technologyId ?? item.kind}
            raceCosts={raceCosts}
            startDrag={startDrag}
            onHoverItem={onHoverItem}
          />
        ))}
      </Canvas>
    </ErrorBoundary>
  )
}
