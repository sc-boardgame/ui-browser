/**
 * HeroStaging — the staging area a pending hero is placed from. When the server is waiting for
 * the viewer to put a hero on the board (a revealed Stage II hero card, `PlaceHero`,
 * `HERO-BW-020`), or offers Torrasque's end-of-Regrouping respawn (`RespawnHero` /
 * `DeclineHeroRespawn`, `HERO-BW-030`), this panel shows the hero's figure standing on its hero
 * token. The player drags it onto a highlighted area of the map; Torrasque's respawn also gets a
 * Decline button.
 *
 * Built exactly like `hud/event/EventCardStaging.tsx`'s unit-gift tile:
 *  - **Open is emergent.** Mounted unconditionally by `HudOverlay.tsx`, it renders `null` unless
 *    `legal` offers a hero placement or the respawn decline (`live/heroPlacement.ts`).
 *  - **One drag, one drop, one submit.** The press writes a `'hero'` `PlacementDrag`; the shared
 *    `releasePlacementDrag` resolves the release against `AreaMarkers`' drop targets, whose
 *    `onDrop` submits the one legal command for that area (or opens the chooser when the engine
 *    offers a choice of own unit to destroy to free the figure, `HERO-BW-050`).
 *  - **Nothing to roll back.** The tile is a `legal`-derived read: a miss or a rejection leaves it
 *    in place because `legal` still offers it.
 */
import { useCallback } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { Modal } from '../common/Modal'
import type { ModalPlacement } from '../common/Modal'
import { StagingTile } from '../common/staging/StagingTile'
import { ModelView } from '../build/buildModels'
import { useSetupPieceVisuals } from '../setup/setupPieceVisuals'
import {
  cancelPlacementDrag,
  releasePlacementDrag,
  trackPlacementGround,
} from '../build/placementDrag'
import { beginPointerSession } from '../common/dnd/pointerSession'
import { usePlacementStore } from '../../state/placementStore'
import { heroTokenArtForLeader } from '../../state/factions'
import { useHeroPlacementOffer } from '../../live/liveReact'
import { submitDeclineHeroRespawn } from '../../live/liveGestures'
import type { HeroPlacementOffer } from '../../live/heroPlacement'
import '../event/EventCardStaging.css'
import './HeroStaging.css'

/** Centre-top, the same anchor the event-card staging area uses. */
const HERO_STAGING_PLACEMENT: ModalPlacement = {
  top: 'var(--hud-safe-top)',
  left: '50%',
  transform: 'translateX(-50%)',
  width: 'fit-content',
  maxWidth: 'min(760px, 82vw)',
  height: 'auto',
}

function hintFor(offer: HeroPlacementOffer): string {
  if (!offer.placeable) return 'No area can take the hero right now'
  return offer.mode === 'respawn'
    ? 'Drag onto an area with your base or Overmind installation'
    : 'Drag onto a friendly area of the map'
}

export function HeroStaging() {
  const offer = useHeroPlacementOffer()
  const visuals = useSetupPieceVisuals()

  const onTilePointerDown = useCallback(
    (_payload: unknown, e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 || !offer?.placeable) return
      e.stopPropagation()
      usePlacementStore.getState().startDrag({
        kind: 'hero',
        label: offer.name,
        unitDefId: offer.figure,
        origin: { x: e.clientX, y: e.clientY },
      })
      trackPlacementGround(e.clientX, e.clientY)
      beginPointerSession(e.currentTarget, e.pointerId, {
        onMove: (ev: PointerEvent) => trackPlacementGround(ev.clientX, ev.clientY),
        onUp: (ev: PointerEvent) => {
          void releasePlacementDrag(ev.clientX, ev.clientY)
        },
        onCancel: () => cancelPlacementDrag(),
      })
    },
    [offer],
  )

  if (!offer) return null

  const title = offer.mode === 'respawn' ? `${offer.name} returns` : `Place ${offer.name}`

  return (
    <Modal
      open
      // A pending hero must be placed (the engine won't advance Regrouping until it is), so the
      // panel can't be dismissed; Torrasque's respawn is refused with its own Decline button.
      onClose={() => {}}
      ariaLabel="Hero — staging"
      placement={HERO_STAGING_PLACEMENT}
      dismissOnClickAway={false}
      dismissOnEscape={false}
      showClose={false}
    >
      <div className="event-card-staging hero-staging">
        <div className="event-card-staging__header">
          <h2 className="event-card-staging__title">{title}</h2>
        </div>
        <p className="event-card-staging__hint">{hintFor(offer)}</p>
        <div className="event-card-staging__tiles">
          <StagingTile
            className={`event-card-staging__tile${offer.placeable ? '' : ' hero-staging__tile--inert'}`}
            canvasClassName="event-card-staging__tile-canvas"
            labelClassName="event-card-staging__tile-label"
            label={offer.name}
            ariaLabel={offer.placeable ? `Drag ${offer.name} onto an area on the map` : offer.name}
            payload={offer}
            onPress={offer.placeable ? onTilePointerDown : undefined}
            model={
              offer.figure === undefined ? undefined : (
                <ModelView
                  kind="unit"
                  unitDefId={offer.figure}
                  race={visuals.race}
                  color={visuals.color}
                  leaderSlug={visuals.leaderSlug}
                  heroTokenArt={heroTokenArtForLeader(visuals.leaderSlug)}
                />
              )
            }
          />
        </div>
        {offer.canDecline && (
          <button
            type="button"
            className="event-card-staging__confirm"
            onClick={() => void submitDeclineHeroRespawn()}
          >
            Decline respawn
          </button>
        )}
      </div>
    </Modal>
  )
}
