/**
 * StartingPlanetSelect — Emperor Arcturus I's own screen, opened after the card is picked: the
 * starting planets, seen as the tokens they are. With none picked they are drawn at random. Who gets
 * the first player token is the next screen (`FirstPlayerSelect.tsx`).
 */
import type { Catalog } from '../../engine/types'
import { planetId } from '../../engine/types'
import type { ArcturusOptions } from '../../live/leadershipResolution'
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
  onBack: () => void
  onNext: () => void
}

export function StartingPlanetSelect({
  eyebrow,
  catalog,
  options,
  value,
  onChange,
  ready,
  onBack,
  onNext,
}: StartingPlanetSelectProps) {
  const { picks } = options
  const picked = value.planets.map((id) => options.planets.find((p) => p.id === id)?.name ?? id)
  const prompt =
    picked.length === 0
      ? { title: 'No planets picked', detail: `Pick ${picks}, or draw them at random.` }
      : {
          title: picked.join(', ').replace(/, ([^,]*)$/, ' and $1'),
          detail:
            picked.length < picks
              ? `Pick ${picks - picked.length} more.`
              : 'Next: who gets the first player token.',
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
      <PickerBar title={prompt.title} detail={prompt.detail} active>
        <div className="picker-bar__actions">
          <button type="button" className="picker-bar__secondary" onClick={onBack}>
            Back
          </button>
          <button
            type="button"
            className="faction-picker__action"
            disabled={!ready}
            onClick={onNext}
          >
            {picked.length === 0 ? 'Draw at random' : 'Next'}
          </button>
        </div>
      </PickerBar>
    </div>
  )
}
