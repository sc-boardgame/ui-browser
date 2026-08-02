/**
 * CombatStagingArea — band 2, rendered TWICE: `side="opponent"` left, `side="viewer"` right
 * (doc 02 §2.2).
 *
 * The ask: *"Above the skirmishes, we have staging areas for both players on both sides. When
 * combat is started, these contain the units that are currently in the area. Only the right staging
 * area is actually controllable, the other just updates accordingly to how the other player places
 * units."*
 *
 * ## The tiles are REAL 3D assets — reused, not reimplemented (H4)
 *
 * Each unit renders through `hud/common/staging/StagingTile.tsx` (the shared per-tile idiom already
 * used by `hud/build/ModelTile.tsx` and `hud/setup/SetupStaging.tsx`), which frames its `model` in
 * its own mini `<Canvas>` alongside `PieceLights` — StagingTile owns the canvas/camera/light rig, we
 * only ever hand it a `model`. The model itself is `scene/map/tokens/UnitModel.tsx`, the SAME
 * component the map paints its own unit tokens with, wrapped in `<Suspense fallback={null}>` exactly
 * as `hud/build/buildModels.tsx`'s `ModelView` and `hud/setup/setupStagingModels.tsx`'s
 * `SetupPieceModel` both do for a suspending `.obj` load (`useUnitModel` calls R3F's `useLoader`,
 * which suspends). Iteration 7's live report was *"it looks like the agents completely recreated a
 * staging area instead of reusing it"* — this file is the fix that produced, and now reuses,
 * `StagingTile`.
 *
 * `unitModelFor(unit.unitDefId, unit.race)` resolves the model url/scale — the documented helper for
 * a WIRE-shaped unit id (`scene/map/tokens/unitModelFor.ts`'s own header names this exact case).
 * `unitDisplayName` (`scene/map/tokens/unitDisplayName.ts`, the same lookup the map's own hover
 * tooltip uses — never a raw id, never a race-generic fallback) supplies the tile's printed label.
 *
 * ## Colour — `playerColor()`, with an honest degrade
 *
 * `CombatUnit` carries `owner` (a bare `PlayerId`), not a `colorIndex` — `state/gameStore.ts`'s
 * `players: PlayerSummary[]` is where that lives (the same bridge `CombatHands.tsx`'s
 * `opponentPlayerId`/`gameStore.players.find` already crosses). When the owner resolves,
 * `playerColor(colorIndex)` is exactly the doc's own words. `EXAMPLE_BATTLE`'s opponent
 * ('tassadar') is deliberately NOT in the mock `players` fixture (doc 06 §3.1 only ever seeds the
 * local player), so a real prototype run must degrade rather than blow up: an unresolvable owner
 * falls back to `raceColor(unit.race)` — still `state/palette.ts`, still a real per-race
 * `playerColor()` index, never a hard-coded/guessed hex (the same two-step "resolve, then degrade,
 * never throw" shape `CombatHands.tsx`'s `cardBackArtFromHeroArt` fallback and
 * `unitDisplayName`'s own chain both already use).
 *
 * ## Left vs. right (README D3, doc 02 §2.2's table)
 *
 * | | `side="opponent"` (left) | `side="viewer"` (right) |
 * |---|---|---|
 * | Contents | `selectStaging(state, 'opponent')` | `selectStaging(state, 'viewer')` |
 * | Drag source | **no** — no `onPress` is even passed to `StagingTile`, so it attaches NO pointer handler at all (`StagingTile`'s own contract: "Omit ... for a tile that is not a drag source; no handler is attached at all in that case, rather than a disabled one") | **yes** — `onPress` calls `useCombatDrag().startDrag(payload, e.clientX, e.clientY)` |
 * | Visual | full opacity, no `--disabled`/dimmed modifier class — real information, not a greyed-out affordance (contrast `StagingCanvas`'s `INERT_OPACITY`, a different statement: "you may drag this but it is currently illegal") | full opacity |
 * | Empty state | the caption alone; the panel keeps its height (fixed by `CombatViewport.css`'s `--combat-staging-h` on the containing band; this file adds no height of its own) | same |
 *
 * `selectStaging(s, side)` — never `s.staging[side].map(...)` inline — per `combatStore.ts`'s H3
 * contract: it is memoized on the id array's own identity, so two calls against an unchanged store
 * return the exact same `CombatUnit[]` reference (doc 08 §5.1's blank-page defect is exactly what a
 * fresh-array-per-call selector produces).
 *
 * ## The drag — D.1's controller, not a new one
 *
 * `useCombatDrag()` returns a no-op-safe API until D.1 lands its provider (its own header: "a
 * `useCombatDrag` that threw would break `<CombatStagingArea>` at RENDER time, four waves before D.1
 * exists"). This file only ever calls `startDrag`; it builds no drag store, no pointer listeners, no
 * ghost. Both are correct now: the viewer tiles are real drag sources that are inert until D.1 wires
 * a live provider underneath them.
 *
 * Both panels' internal overflow is horizontal-scroll (`overflow-x: auto`, `CombatStagingArea.css`)
 * — a side holding many leftover units never grows band 2 (doc 02 §2.2's "nothing in band 2 may
 * change [the band heights]").
 */
import { Suspense, useMemo } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { StagingTile } from '../common/staging/StagingTile'
import { UnitModel } from '../../scene/map/tokens/UnitModel'
import { unitModelFor } from '../../scene/map/tokens/unitModelFor'
import { buildUnitNameMap, unitDisplayName } from '../../scene/map/tokens/unitDisplayName'
import { playerColor, raceColor } from '../../state/palette'
import { selectStaging, useCombatStore } from '../../state/combatStore'
import { useGameStore } from '../../state/gameStore'
import { useCombatDrag } from './combatDragApi'
import type { CombatDragPayload, CombatSide, CombatUnit } from './combatTypes'
import './CombatStagingArea.css'

export interface CombatStagingAreaProps {
  /** Which panel this is. `'viewer'` is the only controllable one (README D3, the ask). */
  side: CombatSide
}

/** `owner` (PlayerId) -> `playerColor(colorIndex)`, degrading to `raceColor(unit.race)` when the
 *  owner has no entry in `gameStore.players` — see this file's header for why that degrade is
 *  reachable even in the shipped fixture, not just a defensive branch nothing exercises. */
function unitColor(colorIndexById: Map<string, number>, unit: CombatUnit): string {
  const colorIndex = colorIndexById.get(unit.owner)
  return colorIndex !== undefined ? playerColor(colorIndex) : raceColor(unit.race)
}

/** The real 3D content for one staged unit — `unitModelFor` resolves the model exactly as the map
 *  does, wrapped in `<Suspense>` because `useUnitModel` suspends on the `.obj` load (matches
 *  `ModelView`'s and `SetupPieceModel`'s own per-branch `<Suspense fallback={null}>`). */
function CombatStagingUnitModel({ unit, color }: { unit: CombatUnit; color: string }) {
  const { url, scale } = unitModelFor(unit.unitDefId, unit.race)
  return (
    <Suspense fallback={null}>
      <UnitModel modelUrl={url} color={color} scale={scale} />
    </Suspense>
  )
}

export function CombatStagingArea({ side }: CombatStagingAreaProps) {
  const units = useCombatStore((s) => selectStaging(s, side))
  const players = useGameStore((s) => s.players)
  const buildTracks = useGameStore((s) => s.catalog.buildTracks)
  const catalogUnits = useGameStore((s) => s.catalog.units)
  const { startDrag } = useCombatDrag()

  const colorIndexById = useMemo(
    () => new Map(players.map((p) => [p.id as string, p.colorIndex])),
    [players],
  )
  const unitNameMap = useMemo(() => buildUnitNameMap(buildTracks), [buildTracks])

  // Only the viewer panel is a drag source (README D3, the ask). The opponent panel gets no
  // `onPress` at all — `StagingTile`'s own contract attaches NO pointer handler in that case, which
  // is what makes it genuinely inert rather than merely "disabled" (see this file's header table).
  const draggable = side === 'viewer'
  const onPress = draggable
    ? (payload: CombatDragPayload, e: ReactPointerEvent<HTMLDivElement>) => {
        e.preventDefault()
        startDrag(payload, e.clientX, e.clientY)
      }
    : undefined

  return (
    <div className={`hud-combat-staging hud-combat-staging--${side}`}>
      <span className="hud-combat-staging__caption">Staging Area</span>
      <div className="hud-combat-staging__tiles">
        {units.map((unit) => {
          const color = unitColor(colorIndexById, unit)
          const label = unitDisplayName(unit.unitDefId, unitNameMap, catalogUnits)
          const payload: CombatDragPayload = {
            kind: 'combatUnit',
            unitId: unit.id,
            from: { kind: 'staging' },
            unitDefId: unit.unitDefId,
            color,
          }
          return (
            <StagingTile
              key={unit.id}
              className="hud-combat-staging__tile"
              canvasClassName="hud-combat-staging__tile-canvas"
              labelClassName="hud-combat-staging__tile-label"
              label={label}
              ariaLabel={draggable ? `Drag ${label} into a skirmish` : label}
              payload={payload}
              onPress={onPress}
              model={<CombatStagingUnitModel unit={unit} color={color} />}
            />
          )
        })}
      </div>
    </div>
  )
}
