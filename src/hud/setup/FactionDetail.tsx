/**
 * FactionDetail — the Setup picker's right-hand pane: everything about the ONE faction the roster
 * points at, at a size that is actually readable. Portrait, leader, race, blurb, the faction
 * ability, and then the thing that differs by ruleset:
 *  - base game: the Faction Sheet's starting forces (`Catalog.startingForces`, `GAL-BG-140`/`150`);
 *  - Brood War: the faction's three Stage I Leadership cards — the real scanned faces, through
 *    `LeadershipCard`/`<Card>` (hover one to read it, or hold it on a touchscreen: the enlarged
 *    card then stays put until the next tap — `LeadershipCard.tsx`'s header) — `Catalog.leadershipCards`,
 *    `LEAD-BW-060`: the starting forces are printed on the card chosen later, so the sheet's line
 *    would be a lie here and is not shown.
 * PURE PRESENTATION — `model` is `factionPickerModel.ts`'s, the deck is `leadershipDeckModel.ts`'s,
 * the button label is `factionPickerFlow.ts`'s; this file decides nothing.
 *
 * The primary button is the commit ("Play as <Leader>"). Pointing at a tile and pressing this
 * button are the two deliberate steps — there is no further confirm dialog: choosing a faction is
 * irreversible, and the two-step (pick, then press a button that names what it does) IS the
 * confirmation, the pattern every lobby screen uses.
 */
import type { CSSProperties } from 'react'
import type { Catalog } from '../../engine/types'
import type { FactionCardModel } from './factionPickerModel'
import { factionActionLabel } from './factionPickerFlow'
import { leadershipDeck } from './leadershipDeckModel'
import { LeadershipCard } from './LeadershipCard'

function raceLabel(race: string): string {
  return race.charAt(0).toUpperCase() + race.slice(1)
}

export interface FactionDetailProps {
  model: FactionCardModel
  catalog: Catalog
  broodWar: boolean
  /** Rendered width of one preview card (`leadershipCardSizes.ts`), computed by the caller. */
  previewCardWidth: number
  myTurn: boolean
  localPlayerId: string
  /** True while this faction's own submit is in flight — disables the button against a double tap. */
  submitting: boolean
  onChoose: () => void
}

export function FactionDetail({
  model,
  catalog,
  broodWar,
  previewCardWidth,
  myTurn,
  localPlayerId,
  submitting,
  onChoose,
}: FactionDetailProps) {
  const canChoose = model.choosable && myTurn && !submitting
  const deck = broodWar ? leadershipDeck(catalog, model.faction, 'I') : undefined
  const takenLine =
    model.takenBy === undefined
      ? undefined
      : model.takenBy === localPlayerId
        ? 'Your faction'
        : `Taken by ${model.takenBy}`

  return (
    <section
      className={`faction-detail${model.takenBy !== undefined ? ' faction-detail--taken' : ''}`}
      style={{ '--faction-detail-accent': model.accent } as CSSProperties}
      aria-labelledby="faction-detail-title"
    >
      <div className="faction-detail__hero">
        <div className="faction-detail__portrait">
          {model.portraitUrl ? (
            <img src={model.portraitUrl} alt={model.leaderName} />
          ) : (
            <div className="faction-detail__portrait-placeholder">[PLACEHOLDER]</div>
          )}
        </div>
        <div className="faction-detail__intro">
          <p className="faction-detail__eyebrow">
            <span>{raceLabel(model.race)}</span>
            {takenLine && <span className="faction-detail__taken">{takenLine}</span>}
          </p>
          <h2 id="faction-detail-title" className="faction-detail__leader">
            {model.leaderName}
          </h2>
          <p className="faction-detail__blurb">{model.blurb}</p>
          <p className="faction-detail__ability">
            <span className="faction-detail__ability-label">Faction ability</span>
            {model.ability}
          </p>
        </div>
      </div>

      <div className="faction-detail__section">
        {broodWar ? (
          <>
            <h3 className="faction-detail__section-title">Stage I Leadership cards</h3>
            <p className="faction-detail__section-note">
              Brood War: your starting forces are printed on the Stage I card you choose once every
              faction is picked. Hover a card to read it, or press and hold — it stays open until
              you tap anywhere else.
            </p>
            {deck === undefined ? (
              <p className="faction-detail__unavailable">Leadership cards unavailable</p>
            ) : (
              <div
                className="faction-detail__deck"
                role="list"
                aria-label={`${model.leaderName}'s Stage I Leadership cards`}
              >
                {deck.map((card) => (
                  <div role="listitem" key={card.key} className="faction-detail__deck-item">
                    <LeadershipCard
                      model={card}
                      accent={model.accent}
                      width={previewCardWidth}
                      caption="name"
                    />
                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
          <>
            <h3 className="faction-detail__section-title">Starting forces</h3>
            {model.startingUnits === undefined ? (
              <p className="faction-detail__unavailable">Starting forces unavailable</p>
            ) : (
              <ul className="faction-detail__forces">
                {model.startingUnits.map((u) => (
                  <li key={u.name} className="faction-detail__force">
                    <b>{u.count}×</b> {u.name}
                  </li>
                ))}
                {model.startingWorkers !== undefined && (
                  <li className="faction-detail__force faction-detail__force--meta">
                    <b>{model.startingWorkers}</b> workers
                  </li>
                )}
                {model.startingTransports !== undefined && (
                  <li className="faction-detail__force faction-detail__force--meta">
                    <b>{model.startingTransports}</b> transport
                    {model.startingTransports === 1 ? '' : 's'}
                  </li>
                )}
              </ul>
            )}
          </>
        )}
      </div>

      <div className="faction-detail__actions">
        <button
          type="button"
          className="faction-picker__action"
          disabled={!canChoose}
          onClick={canChoose ? onChoose : undefined}
        >
          {submitting ? 'Choosing…' : factionActionLabel(model, myTurn)}
        </button>
      </div>
    </section>
  )
}
