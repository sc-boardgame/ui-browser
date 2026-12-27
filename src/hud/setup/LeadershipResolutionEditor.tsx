/**
 * LeadershipResolutionEditor — the editors for the Leadership cards whose commit carries an
 * extra choice, shown for the SELECTED card in `LeadershipSelect`'s actions row beside Commit
 * (never under the card, where the clipped card row hid it on a phone — ui-browser #133):
 * - `TokenSplitEditor` — Storage Facilities' mandatory game-start grant, split mineral/gas;
 * - `TargetEditor` — the Zerg Stage III cards' target, one of the candidates the server offers
 *   (Teeming Spawn's / Subtle Influence's planet, The Swarm Flies' transports).
 * Emperor Arcturus I's choices get a screen of their own (`StartingPlanetSelect.tsx`).
 */
import type { ReactNode, SyntheticEvent } from 'react'
import type { OfferedResolutionChoice } from '../../live/leadershipResolution'
import { ResourceTokenSplit } from '../../live/hud/ResourceTokenSplit'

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
