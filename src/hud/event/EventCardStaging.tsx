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
import { useGrantedUnitOffers } from '../../live/liveReact'
import type { GrantedUnitOffer } from '../../live/grantedUnits'
import { EVENT_CARD_SURFACE_ATTR } from '../../live/hud/eventCardSurfaces'
import './EventCardStaging.css'

/** Centre-TOP, on `SetupStaging`'s own `--hud-safe-top` anchor (see that component's header for why
 *  a literal `top` is wrong under the TopBar). The event-card tray occupies the centre of the
 *  screen (`EventCardTray.css`), so the staging area sits above it rather than over it. The two
 *  staging surfaces can never be mounted at once — one is Setup, the other Regrouping. */
const EVENT_STAGING_PLACEMENT: ModalPlacement = {
  top: 'var(--hud-safe-top)',
  left: '50%',
  transform: 'translateX(-50%)',
  width: 'min(760px, 82vw)',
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

export function EventCardStaging() {
  const offers = useGrantedUnitOffers()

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
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        // The shared release: ends the drag, clears the ground ref, then dispatches on `drag.kind`
        // to `releaseGrantedUnitPlacement`. Nothing here needs its answer — there is no cart entry
        // to restore on a rejection.
        void releasePlacementDrag(ev.clientX, ev.clientY)
      }
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
    },
    [],
  )

  // The one self-gate: no selected card, or no `GainUnitsChoice` on offer for it, means there is
  // nothing to stage. Unconditionally the case outside live mode (`useGrantedUnitOffers` returns
  // empty there), so mock mode mounts nothing new — the same inherited honesty gate every sibling
  // surface in `HudOverlay` has.
  if (offers.length === 0) return null

  return (
    <Modal
      open
      onClose={() => {
        // Genuine no-op, exactly as in `SetupStaging.tsx`: this surface has no manual open
        // affordance — its whole visibility is server-driven through `legal` — so a working close
        // would strand the player with no way to bring it back. Deselecting the card in the tray is
        // the real "close", and it already works.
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
        <h2 className="event-card-staging__title">Staging</h2>
        <p className="event-card-staging__hint">Drag onto an area of the map</p>
        <div className="event-card-staging__tiles">
          {offers.map((offer) => (
            <GrantedUnitTile
              key={`${offer.cardId}-${offer.optionIndex}`}
              offer={offer}
              onPointerDown={onTilePointerDown}
            />
          ))}
        </div>
      </div>
    </Modal>
  )
}
