/**
 * SetupStaging — the Setup-phase staging area (Iteration 7, Stream B, decision D5 / doc 03 §3).
 * Mounted UNCONDITIONALLY by `HudOverlay` (this file's own header mirrors `BuildOverlay.tsx`'s:
 * "a component that must observe a step transition cannot be mounted behind that step"); renders
 * `null` unless live mode AND the current `SetupFrame.step` has a row in decision D5's table
 * (`setupStagingModel.ts`'s `setupStepHasStagingRow` — `useSetupFrame()` is itself `null` in mock
 * mode, so mock renders nothing here, unconditionally, per the iteration's own scope note).
 *
 * Built on `hud/common/Modal.tsx` with the build staging modal's dismiss settings —
 * `dismissOnClickAway={false}` + `dismissOnEscape={false}` (`BuildOverlay.tsx`'s header explains
 * why: so it can't be dismissed into a state where the player has no way to place anything). The
 * `×` close button `Modal` always renders is a genuine NO-OP here (`onClose={() => {}}`), unlike
 * the build overlay's own working close: the build overlay has a `Build` button to reopen it, but
 * the Setup staging area has NO manual open affordance at all — its whole visibility is
 * server/step-driven (`useSetupFrame()`), so a working close would strand the player with truly no
 * way to bring it back until the step changes on its own. Same "one lifecycle owner" property
 * decision D5 asks for, applied to the close button specifically.
 *
 * ── Placement, and the TopBar-collision open question (doc 03 §8) ─────────────────────────────
 * Centre-top, anchored to the new `--hud-safe-top` var (`index.css`) rather than a literal `top` —
 * see that var's own doc comment for the full drift note. Short version: doc 03 §8 points at
 * "iteration 6 doc 06's measurements" to reuse for the TopBar collision, but on inspection doc 06
 * (Stream D) only ever fixed the BOTTOM-bar collision (`--hud-safe-bottom`); the build staging
 * modal's own `STAGING_PLACEMENT` (`hud/build/buildLayout.ts`) was left at a flat `top: 2.5vh`,
 * which does NOT clear `--topbar-h` (`clamp(40px, 6vh, 56px)` — at ordinary viewport heights
 * `2.5vh` sits INSIDE that band, directly under the centred phase-strip pill `TopBar.tsx` renders
 * there). There is no pre-existing top-bar-safe measurement to copy verbatim; the reusable THING
 * is the *technique* (anchor to the bar's own height token, not a literal), applied fresh here as
 * `--hud-safe-top`. Horizontal centring uses `left: 50%` + the additive `transform` field
 * `ConfirmModal.tsx`'s `CONFIRM_PLACEMENT` established for true centring
 * (`Modal.tsx`'s `ModalPlacement.transform`).
 *
 * ── The drag, end to end (B.2 started it; B.5/B.6 gave the release a destination) ─────────────
 * `pointerdown` on a tile begins an imperative DOM drag: a floating chip that follows the pointer
 * via `style.transform` on every `pointermove` (never React state per move — hookup guide §1.8),
 * mirroring `BuildDragContext.tsx`'s `moveGhostTo`. The chip is rendered as a SIBLING of `<Modal>`
 * in this component's own return, never nested inside it — `SETUP_STAGING_PLACEMENT`'s own
 * `transform: translateX(-50%)` is applied to `.hud-modal` itself, and a `position: fixed`
 * descendant of a `transform`ed ancestor is positioned relative to THAT ancestor, not the
 * viewport (the exact reason `BuildDragContext`'s own ghost is a sibling of its `<Modal>`s, not a
 * child of either).
 *
 * This component owns ONLY the chip. Everything the gesture MEANS lives in `live/liveGestures.ts`
 * (`beginSetupPlanetDrag`/`beginSetupBaseDrag`, `trackSetupPlacementPointer`,
 * `releaseSetupPlacementDrag`) — the same division `hud/bottom/BuildableUnits.tsx` keeps with
 * `live/buildDrop.ts`, and the reason `hud/setup/**` needs no `sc-console/core` import (which the
 * import boundary forbids outright). In particular the destination highlighting, the drop-target
 * search and the submit are NOT here; the release simply hands the live layer a screen position.
 * `pointermove` forwards every position too — that is what drives the hovered-ghost highlight and
 * the on-board carried disc, both of which are written to module refs / a no-op-when-unchanged
 * store setter rather than to React state.
 *
 * ── Drag RELEASE for 'setupUnit'/'setupTransport' (Iteration 7, Stream C, milestone C.4, doc 05
 *    §1/§4) ─────────────────────────────────────────────────────────────────────────────────────
 * These two DO get real release handling, added in this same `onUp` closure (branching on
 * `next.kind` before Stream B's "always a snap-back" fallback below runs): `resolveSceneDropTarget`
 * (`live/sceneDrop.ts`) resolves the release against the registered `AreaMarkers`/`RouteMarkers`
 * drop targets, whose `onDrop` mutates `startingForcesStore` directly (`assign`/
 * `setTransportRoute`) — no command is ever submitted from a single drop (doc 05 §1: "compose
 * locally, submit once"; the ONE submit is the Commands-bar Confirm row). A MISS (no accepting
 * target in range) `unassign`s the roster index / clears the transport route instead of a silent
 * no-op — doc 05 §1 step 5's "back to the staging area" — which is sound because the staging tile
 * for a placed unit/transport is NEVER removed from the list (`setupStagingModel.ts`'s own header),
 * so "returned to staging" needs no special-case rendering, only the local-state reset.
 * `useSetupForcesDragStore` (a plain scalar, mirrors `buildDragStore.ts`) records which
 * kind/rosterIndex is in flight so `AreaMarkers`/`RouteMarkers` can reactively ring-highlight legal
 * targets while the drag is over the scene (`liveReact.ts`'s `useSetupUnitDropHighlight`/
 * `useSetupTransportDropHighlight`).
 *
 * ── Planet art (doc 03 §3) ──────────────────────────────────────────────────────────────────────
 * `item.art` (resolved in `setupStagingModel.ts` from `Catalog.planetsMeta` — see that module's
 * header for why, not `PLANET_MANIFEST_BY_ID[uiId].sourceFile` as doc 03 §3 literally says) renders
 * as an `<img>` when present. When absent, a `[PLACEHOLDER]` tile renders instead — name + area
 * count + connector directions, per doc 03 §3 — reading `PLANET_MANIFEST_BY_ID` directly (an
 * `engine/fixtures/**` module, not `sc-console/core`) for the latter two, since `StagingItem`'s
 * `'planet'` member (doc 03 §3's own sketch, kept verbatim as the cross-stream contract) carries
 * neither. Never a broken `<img src>` either way.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { Modal } from '../common/Modal'
import type { ModalPlacement } from '../common/Modal'
import { useGameStore } from '../../state/gameStore'
import { useSetupFrame } from '../../live/liveReact'
import {
  beginSetupBaseDrag,
  beginSetupPlanetDrag,
  cancelSetupPlacementDrag,
  releaseSetupPlacementDrag,
  trackSetupPlacementPointer,
} from '../../live/liveGestures'
import { PLANET_MANIFEST_BY_ID } from '../../engine/fixtures/planetManifest'
import { setupStagingItems, setupStepHasStagingRow } from './setupStagingModel'
import type { StagingItem } from './setupStagingModel'
// [Iteration 7, Stream C, doc 05 §1/§4] Own imports for the roster/transport rows' drag+drop —
// added ADDITIVELY alongside Stream B's own imports above; nothing above this line is touched.
import { useStartingForcesLifecycle, useStartingForcesRoster } from '../../live/liveReact'
import { useStartingForcesStore } from '../../state/startingForcesStore'
import { useSetupForcesDragStore } from '../../live/setupForcesDragStore'
import { resolveSceneDropTarget } from '../../live/sceneDrop'
import { liveModeActive, unassignSetupTransport, unassignSetupUnit } from '../../live/liveGestures'
import './SetupStaging.css'

const SETUP_STAGING_PLACEMENT: ModalPlacement = {
  top: 'var(--hud-safe-top)',
  left: '50%',
  transform: 'translateX(-50%)',
  width: 'min(760px, 82vw)',
  height: 'auto',
}

/** The floating chip's payload. `'setupPlanet'`/`'setupBase'` are Stream B's own (doc 03, milestone
 *  B.2); `'setupUnit'`/`'setupTransport'` are Stream C's (doc 05, milestone C.4) — the last
 *  remaining declared-but-unproduced kind, `'setupZAxis'`, is Stream B's own later milestone
 *  (doc 04, B.7). `rosterIndex` is set only for `'setupUnit'` (carried as the payload's plain
 *  string `id` too — `liveGestures.ts`'s starting-forces section recovers it via `Number(p.id)` —
 *  kept here as well, typed, so THIS file's own release handler never has to re-parse its own
 *  chip's id back into a number). */
interface SetupDragChip {
  kind: 'setupPlanet' | 'setupBase' | 'setupUnit' | 'setupTransport'
  id: string
  label: string
  rosterIndex?: number
}

function moveChipTo(el: HTMLDivElement | null, clientX: number, clientY: number): void {
  if (!el) return
  el.style.transform = `translate(${clientX}px, ${clientY}px) translate(-50%, -50%)`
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

/** One staged tile's content — art/placeholder for a planet, a plain token face for the base.
 *  `onPointerDown` is provided by the parent (the drag lifecycle lives there, not per-tile) so
 *  every tile shares one press handler shape. */
function SetupStagingTile({
  item,
  onPointerDown,
}: {
  item: Extract<StagingItem, { kind: 'planet' | 'base' }>
  onPointerDown: (chip: SetupDragChip, e: ReactPointerEvent<HTMLDivElement>) => void
}) {
  if (item.kind === 'base') {
    return (
      <div
        className="setup-staging__tile setup-staging__tile--base"
        onPointerDown={(e) => onPointerDown({ kind: 'setupBase', id: 'base', label: 'Base' }, e)}
      >
        <span className="setup-staging__tile-label">Base</span>
      </div>
    )
  }

  const chip: SetupDragChip = { kind: 'setupPlanet', id: item.uiId, label: item.label }
  if (item.art) {
    return (
      <div
        className="setup-staging__tile setup-staging__tile--planet"
        onPointerDown={(e) => onPointerDown(chip, e)}
      >
        <img className="setup-staging__tile-art" src={item.art} alt={item.label} draggable={false} />
        <span className="setup-staging__tile-label">{item.label}</span>
      </div>
    )
  }

  // [PLACEHOLDER] — art not reachable; name + area count + connector directions instead of a
  // broken/guessed <img> (hookup guide §1.4). See this file's header for why the manifest (not
  // the StagingItem itself) is the source for the latter two fields.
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
 * [Iteration 7, Stream C, doc 05 §1] A roster-unit or the one transport tile — the `'unit'`/
 * `'transport'` sibling of `SetupStagingTile` above, kept as its own component (rather than
 * widening that one's switch) so Stream B's concurrent edits to the planet/base tile never collide
 * with this one at the statement level (doc 06 §2.1's collision discipline, applied here even
 * though this file isn't on that table's list — see the task brief for why it still applies).
 *
 * `placed` (whether this roster index already has an in-progress board assignment, or — for the
 * transport — whether a route is already chosen) only dims the tile; it stays fully draggable
 * (`setupStagingModel.ts`'s own header explains why nothing is ever removed from this list).
 */
function RosterOrTransportTile({
  item,
  placed,
  onPointerDown,
}: {
  item: Extract<StagingItem, { kind: 'unit' | 'transport' }>
  placed: boolean
  onPointerDown: (chip: SetupDragChip, e: ReactPointerEvent<HTMLDivElement>) => void
}) {
  const className = `setup-staging__tile setup-staging__tile--${item.kind}${placed ? ' setup-staging__tile--placed' : ''}`
  if (item.kind === 'transport') {
    return (
      <div
        className={className}
        onPointerDown={(e) => onPointerDown({ kind: 'setupTransport', id: 'transport', label: 'Transport' }, e)}
      >
        <span className="setup-staging__tile-label">Transport</span>
        {placed && <span className="setup-staging__tile-badge">placed</span>}
      </div>
    )
  }
  const chip: SetupDragChip = {
    kind: 'setupUnit',
    id: String(item.rosterIndex),
    label: item.label,
    rosterIndex: item.rosterIndex,
  }
  return (
    <div className={className} onPointerDown={(e) => onPointerDown(chip, e)}>
      <span className="setup-staging__tile-label">{item.label}</span>
      {placed && <span className="setup-staging__tile-badge">placed</span>}
    </div>
  )
}

export function SetupStaging() {
  const frame = useSetupFrame()
  const planetsInHand = useGameStore((s) => s.localPlayer.planetsInHand ?? [])
  const catalog = useGameStore((s) => s.catalog)

  // [Iteration 7, Stream C, doc 05 §2/§3] The roster + this store's own in-progress placement —
  // see this file's own new import block for why these live alongside Stream B's planet/base
  // reads rather than in a second component (D5: ONE staging area, one lifecycle owner).
  const roster = useStartingForcesRoster()
  const placedRosterIndexes = useStartingForcesStore((s) => s.placed)
  const transportUiRoute = useStartingForcesStore((s) => s.transportUiRoute)
  // Always mounted (this component is unconditional), so the seed/clear lifecycle is always
  // observing every step transition — see the hook's own doc comment (`live/liveReact.ts`).
  useStartingForcesLifecycle()

  const chipRef = useRef<HTMLDivElement | null>(null)
  const [chip, setChip] = useState<SetupDragChip | null>(null)

  // [Doc 03 §1 steps 2-7] The chip's lifecycle. The live layer is told the drag started (so it can
  // compute every legal destination ONCE and light the board up), fed every pointer position (so
  // the highlight tracks the same nearest-target search the drop will use), and handed the release
  // position (so it can submit the matching candidate verbatim, or report an honest miss).
  //
  // [Doc 03 §1 step 2 — "pointerdown on a staged planet starts a DOM drag (imperative floating
  // chip)"] The begin/track calls below are 'setupPlanet'/'setupBase' only — see this file's header
  // for why. 'setupUnit'/'setupTransport' (Stream C, doc 05 §4) get REAL release handling below —
  // resolve the drop via `resolveSceneDropTarget`, then either commit (assign / choose the
  // transport route) or, on a miss, unassign (doc 05 §1 step 5's "back to the staging area").
  const startDrag = useCallback((next: SetupDragChip, clientX: number, clientY: number) => {
    setChip(next)
    moveChipTo(chipRef.current, clientX, clientY)
    if (next.kind === 'setupUnit') {
      useSetupForcesDragStore.getState().setActive({ kind: 'unit', rosterIndex: next.rosterIndex! })
    } else if (next.kind === 'setupTransport') {
      useSetupForcesDragStore.getState().setActive({ kind: 'transport' })
    }

    if (next.kind === 'setupBase') beginSetupBaseDrag()
    else if (next.kind === 'setupPlanet') beginSetupPlanetDrag(next.id)
    trackSetupPlacementPointer(clientX, clientY)

    const onMove = (ev: PointerEvent) => {
      moveChipTo(chipRef.current, ev.clientX, ev.clientY)
      trackSetupPlacementPointer(ev.clientX, ev.clientY)
    }
    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      setChip(null)
      useSetupForcesDragStore.getState().setActive(null)

      if (next.kind === 'setupUnit' || next.kind === 'setupTransport') {
        if (!liveModeActive()) return
        const resolution = resolveSceneDropTarget({ kind: next.kind, id: next.id }, ev.clientX, ev.clientY)
        if (resolution) {
          resolution.target.onDrop({ kind: next.kind, id: next.id })
        } else if (next.kind === 'setupUnit') {
          unassignSetupUnit(next.rosterIndex!)
        } else {
          unassignSetupTransport()
        }
        return
      }
      // Resolves the release against the registered scene drop targets and either submits or
      // reports a miss — NEVER a silent snap-back (doc 03 §1 step 7).
      releaseSetupPlacementDrag(ev.clientX, ev.clientY)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }, [])

  // Safety net: a staging area that unmounts mid-drag (the step advanced under the player's hand)
  // must not leave the store believing a drag is still running — the ghosts would stay registered
  // with no chip to release them. Sends nothing; a cancel is not a miss.
  useEffect(() => () => cancelSetupPlacementDrag(), [])

  const onTilePointerDown = useCallback(
    (next: SetupDragChip, e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return
      e.stopPropagation()
      startDrag(next, e.clientX, e.clientY)
    },
    [startDrag],
  )

  if (!frame || !setupStepHasStagingRow(frame.step)) return null

  const items = setupStagingItems(
    { step: frame.step, pendingBaseDecisionForMe: frame.pendingBaseDecisionForMe },
    planetsInHand,
    catalog,
    roster,
  )

  return (
    <>
      <Modal
        open
        onClose={() => {
          // Genuine no-op — see this file's header for why the X button is inert here.
        }}
        ariaLabel="Setup — staging"
        placement={SETUP_STAGING_PLACEMENT}
        dismissOnClickAway={false}
        dismissOnEscape={false}
      >
        <div className="setup-staging">
          <h2 className="setup-staging__title">Staging</h2>
          <div className="setup-staging__tiles">
            {items.length === 0 && <p className="setup-staging__hint">Nothing to place yet</p>}
            {items.map((item) => {
              if (item.kind === 'planet' || item.kind === 'base') {
                return <SetupStagingTile key={itemKey(item)} item={item} onPointerDown={onTilePointerDown} />
              }
              if (item.kind === 'unit' || item.kind === 'transport') {
                const placed =
                  item.kind === 'unit' ? placedRosterIndexes.has(item.rosterIndex) : transportUiRoute !== null
                return (
                  <RosterOrTransportTile
                    key={itemKey(item)}
                    item={item}
                    placed={placed}
                    onPointerDown={onTilePointerDown}
                  />
                )
              }
              return null
            })}
          </div>
        </div>
      </Modal>
      {/* Sibling of <Modal>, not a child — see this file's header for why. */}
      {chip && (
        <div ref={chipRef} className="setup-staging-drag-chip" aria-hidden="true">
          {chip.label}
        </div>
      )}
    </>
  )
}
