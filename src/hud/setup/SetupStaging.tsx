/** SetupStaging — the Setup-phase staging area. */
import { useCallback, useEffect } from 'react'
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import { Modal } from '../common/Modal'
import { STAGING_PANEL_PLACEMENT } from '../common/staging/stagingPlacement'
import { StagingTile } from '../common/staging/StagingTile'
import { useGameStore } from '../../state/gameStore'
import {
  useHasLegalZAxisRoute,
  useSetupAwaitingOtherPlayer,
  useSetupConsoleOnlyNotice,
  useSetupFrame,
  useInstallationPlacement,
} from '../../live/liveReact'
import { WAITING_FOR_OTHER_PLAYER } from '../../live/setupTurn'
import {
  beginSetupBaseDrag,
  beginSetupPlanetDrag,
  beginSetupZAxisDrag,
  cancelSetupPlacementDrag,
  cancelSetupZAxisChoice,
  cancelSetupZAxisDrag,
  noteSetupStep,
  releaseSetupPlacementDrag,
  releaseSetupZAxisDrag,
  trackSetupPlacementPointer,
  trackSetupZAxisPointer,
} from '../../live/liveGestures'
import { useSetupPlacementStore } from '../../state/setupPlacementStore'
import { PLANET_MANIFEST_BY_ID } from '../../engine/fixtures/planetManifest'
import type { PlanetInHand } from '../../engine/types'
import { setupStagingItems, setupStepHasStagingRow } from './setupStagingModel'
import type { StagingItem } from './setupStagingModel'
import { SetupPieceModel } from './setupStagingModels'
import { setupTileCamera } from './setupTileFraming'
import { useSetupPieceVisuals } from './setupPieceVisuals'
import type { SetupPieceVisuals } from './setupPieceVisuals'
import { useStartingForcesLifecycle, useStartingForcesRoster } from '../../live/liveReact'
import { useStartingForcesStore } from '../../state/startingForcesStore'
import { useSetupForcesDragStore } from '../../live/setupForcesDragStore'
import { resolveSceneDropTarget } from '../../live/sceneDrop'
import {
  clearSetupForcesPointer,
  liveModeActive,
  trackSetupForcesPointer,
  unassignSetupTransport,
  unassignSetupUnit,
} from '../../live/liveGestures'
// ── [ — pointer sessions] ──
import { beginPointerSession } from '../common/dnd/pointerSession'
import './SetupStaging.css'

/**
 * Mirrors `scene/sceneConstants.ts`'s `CLICK_TRAVEL_THRESHOLD_PX` — kept as a second manual copy
 * (the same "keep in sync by hand" convention `state/uiStore.ts`'s `DragKind` mirror documents)
 * since `hud/**` has no existing import edge to `scene/**` worth opening for one constant. Used
 * ONLY to tell a z-axis "click to cancel" from a genuine drag.
 */
const CLICK_TRAVEL_THRESHOLD_PX = 5

/**
 * The `planetsInHand` fallback, hoisted to module scope ON PURPOSE.
 * `LocalPlayerState.planetsInHand` is OPTIONAL (Stream 0 added it live-side only; the mock
 * `gameStore` has no such field), and this component is mounted UNCONDITIONALLY by `HudOverlay`
 * — so its selector runs on every render in mock mode too.
 */
const NO_PLANETS_IN_HAND: readonly PlanetInHand[] = []

/**
 * The drag's payload. `rosterIndex` is set only for `'setupUnit'` (carried as the payload's
 * plain string `id` too — `liveGestures.ts`'s starting-forces section recovers it via
 * `Number(p.id)` — kept here as well, typed, so THIS file's own release handler never has to
 * re-parse its own chip's id back into a number).
 */
interface SetupDragChip {
  kind: 'setupPlanet' | 'setupBase' | 'setupUnit' | 'setupTransport' | 'setupZAxis'
  id: string
  label: string
  rosterIndex?: number
}

function itemKey(item: StagingItem): string {
  switch (item.kind) {
    case 'planet':
      return `planet-${item.uiId}`
    case 'base':
      return 'base'
    case 'zaxis':
      return 'zaxis'
    case 'unit':
      return `unit-${item.rosterIndex}`
    case 'transport':
      return 'transport'
  }
}

/**
 * One staged tile, for every kind: the REAL asset in its own mini `<Canvas>` (the shared
 * `hud/common/staging/StagingTile.tsx`, which the build Inventory's own tiles render through
 * too), its label, and the whole tile as the drag source.
 */
function SetupPieceTile({
  item,
  chip,
  modifier,
  label,
  visuals,
  onPointerDown,
  children,
}: {
  item: StagingItem
  chip: SetupDragChip
  /** The `setup-staging__tile--<modifier>` class this tile carries (pinned by
   *  `SetupStaging.test.tsx`'s per-kind selectors — never derived from anything else). */
  modifier: string
  label: string
  visuals: SetupPieceVisuals
  onPointerDown: (chip: SetupDragChip, e: ReactPointerEvent<HTMLDivElement>) => void
  children?: ReactNode
}) {
  return (
    <StagingTile
      className={`setup-staging__tile setup-staging__tile--${modifier}`}
      canvasClassName="setup-staging__tile-canvas"
      labelClassName="setup-staging__tile-label"
      label={label}
      ariaLabel={`Drag ${label} onto the board`}
      camera={setupTileCamera(item.kind)}
      payload={chip}
      onPress={onPointerDown}
      model={<SetupPieceModel item={item} visuals={visuals} />}
    >
      {children}
    </StagingTile>
  )
}

/**
 * A planet whose art (or whose printed connectors) can't be resolved — name + area count +
 * connector directions instead of a broken/guessed asset. The one tile with no canvas at all:
 * there is nothing real to render, and a `World*.obj` guessed from an empty direction set would
 * name a file that does not exist.
 */
function PlanetPlaceholderTile({
  item,
  chip,
  onPointerDown,
}: {
  item: Extract<StagingItem, { kind: 'planet' }>
  chip: SetupDragChip
  onPointerDown: (chip: SetupDragChip, e: ReactPointerEvent<HTMLDivElement>) => void
}) {
  const manifest = PLANET_MANIFEST_BY_ID.get(item.uiId)
  return (
    <div
      className="setup-staging__tile setup-staging__tile--planet setup-staging__tile--placeholder"
      onPointerDown={(e) => onPointerDown(chip, e)}
    >
      <span className="setup-staging__tile-placeholder-mark">[PLACEHOLDER]</span>
      <span className="setup-staging__tile-label">{item.label}</span>
      {manifest && (
        <span className="setup-staging__tile-meta">
          {manifest.areaCount} areas · {manifest.directions.join(', ')}
        </span>
      )}
    </div>
  )
}

/**
 * `placed` (whether this roster index already has an in-progress board assignment, or — for the
 * transport — whether a route is already chosen) only dims the tile; it stays fully draggable.
 */
function RosterOrTransportTile({
  item,
  placed,
  visuals,
  onPointerDown,
}: {
  item: Extract<StagingItem, { kind: 'unit' | 'transport' }>
  placed: boolean
  visuals: SetupPieceVisuals
  onPointerDown: (chip: SetupDragChip, e: ReactPointerEvent<HTMLDivElement>) => void
}) {
  const chip: SetupDragChip =
    item.kind === 'transport'
      ? { kind: 'setupTransport', id: 'transport', label: 'Transport' }
      : {
          kind: 'setupUnit',
          id: String(item.rosterIndex),
          label: item.label,
          rosterIndex: item.rosterIndex,
        }
  return (
    <SetupPieceTile
      item={item}
      chip={chip}
      modifier={`${item.kind}${placed ? ' setup-staging__tile--placed' : ''}`}
      label={item.kind === 'transport' ? 'Transport' : item.label}
      visuals={visuals}
      onPointerDown={onPointerDown}
    >
      {placed && <span className="setup-staging__tile-badge">Placed</span>}
    </SetupPieceTile>
  )
}

/**
 * The z-axis route's staging tile — one item, both ends. Status text reflects the half-placed
 * state (`setupPlacementStore.zAxisMajorEnd`) so "drag the 1st end" vs. "drag the 2nd end (click
 * to cancel)" reads off the SAME store the map's half-placed marker reads
 * (`scene/map/SetupPlacementLayer.tsx`) — one source of truth, two renderings.
 */
function SetupZAxisTile({
  item,
  visuals,
  onPointerDown,
}: {
  item: Extract<StagingItem, { kind: 'zaxis' }>
  visuals: SetupPieceVisuals
  onPointerDown: (chip: SetupDragChip, e: ReactPointerEvent<HTMLDivElement>) => void
}) {
  const majorEnd = useSetupPlacementStore((s) => s.zAxisMajorEnd)
  return (
    <SetupPieceTile
      item={item}
      chip={{ kind: 'setupZAxis', id: 'zaxis', label: 'Z-Axis Route' }}
      modifier="zaxis"
      label="Z-axis route"
      visuals={visuals}
      onPointerDown={onPointerDown}
    >
      <span className="setup-staging__tile-status">
        {majorEnd ? 'Drag the second end, or tap to cancel' : 'Drag the first end'}
      </span>
    </SetupPieceTile>
  )
}

function stagingTitle(items: readonly StagingItem[]): string {
  const kinds = new Set(items.map((i) => i.kind))
  if (kinds.has('unit') || kinds.has('transport')) return 'Drag your starting forces onto the map'
  if (kinds.has('planet'))
    return kinds.has('base') ? 'Drag your base onto the map' : 'Drag a planet onto the map'
  if (kinds.has('base')) return 'Drag your base onto the map'
  if (kinds.has('zaxis')) return 'Drag the Z-axis route onto the map'
  return 'Setup'
}

export function SetupStaging() {
  const frame = useSetupFrame()
  // Selects the RAW (possibly `undefined`) field; the fallback is applied outside the selector —
  // see `NO_PLANETS_IN_HAND` for why that distinction is load-bearing rather than stylistic.
  const planetsInHand = useGameStore((s) => s.localPlayer.planetsInHand) ?? NO_PLANETS_IN_HAND
  const catalog = useGameStore((s) => s.catalog)
  const hasLegalZAxisRoute = useHasLegalZAxisRoute()
  // [Waiting veil] Whether this seat can act in the current Setup step at all — a `legal` presence
  // check, never a turn-cursor read (the wire `SetupFrame` has no such field). See
  // `live/setupTurn.ts`'s header for the whole argument, including why an empty legal set on your
  // OWN turn (a GAL-BG-120 bounce) is deliberately not told apart from "not your turn".
  const awaitingOtherPlayer = useSetupAwaitingOtherPlayer()
  // The veil is up either way; this only decides what it SAYS. `null` — every base-game state and
  // every ordinary Brood War one — keeps the pre-existing message verbatim. See `setupTurn.ts`'s
  // `SETUP_CONSOLE_ONLY_COMMANDS` for the one case where "waiting for other player" is a lie.
  const consoleOnlyNotice = useSetupConsoleOnlyNotice()
  // [sc-boardgame/ui-browser#100] The Overmind / Warp Gate installation token this seat owes
  // after its starting units land.
  const installationOwed = useInstallationPlacement() !== null

  const roster = useStartingForcesRoster()
  const placedRosterIndexes = useStartingForcesStore((s) => s.placed)
  const transportUiRoute = useStartingForcesStore((s) => s.transportUiRoute)
  // Always mounted (this component is unconditional), so the seed/clear lifecycle is always
  // observing every step transition — see the hook's own doc comment (`live/liveReact.ts`).
  useStartingForcesLifecycle()

  const visuals = useSetupPieceVisuals()

  // The drag's lifecycle. The live layer is told the drag started (so it can compute every legal
  // destination ONCE and light the board up), fed every pointer position (so the highlight
  // tracks the same nearest-target search the drop will use), and handed the release position
  // (so it can submit/record verbatim, or report an honest miss).
  const startDrag = useCallback(
    (
      next: SetupDragChip,
      clientX: number,
      clientY: number,
      downX: number,
      downY: number,
      pointerId: number,
      target: Element,
    ) => {
      if (next.kind === 'setupUnit') {
        useSetupForcesDragStore
          .getState()
          .setActive({ kind: 'unit', rosterIndex: next.rosterIndex! })
      } else if (next.kind === 'setupTransport') {
        useSetupForcesDragStore.getState().setActive({ kind: 'transport' })
      }

      if (next.kind === 'setupZAxis') {
        beginSetupZAxisDrag()
        trackSetupZAxisPointer(clientX, clientY)
      } else if (next.kind === 'setupUnit' || next.kind === 'setupTransport') {
        // No `setupPlacementStore` drag exists for these two — so they feed the carried model's
        // ground position through their own entry point. `trackSetupPlacementPointer` returned
        // early for them by construction; this replaces a call that was a guaranteed no-op, and
        // adds nothing to the drop path.
        clearSetupForcesPointer()
        trackSetupForcesPointer(clientX, clientY)
      } else {
        if (next.kind === 'setupBase') beginSetupBaseDrag()
        else if (next.kind === 'setupPlanet') beginSetupPlanetDrag(next.id)
        trackSetupPlacementPointer(clientX, clientY)
      }

      const onMove = (ev: PointerEvent) => {
        if (next.kind === 'setupZAxis') trackSetupZAxisPointer(ev.clientX, ev.clientY)
        else if (next.kind === 'setupUnit' || next.kind === 'setupTransport') {
          trackSetupForcesPointer(ev.clientX, ev.clientY)
        } else trackSetupPlacementPointer(ev.clientX, ev.clientY)
      }
      const onUp = (ev: PointerEvent) => {
        useSetupForcesDragStore.getState().setActive(null)

        if (next.kind === 'setupUnit' || next.kind === 'setupTransport') {
          clearSetupForcesPointer()
          if (!liveModeActive()) return
          const resolution = resolveSceneDropTarget(
            { kind: next.kind, id: next.id },
            ev.clientX,
            ev.clientY,
          )
          if (resolution) {
            resolution.target.onDrop({ kind: next.kind, id: next.id })
          } else if (next.kind === 'setupUnit') {
            unassignSetupUnit(next.rosterIndex!)
          } else {
            unassignSetupTransport()
          }
          return
        }

        if (next.kind === 'setupZAxis') {
          const travel = Math.hypot(ev.clientX - downX, ev.clientY - downY)
          if (
            travel <= CLICK_TRAVEL_THRESHOLD_PX &&
            useSetupPlacementStore.getState().zAxisMajorEnd
          ) {
            // A CLICK (not a drag) while a major end is already chosen: cancel the choice rather
            // than resolve a drop. `beginSetupZAxisDrag` already started a drag above (every
            // pointerdown does, regardless of whether it turns out to be a click) — abandon THAT
            // cleanly first, so nothing is left half-registered.
            cancelSetupZAxisDrag()
            cancelSetupZAxisChoice()
            return
          }
          // Resolves the release against the registered scene drop targets and either records the
          // major end / submits the minor end, or reports a miss — NEVER a silent snap-back.
          releaseSetupZAxisDrag(ev.clientX, ev.clientY)
          return
        }

        // Only 'setupPlanet'/'setupBase' remain here. Resolves the release against the
        // registered scene drop targets and either submits or reports a miss — NEVER a silent
        // snap-back.
        releaseSetupPlacementDrag(ev.clientX, ev.clientY)
      }

      // The abort path: clear the local drag, submit nothing.
      const onCancel = () => {
        useSetupForcesDragStore.getState().setActive(null)
        if (next.kind === 'setupUnit' || next.kind === 'setupTransport') {
          clearSetupForcesPointer()
          return
        }
        if (next.kind === 'setupZAxis') {
          cancelSetupZAxisDrag()
          return
        }
        cancelSetupPlacementDrag()
      }

      beginPointerSession(target, pointerId, { onMove, onUp, onCancel })
    },
    [],
  )

  // Safety net: a staging area that unmounts mid-drag (the step advanced under the player's
  // hand) must not leave the store believing a drag is still running — the ghosts/endpoints
  // would stay registered with no chip to release them. Sends nothing; a cancel is not a miss.
  useEffect(
    () => () => {
      cancelSetupPlacementDrag()
      cancelSetupZAxisDrag()
      cancelSetupZAxisChoice()
    },
    [],
  )

  // [Doc 04 §2] "Cleared on any re-seed that changes the setup step" — `noteSetupStep` is a no-op
  // unless the step it observes differs from the one last observed AND a major end is chosen, so
  // this can run on every render where the step is known without needing to track "previous step"
  // here too.
  useEffect(() => {
    if (frame) noteSetupStep(frame.step)
    // `noteSetupStep` is itself a no-op unless the step actually differs from the one last
    // observed, so depending on the whole (per-render-fresh) `frame` object — rather than
    // memoizing just `frame.step` — costs nothing extra and keeps the dependency list honest.
  }, [frame])

  // Escape cancels a chosen (but not yet submitted) z-axis major end, independent of the Modal's
  // own `dismissOnEscape={false}` (which governs the STAGING AREA's dismissal, not this gesture).
  // A no-op when nothing is chosen (`cancelSetupZAxisChoice`'s own contract).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancelSetupZAxisChoice()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const onTilePointerDown = useCallback(
    (next: SetupDragChip, e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return
      e.stopPropagation()
      startDrag(next, e.clientX, e.clientY, e.clientX, e.clientY, e.pointerId, e.currentTarget)
    },
    [startDrag],
  )

  if (!frame || !setupStepHasStagingRow(frame.step)) return null
  if (installationOwed) return null

  const items = setupStagingItems(
    {
      step: frame.step,
      pendingBaseDecisionForMe: frame.pendingBaseDecisionForMe,
      hasLegalZAxisRoute,
    },
    planetsInHand,
    catalog,
    roster,
  )

  return (
    <Modal
      open
      onClose={() => {}}
      ariaLabel="Setup — staging"
      placement={STAGING_PANEL_PLACEMENT}
      dismissOnClickAway={false}
      dismissOnEscape={false}
      showClose={false}
    >
      <div className={`setup-staging${awaitingOtherPlayer ? ' setup-staging--waiting' : ''}`}>
        <h2 className="setup-staging__title">{stagingTitle(items)}</h2>
        {/*
         * [Waiting veil] A SIBLING of the tile row, not a wrapper around it: the row keeps its
         * own layout (a wrapping flex row whose width the panel is sized to,
         * `STAGING_PANEL_PLACEMENT`'s `fit-content`), and the veil is absolutely positioned
         * over it by `SetupStaging.css`.
         */}
        {awaitingOtherPlayer && (
          <div className="setup-staging__waiting" role="status" aria-live="polite">
            <span className="setup-staging__waiting-text">
              {consoleOnlyNotice ?? WAITING_FOR_OTHER_PLAYER}
            </span>
          </div>
        )}
        <div className="setup-staging__tiles" aria-hidden={awaitingOtherPlayer || undefined}>
          {items.length === 0 && <p className="setup-staging__hint">Nothing to place yet.</p>}
          {items.map((item) => {
            if (item.kind === 'planet') {
              const chip: SetupDragChip = { kind: 'setupPlanet', id: item.uiId, label: item.label }
              // No reachable art, or a ui id with no printed connectors to pick a `World*.obj`
              // variant with ⇒ the `[PLACEHOLDER]` tile. Never a broken/guessed asset, and never
              // a silent blank.
              return item.art && PLANET_MANIFEST_BY_ID.has(item.uiId) ? (
                <SetupPieceTile
                  key={itemKey(item)}
                  item={item}
                  chip={chip}
                  modifier="planet"
                  label={item.label}
                  visuals={visuals}
                  onPointerDown={onTilePointerDown}
                />
              ) : (
                <PlanetPlaceholderTile
                  key={itemKey(item)}
                  item={item}
                  chip={chip}
                  onPointerDown={onTilePointerDown}
                />
              )
            }
            if (item.kind === 'base') {
              return (
                <SetupPieceTile
                  key={itemKey(item)}
                  item={item}
                  chip={{ kind: 'setupBase', id: 'base', label: 'Base' }}
                  modifier="base"
                  label="Base"
                  visuals={visuals}
                  onPointerDown={onTilePointerDown}
                />
              )
            }
            if (item.kind === 'unit' || item.kind === 'transport') {
              const placed =
                item.kind === 'unit'
                  ? placedRosterIndexes.has(item.rosterIndex)
                  : transportUiRoute !== null
              return (
                <RosterOrTransportTile
                  key={itemKey(item)}
                  item={item}
                  placed={placed}
                  visuals={visuals}
                  onPointerDown={onTilePointerDown}
                />
              )
            }
            if (item.kind === 'zaxis') {
              return (
                <SetupZAxisTile
                  key={itemKey(item)}
                  item={item}
                  visuals={visuals}
                  onPointerDown={onTilePointerDown}
                />
              )
            }
            return null
          })}
        </div>
      </div>
    </Modal>
  )
}
