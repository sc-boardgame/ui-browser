/**
 * LeadershipResolutionEditor — the editors for the Leadership cards whose commit carries an extra
 * choice (`LeadershipCardResolution`, api-reference §8.2), shown for the SELECTED card in
 * `LeadershipSelect`'s actions row beside Commit (never under the card, where the clipped card row
 * hid it on a phone — ui-browser #133):
 *  - `TokenSplitEditor` — Storage Facilities' mandatory game-start grant, split mineral/gas;
 *  - `TargetEditor` — the Zerg Stage III cards' target, one of the candidates the server offers
 *    (Teeming Spawn's / Subtle Influence's planet, The Swarm Flies' transports);
 *  - `ArcturusEditor` — Emperor Arcturus I's two optional powers: pick your own two starting
 *    planets, and/or hand the first-player token to another seat.
 * Controlled and presentation-only; the draft each one yields is `leadershipChoiceModel.ts`'s, and
 * the command is built in `live/leadershipResolution.ts`. Clicks and keys stop here so they never
 * reach an ancestor's handler (Enter/Space on a card's radio wrapper re-selects instead of acting).
 */
import type { ReactNode, SyntheticEvent } from 'react'
import type { ArcturusOptions, OfferedResolutionChoice } from '../../live/leadershipResolution'
import { ResourceTokenSplit } from '../../live/hud/ResourceTokenSplit'
import type { ArcturusEditorState } from './leadershipChoiceModel'

const stop = (e: SyntheticEvent) => e.stopPropagation()

function Composer({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      className="lead-card__composer"
      role="group"
      aria-label={label}
      onClick={stop}
      onKeyDown={stop}
      onPointerDown={stop}
    >
      <span className="lead-card__composer-title">{label}</span>
      {children}
    </div>
  )
}

export function TokenSplitEditor({
  total,
  mineral,
  onChange,
}: {
  total: number
  mineral: number
  onChange: (mineral: number) => void
}) {
  return (
    <Composer label={`Take ${total} resource token${total === 1 ? '' : 's'}`}>
      <ResourceTokenSplit total={total} mineral={mineral} onChange={onChange} />
    </Composer>
  )
}

export function ArcturusEditor({
  options,
  value,
  onChange,
}: {
  options: ArcturusOptions
  value: ArcturusEditorState
  onChange: (next: ArcturusEditorState) => void
}) {
  const setPlanet = (slot: 0 | 1, id: string) => {
    const planets: [string, string] = [...value.planets]
    planets[slot] = id
    onChange({ ...value, planets })
  }
  const duplicate =
    value.pickPlanets && value.planets[0] !== '' && value.planets[0] === value.planets[1]
  return (
    <Composer label="Optional powers">
      <label className="lead-card__composer-check">
        <input
          type="checkbox"
          checked={value.pickPlanets}
          disabled={options.planets.length < 2}
          onChange={(e) => onChange({ ...value, pickPlanets: e.target.checked })}
        />
        <span>Choose my own two starting planets</span>
      </label>
      {value.pickPlanets &&
        ([0, 1] as const).map((slot) => (
          <select
            key={slot}
            aria-label={`Starting planet ${slot + 1}`}
            value={value.planets[slot]}
            onChange={(e) => setPlanet(slot, e.target.value)}
          >
            <option value="">Planet {slot + 1}…</option>
            {options.planets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        ))}
      {duplicate && <span className="lead-card__composer-note">Pick two different planets.</span>}
      <select
        aria-label="First player"
        value={value.newFirstPlayer ?? ''}
        onChange={(e) => onChange({ ...value, newFirstPlayer: e.target.value || null })}
      >
        <option value="">Keep the first-player token where it is</option>
        {options.seats.map((seat) => (
          <option key={seat} value={seat}>
            Pass it to {seat}
            {seat === options.firstPlayer ? ' (holds it now)' : ''}
          </option>
        ))}
      </select>
    </Composer>
  )
}

export function TargetEditor({
  choices,
  value,
  onChange,
}: {
  choices: readonly OfferedResolutionChoice[]
  value: string | null
  onChange: (key: string | null) => void
}) {
  return (
    <Composer label="Target">
      <select
        aria-label="Target"
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value || null)}
      >
        <option value="">Choose…</option>
        {choices.map((c) => (
          <option key={c.key} value={c.key}>
            {c.label}
          </option>
        ))}
      </select>
    </Composer>
  )
}
