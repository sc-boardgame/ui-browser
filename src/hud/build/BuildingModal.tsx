/**
 * Right-anchored building modal content (rendered inside a reusable `<Modal>` by `BuildOverlay`).
 * Two sections, per the feature brief:
 *   TOP  — the two flat purchases, worker + transport, as side-by-side draggable 3D tiles.
 *   BODY — Units, with a three-way TRACK selector (one tab per building type): the selected
 *          track's building marker shown BIG in the middle, the other two SMALLER + greyed to its
 *          sides (click a side marker to select that track), and below it the selected track's
 *          buildable units as draggable 3D model tiles.
 *
 * Every tile is a `<ModelTile>` — a real 3D model, draggable into the parking space. This is a
 * client-only prototype: selecting a track and dragging a tile mutates only the local `buildStore`,
 * never the game state or the server.
 */
import type { Race } from '../../engine/types'
import type { BuildingTrack } from '../../engine/types'
import type { LeaderSlug } from '../../state/factions'
import { buildingMarkerArt } from './buildAssets'
import { buildingMarkerFile } from './buildTrackIcons'
import { ModelTile } from './ModelTile'
import { useBuildStore } from './buildStore'

/** One track's marker in the tab strip. The selected marker renders large/highlighted; the two
 *  others render small + greyed and select their track on click. The marker jpg is a git-lfs
 *  placeholder in this env (won't decode), so the building name is always shown as a text label
 *  too — legibility per the brief. */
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
        <img className="build-track-tab__icon" src={buildingMarkerArt(leaderSlug, file)} alt="" draggable={false} />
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

      {/* TOP: worker + transport flat purchases. */}
      <div className="build-modal__flat">
        <ModelTile kind="worker" label="Worker" race={race} color={color} />
        <ModelTile kind="transport" label="Transport" race={race} color={color} />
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
