/**
 * FactionRoster — the six-faction list on the Setup picker's left (a top strip on a phone), one
 * tile per faction in `FACTION_CARD_ORDER`'s FIXED race-grouped order (a tile must never move under
 * the pointer when another player takes one). A `radiogroup` of `radio` buttons: pointing at a tile
 * only changes which faction the detail pane shows — it never submits anything; the commit is the
 * detail pane's own button. PURE PRESENTATION: every fact arrives via `models` and the two
 * callbacks; "taken", "choosable" and the accent are all `factionPickerModel.ts`'s calls.
 *
 * Race grouping is structural here (three labelled `<section>`s), not a `:nth-child` hairline —
 * the groups are real headings a screen reader announces, and on a phone the label collapses to a
 * divider while the order stays.
 */
import type { CSSProperties, KeyboardEvent } from 'react'
import type { Faction, Race } from '../../engine/types'
import type { FactionCardModel } from './factionPickerModel'

const RACE_LABEL: Record<Race, string> = { terran: 'Terran', zerg: 'Zerg', protoss: 'Protoss' }

export interface FactionRosterProps {
  models: readonly FactionCardModel[]
  focused: Faction | null
  /** The viewer's own `PlayerId`, so their own taken tile can say "You" rather than echo the id. */
  localPlayerId: string
  onFocus: (faction: Faction) => void
}

/** Groups consecutive models by race, preserving `FACTION_CARD_ORDER` — never re-sorts. */
function raceGroups(
  models: readonly FactionCardModel[],
): { race: Race; models: FactionCardModel[] }[] {
  const groups: { race: Race; models: FactionCardModel[] }[] = []
  for (const model of models) {
    const last = groups[groups.length - 1]
    if (last && last.race === model.race) last.models.push(model)
    else groups.push({ race: model.race, models: [model] })
  }
  return groups
}

function tileStatus(model: FactionCardModel, localPlayerId: string): string {
  if (model.takenBy === undefined) return model.choosable ? 'Available' : 'Open'
  return model.takenBy === localPlayerId ? 'Your faction' : `Taken · ${model.takenBy}`
}

export function FactionRoster({ models, focused, localPlayerId, onFocus }: FactionRosterProps) {
  // Roving focus: arrow keys walk the six tiles in roster order, wrapping (a radiogroup's usual
  // keyboard contract); Home/End jump to the ends.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const keys = ['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'Home', 'End']
    if (!keys.includes(e.key)) return
    e.preventDefault()
    const order = models.map((m) => m.faction)
    const at = focused ? order.indexOf(focused) : -1
    let next: number
    if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = order.length - 1
    else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') next = (at + 1) % order.length
    else next = at <= 0 ? order.length - 1 : at - 1
    const faction = order[next]
    if (faction) {
      onFocus(faction)
      const el = e.currentTarget.querySelector<HTMLButtonElement>(`[data-faction="${faction}"]`)
      el?.focus()
    }
  }

  return (
    <div className="faction-roster" role="radiogroup" aria-label="Factions" onKeyDown={onKeyDown}>
      {raceGroups(models).map((group) => (
        <section
          key={group.race}
          className={`faction-roster__group faction-roster__group--${group.race}`}
        >
          <h3 className="faction-roster__race">{RACE_LABEL[group.race]}</h3>
          {group.models.map((model) => {
            const isFocused = model.faction === focused
            const classes = [
              'faction-tile',
              isFocused && 'faction-tile--focused',
              model.takenBy !== undefined && 'faction-tile--taken',
              model.choosable && 'faction-tile--choosable',
            ]
              .filter(Boolean)
              .join(' ')
            return (
              <button
                key={model.faction}
                type="button"
                role="radio"
                aria-checked={isFocused}
                data-faction={model.faction}
                tabIndex={isFocused || (focused === null && model === models[0]) ? 0 : -1}
                className={classes}
                style={{ '--faction-tile-accent': model.accent } as CSSProperties}
                onClick={() => onFocus(model.faction)}
              >
                <span className="faction-tile__portrait" aria-hidden="true">
                  {model.portraitUrl ? (
                    <img src={model.portraitUrl} alt="" />
                  ) : (
                    <span className="faction-tile__portrait-placeholder">[PLACEHOLDER]</span>
                  )}
                </span>
                <span className="faction-tile__text">
                  <span className="faction-tile__name">{model.leaderName}</span>
                  <span className="faction-tile__status">{tileStatus(model, localPlayerId)}</span>
                </span>
              </button>
            )
          })}
        </section>
      ))}
    </div>
  )
}
