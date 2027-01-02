/** CombatStagingArea — band 2, rendered TWICE: `side="opponent"` left, `side="viewer"` right. */
import { Suspense, useMemo } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { StagingTile } from '../common/staging/StagingTile'
import { UnitModel } from '../../scene/map/tokens/UnitModel'
import { unitModelFor } from '../../scene/map/tokens/unitModelFor'
import { buildUnitNameMap, unitDisplayName } from '../../scene/map/tokens/unitDisplayName'
// FACTION colour, not seat colour — see `makeFactionColorOf`'s own note for why
// `ownerColor`/`colorIndex` was always red-and-blue in a two-player game.
import { makeFactionColorOf, makeHeroTokenArtOf } from '../../state/factions'
import { selectStaging, useCombatStore } from '../../state/combatStore'
import { viewerBattleSide } from '../../state/combatModel'
import { useGameStore } from '../../state/gameStore'
import { useHoldToDragPress } from '../common/dnd/useHoldToDragPress'
import { ScrollIndicator, useSidewaysScroll } from '../common/ScrollIndicator'
import { useCombatDrag } from './combatDragApi'
import { useCombatDragStore } from './combatDragStore'
import { useCombatUnitDraggable } from '../../live/liveReact'
import { draftedUnitIds, useCombatPairDraftStore } from './combatPairDraftStore'
import { COMBAT_UNIT_DESTROYED_TILT } from './CombatUnitSlots'
import type { CombatDragPayload, CombatSide, CombatUnit } from './combatTypes'
import './CombatStagingArea.css'

export interface CombatStagingAreaProps {
  /** Which panel this is. Which one is controllable is phase-dependent, not fixed to `'viewer'`. */
  side: CombatSide
}

/** The real 3D content for one staged unit — `unitModelFor` resolves the model exactly as the map
 *  does, wrapped in `<Suspense>` because `useUnitModel` suspends on the `.obj` load (matches
 *  `ModelView`'s and `SetupPieceModel`'s own per-branch `<Suspense fallback={null}>`). */
function CombatStagingUnitModel({
  unit,
  color,
  heroTokenArt,
}: {
  unit: CombatUnit
  color: string
  heroTokenArt?: string
}) {
  const { url, scale, ring } = unitModelFor(unit.unitDefId, unit.race)
  const model = (
    <UnitModel modelUrl={url} ring={ring} color={color} scale={scale} heroTokenArt={heroTokenArt} />
  )
  return (
    <Suspense fallback={null}>
      {/*
       * A wreck lies on its side HERE TOO, not only in a skirmish slot.
       *
       * The Y facing is deliberately NOT copied across — a slot's `sideSign(side) *
       * COMBAT_UNIT_FACING` orients a unit against its OPPONENT across a battlefield, and a
       * tile has neither an opponent nor a battlefield.
       */}
      {unit.destroyed === true ? (
        <group rotation={[COMBAT_UNIT_DESTROYED_TILT, 0, 0]}>{model}</group>
      ) : (
        model
      )}
    </Suspense>
  )
}

/**
 * One staged unit's tile — a real CHILD component, not an inline closure inside the parent's
 * `.map`. `useCombatUnitDraggable` is called exactly once here, every render of THIS instance,
 * regardless of how many tiles the panel currently holds.
 */
function CombatStagingUnitTile({
  unit,
  color,
  heroTokenArt,
  label,
  startDrag,
  dragged,
  rowScrolls,
}: {
  unit: CombatUnit
  color: string
  /** The owner's hero-token art, set only for a hero (ui-browser#101). */
  heroTokenArt?: string
  label: string
  startDrag: (payload: CombatDragPayload, x: number, y: number) => void
  dragged: boolean
  /** The row is wider than its panel, so a swipe along it must scroll instead of drag. */
  rowScrolls: boolean
}) {
  // A unit it says no to gets no `onPress` at all — `StagingTile`'s own contract attaches NO
  // pointer handler in that case, which is what makes it genuinely inert rather than merely
  // "disabled".
  const draggable = useCombatUnitDraggable(unit.id) && unit.destroyed !== true
  const picked = useCombatDragStore(
    (s) => s.picked?.kind === 'combatUnit' && s.picked.unitId === unit.id,
  )
  const pick = useCombatDragStore((s) => s.pick)
  const payload: CombatDragPayload = {
    kind: 'combatUnit',
    unitId: unit.id,
    from: { kind: 'staging' },
    unitDefId: unit.unitDefId,
    color,
  }
  const begin = (at: { clientX: number; clientY: number }) =>
    startDrag(payload, at.clientX, at.clientY)
  const scrollOrDrag = useHoldToDragPress(begin, () => pick(payload), true)
  const onPress = draggable
    ? (_: CombatDragPayload, e: ReactPointerEvent<HTMLDivElement>) => {
        e.preventDefault()
        if (rowScrolls) scrollOrDrag(e)
        else begin(e)
      }
    : undefined
  return (
    <StagingTile
      className={`hud-combat-staging__tile${draggable ? ' hud-combat-staging__tile--draggable' : ''}${picked ? ' hud-combat-staging__tile--picked' : ''}${dragged ? ' hud-combat-staging__tile--dragged' : ''}`}
      canvasClassName="hud-combat-staging__tile-canvas"
      labelClassName="hud-combat-staging__tile-label"
      label={label}
      ariaLabel={draggable ? `Place ${label} in a skirmish` : label}
      payload={payload}
      onPress={onPress}
      onActivate={draggable ? pick : undefined}
      model={<CombatStagingUnitModel unit={unit} color={color} heroTokenArt={heroTokenArt} />}
    />
  )
}

export function CombatStagingArea({ side }: CombatStagingAreaProps) {
  // `selectStaging` is still the memoized function — called directly here rather than through a
  // second, narrower hook — so `units` stays referentially stable across renders where
  // `staging[side]`'s own array identity is unchanged.
  const combat = useCombatStore()
  const units = selectStaging(combat, side)
  const players = useGameStore((s) => s.players)
  const buildTracks = useGameStore((s) => s.catalog.buildTracks)
  const catalogUnits = useGameStore((s) => s.catalog.units)
  const { startDrag } = useCombatDrag()
  // A primitive read (a string id or null), not an object/array — safe straight off the
  // selector.
  const draggedUnitId = useCombatDragStore((s) =>
    s.dragging && s.payload?.kind === 'combatUnit' ? s.payload.unitId : null,
  )
  const draftRows = useCombatPairDraftStore((s) => s.rows)
  const drafted = useMemo(() => draftedUnitIds(draftRows), [draftRows])
  const shown = units.filter((u) => !drafted.has(u.id))
  const scroll = useSidewaysScroll(shown.map((u) => u.id).join())

  const colorOf = useMemo(() => makeFactionColorOf(players), [players])
  const heroTokenArtOf = useMemo(() => makeHeroTokenArtOf(players), [players])
  const unitNameMap = useMemo(() => buildUnitNameMap(buildTracks), [buildTracks])

  // ⚠ AFTER every hook above, never before: the two `useMemo`s, `useCombatDrag` and all four
  // store subscriptions must run on every render of this instance regardless of the answer, or a
  // side emptying its panel would change this component's hook count (rules of hooks).
  if (shown.length === 0) return null

  return (
    <div className={`hud-combat-staging hud-combat-staging--${side}`}>
      <span className="hud-combat-staging__caption">
        {side === 'viewer' && viewerBattleSide(combat) !== null ? 'Your units' : 'Their units'}
      </span>
      <div
        ref={scroll.ref}
        className={`hud-combat-staging__tiles${scroll.scrolls ? ' hud-combat-staging__tiles--scrolls' : ''}`}
      >
        {/* Provisionally paired units are still in `state.staging[side]`, but render at their
            front-line row instead, translucent (`CombatUnitSlots.tsx`). */}
        {shown.map((unit) => {
          const color = colorOf(unit.owner, unit.race)
          const label = unitDisplayName(unit.unitDefId, unitNameMap, catalogUnits)
          return (
            <CombatStagingUnitTile
              key={unit.id}
              unit={unit}
              color={color}
              heroTokenArt={unit.hero ? heroTokenArtOf(unit.owner) : undefined}
              label={label}
              startDrag={startDrag}
              dragged={unit.id === draggedUnitId}
              rowScrolls={scroll.scrolls}
            />
          )
        })}
      </div>
      <ScrollIndicator row={scroll.row} />
    </div>
  )
}
