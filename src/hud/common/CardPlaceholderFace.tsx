/**
 * [PLACEHOLDER] data-driven card face for a `CardDef` with no verified art (live projection,
 * doc 01 §1.6): a card frame showing the printed name and, when present, the printed attack/
 * defense values. Consistent with the repo's `[PLACEHOLDER]` idiom (SlotBox/IconStub). Fills its
 * container so it scales for both the small preview and the enlarged portal without its own
 * `<img>`.
 *
 * Extracted out of `Card.tsx` when the enlarged portal became reusable on its own
 * (`CardEnlargedOverlay.tsx`) — both need this face, and neither file may export a non-component
 * beside its component (`react-hooks/only-export-components`, which this codebase's `npm run lint`
 * bar requires silent). No behaviour or markup changed in the move.
 */
import type { CardFacePlaceholder } from './cardFace'
import './Card.css'

export function CardPlaceholderFace({ face }: { face: CardFacePlaceholder }) {
  const hasStats = face.attack != null || face.defense != null
  return (
    <div className="hud-card__face-placeholder" aria-hidden="true">
      <span className="hud-card__face-name">{face.name}</span>
      {hasStats && (
        <span className="hud-card__face-stats">
          {face.attack != null && (
            <span className="hud-card__face-stat hud-card__face-stat--attack">{face.attack}</span>
          )}
          {face.defense != null && (
            <span className="hud-card__face-stat hud-card__face-stat--defense">{face.defense}</span>
          )}
        </span>
      )}
    </div>
  )
}
