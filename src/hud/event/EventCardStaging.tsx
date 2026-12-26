/**
 * EventCardStaging — R4d: *"the staging area opens with the unit inside, and the player drags
 * and drops it onto an area on the map"*.
 */
import { useCallback } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { Modal } from '../common/Modal'
import { STAGING_PANEL_PLACEMENT } from '../common/staging/stagingPlacement'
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
import { useEventCardTransportGainInfo, useGrantedUnitOffers } from '../../live/liveReact'
import type { GrantedUnitOffer } from '../../live/grantedUnits'
import { EVENT_CARD_SURFACE_ATTR } from '../../live/hud/eventCardSurfaces'
import { setupTileCamera } from '../setup/setupTileFraming'
import { resolveSceneDropTarget } from '../../live/sceneDrop'
import { confirmEventCardTransportGain, liveModeActive } from '../../live/liveGestures'
import type { EventCardTransportGainInfo } from '../../live/liveGestures'
import { useEventCardPlayStore } from '../../live/hud/eventCardPlayStore'
// ── [ — pointer sessions] ──
import { beginPointerSession } from '../common/dnd/pointerSession'
import { cancelPlacementDrag } from '../build/placementDrag'
import './EventCardStaging.css'

/**
 * Centre-TOP, on `SetupStaging`'s own `--hud-safe-top` anchor. The event-card tray occupies the
 * centre of the screen (`EventCardTray.css`), so the staging area sits above it rather than over
 * it. The two staging surfaces can never be mounted at once — one is Setup, the other
 * Regrouping.
 */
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
  // Filtered to ids this repo actually ships a model for — an unrecognised id contributes
  // nothing rather than a plausible-looking wrong unit.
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

// The transport-gift tile. Own section, appended below `GrantedUnitTile` above.

/**
 * The one transport tile — see this file's header for why there is at most one, never a
 * per-branch list the way units get. `onPress` only forwards the raw event: the drag lifecycle
 * (a single `pointerup` listener, no ghost) lives in the parent, exactly like
 * `GrantedUnitTile`'s own.
 */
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
        <ModelView
          kind="transport"
          race={visuals.race}
          color={visuals.color}
          leaderSlug={visuals.leaderSlug}
        />
      }
    >
      {/* Only the multi-route case (Invasion Preparation) ever shows progress — a count===1 gain
          submits on the one drop, so there is never a "0/1" to display (`liveGestures.ts`'s own
          `submitEventCardTransportDrop` doc comment). */}
      {info.offer.count > 1 && (
        <span className="event-card-staging__tile-status">
          {info.pickedCount} of {info.offer.count} picked
        </span>
      )}
    </StagingTile>
  )
}

/**
 * The compose-then-confirm control — Invasion Preparation's two-route case only
 * (`info.offer.count > 1`; the parent gates rendering this at all on that same fact).
 */
function ConfirmTransportGainRow({ info }: { info: EventCardTransportGainInfo }) {
  return (
    <button
      type="button"
      className="event-card-staging__confirm"
      disabled={!info.canConfirm}
      onClick={confirmEventCardTransportGain}
    >
      Confirm {info.pickedCount} of {info.offer.count}
    </button>
  )
}

export function EventCardStaging() {
  const offers = useGrantedUnitOffers()
  const transportInfo = useEventCardTransportGainInfo()

  const onTilePointerDown = useCallback(
    (offer: GrantedUnitOffer, e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return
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
      // The abort path: `cancelPlacementDrag` is the shared release's PREAMBLE only (end the
      // drag, clear the ground ref, drop the highlight) without the `drag.kind` dispatch — so no
      // `resolveSceneDropTarget`, no `target.onDrop`, no `PlayEventCard` submitted. The tile
      // itself needs no restoring on either path: it is a `legal`-derived READ, so it simply
      // keeps rendering.
      const onCancel = () => {
        cancelPlacementDrag()
      }
      beginPointerSession(e.currentTarget, e.pointerId, { onMove, onUp, onCancel })
    },
    [],
  )

  // The transport tile's own press. No ghost, no `pointermove` tracking — unlike the unit gift's
  // `BuildPlacementLayer` ghost, there is nothing here to animate.
  const onTransportTilePointerDown = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.stopPropagation()

    const payload = { kind: 'grantedTransport' as const, id: 'transport' }
    const onUp = (ev: PointerEvent) => {
      if (!liveModeActive()) return
      const resolution = resolveSceneDropTarget(payload, ev.clientX, ev.clientY)
      // `resolution.target.onDrop` is `RouteMarkers.tsx`'s own `RouteDropTarget` — the SAME
      // commit path a real Setup transport drop resolves to, for its own kind.
      resolution?.target.onDrop(payload)
    }
    // This press tracks nothing between down and up, so `onMove` is genuinely empty and
    // `onCancel` has nothing to undo.
    beginPointerSession(e.currentTarget, e.pointerId, {
      onMove: () => {},
      onUp,
      onCancel: () => {},
    })
  }, [])

  // The one self-gate: no selected card, no `GainUnitsChoice` on offer for it, AND no
  // `GainTransportsChoice` session active, means there is nothing to stage.
  if (offers.length === 0 && !transportInfo) return null

  // Worded to cover whichever of the two staged kinds is actually present — Invasion Preparation
  // can offer BOTH a unit tile and the transport tile at once ("pick either").
  const hint =
    offers.length > 0 && transportInfo
      ? 'Drag it onto the map.'
      : transportInfo
        ? 'Drag it onto a route on the map.'
        : 'Drag it onto an area on the map.'

  return (
    <Modal
      open
      onClose={() => {
        /**
         * *"Clicking the cross before dragging and dropping the transport should do the same as
         * 'cancel choose a different event card'."*
         *
         * ⚠ REVERSES this handler's previous contract, which was a deliberate no-op copied from
         * `SetupStaging.tsx` on the reasoning that *"a working close would strand the player
         * with no way to bring it back."*
         */
        useEventCardPlayStore.getState().clearSelection()
      }}
      ariaLabel="Event card — staging"
      placement={STAGING_PANEL_PLACEMENT}
      dismissOnClickAway={false}
      dismissOnEscape={false}
    >
      {/* See `live/hud/eventCardSurfaces.ts`. */}
      <div className="event-card-staging" {...{ [EVENT_CARD_SURFACE_ATTR]: '' }}>
        <div className="event-card-staging__header">
          <h2 className="event-card-staging__title">Place what the card gives you</h2>
          {/* *"in the staging area there is the cross button and a back button in the top right. */}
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
        {/*
         * Invasion Preparation's two-route case only — see `ConfirmTransportGainRow`'s own doc
         * comment for why a count===1 gain never renders it.
         */}
        {transportInfo && transportInfo.offer.count > 1 && (
          <ConfirmTransportGainRow info={transportInfo} />
        )}
      </div>
    </Modal>
  )
}
