/**
 * Everything about the one faction the roster points at: leader, ability, and either the base
 * game's starting forces or, in Brood War, its Stage I Leadership cards (the forces are printed
 * on the card chosen later).
 */
import type { CSSProperties } from 'react'
import type { Catalog, Faction, ScenarioSummary } from '../../engine/types'
import { LEADER_NAME_BY_FACTION } from '../../state/factions'
import type { FactionCardModel } from './factionPickerModel'
import { leadershipDeck } from './leadershipDeckModel'
import { LeadershipCard } from './LeadershipCard'

function raceLabel(race: string): string {
  return race.charAt(0).toUpperCase() + race.slice(1)
}

/** Ability copy reads "Name — effect"; the name is set bold on its own. */
function splitAbility(ability: string): [string | null, string] {
  const at = ability.indexOf(' — ')
  if (at < 0) return [null, ability]
  const text = ability.slice(at + 3)
  return [ability.slice(0, at), text.charAt(0).toUpperCase() + text.slice(1)]
}

export interface FactionDetailProps {
  model: FactionCardModel
  catalog: Catalog
  broodWar: boolean
  scenario: ScenarioSummary | null
  /** Rendered width of one preview card (`leadershipCardSizes.ts`), computed by the caller. */
  previewCardWidth: number
}

/** What `faction`'s side has to do in a scenario, and with whom. */
function ScenarioGoal({ scenario, faction }: { scenario: ScenarioSummary; faction: Faction }) {
  const side = scenario.sides.find((s) => s.factions.includes(faction))
  if (!side) return null
  const allies = side.factions.filter((f) => f !== faction).map((f) => LEADER_NAME_BY_FACTION[f])
  return (
    <>
      <h3 className="faction-detail__section-title">Goal</h3>
      <p className="faction-detail__goal">{side.goal}</p>
      {allies.length > 0 && (
        <p className="faction-detail__section-note">On the same side: {allies.join(', ')}.</p>
      )}
      <p className="faction-detail__section-note">
        The scenario sets the map and your starting forces. There are no Leadership cards.
      </p>
    </>
  )
}

export function FactionDetail({
  model,
  catalog,
  broodWar,
  scenario,
  previewCardWidth,
}: FactionDetailProps) {
  const deck = broodWar ? leadershipDeck(catalog, model.faction, 'I') : undefined
  const [abilityName, abilityText] = splitAbility(model.ability)

  return (
    <section
      className="faction-detail"
      style={{ '--faction-detail-accent': model.accent } as CSSProperties}
      aria-labelledby="faction-detail-title"
    >
      <div className="faction-detail__intro">
        <h2 id="faction-detail-title" className="faction-detail__leader">
          {model.leaderName}
        </h2>
        <p className="faction-detail__race">{raceLabel(model.race)}</p>
        <p className="faction-detail__blurb">{model.blurb}</p>
        <p className="faction-detail__ability">
          {abilityName && <b>{abilityName}.</b>} {abilityText}
        </p>
      </div>
      <div className="faction-detail__section">
        {scenario ? (
          <ScenarioGoal scenario={scenario} faction={model.faction} />
        ) : broodWar ? (
          <>
            <h3 className="faction-detail__section-title">Stage I Leadership cards</h3>
            <p className="faction-detail__section-note">
              Pick one once all factions are chosen. Hover or hold to read.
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
    </section>
  )
}
