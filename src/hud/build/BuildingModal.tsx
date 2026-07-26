/**
 * Right-anchored building modal content (rendered inside a reusable `<Modal>` by `BuildOverlay`).
 *
 * **Mock mode** (unchanged from before Iteration 5): a single page — the two flat purchases
 * (worker/transport) up top, then Units with a three-way TRACK selector below. Selecting a track
 * and dragging a tile mutates only the local `buildStore`, never the game state or the server — a
 * client-only prototype.
 *
 * **Live mode (Iteration 5, Stream 8 part B — doc 09 §1/§2)**: the SAME modal now walks the Build
 * order's three sub-steps, one page at a time, driven by `useBuildPage()` (`Frame.BuildFrame.step`,
 * never a local counter — see `BuildOverlay.tsx`'s header):
 *   - `UNITS` (or no page derived yet — see below) → the content above, unchanged.
 *   - `UPGRADES` → `BuildingsModulesPage`, a placeholder seam for doc 09 §3 (owned by a different
 *     stream: the Buildings/Modules tile content + drag-out-to-purchase gesture).
 *   - `BASE` → `BasePage`, a placeholder seam for doc 09 §4 (owned by a different stream: the Base
 *     tile + drag-to-area placement).
 * A `Next step` button sits at the bottom of every page (§2): it submits whatever `PassBuildStep`
 * `legal-commands` currently offers, VERBATIM, via `submitPassBuildStep` — never constructed here.
 * Disabled (not hidden) when none is offered (`useCanPassBuildStep`). Clicking it does NOT advance
 * this component's own state — the page moves only once the next re-seed lands and `useBuildPage()`
 * recomputes; a rejection surfaces through the usual `LiveToasts` path with the page unchanged.
 *
 * **Mock mode gate (doc 09 §8)**: the Next-step button and the page router both key off `live`
 * (`useIsLiveMode()`, checked HERE at the component entry, not inferred from `page` being non-null)
 * — mock mode has no `BuildFrame`/`legal` list at all, so it renders exactly what it always has,
 * with no button.
 */
import type { Race } from '../../engine/types'
import type { BuildingTrack } from '../../engine/types'
import type { LeaderSlug } from '../../state/factions'
import { useIsLiveMode, useBuildPage, useCanPassBuildStep } from '../../live/liveReact'
import { submitPassBuildStep } from '../../live/liveGestures'
import { buildingMarkerFrontArt, factionWorkerIconArt, transportIconArt } from './buildAssets'
import { buildingMarkerFile } from './buildTrackIcons'
import { ImageTile } from './ImageTile'
import { ModelTile } from './ModelTile'
import { useBuildStore } from './buildStore'

/** One track's marker in the tab strip. The selected marker renders large/highlighted; the two
 *  others render small + greyed and select their track on click. The image is the PROCESSED
 *  front-face-only icon (`buildingMarkerFrontArt` — see `scripts/buildArtCrop.mjs`), not the raw
 *  two-sided scan: rendering the raw jpg here used to show a doubled trapezoid (front+back
 *  stacked) at a tiny, letterboxed size (item 3). The text label is kept regardless — it names
 *  the track, which the art alone doesn't (three buildings can look similar at a glance). */
function TrackTab({
  track,
  leaderSlug,
  selected,
  onSelect,
}: {
  track: BuildingTrack
  leaderSlug: LeaderSlug
  selected: boolean
  onSelect: () => void
}) {
  const file = buildingMarkerFile(track.buildingName)
  return (
    <button
      type="button"
      className={`build-track-tab${selected ? ' build-track-tab--selected' : ''}`}
      aria-pressed={selected}
      onClick={onSelect}
      title={track.buildingName}
    >
      {file ? (
        <img
          className="build-track-tab__icon"
          src={buildingMarkerFrontArt(leaderSlug, file)}
          alt=""
          draggable={false}
        />
      ) : (
        <span className="build-track-tab__icon build-track-tab__icon--placeholder" aria-hidden="true" />
      )}
      <span className="build-track-tab__name">{track.buildingName}</span>
    </button>
  )
}

/** Page 1 — Units: the two flat purchases (worker/transport) up top, then the three-way
 *  track-tab selector with the selected track's buildable units below. Rendered in mock mode
 *  ALWAYS, and in live mode whenever the derived page is `UNITS` (or no page has been derived yet
 *  — see `BuildingModal`'s own body for why that's the safe default rather than a special state). */
function UnitsPage({
  race,
  color,
  leaderSlug,
  tracks,
}: {
  race: Race
  color: string
  leaderSlug: LeaderSlug
  tracks: BuildingTrack[]
}) {
  const selectedTrackIndex = useBuildStore((s) => s.selectedTrackIndex)
  const selectTrack = useBuildStore((s) => s.selectTrack)

  const selected = Math.min(selectedTrackIndex, Math.max(tracks.length - 1, 0))
  const selectedTrack = tracks[selected]
  // The two OTHER tracks, in index order, flanking the selected one (left, then right).
  const others = tracks.map((_, i) => i).filter((i) => i !== selected)
  const [leftIdx, rightIdx] = [others[0], others[1]]

  return (
    <>
      {/* TOP: worker + transport flat purchases — processed marker icons, not 3D models. */}
      <div className="build-modal__flat">
        <ImageTile kind="worker" label="Worker" color={color} src={factionWorkerIconArt(leaderSlug)} />
        <ImageTile kind="transport" label="Transport" color={color} src={transportIconArt(leaderSlug)} />
      </div>

      <div className="build-modal__divider" />

      {/* BODY: units, with the three-way track selector on top. */}
      <div className="build-modal__units">
        <h3 className="build-modal__subtitle">Units</h3>

        <div className="build-track-tabs">
          {leftIdx !== undefined && tracks[leftIdx] ? (
            <TrackTab
              track={tracks[leftIdx]}
              leaderSlug={leaderSlug}
              selected={false}
              onSelect={() => selectTrack(leftIdx)}
            />
          ) : (
            <span className="build-track-tab build-track-tab--empty" aria-hidden="true" />
          )}

          {selectedTrack && (
            <TrackTab track={selectedTrack} leaderSlug={leaderSlug} selected onSelect={() => selectTrack(selected)} />
          )}

          {rightIdx !== undefined && tracks[rightIdx] ? (
            <TrackTab
              track={tracks[rightIdx]}
              leaderSlug={leaderSlug}
              selected={false}
              onSelect={() => selectTrack(rightIdx)}
            />
          ) : (
            <span className="build-track-tab build-track-tab--empty" aria-hidden="true" />
          )}
        </div>

        <div className="build-modal__unit-grid">
          {selectedTrack?.units.map((unit) => (
            <ModelTile
              key={unit.unitDefId}
              kind="unit"
              unitDefId={unit.unitDefId}
              label={unit.name}
              race={race}
              color={color}
              leaderSlug={leaderSlug}
            />
          ))}
          {selectedTrack && selectedTrack.units.length === 0 && (
            <p className="build-modal__empty">This track builds no units.</p>
          )}
        </div>
      </div>
    </>
  )
}

/** Page 2 — Buildings (top) and Modules (below). [PLACEHOLDER] — the tile content (from
 *  `liveStore.legal`'s `PurchaseBuildingOrModule` offers, never the catalog) and the drag-to-
 *  purchase gesture are doc 09 §3's scope, owned by a different stream. This body only carries the
 *  page router here so that page 2 renders SOMETHING truthful (not the Units content, which would
 *  misleadingly suggest units are still purchasable at this step) while that work lands. */
function BuildingsModulesPage() {
  return (
    <div className="build-modal__units">
      <h3 className="build-modal__subtitle">Buildings &amp; Modules</h3>
      <p className="build-modal__empty">
        TODO(doc 09 §3): buildings/modules tile content + drag-to-purchase, sourced from{' '}
        <code>legal-commands</code>&apos; offered <code>PurchaseBuildingOrModule</code>s.
      </p>
    </div>
  )
}

/** Page 3 — Base. [PLACEHOLDER] — the tile content and drag-to-area placement are doc 09 §4's
 *  scope, owned by a different stream. See `BuildingsModulesPage`'s own comment for why this is a
 *  distinct honest page rather than falling back to page 1's content. */
function BasePage() {
  return (
    <div className="build-modal__units">
      <h3 className="build-modal__subtitle">Base</h3>
      <p className="build-modal__empty">
        TODO(doc 09 §4): the base tile + drag-to-area placement (<code>BuildBase</code>).
      </p>
    </div>
  )
}

export function BuildingModal({
  race,
  color,
  leaderSlug,
  tracks,
}: {
  race: Race
  color: string
  leaderSlug: LeaderSlug
  tracks: BuildingTrack[]
}) {
  const live = useIsLiveMode()
  const page = useBuildPage()
  const canPass = useCanPassBuildStep()

  // Mock mode, and live mode with no page derived yet (never opened a BuildFrame, or one just
  // closed and the overlay hasn't re-rendered as closed yet) both render page 1 — composing the
  // cart is a client-only action unaffected by legality either way (doc 09 §1's derivation only
  // decides which of the THREE real steps is showing; it never invents a fourth "no order" page).
  const effectivePage = live && page !== null ? page : 'UNITS'

  return (
    <div className="build-modal">
      <h2 className="build-modal__title">Build</h2>

      {effectivePage === 'UNITS' && (
        <UnitsPage race={race} color={color} leaderSlug={leaderSlug} tracks={tracks} />
      )}
      {effectivePage === 'UPGRADES' && <BuildingsModulesPage />}
      {effectivePage === 'BASE' && <BasePage />}

      {/* [Iteration 5, doc 09 §2] Live-only (§8) — mock mode has no PassBuildStep to submit, so no
          button exists there at all, gated on `live` here at the component entry rather than on
          `canPass` alone (a disabled-but-present button is the doc's own "disabled, not hidden"
          rule — but that rule is scoped to LIVE mode; mock mode never had a step to pass). */}
      {live && (
        <div className="build-modal__next-step">
          <p className="build-modal__next-step-hint">
            Advancing clears the parking space and un-stages any workers — nothing carries between
            Build steps.
          </p>
          <button
            type="button"
            className="build-modal__next-step-button"
            disabled={!canPass}
            onClick={() => submitPassBuildStep()}
          >
            Next step
          </button>
        </div>
      )}
    </div>
  )
}
