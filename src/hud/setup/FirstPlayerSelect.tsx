/**
 * FirstPlayerSelect — the last screen of Emperor Arcturus I, after his planets: who gets the first
 * player token. Optional: it starts on whoever holds the token now.
 */
import type { ArcturusOptions } from '../../live/leadershipResolution'
import { playerNameFrom, usePlayerNamesStore } from '../../state/playerNames'
import { FIRST_PLAYER_ART } from '../left/playerCardArt'
import type { FactionCardModel } from './factionPickerModel'
import type { ArcturusEditorState } from './leadershipChoiceModel'
import { PickerBar } from './PickerBar'
import { PickerHeader } from './PickerHeader'
import './StartingPlanetSelect.css'

export interface FirstPlayerSelectProps {
  eyebrow: string
  factions: readonly FactionCardModel[]
  options: ArcturusOptions
  value: ArcturusEditorState
  onChange: (next: ArcturusEditorState) => void
  submitting: boolean
  onBack: () => void
  onConfirm: () => void
}

export function FirstPlayerSelect({
  eyebrow,
  factions,
  options,
  value,
  onChange,
  submitting,
  onBack,
  onConfirm,
}: FirstPlayerSelectProps) {
  const names = usePlayerNamesStore((s) => s.names)
  const firstPlayer = value.newFirstPlayer ?? options.firstPlayer
  const title =
    firstPlayer === null
      ? 'Pick a player'
      : `${playerNameFrom(names, firstPlayer)} ${value.newFirstPlayer === null ? 'keeps' : 'gets'} the first player token`

  return (
    <div className="leadership-select planet-select">
      <PickerHeader
        eyebrow={eyebrow}
        title="Who gets the first player token?"
        detail="The first player places the first planet and the first order."
      />
      <div className="planet-select__grid" role="group" aria-label="First player">
        {options.seats.map((seat) => {
          const faction = factions.find((f) => f.takenBy === seat)
          const selected = seat === firstPlayer
          return (
            <button
              key={seat}
              type="button"
              className="planet-select__planet first-player-select__seat"
              aria-pressed={selected}
              onClick={() =>
                onChange({ ...value, newFirstPlayer: seat === options.firstPlayer ? null : seat })
              }
            >
              {faction?.portraitUrl && <img src={faction.portraitUrl} alt="" draggable={false} />}
              {selected && (
                <img
                  className="first-player-select__token"
                  src={FIRST_PLAYER_ART}
                  alt=""
                  draggable={false}
                />
              )}
              <span className="planet-select__name">
                {playerNameFrom(names, seat)}
                {faction && (
                  <span className="first-player-select__leader">{faction.leaderName}</span>
                )}
              </span>
            </button>
          )
        })}
      </div>
      <PickerBar title={title} detail="This is final." active>
        <div className="picker-bar__actions">
          <button
            type="button"
            className="picker-bar__secondary"
            disabled={submitting}
            onClick={onBack}
          >
            Back
          </button>
          <button
            type="button"
            className="faction-picker__action"
            disabled={submitting}
            onClick={onConfirm}
          >
            {submitting ? 'Confirming…' : 'Confirm'}
          </button>
        </div>
      </PickerBar>
    </div>
  )
}
