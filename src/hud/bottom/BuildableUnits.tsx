/**
 * ~3x4 grid of buildable-unit tiles (docs .../05-component-specs.md §2.2). Mock mode stays exactly
 * as before — display-only, no drag source (the strongest regression requirement for this phase).
 *
 * Live mode (hookup Phase 3, M4, doc 03 §3.5 / doc 04 §4.4) adds the ONE DOM->scene drop this
 * phase builds: a tile whose unit type has at least one legal `BuildUnit` right now
 * (`useBuildableNow` — presence-check only, no client-side rulebook) becomes draggable; dropping
 * it on a planet area routes through `live/buildDrop.ts`'s release hit-test, which resolves to the
 * SAME `AreaMarkers`-registered drop target a scene-native unit drag would (extended for the
 * `'buildUnit'` payload kind — see AreaMarkers.tsx), landing in the console's confirm/payment flow
 * (`openConfirmFor`, via `submitBuildDrop`) — never an optimistic mutation.
 *
 * Drag mechanics deliberately do NOT reuse `hud/common/dnd/useDomDrag` even though the task calls
 * for "the existing DOM DnD": that hook's hit-test is built around `SnapRegistry` (DOM
 * `getBoundingClientRect`-based screen targets, e.g. the ResourceModal's worker drop), which is
 * the wrong space for a release that must hit-test the 3D scene's ground plane + world-anchored
 * drop targets. What IS reused is the hook's SPIRIT — a floating chip whose position is written
 * imperatively to a ref (never per-move React state) and exactly one discrete state value
 * (`dragging`) — reimplemented minimally here against `live/buildDrop.ts`'s world-space hit-test
 * instead of a `SnapRegistry`. This is the only DOM->scene drop this phase adds; a shared
 * abstraction over both spaces was judged not worth building for one call site.
 *
 * ## [Iteration 13, M2] Pointer sessions — `beginPointerSession`
 *
 * The paragraph above still holds for the HIT TEST (this file keeps its own world-space release,
 * not `useDomDrag`'s `SnapRegistry` one), but the *listener bookkeeping* is now genuinely shared:
 * both hooks route through `hud/common/dnd/pointerSession.ts` (doc
 * `.../iteration13/02-platform-foundations.md` §4), which adds `pointercancel` +
 * `lostpointercapture` and filters every event by the dragging pointer's own `pointerId`. Only the
 * bookkeeping changed — `handleBuildUnitDrop` and its arguments are untouched.
 *
 * **A cancel un-lifts the tile and submits nothing** (doc 02 §4.3, hazard H3): `dragging` goes
 * false and `buildDragStore.setActive(null)` drops the `AreaMarkers` ring-highlight, but
 * `handleBuildUnitDrop` — the call that reaches the console's confirm/payment flow — is not made.
 * A cancelled gesture is the browser taking the pointer away, not a drop on the board.
 */
import { useCallback, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { useGameStore } from '../../state/gameStore'
import { factionColorFromHeroArt } from '../../state/factions'
import { useIsLiveMode, useBuildableNow } from '../../live/liveReact'
import { useBuildDragStore } from '../../live/buildDragStore'
import { handleBuildUnitDrop } from '../../live/buildDrop'
import { useUiScale } from '../../state/uiScale'
import { useBuildStore } from '../build/buildStore'
// [Iteration 13, M2] The shared pointer-session helper — see this file's header.
import { beginPointerSession } from '../common/dnd/pointerSession'
import { BuildOverlay } from '../build/BuildOverlay'
// [live device defect follow-up, item 3] Pure column-count geometry — see that file's header.
import { buildableColumns } from './buildableUnitsLayout'
import './BuildableUnits.css'

function moveFloatTo(el: HTMLDivElement | null, clientX: number, clientY: number): void {
  if (!el) return
  el.style.transform = `translate(${clientX}px, ${clientY}px) translate(-50%, -50%)`
}

/** One tile's drag lifecycle: pointerdown starts it (live + draggable only), window listeners
 *  track the pointer imperatively, pointerup resolves the scene drop via `buildDrop.ts`. */
function useUnitBuildDrag(unitDefId: string, draggable: boolean) {
  const floatRef = useRef<HTMLDivElement | null>(null)
  const [dragging, setDragging] = useState(false)

  const startDrag = useCallback(
    (e: ReactPointerEvent) => {
      if (!draggable) return
      e.preventDefault()
      setDragging(true)
      useBuildDragStore.getState().setActive(unitDefId)
      moveFloatTo(floatRef.current, e.clientX, e.clientY)

      const onMove = (ev: PointerEvent) => moveFloatTo(floatRef.current, ev.clientX, ev.clientY)
      const onUp = (ev: PointerEvent) => {
        setDragging(false)
        useBuildDragStore.getState().setActive(null)
        handleBuildUnitDrop(unitDefId, ev.clientX, ev.clientY)
      }
      // [Iteration 13, M2 — doc 02 §4.3, hazard H3] The abort path: the same teardown as `onUp`,
      // minus the one line that commits. No `handleBuildUnitDrop`.
      const onCancel = () => {
        setDragging(false)
        useBuildDragStore.getState().setActive(null)
      }
      beginPointerSession(e.currentTarget, e.pointerId, { onMove, onUp, onCancel })
    },
    [draggable, unitDefId],
  )

  return { floatRef, dragging, startDrag }
}

function BuildableTile({ unitDefId, name, color }: { unitDefId: string; name: string; color: string }) {
  const live = useIsLiveMode()
  const buildableNow = useBuildableNow(unitDefId)
  const draggable = live && buildableNow
  const { floatRef, dragging, startDrag } = useUnitBuildDrag(unitDefId, draggable)

  return (
    <div
      className={`hud-buildable-units__tile${draggable ? ' hud-buildable-units__tile--draggable' : ''}${live && !buildableNow ? ' hud-buildable-units__tile--inert' : ''}`}
      title={name}
      onPointerDown={draggable ? startDrag : undefined}
    >
      <span className="hud-buildable-units__swatch" style={{ background: color }} aria-hidden="true" />
      <span className="hud-buildable-units__label">{name}</span>
      {dragging && (
        <div ref={floatRef} className="hud-buildable-units__floating" aria-hidden="true">
          <span className="hud-buildable-units__swatch" style={{ background: color }} />
        </div>
      )}
    </div>
  )
}

export function BuildableUnits() {
  const buildableUnits = useGameStore((s) => s.localPlayer.buildableUnits)
  const unitsCatalog = useGameStore((s) => s.catalog.units)
  const players = useGameStore((s) => s.players)
  const localPlayerId = useGameStore((s) => s.localPlayerId)
  const local = players.find((p) => p.id === localPlayerId)
  const color = factionColorFromHeroArt(local?.heroArt)
  // Trigger for the Inventory overlay (docs .../iteration6/12-inventory-overlay.md §6: "the
  // Inventory is browsable with no order open... it needs an explicit open affordance — the
  // existing bottom-bar Build button becomes an Inventory button"). A dedicated button is used
  // rather than a panel-background click so the per-tile live-mode drag (useUnitBuildDrag) is
  // never intercepted — the button sits alongside the tile grid and only opens the overlay.
  const openBuildOverlay = useBuildStore((s) => s.openOverlay)
  // [live device defect follow-up, item 3] More columns -> fewer rows -> less vertical
  // accumulation below the reference viewport; exactly 4 (the CSS file's own authored value) at
  // scale 1, so desktop is unchanged (hazard H8) — see buildableUnitsLayout.ts's header.
  const uiScale = useUiScale()
  const columns = buildableColumns(uiScale)

  return (
    <div className="hud-buildable-units" aria-label="Buildable units">
      <button
        type="button"
        className="hud-buildable-units__open-build"
        onClick={openBuildOverlay}
        title="Open the Inventory — browse Units, Buildings & Modules, and Technology"
      >
        Inventory
      </button>
      <div
        className="hud-buildable-units__grid"
        style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }}
      >
        {buildableUnits.map((unitDefId) => {
          const def = unitsCatalog[unitDefId]
          if (!def) return null
          return <BuildableTile key={unitDefId} unitDefId={unitDefId} name={def.name} color={color} />
        })}
      </div>
      <BuildOverlay />
    </div>
  )
}
