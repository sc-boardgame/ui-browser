/**
 * StartingPlanetSelect — Emperor Arcturus I's own screen, opened after the card is picked: the
 * starting planets, seen as the tokens they are, and who gets the first-player token. Both are
 * optional: with no planet picked they are drawn at random.
 */
import type { Catalog } from '../../engine/types'
import { planetId } from '../../engine/types'
import type { ArcturusOptions } from '../../live/leadershipResolution'
import { playerNameFrom, usePlayerNamesStore } from '../../state/playerNames'
import { toggleStartingPlanet, type ArcturusEditorState } from './leadershipChoiceModel'
import { PickerBar } from './PickerBar'
import { PickerHeader } from './PickerHeader'
import './StartingPlanetSelect.css'

export interface StartingPlanetSelectProps {
  eyebrow: string
  catalog: Catalog
  options: ArcturusOptions
  value: ArcturusEditorState
  onChange: (next: ArcturusEditorState) => void
  /** False while the picks are incomplete. */
  ready: boolean
  submitting: boolean
  onBack: () => void
  onConfirm: () => void
}

export function StartingPlanetSelect({
  eyebrow,
  catalog,
  options,
  value,
  onChange,
  ready,
  submitting,
  onBack,
  onConfirm,
}: StartingPlanetSelectProps) {
  const names = usePlayerNamesStore((s) => s.names)
  const { picks } = options
  const picked = value.planets.map((id) => options.planets.find((p) => p.id === id)?.name ?? id)
  const firstPlayer = value.newFirstPlayer ?? options.firstPlayer
  const prompt =
    picked.length === 0
      ? { title: 'No planets picked', detail: `Pick ${picks}, or draw them at random.` }
      : {
          title: picked.join(', ').replace(/, ([^,]*)$/, ' and $1'),
          detail: picked.length < picks ? `Pick ${picks - picked.length} more.` : 'This is final.',
        }

  return (
    <div className="leadership-select planet-select">
      <PickerHeader
        eyebrow={eyebrow}
        title={`Pick your ${picks} starting planets`}
        detail="Secret until everyone has chosen."
      />
      <div className="planet-select__grid" role="group" aria-label="Starting planets">
        {options.planets.map((p) => {
          const art = catalog.planetsMeta[planetId(p.uiId)]?.faceArt
          const selected = value.planets.includes(p.id)
          return (
            <button
              key={p.id}
              type="button"
              className="planet-select__planet"
              aria-pressed={selected}
              onClick={() =>
                onChange({ ...value, planets: toggleStartingPlanet(value.planets, p.id, picks) })
              }
            >
              {art && <img src={art} alt="" draggable={false} />}
              <span className="planet-select__name">{p.name}</span>
            </button>
          )
        })}
      </div>
      <div className="planet-select__first" role="group" aria-label="First player">
        <span className="planet-select__first-label">First player</span>
        {options.seats.map((seat) => (
          <button
            key={seat}
            type="button"
            className="planet-select__seat"
            aria-pressed={seat === firstPlayer}
            onClick={() =>
              onChange({ ...value, newFirstPlayer: seat === options.firstPlayer ? null : seat })
            }
          >
            {playerNameFrom(names, seat)}
          </button>
        ))}
      </div>
      <PickerBar title={prompt.title} detail={prompt.detail} active>
        <div className="planet-select__actions">
          <button
            type="button"
            className="planet-select__back"
            disabled={submitting}
            onClick={onBack}
          >
            Back
          </button>
          <button
            type="button"
            className="faction-picker__action"
            disabled={!ready || submitting}
            onClick={onConfirm}
          >
            {submitting ? 'Confirming…' : picked.length === 0 ? 'Draw at random' : 'Confirm'}
          </button>
        </div>
      </PickerBar>
    </div>
  )
}
