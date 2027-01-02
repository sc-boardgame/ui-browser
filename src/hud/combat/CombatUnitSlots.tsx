/**
 * CombatUnitSlots — front-line and support unit models at their slot positions.
 *
 * One of the three children `<CombatSkirmishRows>` composes — never mounted or positioned by
 * anything else.
 */
import { useMemo } from 'react'
import type { ReactNode } from 'react'
import type { ThreeEvent } from '@react-three/fiber'
import { UnitModel } from '../../scene/map/tokens/UnitModel'
import { unitModelFor } from '../../scene/map/tokens/unitModelFor'
import { buildUnitNameMap, unitDisplayName } from '../../scene/map/tokens/unitDisplayName'
// FACTION colour, not seat colour — see `makeFactionColorOf`'s own note for why
// `ownerColor`/`colorIndex` was always red-and-blue in a two-player game.
import { makeFactionColorOf, makeHeroTokenArtOf } from '../../state/factions'
import { useCombatStore } from '../../state/combatStore'
import { sideOfUnit, supportersBySide } from '../../state/combatModel'
import { useGameStore } from '../../state/gameStore'
import { useCombatDrag } from './combatDragApi'
import { useCombatDragStore } from './combatDragStore'
import { useCombatUnitDraggable } from '../../live/liveReact'
import { useCombatPairDraftStore } from './combatPairDraftStore'
import type { CombatPairDraftRow } from './combatPairDraftStore'
import { COMBAT_UNIT_SCALE, sideSign } from './combatSceneLayout'
import { CombatUnitMotion } from './CombatMotion'
import type {
  CombatDragPayload,
  CombatSlot,
  CombatSlotKind,
  CombatSlotTable,
  CombatSide,
  CombatState,
  CombatUnit,
  CombatUnitDragPayload,
} from './combatTypes'

export interface CombatUnitSlotsProps {
  table: CombatSlotTable
}

/**
 * The units' shared facing offset, combined with `sideSign(side)` at render time as
 * `sideSign(side) * COMBAT_UNIT_FACING` so the two screen sides differ by exactly π. NOT in
 * `combatSceneLayout.ts` — that module is frozen this wave.
 */
export const COMBAT_UNIT_FACING = -Math.PI / 2

/**
 * **A destroyed unit lies on its side** — the maintainer's ask, verbatim: *"When a skirmish is
 * resolved (and a unit should be destroyed), we want to flip the destroyed unit on the side
 * (flip it downwards towards the camera by 90 degrees so it lays on its side)."*
 */
export const COMBAT_UNIT_DESTROYED_TILT = Math.PI / 2

/** One resolved (unit, geometric-slot-address) pairing. */
interface PlacedUnit {
  unit: CombatUnit
  row: number
  side: CombatSide
  kind: Extract<CombatSlotKind, 'frontline' | 'support'>
  index: number
}

const SIDES: readonly CombatSide[] = ['viewer', 'opponent']

function slotKey(row: number, side: CombatSide, kind: CombatSlotKind, index: number): string {
  return `${row}|${side}|${kind}|${index}`
}

/**
 * Every front-line and support unit currently on the board, across the RENDERED rows only.
 * Allocates (builds an array and calls the allocating `supportersBySide`); call from a
 * `useMemo`, never a selector.
 *
 * A `null` `attackerUnit`/`defenderUnit` is skipped exactly like a dangling id below: one empty
 * front-line slot never blanks the rest of the row or the board.
 */
function placedUnits(state: CombatState, rowCount: number): PlacedUnit[] {
  const entries: PlacedUnit[] = []
  for (let row = 0; row < rowCount; row++) {
    const skirmish = state.skirmishes[row]
    if (!skirmish) continue
    for (const unitId of [skirmish.attackerUnit, skirmish.defenderUnit]) {
      if (unitId === null) continue // not yet paired on this side — render nothing here
      const unit = state.units[unitId]
      if (!unit) continue // dangling id in store data — skip this one slot, never crash the scene
      try {
        entries.push({ unit, row, side: sideOfUnit(state, unitId), kind: 'frontline', index: 0 })
      } catch {
        // owner is neither attacker nor defender — malformed store data; skip, don't blank the board
      }
    }
    const bySide = supportersBySide(state, row)
    for (const side of SIDES) {
      bySide[side].forEach((unit, index) => {
        entries.push({ unit, row, side, kind: 'support', index })
      })
    }
  }
  return entries
}

/**
 * This repo's established "provisional, not yet real" translucency — same number as
 * `PendingUnitTokens.tsx`'s `PENDING_OPACITY`, `SetupCarriedPiece.tsx`'s
 * `CARRIED_PLANET_OPACITY`, `CombatSlotHighlights.tsx`'s `CANDIDATE_OUTLINE_OPACITY` and
 * `CombatCardSlots.tsx`'s `EMPTY_CARD_OUTLINE_OPACITY` — each file declares its own local
 * constant rather than importing a shared one (the established idiom here), so this one is local
 * too.
 */
const PENDING_OPACITY = 0.55

/**
 * Same shape as `PlacedUnit` (`kind` is always `'frontline'`, `index` always `0`, matching the
 * one geometric slot a front-line half ever occupies), so it renders through the identical path
 * `placedUnits`' entries do.
 */
function provisionalUnits(
  state: CombatState,
  draftRows: CombatPairDraftRow[],
  rowCount: number,
): PlacedUnit[] {
  const entries: PlacedUnit[] = []
  const n = Math.min(draftRows.length, rowCount)
  for (let row = 0; row < n; row++) {
    const draftRow = draftRows[row]!
    const skirmish = state.skirmishes[row]
    const halves: readonly [string | null, 'attackerUnit' | 'defenderUnit'][] = [
      [draftRow.attackerUnit, 'attackerUnit'],
      [draftRow.defenderUnit, 'defenderUnit'],
    ]
    for (const [unitId, field] of halves) {
      if (unitId === null) continue
      if (skirmish && skirmish[field] !== null) continue // already confirmed — see header
      const unit = state.units[unitId]
      if (!unit) continue // dangling id — degrade, never throw
      try {
        entries.push({ unit, row, side: sideOfUnit(state, unitId), kind: 'frontline', index: 0 })
      } catch {
        // owner is neither attacker nor defender — malformed store data; skip, don't blank the board
      }
    }
  }
  return entries
}

/**
 * One placed unit's model + drag-source wrapper — a real CHILD component (keyed on `unit.id`),
 * not an inline closure inside `CombatUnitSlots`'s own `.map` (B.4).
 */
function PlacedUnitGroup({
  unit,
  row,
  kind,
  slot,
  color,
  model,
  rotation,
  startDrag,
}: {
  unit: CombatUnit
  row: number
  kind: Extract<CombatSlotKind, 'frontline' | 'support'>
  slot: CombatSlot
  color: string
  model: ReactNode
  /** `[tiltX, facingY, 0]` — see `COMBAT_UNIT_FACING`/`COMBAT_UNIT_DESTROYED_TILT`. */
  rotation: [number, number, number]
  startDrag: (payload: CombatDragPayload, x: number, y: number) => void
}) {
  // A unit it says no to gets a wrapper with no `onPointerDown` at all, not a disabled one (the
  // "no handler, not a disabled one" contract, preserved).
  const draggable = useCombatUnitDraggable(unit.id) && unit.destroyed !== true
  const moving = (
    <CombatUnitMotion
      unitId={unit.id}
      row={row}
      front={kind === 'frontline'}
      place={slot.position}
      rotation={rotation}
    >
      {model}
    </CombatUnitMotion>
  )
  if (!draggable) {
    return (
      <group position={slot.position} rotation={rotation}>
        {moving}
      </group>
    )
  }

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    const from: CombatUnitDragPayload['from'] =
      kind === 'support' ? { kind: 'support', row } : { kind: 'staging' }
    const payload: CombatDragPayload = {
      kind: 'combatUnit',
      unitId: unit.id,
      from,
      unitDefId: unit.unitDefId,
      color,
    }
    startDrag(payload, e.nativeEvent.clientX, e.nativeEvent.clientY)
  }
  return (
    <group position={slot.position} rotation={rotation} onPointerDown={handlePointerDown}>
      {moving}
    </group>
  )
}

export function CombatUnitSlots({ table }: CombatUnitSlotsProps) {
  // Whole-store subscription, exactly like `CombatViewport.tsx`'s own: this component must react
  // to ANY battle change (a drag reassigning a supporter, a phase confirm) and there is no
  // narrower snapshot to select that wouldn't just be this same allocation one level up.
  const combat = useCombatStore()
  const players = useGameStore((s) => s.players)
  const buildTracks = useGameStore((s) => s.catalog.buildTracks)
  const catalogUnits = useGameStore((s) => s.catalog.units)
  const { startDrag } = useCombatDrag()
  // A primitive read (a string id or null), not an object/array — safe straight off the selector.
  const draggedUnitId = useCombatDragStore((s) =>
    s.dragging && s.payload?.kind === 'combatUnit' ? s.payload.unitId : null,
  )

  const colorOf = useMemo(() => makeFactionColorOf(players), [players])
  const heroTokenArtOf = useMemo(() => makeHeroTokenArtOf(players), [players])
  const unitNameMap = useMemo(() => buildUnitNameMap(buildTracks), [buildTracks])

  const slotsByKey = useMemo(() => {
    const map = new Map<string, CombatSlot>()
    for (const slot of table.slots)
      map.set(slotKey(slot.row, slot.side, slot.kind, slot.index), slot)
    return map
  }, [table])

  const placed = useMemo(() => placedUnits(combat, table.rowCount), [combat, table.rowCount])
  // The pair draft (iteration 8 live-defect pass, this file's header) — a discrete-frequency
  // subscription, same shape `draggedUnitId` above already has: `rows` only changes on `place`/
  // `remove`/`clear`, never per pointermove.
  const draftRows = useCombatPairDraftStore((s) => s.rows)
  const provisional = useMemo(
    () => provisionalUnits(combat, draftRows, table.rowCount),
    [combat, draftRows, table.rowCount],
  )

  // Shared by both `placed` and `provisional` below — the only difference between a confirmed
  // and a provisional render is `opacity`.
  const renderEntry = (
    { unit, row, side, kind, index }: PlacedUnit,
    opacity: number,
    keyPrefix: string,
  ) => {
    // Applies equally to a provisional unit being dragged back out.
    if (unit.id === draggedUnitId) return null

    const slot = slotsByKey.get(slotKey(row, side, kind, index))
    if (!slot) return null // table/store disagreement — never render at a guessed position

    const color = colorOf(unit.owner, unit.race)
    const { url, scale, ring } = unitModelFor(unit.unitDefId, unit.race)
    const name = unitDisplayName(unit.unitDefId, unitNameMap, catalogUnits)
    const rotationY = sideSign(side) * COMBAT_UNIT_FACING
    // A destroyed unit stays at the slot it died in, at full opacity, rendered through the very
    // same `UnitModel`/`unitModelFor`/faction-colour path a live one is. The ONLY difference is
    // this X tilt, and that it is inert.
    const rotation: [number, number, number] = [
      unit.destroyed === true ? COMBAT_UNIT_DESTROYED_TILT : 0,
      rotationY,
      0,
    ]

    // The wrapper carries position AND rotation; `UnitModel` receives neither, or the rotation
    // would orbit the unit around the world origin instead of spinning it in place.
    const model = (
      <UnitModel
        modelUrl={url}
        ring={ring}
        color={color}
        scale={scale * COMBAT_UNIT_SCALE}
        name={name}
        opacity={opacity}
        heroTokenArt={unit.hero ? heroTokenArtOf(unit.owner) : undefined}
      />
    )

    return (
      <PlacedUnitGroup
        key={`${keyPrefix}${unit.id}`}
        unit={unit}
        row={row}
        kind={kind}
        slot={slot}
        color={color}
        model={model}
        rotation={rotation}
        startDrag={startDrag}
      />
    )
  }

  return (
    <>
      {placed.map((entry) => renderEntry(entry, 1, ''))}
      {provisional.map((entry) => renderEntry(entry, PENDING_OPACITY, 'draft-'))}
    </>
  )
}
