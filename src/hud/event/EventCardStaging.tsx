/**
 * EventCardStaging — R4d: *"the staging area opens with the unit inside, and the player drags and
 * drops it onto an area on the map"* (Iteration 11, M7 — doc
 * `.../iteration11/03-resolution-kinds/01-gainUnits.md`).
 *
 * ## "Open" is emergent, not an action
 *
 * There is no `openStaging()` anywhere in this repo (verified: `grep -rn "openStaging" src/` is
 * empty), and this component does not add one. It is mounted UNCONDITIONALLY by `HudOverlay.tsx` —
 * the same "a component that must observe a step transition cannot be mounted behind that step"
 * discipline `SetupStaging`/`FactionPicker`/`CombatViewport`/`EventCardTray` already use there —
 * and self-gates to `null` when there is nothing to stage. Its gate is a **presence check over
 * `legal`**: "is the server offering a `GainUnitsChoice` for the card the tray has selected, and
 * for which printed branches" (`live/liveReact.ts`'s `useGrantedUnitOffers`). Never a frame field,
 * never a phase test, never a card-definition read. Selecting a unit-gift card therefore *opens*
 * the staging area as a consequence, exactly as R4d describes, without anything ever being told to
 * open.
 *
 * ## Why this component is in `hud/**` (and its data is not)
 *
 * `01-architecture.md` §2.4: it needs `hud/common/staging/StagingTile.tsx`, which mounts a real R3F
 * `<Canvas>` per tile — a `hud/**`-only capability, and `live/**` may not import `hud/**`
 * (`src/live/importBoundary.test.ts` rule 2). So the component lives here and reaches the legal set
 * across the permitted `hud/** → live/**` edge, through a hook returning a plain,
 * `sc-console/core`-free shape (`useGrantedUnitOffers`) — the same arrangement `EventCardTray.tsx`
 * ended up with for the same class of reason. **`StagingTile` needed zero changes**: its props were
 * already generic over an opaque payload.
 *
 * ## One drag, one drop, one submit (decision D4)
 *
 * `GainUnitsChoice` carries ONE planet and ONE area, a branch's units all land there atomically,
 * and the engine already crossed every printed option with every friendly-or-empty area — so each
 * offered candidate is a complete answer. There is nothing to compose here: **no local draft store,
 * no "N of M placed" counter, no Confirm row**, and deliberately no `startingForcesStore`-shaped
 * cart (every one of that store's fields — `draft`, `placed`, `transportUiRoute` — would be dead
 * weight against a one-shot resolution).
 *
 * The consequence worth stating out loud: **a rejected submit rolls nothing back, because nothing
 * was taken away.** The tile is a `legal`-derived READ; on a rejection it simply keeps rendering,
 * because `legal` still offers it. See `hud/build/placementDrag.ts`'s `releaseGrantedUnitPlacement`.
 *
 * ## The drag, end to end
 *
 * `pointerdown` on a tile writes a `'grantedUnit'` `PlacementDrag` (`state/placementStore.ts`) and
 * the first ground sample, then binds `window` listeners; `pointermove` refreshes the module-level
 * ground ref the scene reads in `useFrame`; `pointerup` hands the release position to the shared
 * `releasePlacementDrag`, which resolves it against the registered `AreaMarkers` drop targets and
 * lets the winning target's own `onDrop` submit. No DOM drag chip: as everywhere else in this repo,
 * the real 3D model on the board IS the ghost (`scene/map/BuildPlacementLayer.tsx`).
 *
 * Two properties of that lifecycle are load-bearing rather than incidental:
 *  - **The listeners are on `window` and close over everything they need**, so a drag survives this
 *    component unmounting mid-gesture (the phase advancing, the selection clearing). There is
 *    deliberately NO unmount-cancel effect of the kind `SetupStaging` has — that one exists because
 *    its gesture leaves half-placed state behind in a store; this one leaves none.
 *  - **`e.stopPropagation()` on the tile press is not decoration.** `EventCardTray.tsx` clears the
 *    tray selection on any `document`-level `pointerdown` outside its own container (its click-away
 *    copy of `CardHand.tsx`'s effect), and this staging area is outside it. Without the stop, the
 *    very act of grabbing a tile would deselect the card and unmount the tiles. `SetupStaging.tsx`'s
 *    own `onTilePointerDown` stops propagation for its own reasons; here it is a correctness
 *    requirement.
 *
 * ## The tile's art, and the one thing it deliberately will not do
 *
 * `06-open-questions.md` **Q2** — "never guess a unit type from an option index" — is answered in
 * `live/grantedUnits.ts`; read its header for the full account. Summary of what reaches this file:
 * a real printed **label** (`"2× Marine + 1× Siege Tank"`, computed by `sc-console/core`'s own
 * `resolutionModelsFor`) and the branch's real wire unit ids (read from the card definition the
 * label was itself built from — never parsed back out of the label). A tile whose ids resolve to no
 * shipped model renders **label-only**, which is honest; it never falls back to `unitModelUrl`'s
 * race-representative silhouette, which would state a unit type the card never printed.
 *
 * **One model per tile, even for a two-unit branch** (Reinforcements/Flagship). The label carries
 * the whole composition; the canvas shows the branch's first unit. A row of models inside a 64px
 * tile is a framing decision that cannot be validated without running the app, and this milestone
 * has no live-verification budget — so the tile states less than the label rather than staking a
 * layout nobody has looked at. `scene/map/BuildPlacementLayer.tsx`'s ghost makes the same
 * narrowing, for the same reason, so the two never disagree.
 *
 * ── [Iteration 12, M9] Generalised beyond units: the transport-gift tile ─────────────────────────
 * `07-implementation-seams.md` §5: *"the staging tile itself IS nearly verbatim… generalising
 * `EventCardStaging` means adding a transport branch to its tile builder — not a new tile
 * component."* `TransportGiftTile` below is that branch, over the SAME `StagingTile` — zero changes
 * to that shared component, exactly as the unit tile above needed none. Unlike the unit gift there
 * is no per-branch OR-list to enumerate (`gainTransports` is just "gain `count` free transports"),
 * so at most ONE transport tile ever renders alongside the unit tiles above — both can be present
 * at once for Invasion Preparation (`GainUnitsOrTransports`: pick either).
 *
 * The gate (`useEventCardTransportGainInfo`, this file's own local hook — `live/liveReact.ts` is
 * outside this milestone's scope, `04-milestones.md` §2 Wave 4's file-ownership row) is, once again,
 * a presence check, not a frame field: `live/liveGestures.ts`'s `eventCardTransportGainInfo()`
 * reads `legal` and — for Emergency Rerouting's two-branch card — whether the "gain" branch was
 * actually chosen (`eventCardComposeStore.branch`). See that function's own doc comment for the
 * full two-design story and hazard H12 (this is NOT the Setup transport gesture reused).
 *
 * The drag differs from the unit gift's in one respect: it does NOT go through
 * `state/placementStore.ts`/`hud/build/placementDrag.ts` (that pipeline is unit-shaped —
 * `PlacedItemKind`, a ground-following ghost via `BuildPlacementLayer.tsx` — and widening it for a
 * route target is a bigger change than this milestone's own scope covers). Instead it is a small,
 * self-contained `pointerup`-only listener (no ghost, no `pointermove` tracking — there is nothing
 * to animate), resolving the release directly through `live/sceneDrop.ts`'s `resolveSceneDropTarget`
 * against a NEW `'grantedTransport'` `DragKind` (`scene/dnd/types.ts`/`state/uiStore.ts`, the
 * `'grantedUnit'` precedent one command over) that `scene/map/RouteMarkers.tsx`'s `RouteDropTarget`
 * accepts. The route highlight itself is NOT drag-gated — like Stellar Maelstrom's (M3), it lights
 * up the instant the session exists, before any drag starts, so the player sees where to drag
 * before grabbing the tile.
 */
import { useCallback } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { Modal } from '../common/Modal'
import type { ModalPlacement } from '../common/Modal'
import { StagingTile } from '../common/staging/StagingTile'
import { ModelView } from '../build/buildModels'
import { grantedUnitModelIds } from '../../scene/map/tokens/unitModelFor'
// The viewer's own faction identity in the three values every piece renderer takes. Reused rather
// than re-derived: that module's header is explicit that it resolves the SAME way
// `hud/build/BuildOverlay.tsx` does, so a second derivation here could only ever drift from it. The
// `setup` in its path names where it first landed, not what it knows.
import { useSetupPieceVisuals } from '../setup/setupPieceVisuals'
import { releasePlacementDrag, trackPlacementGround } from '../build/placementDrag'
import { usePlacementStore } from '../../state/placementStore'
import { useGrantedUnitOffers, useLiveLegalSeq } from '../../live/liveReact'
import type { GrantedUnitOffer } from '../../live/grantedUnits'
import { EVENT_CARD_SURFACE_ATTR } from '../../live/hud/eventCardSurfaces'
// [Iteration 12, M9] The transport-gift half's own imports — appended additively; nothing above
// this block is touched. `setupTileCamera('transport')` is the SAME flat-coin framing `SetupStaging
// .tsx`'s own transport tile uses (`hud/setup/setupTileFraming.ts`, read-only import — that module
// is not this milestone's to edit, only to reuse, mirroring this file's existing cross-import of
// `useSetupPieceVisuals` one directory over).
import { setupTileCamera } from '../setup/setupTileFraming'
import { resolveSceneDropTarget } from '../../live/sceneDrop'
import {
  confirmEventCardTransportGain,
  eventCardTransportGainInfo,
  liveModeActive,
} from '../../live/liveGestures'
import type { EventCardTransportGainInfo } from '../../live/liveGestures'
import { useEventCardComposeStore } from '../../live/hud/eventCardComposeStore'
import { useEventCardPlayStore } from '../../live/hud/eventCardPlayStore'
// ── [Iteration 13, M2 — pointer sessions] ───────────────────────────────────────────────────────
// Own import line, added ADDITIVELY below every import above. Both of this file's presses (the
// granted-unit tile's drag and the transport tile's release-only press) route through it — see each
// one's own M2 comment.
import { beginPointerSession } from '../common/dnd/pointerSession'
import { cancelPlacementDrag } from '../build/placementDrag'
import './EventCardStaging.css'

/** Centre-TOP, on `SetupStaging`'s own `--hud-safe-top` anchor (see that component's header for why
 *  a literal `top` is wrong under the TopBar). The event-card tray occupies the centre of the
 *  screen (`EventCardTray.css`), so the staging area sits above it rather than over it. The two
 *  staging surfaces can never be mounted at once — one is Setup, the other Regrouping. */
/**
 * [Defect fix, live play] *"the staging area in this scenario is much larger than it has to be."*
 *
 * `width` was a flat `min(760px, 82vw)` — a fixed frame regardless of what it held. A transport
 * gift offers exactly ONE tile, so a 760px panel was drawn around it, centred over the map the
 * player has to drag onto. This is the same defect, with the same fix, that `SetupStaging.tsx`'s own
 * `SETUP_STAGING_PLACEMENT` already carries: `fit-content` says "as wide as the tiles actually
 * need", and the OLD value is kept as a `maxWidth` cap so a many-tile gift still wraps at exactly
 * the width it always did. Two fields rather than one because a single `width` cannot express
 * "shrink to content, but stop here".
 */
const EVENT_STAGING_PLACEMENT: ModalPlacement = {
  top: 'var(--hud-safe-top)',
  left: '50%',
  transform: 'translateX(-50%)',
  width: 'fit-content',
  maxWidth: 'min(760px, 82vw)',
  height: 'auto',
}

/** One offered branch's tile. Kept as its own component (rather than inlined in the map below) so
 *  the per-tile model resolution has somewhere to live with its own comment. */
function GrantedUnitTile({
  offer,
  onPointerDown,
}: {
  offer: GrantedUnitOffer
  onPointerDown: (offer: GrantedUnitOffer, e: ReactPointerEvent<HTMLDivElement>) => void
}) {
  const visuals = useSetupPieceVisuals()
  // Filtered to ids this repo actually ships a model for — an unrecognised id contributes nothing
  // rather than a plausible-looking wrong unit (see this file's header, and `grantedUnitModelIds`).
  const modelIds = grantedUnitModelIds(offer.units)
  const modelId = modelIds[0]
  return (
    <StagingTile
      className="event-card-staging__tile"
      canvasClassName="event-card-staging__tile-canvas"
      labelClassName="event-card-staging__tile-label"
      label={offer.label}
      ariaLabel={`Drag ${offer.label} onto an area on the map`}
      payload={offer}
      onPress={onPointerDown}
      model={
        modelId === undefined ? undefined : (
          <ModelView
            kind="unit"
            unitDefId={modelId}
            race={visuals.race}
            color={visuals.color}
            leaderSlug={visuals.leaderSlug}
          />
        )
      }
    />
  )
}

// ═══════════════════════════════════════════════════════════════════════════════════════════════
// [Iteration 12, M9 — doc `.../iteration12/07-implementation-seams.md` §5] The transport-gift tile.
// Own section, appended below `GrantedUnitTile` above (nothing above this line is touched).
// ═══════════════════════════════════════════════════════════════════════════════════════════════

/**
 * The transport-gift half's own local hook — mirrors `RouteMarkers.tsx`'s
 * `useEventCardTransportGainHighlight` (also this milestone's own, also local for the same
 * scope reason: `live/liveReact.ts` is not a file this milestone owns). Subscribes to every fact
 * that can change the answer, then reads it SYNCHRONOUSLY through `live/liveGestures.ts`'s
 * `eventCardTransportGainInfo()` (hazard H7 — never cache the session itself in React state).
 */
function useEventCardTransportGainInfo(): EventCardTransportGainInfo | null {
  useLiveLegalSeq()
  useEventCardPlayStore((s) => s.selectedCardId)
  useEventCardComposeStore((s) => s.branch)
  useEventCardComposeStore((s) => s.model)
  useEventCardComposeStore((s) => s.picked)
  return eventCardTransportGainInfo()
}

/** The one transport tile — see this file's header for why there is at most one, never a per-branch
 *  list the way units get. `onPress` only forwards the raw event: the drag lifecycle (a single
 *  `pointerup` listener, no ghost) lives in the parent, exactly like `GrantedUnitTile`'s own. */
function TransportGiftTile({
  info,
  onPointerDown,
}: {
  info: EventCardTransportGainInfo
  onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => void
}) {
  const visuals = useSetupPieceVisuals()
  return (
    <StagingTile
      className="event-card-staging__tile"
      canvasClassName="event-card-staging__tile-canvas"
      labelClassName="event-card-staging__tile-label"
      label={info.offer.label}
      ariaLabel={`Drag ${info.offer.label} onto a route on the map`}
      camera={setupTileCamera('transport')}
      payload={{ kind: 'grantedTransport' as const, id: String(info.offer.cardId) }}
      onPress={(_payload, e) => onPointerDown(e)}
      model={
        <ModelView kind="transport" race={visuals.race} color={visuals.color} leaderSlug={visuals.leaderSlug} />
      }
    >
      {/* Only the multi-route case (Invasion Preparation) ever shows progress — a count===1 gain
          submits on the one drop, so there is never a "0/1" to display (`liveGestures.ts`'s own
          `submitEventCardTransportDrop` doc comment). */}
      {info.offer.count > 1 && (
        <span className="event-card-staging__tile-status">
          {info.pickedCount}/{info.offer.count} picked
        </span>
      )}
    </StagingTile>
  )
}

/** The compose-then-confirm control — Invasion Preparation's two-route case only
 *  (`info.offer.count > 1`; the parent gates rendering this at all on that same fact). Disabled
 *  until `eventCardComposeStore.picked` has accumulated exactly `count` routes (via successive
 *  drops — `RouteDropTarget`'s `onDrop`, `scene/map/RouteMarkers.tsx`), mirroring
 *  `EventCardOptionsRow.tsx`'s own `ConfirmComposeRow` for the SAME store one surface over. Pressing
 *  it calls `confirmEventCardTransportGain` — the ONE function that matches `picked` against the
 *  real offered candidates and calls `toResolution`/`withResolution` against the model this session
 *  was built from (hazard H10 — never re-derived here). */
function ConfirmTransportGainRow({ info }: { info: EventCardTransportGainInfo }) {
  return (
    <button
      type="button"
      className="event-card-staging__confirm"
      disabled={!info.canConfirm}
      onClick={confirmEventCardTransportGain}
    >
      Confirm ({info.pickedCount}/{info.offer.count})
    </button>
  )
}

export function EventCardStaging() {
  const offers = useGrantedUnitOffers()
  const transportInfo = useEventCardTransportGainInfo()

  const onTilePointerDown = useCallback(
    (offer: GrantedUnitOffer, e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return
      // Load-bearing, not tidiness — see this file's header: without it the tray's own click-away
      // listener would clear the selection and unmount these tiles on the very press that grabs one.
      e.stopPropagation()

      const modelIds = grantedUnitModelIds(offer.units)
      usePlacementStore.getState().startDrag({
        kind: 'grantedUnit',
        cardId: offer.cardId,
        optionIndex: offer.optionIndex,
        label: offer.label,
        // Captured at drag-START with everything else — the same "capture once at start, don't
        // re-derive at release" convention every other `PlacementDrag` field follows.
        unitDefIds: modelIds,
        origin: { x: e.clientX, y: e.clientY },
      })
      trackPlacementGround(e.clientX, e.clientY)

      const onMove = (ev: PointerEvent) => trackPlacementGround(ev.clientX, ev.clientY)
      const onUp = (ev: PointerEvent) => {
        // The shared release: ends the drag, clears the ground ref, then dispatches on `drag.kind`
        // to `releaseGrantedUnitPlacement`. Nothing here needs its answer — there is no cart entry
        // to restore on a rejection.
        void releasePlacementDrag(ev.clientX, ev.clientY)
      }
      // [Iteration 13, M2 — doc 02 §4.3] The abort path: `cancelPlacementDrag` is the shared
      // release's PREAMBLE only (end the drag, clear the ground ref, drop the highlight) without
      // the `drag.kind` dispatch — so no `resolveSceneDropTarget`, no `target.onDrop`, no
      // `PlayEventCard` submitted. The tile itself needs no restoring on either path: it is a
      // `legal`-derived READ (this file's header), so it simply keeps rendering.
      const onCancel = () => {
        cancelPlacementDrag()
      }
      beginPointerSession(e.currentTarget, e.pointerId, { onMove, onUp, onCancel })
    },
    [],
  )

  // [Iteration 12, M9] The transport tile's own press. No ghost, no `pointermove` tracking — unlike
  // the unit gift's `BuildPlacementLayer` ghost, there is nothing here to animate (this file's
  // header explains why this drag deliberately does not join `state/placementStore.ts`'s pipeline).
  // `resolveSceneDropTarget` is the SAME raycast-and-search `SetupStaging.tsx`'s own
  // 'setupUnit'/'setupTransport' release uses; a miss is a silent no-op (this tile is a
  // `legal`/compose-session-derived READ, exactly like `GrantedUnitTile` above — nothing to unwind).
  const onTransportTilePointerDown = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.stopPropagation() // load-bearing — see this file's header, same reason as the unit tile's own

    const payload = { kind: 'grantedTransport' as const, id: 'transport' }
    const onUp = (ev: PointerEvent) => {
      if (!liveModeActive()) return
      const resolution = resolveSceneDropTarget(payload, ev.clientX, ev.clientY)
      // `resolution.target.onDrop` is `RouteMarkers.tsx`'s own `RouteDropTarget` — the SAME commit
      // path a real Setup transport drop resolves to, for its own kind (hazard H12: a DIFFERENT
      // kind, `'grantedTransport'`, never `'setupTransport'`).
      resolution?.target.onDrop(payload)
    }
    // [Iteration 13, M2] This press tracks nothing between down and up (no ghost, no ground ref —
    // see the comment above), so `onMove` is genuinely empty and `onCancel` has nothing to undo.
    // They exist because the session binds `pointercancel`/`lostpointercapture` unconditionally,
    // and that is the point: before M2 an interrupted press left its `pointerup` listener attached
    // to `window` forever, so the NEXT release anywhere on screen resolved this transport gift.
    beginPointerSession(e.currentTarget, e.pointerId, { onMove: () => {}, onUp, onCancel: () => {} })
  }, [])

  // The one self-gate: no selected card, no `GainUnitsChoice` on offer for it, AND no
  // `GainTransportsChoice` session active, means there is nothing to stage. Unconditionally the
  // case outside live mode (`useGrantedUnitOffers`/`useEventCardTransportGainInfo` are both empty
  // there), so mock mode mounts nothing new — the same inherited honesty gate every sibling surface
  // in `HudOverlay` has.
  if (offers.length === 0 && !transportInfo) return null

  // [Iteration 12, M9] Worded to cover whichever of the two staged kinds is actually present —
  // Invasion Preparation can offer BOTH a unit tile and the transport tile at once ("pick either").
  const hint =
    offers.length > 0 && transportInfo
      ? 'Drag a tile onto the map'
      : transportInfo
        ? 'Drag onto a route on the map'
        : 'Drag onto an area of the map'

  return (
    <Modal
      open
      onClose={() => {
        /**
         * [Defect fix, live play] *"Clicking the cross before dragging and dropping the transport
         * should do the same as 'cancel choose a different event card'."*
         *
         * ⚠ REVERSES this handler's previous contract, which was a deliberate no-op copied from
         * `SetupStaging.tsx` on the reasoning that *"a working close would strand the player with no
         * way to bring it back."* That reasoning is `SetupStaging`'s and does not transfer: THIS
         * panel is open because a tray card is selected, so releasing the selection is a way back,
         * not a dead end — the tray reappears and the card can simply be picked again. Setup's own
         * staging area has no such upstream selection to release, which is why its `×` stays inert.
         *
         * One store write, and it is the SAME one the removed `← Back` button made and the same one
         * `EventCardOptionsRow`'s Cancel row makes: `clearSelection`, which un-hides the tray and
         * clears any composition through `EventCardTray`'s existing effects. So the `×` now IS
         * "cancel — choose a different event card", which is what the ask says it should be, and the
         * panel is down to ONE way out instead of two that did the same thing.
         */
        useEventCardPlayStore.getState().clearSelection()
      }}
      ariaLabel="Event card — staging"
      placement={EVENT_STAGING_PLACEMENT}
      dismissOnClickAway={false}
      dismissOnEscape={false}
    >
      {/* [Defect fix, live play] `data-event-card-surface` states declaratively what the tile
          press's own `stopPropagation` below has been asserting imperatively since M7: this whole
          panel exists BECAUSE a tray card is selected, so the tray's click-away must never clear
          that selection from a press in here. Both are kept — the `stopPropagation` is load-bearing
          for the drag gesture in its own right — but the attribute is the discoverable half, and
          its absence on M3's options row is exactly how "Execute event card does nothing" shipped.
          See `live/hud/eventCardSurfaces.ts`. */}
      <div className="event-card-staging" {...{ [EVENT_CARD_SURFACE_ATTR]: '' }}>
        <div className="event-card-staging__header">
          <h2 className="event-card-staging__title">Staging</h2>
          {/* [Defect fix, live play] *"in the staging area there is the cross button and a back
              button in the top right. Remove the back button."*

              The `← Back` button that stood here is GONE, not restyled. It was added to answer
              *"There should be a 'back' button or so to get back to the event card selection"* — a
              real gap at the time, because the only Cancel (`EventCardOptionsRow`'s
              `CancelTargetingRow`) renders on `target`/`branch` plans and a unit/transport gift is
              neither. That gap is now closed by the `×` this panel already drew, which does exactly
              what Back did (see `onClose` above). Two controls, side by side in the same corner,
              performing the identical `clearSelection` was the actual complaint — so the one that
              was always there stays and the one bolted on beside it goes. */}
        </div>
        <p className="event-card-staging__hint">{hint}</p>
        <div className="event-card-staging__tiles">
          {offers.map((offer) => (
            <GrantedUnitTile
              key={`${offer.cardId}-${offer.optionIndex}`}
              offer={offer}
              onPointerDown={onTilePointerDown}
            />
          ))}
          {transportInfo && (
            <TransportGiftTile info={transportInfo} onPointerDown={onTransportTilePointerDown} />
          )}
        </div>
        {/* [Iteration 12, M9] Invasion Preparation's two-route case only — see
            `ConfirmTransportGainRow`'s own doc comment for why a count===1 gain never renders it. */}
        {transportInfo && transportInfo.offer.count > 1 && <ConfirmTransportGainRow info={transportInfo} />}
      </div>
    </Modal>
  )
}
