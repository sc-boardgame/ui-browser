/**
 * ResourceTokenSplit — the mineral/gas split picker for a fixed number of resource tokens, shared
 * by Storage Facilities' two grants: the game-start one composed on the Leadership card
 * (`hud/setup/LeadershipResolutionEditor.tsx`) and the per-Regrouping one in the Commands bar
 * (`CommandsArea.tsx`). Presentation only — the split always sums to `total`; −/+ move one token
 * between the two types. Lives under `live/hud/` so both callers may import it (`live/**` may not
 * import `hud/**`).
 */
import './ResourceTokenSplit.css'

export interface ResourceTokenSplitProps {
  total: number
  /** Minerals; gas is `total - mineral`. */
  mineral: number
  onChange: (mineral: number) => void
}

export function ResourceTokenSplit({ total, mineral, onChange }: ResourceTokenSplitProps) {
  const gas = total - mineral
  return (
    <div className="token-split" role="group" aria-label={`Split ${total} resource tokens`}>
      <span className="token-split__side">
        <button
          type="button"
          className="token-split__step"
          aria-label="One less mineral"
          disabled={mineral <= 0}
          onClick={() => onChange(mineral - 1)}
        >
          −
        </button>
        <span className="token-split__count token-split__count--mineral" aria-label="Minerals">
          {mineral}
        </span>
        <span className="token-split__type">mineral</span>
      </span>
      <span className="token-split__side">
        <span className="token-split__count token-split__count--gas" aria-label="Gas">
          {gas}
        </span>
        <span className="token-split__type">gas</span>
        <button
          type="button"
          className="token-split__step"
          aria-label="One more mineral"
          disabled={gas <= 0}
          onClick={() => onChange(mineral + 1)}
        >
          +
        </button>
      </span>
    </div>
  )
}
