/**
 * Right-anchored building modal content (rendered inside a reusable `<Modal>` by `BuildOverlay`).
 * Two sections, per the feature brief:
 *   TOP  — the two flat purchases, worker + transport, as side-by-side draggable 3D tiles.
 *   BODY — Units, with a three-way TRACK selector (one tab per building type): the selected
 *          track's building marker shown BIG in the middle, the other two SMALLER + greyed to its
 *          sides (click a side marker to select that track), and below it the selected track's
 *          buildable units as draggable 3D model tiles.
 *
 * The worker/transport tiles are `<ImageTile>`s (a plain, draggable `<img>` of the processed
 * marker icon) — the brief names the *image assets* for those two, and a mini 3D `<Canvas>` per
 * tile is unnecessary GPU/context overhead in a modal that also hosts the parking `<Canvas>` and
 * sits over the map `<Canvas>`. The unit grid below keeps `<ModelTile>` — units genuinely have
 * models; worker/transport markers genuinely have flat art (see `ImageTile.tsx`'s own header).
 * This is a client-only prototype: selecting a track and dragging a tile mutates only the local
 * `buildStore`, never the game state or the server.
 */
import type { Race } from '../../engine/types'
import type { BuildingTrack } from '../../engine/types'
import type { LeaderSlug } from '../../state/factions'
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
  const selectedTrackIndex = useBuildStore((s) => s.selectedTrackIndex)
  const selectTrack = useBuildStore((s) => s.selectTrack)

  const selected = Math.min(selectedTrackIndex, Math.max(tracks.length - 1, 0))
  const selectedTrack = tracks[selected]
  // The two OTHER tracks, in index order, flanking the selected one (left, then right).
  const others = tracks.map((_, i) => i).filter((i) => i !== selected)
  const [leftIdx, rightIdx] = [others[0], others[1]]

  return (
    <div className="build-modal">
      <h2 className="build-modal__title">Build</h2>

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
    </div>
  )
}
