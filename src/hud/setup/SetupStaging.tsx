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
 * ── The tiles: the REAL assets, through the shared staging tile ───────────────────────────────
 * Every tile is a `hud/common/staging/StagingTile.tsx` — the shared component the build flow's own
 * Inventory tiles (`hud/build/ModelTile.tsx`) render through too — framing that piece's REAL 3D
 * asset in its own mini `<Canvas>` (`setupStagingModels.tsx` maps kind → mesh;
 * `setupTileFraming.ts` frames it). What shipped here instead was a flat `<img>` for a planet and
 * a `<span>` of text for the other four kinds, which is what the live report rejected: *"it looks
 * like the agents completely recreated a staging area instead of reusing it"*. The only tile with
 * no canvas is the `[PLACEHOLDER]` planet (nothing real to render — see below).
 *
 * ── The drag, end to end (B.2 started it; B.5/B.6 gave the release a destination) ─────────────
 * `pointerdown` on a tile begins a DOM drag. There is NO floating DOM chip: for a drag heading to
 * the MAP this repo's convention is that the real 3D model in the scene layer is the ghost
 * (`hud/build/BuildDragContext.tsx`'s `'toMap'` branch renders no ghost at all; `scene/map/
 * BuildPlacementLayer.tsx` renders the actual `<UnitModel>` following the ground-projected pointer
 * every frame). `scene/map/SetupCarriedPiece.tsx` is that layer for this gesture, for all five
 * kinds. The hand-copied `.setup-staging-drag-chip` — whose own CSS comment admitted it "mirrors
 * BuildOverlay.css's `.build-drag-ghost`" — is gone entirely, not restyled.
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
 * ── The "Waiting for other player..." veil ─────────────────────────────────────────────────────
 * *"Make it so that the setup staging area appears greyed out with a bigger cursive text over it
 * 'Waiting for other player...' when it's not the current player's turn."* — with the "cursive"
 * half **superseded on sight** by the maintainer's own follow-up, *"the cursive over the staging
 * area looks stupid, make it normal and modern looking"*, so the message ships in the app's
 * `system-ui` stack at weight 600. The ask is quoted verbatim as the feature's origin; the type is
 * `SetupStaging.css`'s `.setup-staging__waiting-text`, which records that reversal in place.
 *
 * The condition is `live/setupTurn.ts`'s `setupAwaitingOtherPlayer`, reached through
 * `useSetupAwaitingOtherPlayer()`; the same module's `setupConsoleOnlyNotice` decides what the veil
 * SAYS (a console-only command legal for this seat would be named instead of "waiting" — see its own
 * doc comment; the Brood War installation token that first needed it now has a real surface, and
 * this panel steps aside for it — sc-boardgame/ui-browser#100). **It is a `liveStore.legal` presence check, not a turn-cursor
 * read** — the wire `SetupFrame` deliberately carries no `player` field (the engine's own
 * `Frame.java` says so and says why), so deriving "whose turn is it" here would mean
 * re-implementing a `rulesEngine` rule in the browser. Read that module's header before touching
 * this: it also explains why an empty legal set on your OWN turn (the `GAL-BG-120` z-axis bounce)
 * is deliberately NOT told apart from "not your turn", and why both unknown states fail OPEN (no
 * veil) rather than closed.
 *
 * What renders is two things, and neither one is a re-layout:
 *  - `.setup-staging--waiting` greys the tile row in place (`grayscale(1)`, not merely `opacity`,
 *    so the 3D asset inside each tile's canvas desaturates too) and makes it inert;
 *  - `.setup-staging__waiting` is an absolutely-positioned sibling — never a wrapper — carrying the
 *    message. A wrapper would have made the panel's `fit-content` width depend on the length of
 *    that sentence, so the whole staging area would visibly resize on every turn hand-over.
 *
 * **The tiles stay mounted.** Each owns a real `<Canvas>`; swapping them out for the message would
 * tear down and re-create five WebGL contexts every time the turn passes, and would hide from the
 * player what he is about to place. **And no handler is touched**: the disabling is
 * `pointer-events: none` on the row, in CSS, so the one shared drag lifecycle below keeps exactly
 * one gate rather than growing a second turn check that could disagree with the veil on screen.
 *
 * ── Planet art (doc 03 §3) ──────────────────────────────────────────────────────────────────────
 * `item.art` (resolved in `setupStagingModel.ts` from `Catalog.planetsMeta` — see that module's
 * header for why, not `PLANET_MANIFEST_BY_ID[uiId].sourceFile` as doc 03 §3 literally says) is the
 * texture the tile's real `<PlanetModel>` wears — the SAME art, on the same `World*.obj` variant,
 * that `scene/map/Planet.tsx` renders once the planet lands (that component is now shared between
 * the two, so they cannot drift). When the art is unreachable — or the ui id has no
 * `PLANET_MANIFEST_BY_ID` entry, so there are no printed connectors to pick a model variant with —
 * a `[PLACEHOLDER]` tile renders instead: name + area count + connector directions, per doc 03 §3,
 * read from that same manifest (an `engine/fixtures/**` module, not `sc-console/core`), since
 * `StagingItem`'s `'planet'` member carries neither. Never a broken/guessed asset either way.
 */
import { useCallback, useEffect } from 'react'
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import { Modal } from '../common/Modal'
import type { ModalPlacement } from '../common/Modal'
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
// [Iteration 7, Stream C, doc 05 §1/§4] Own imports for the roster/transport rows' drag+drop —
// added ADDITIVELY alongside Stream B's own imports above; nothing above this line is touched.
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
// ── [Iteration 13, M2 — pointer sessions] ───────────────────────────────────────────────────────
// Own import line, added ADDITIVELY below every import above. See `startDrag`'s own M2 comment for
// what changed and — because M14 is blocked on precisely this — why the `pointerId` filter matters
// more in this file than in any of the other seven.
import { beginPointerSession } from '../common/dnd/pointerSession'
import './SetupStaging.css'

/** Mirrors `scene/sceneConstants.ts`'s `CLICK_TRAVEL_THRESHOLD_PX` — kept as a second manual copy
 *  (the same "keep in sync by hand" convention `state/uiStore.ts`'s `DragKind` mirror documents)
 *  since `hud/**` has no existing import edge to `scene/**` worth opening for one constant. Used
 *  ONLY to tell a z-axis "click to cancel" (doc 04 §2 step 5) from a genuine drag. */
const CLICK_TRAVEL_THRESHOLD_PX = 5

/** The `planetsInHand` fallback, hoisted to module scope ON PURPOSE. `LocalPlayerState
 *  .planetsInHand` is OPTIONAL (Stream 0 added it live-side only; the mock `gameStore` has no such
 *  field), and this component is mounted UNCONDITIONALLY by `HudOverlay` — so its selector runs on
 *  every render in mock mode too. A `?? []` INSIDE the selector would mint a fresh array on every
 *  `getSnapshot`, which zustand v5 feeds straight to `useSyncExternalStore`: an unstable snapshot
 *  is an infinite re-render ("Maximum update depth exceeded"), not a slow one. The fallback must
 *  therefore be one frozen module-level value applied OUTSIDE the selector — the same shape
 *  `live/liveReact.ts`'s own `EMPTY_ROSTER`/`EMPTY_CHOOSABLE_FACTIONS` constants use. */
const NO_PLANETS_IN_HAND: readonly PlanetInHand[] = []

/**
 * [maintainer] *"the staging area appears wider than it has to be"* (on every device), and *"on
 * mobile device the setup phase staging area appears too big"*.
 *
 * `width` was a flat `min(760px, 82vw)` — a fixed box regardless of what it held. The panel's
 * contents are a wrapping flex row of tiles, so a Setup step offering three planets rendered three
 * ~84px tiles inside a 760px frame: over half of it empty, centred on the screen, covering map the
 * player is about to drag onto.
 *
 * `fit-content` + a `maxWidth` cap is the same intent expressed correctly: as wide as the tiles
 * actually need, never wider than the old ceiling. The cap keeps the wrap behaviour identical for a
 * step that DOES offer many tiles — at that point `fit-content` resolves to the cap and the row
 * wraps exactly as before. Two fields rather than one because a single `width` cannot say
 * "shrink to content, but stop here"; `maxWidth` is additive on `ModalPlacement` and no other
 * caller passes it.
 *
 * The "too big on mobile" half is NOT here — it is the tile geometry itself (`SetupStaging.css`),
 * which was never swept for `--ui-scale`. Two different causes behind one report.
 */
const SETUP_STAGING_PLACEMENT: ModalPlacement = {
  top: 'var(--hud-safe-top)',
  left: '50%',
  transform: 'translateX(-50%)',
  width: 'fit-content',
  maxWidth: 'min(760px, 82vw)',
  height: 'auto',
}

/** The drag's payload. `'setupPlanet'`/`'setupBase'` are Stream B's own (doc 03, milestone
 *  B.2); `'setupUnit'`/`'setupTransport'` are Stream C's (doc 05, milestone C.4); `'setupZAxis'` is
 *  Stream B's own later milestone (doc 04, B.7). `rosterIndex` is set only for `'setupUnit'`
 *  (carried as the payload's plain string `id` too — `liveGestures.ts`'s starting-forces section
 *  recovers it via `Number(p.id)` — kept here as well, typed, so THIS file's own release handler
 *  never has to re-parse its own chip's id back into a number).
 *
 *  This is the `payload` a `StagingTile` carries and hands back to `onPress` verbatim — the shared
 *  tile is generic over it and knows nothing about these kinds, exactly as it knows nothing about
 *  the build flow's own `BuildDragPayload`. */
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

/** One staged tile, for every kind: the REAL asset in its own mini `<Canvas>` (the shared
 *  `hud/common/staging/StagingTile.tsx`, which the build Inventory's own tiles render through too),
 *  its label, and the whole tile as the drag source. `onPointerDown` is provided by the parent (the
 *  drag lifecycle lives there, not per-tile) so every tile shares one press handler shape;
 *  `children` carries whatever extra DOM a kind adds under its label (a "placed" badge, the z-axis
 *  status line). */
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
 * connector directions instead of a broken/guessed asset (hookup guide §1.4). The one tile with no
 * canvas at all: there is nothing real to render, and a `World*.obj` guessed from an empty
 * direction set would name a file that does not exist. See this file's header for why the manifest
 * (not the `StagingItem` itself) is the source for the latter two fields.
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
      {placed && <span className="setup-staging__tile-badge">placed</span>}
    </SetupPieceTile>
  )
}

/**
 * [Doc 04 §2, milestone B.7] The z-axis route's staging tile — one item, both ends. Status text
 * reflects the half-placed state (`setupPlacementStore.zAxisMajorEnd`) so "drag the 1st end" vs.
 * "drag the 2nd end (click to cancel)" reads off the SAME store the map's half-placed marker reads
 * (`scene/map/SetupPlacementLayer.tsx`) — one source of truth, two renderings. The tile itself is
 * the same half-disc marker token the map itself draws for a placed route (`ZAxisMarkers`, via
 * `setupStagingModels.tsx`) — this tile used to claim "there is no art to show", which was simply
 * wrong: `scene/map/SetupPlacementLayer.tsx` was already reusing that very component for the
 * half-placed end while this tile showed the words "Z-Axis Route".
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
      label="Z-Axis Route"
      visuals={visuals}
      onPointerDown={onPointerDown}
    >
      <span className="setup-staging__tile-status">
        {majorEnd ? 'Drag the 2nd end (click to cancel)' : 'Drag the 1st end'}
      </span>
    </SetupPieceTile>
  )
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
  // [sc-boardgame/ui-browser#100] The Overmind / Warp Gate installation token this seat owes after
  // its starting units land. `hud/installation/InstallationStaging.tsx` renders it at this panel's
  // own top-centre spot, so this panel steps aside for as long as the placement is owed — it has
  // nothing left to offer this seat until then (the engine offers `PlaceStartingForces` to nobody
  // while the decision stands), and two staging panels stacked on one spot would hide each other.
  // Only the RENDER is skipped below, after every hook: the component stays mounted, so none of the
  // unmount-cancel effects fire.
  const installationOwed = useInstallationPlacement() !== null

  // [Iteration 7, Stream C, doc 05 §2/§3] The roster + this store's own in-progress placement —
  // see this file's own new import block for why these live alongside Stream B's planet/base
  // reads rather than in a second component (D5: ONE staging area, one lifecycle owner).
  const roster = useStartingForcesRoster()
  const placedRosterIndexes = useStartingForcesStore((s) => s.placed)
  const transportUiRoute = useStartingForcesStore((s) => s.transportUiRoute)
  // Always mounted (this component is unconditional), so the seed/clear lifecycle is always
  // observing every step transition — see the hook's own doc comment (`live/liveReact.ts`).
  useStartingForcesLifecycle()

  const visuals = useSetupPieceVisuals()

  // [Doc 03 §1 steps 2-7 / doc 04 §2] The drag's lifecycle. The live layer is told the drag
  // started (so it can compute every legal destination ONCE and light the board up), fed every
  // pointer position (so the highlight tracks the same nearest-target search the drop will use),
  // and handed the release position (so it can submit/record verbatim, or report an honest miss).
  // `downX`/`downY` are the ORIGINATING pointerdown position — needed only to tell a z-axis
  // "click to cancel" (doc 04 §2 step 5) from a genuine drag; every other kind ignores them.
  //
  // [Doc 03 §1 step 2 — "pointerdown on a staged planet starts a DOM drag (imperative floating
  // chip)"] The begin/track calls below are 'setupPlanet'/'setupBase' only — see this file's header
  // for why. 'setupUnit'/'setupTransport' (Stream C, doc 05 §4) get REAL release handling below —
  // resolve the drop via `resolveSceneDropTarget`, then either commit (assign / choose the
  // transport route) or, on a miss, unassign (doc 05 §1 step 5's "back to the staging area").
  // 'setupZAxis' (Stream B, doc 04 §2) gets its own begin/track/release pair, plus the
  // click-vs-drag check below that lets a click on an already-half-placed route cancel it.
  //
  // Every branch below tests `next.kind` EXPLICITLY — no bare `else` is allowed to silently
  // capture a kind it wasn't written for (an earlier merge of this file hit exactly that bug).
  //
  // [Iteration 13, M2 — doc `.../iteration13/02-platform-foundations.md` §4] The window listener
  // pair is now a `beginPointerSession`, which changes the BOOKKEEPING and nothing else: every
  // begin/track/release call above and below, and every branch's release rule, is untouched.
  //
  // **This is the file M14 is blocked on** (doc 02 §5.3, hazard H13). The maintainer's ruling is
  // *"one finger drags, one finger presses the rotation button"*, and the one line that made it
  // impossible was this gesture's unfiltered `window.addEventListener('pointerup', onUp)`: a
  // SECOND finger's `pointerup` — anywhere, including on a rotate button — was indistinguishable
  // from the dragging finger's own release, so it ended the planet drag. The session filters every
  // event by `pointerId`, so pointer B may now press and release freely while pointer A keeps
  // dragging. `pointerId`/`target` are threaded in from the originating `pointerdown` below rather
  // than adopted, because here the id is genuinely available and the guarantee has to be exact.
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
        useSetupForcesDragStore.getState().setActive({ kind: 'unit', rosterIndex: next.rosterIndex! })
      } else if (next.kind === 'setupTransport') {
        useSetupForcesDragStore.getState().setActive({ kind: 'transport' })
      }

      if (next.kind === 'setupZAxis') {
        beginSetupZAxisDrag()
        trackSetupZAxisPointer(clientX, clientY)
      } else if (next.kind === 'setupUnit' || next.kind === 'setupTransport') {
        // No `setupPlacementStore` drag exists for these two (their destinations are the
        // pre-existing area/route targets, `useSetupForcesDragStore` above is what highlights
        // them) — so they feed the carried model's ground position through their own entry point.
        // `trackSetupPlacementPointer` returned early for them by construction; this replaces a
        // call that was a guaranteed no-op, and adds nothing to the drop path.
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

        if (next.kind === 'setupZAxis') {
          const travel = Math.hypot(ev.clientX - downX, ev.clientY - downY)
          if (travel <= CLICK_TRAVEL_THRESHOLD_PX && useSetupPlacementStore.getState().zAxisMajorEnd) {
            // A CLICK (not a drag) while a major end is already chosen (doc 04 §2 step 5): cancel
            // the choice rather than resolve a drop. `beginSetupZAxisDrag` already started a drag
            // above (every pointerdown does, regardless of whether it turns out to be a click) —
            // abandon THAT cleanly first, so nothing is left half-registered.
            cancelSetupZAxisDrag()
            cancelSetupZAxisChoice()
            return
          }
          // Resolves the release against the registered scene drop targets and either records the
          // major end / submits the minor end, or reports a miss — NEVER a silent snap-back.
          releaseSetupZAxisDrag(ev.clientX, ev.clientY)
          return
        }

        // Only 'setupPlanet'/'setupBase' remain here (every other kind returned above). Resolves
        // the release against the registered scene drop targets and either submits or reports a
        // miss — NEVER a silent snap-back (doc 03 §1 step 7).
        releaseSetupPlacementDrag(ev.clientX, ev.clientY)
      }

      // [Iteration 13, M2 — doc 02 §4.3] The abort path: clear the local drag, submit nothing.
      // Every branch below is the CANCEL half of the corresponding release above, and the pairing
      // is what matters:
      //  - `setupUnit`/`setupTransport` — drop the highlight and the carried-piece pointer, and
      //    deliberately NO `resolveSceneDropTarget` and NO `unassignSetupUnit`/
      //    `unassignSetupTransport`. Those two are what a genuine MISS means here ("back to the
      //    staging area", doc 05 §1 step 5); a cancel is not a miss, so a unit the player had
      //    already assigned must not be un-assigned by the browser interrupting the gesture.
      //  - `setupZAxis` — `cancelSetupZAxisDrag`, the same abandon-cleanly call the unmount safety
      //    net below already makes. NOT `cancelSetupZAxisChoice`: an already-chosen major end is
      //    independent of this gesture and survives it (Escape and the step change still clear it).
      //  - `setupPlanet`/`setupBase` — `cancelSetupPlacementDrag`, whose own contract in
      //    `liveGestures.ts` is exactly this: "Sends nothing; a cancel is not a miss."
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

  // Safety net: a staging area that unmounts mid-drag (the step advanced under the player's hand)
  // must not leave the store believing a drag is still running — the ghosts/endpoints would stay
  // registered with no chip to release them. Sends nothing; a cancel is not a miss. The whole
  // staging area disappearing also means the z-axis half-placed CHOICE (not just the drag) can no
  // longer be acted on here — `cancelSetupZAxisChoice` clears it so a stray marker never survives
  // the player leaving the step entirely (mirrors `noteSetupStep`'s own step-change clear, doc 04
  // §2, for the one case a step change doesn't cover: the Setup phase itself ending).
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
      // [Iteration 13, M2] `pointerId` + the pressed tile are threaded through so the session can
      // capture on the tile and filter by the dragging finger — the M14 enabler, see `startDrag`.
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
      onClose={() => {
        // Genuine no-op — see this file's header for why the X button is inert here.
      }}
      ariaLabel="Setup — staging"
      placement={SETUP_STAGING_PLACEMENT}
      dismissOnClickAway={false}
      dismissOnEscape={false}
    >
      <div className={`setup-staging${awaitingOtherPlayer ? ' setup-staging--waiting' : ''}`}>
        <h2 className="setup-staging__title">Staging</h2>
        {/* [Waiting veil] A SIBLING of the tile row, not a wrapper around it: the row keeps its own
            layout (a wrapping flex row whose width the panel is sized to, `SETUP_STAGING_PLACEMENT`'s
            `fit-content`), and the veil is absolutely positioned over it by `SetupStaging.css`. A
            wrapper would have made the panel's width depend on the length of this sentence, so the
            whole staging area would visibly resize the moment it became somebody else's turn.

            The tiles stay MOUNTED and keep their real `<Canvas>`es rather than being swapped for the
            message: unmounting them would tear down and re-create five WebGL contexts on every turn
            hand-over, and the player would lose sight of what he is about to place. They are only
            dimmed and made inert (`pointer-events: none` on the row, in CSS — see that rule's own
            comment for why that is the whole disabling mechanism and no handler is touched). */}
        {awaitingOtherPlayer && (
          <div className="setup-staging__waiting" role="status" aria-live="polite">
            <span className="setup-staging__waiting-text">
              {consoleOnlyNotice ?? WAITING_FOR_OTHER_PLAYER}
            </span>
          </div>
        )}
        <div className="setup-staging__tiles" aria-hidden={awaitingOtherPlayer || undefined}>
          {items.length === 0 && <p className="setup-staging__hint">Nothing to place yet</p>}
          {items.map((item) => {
            if (item.kind === 'planet') {
              const chip: SetupDragChip = { kind: 'setupPlanet', id: item.uiId, label: item.label }
              // No reachable art, or a ui id with no printed connectors to pick a `World*.obj`
              // variant with ⇒ the `[PLACEHOLDER]` tile. Never a broken/guessed asset, and never a
              // silent blank (hookup guide §1.4).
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
                item.kind === 'unit' ? placedRosterIndexes.has(item.rosterIndex) : transportUiRoute !== null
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
