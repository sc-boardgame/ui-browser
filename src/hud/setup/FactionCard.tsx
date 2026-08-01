/**
 * FactionCard — one card of the six-card faction row (iteration7 doc 02 §1). PURE PRESENTATION:
 * every fact it renders arrives via `model` (`factionPickerModel.ts`'s `FactionCardModel`) or
 * `onChoose`; it decides nothing about legality, taken-ness, or copy — see that module's own doc
 * comment for where each fact comes from. No DOM test for this component (hookup guide §4.4/doc
 * 02 §8) — every decision worth testing already lives in the pure model.
 *
 * Layout (the ask, doc 02 §1 / open item O1): top 2/3 portrait, then race (small) + faction leader
 * name (big) centred, then the remaining 1/3 body — blurb, starting units/workers/transports,
 * ability, and (when taken) the taken-by marker. O1's six-across-at-1280px call: shrink body text
 * via `clamp()` rather than let the row wrap to two lines (`FactionPicker.css`'s own comment has
 * the exact clamp values) — the row staying one row is the design the ask fixes.
 *
 * Never renders a broken `<img>` (hookup guide §1.4): `model.portraitUrl === undefined` renders
 * the `[PLACEHOLDER]` block instead of a guessed path.
 */
import type { CSSProperties } from 'react'
import type { FactionCardModel } from './factionPickerModel'
import './FactionCard.css'

function raceLabel(race: string): string {
  return race.charAt(0).toUpperCase() + race.slice(1)
}

function startingForcesLine(model: FactionCardModel): string {
  if (model.startingWorkers === undefined || model.startingTransports === undefined) {
    return 'Starting forces unavailable'
  }
  return `${model.startingWorkers} workers, ${model.startingTransports} transport`
}

export function FactionCard({ model, onChoose }: { model: FactionCardModel; onChoose: () => void }) {
  const classes = [
    'faction-card',
    model.takenBy !== undefined && 'faction-card--taken',
    model.choosable && 'faction-card--choosable',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div
      className={classes}
      style={{ '--faction-card-accent': model.accent } as CSSProperties}
      onClick={model.choosable ? onChoose : undefined}
      role={model.choosable ? 'button' : undefined}
      tabIndex={model.choosable ? 0 : undefined}
      onKeyDown={
        model.choosable
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') onChoose()
            }
          : undefined
      }
    >
      <div className="faction-card__portrait">
        {model.portraitUrl ? (
          <img src={model.portraitUrl} alt={model.leaderName} />
        ) : (
          <div className="faction-card__portrait-placeholder">[PLACEHOLDER]</div>
        )}
      </div>
      <div className="faction-card__body">
        <p className="faction-card__race">{raceLabel(model.race)}</p>
        <p className="faction-card__leader">{model.leaderName}</p>
        <p className="faction-card__blurb">{model.blurb}</p>
        <p className="faction-card__stat-line">
          {model.startingUnits === undefined
            ? 'Starting units unavailable'
            : model.startingUnits.map((u) => `${u.count}x ${u.name}`).join(', ')}
        </p>
        <p className="faction-card__stat-line">{startingForcesLine(model)}</p>
        <p className="faction-card__ability">{model.ability}</p>
        {model.takenBy !== undefined && <p className="faction-card__taken">Taken by {model.takenBy}</p>}
      </div>
    </div>
  )
}
