/** Pure decision seam for how a `<Card>` should render its face. */
import type { CardDef } from '../../engine/types'

export interface CardFaceArt {
  kind: 'art'
  src: string
  name: string
}
export interface CardFacePlaceholder {
  kind: 'placeholder'
  name: string
  attack?: number
  defense?: number
}
export type CardFace = CardFaceArt | CardFacePlaceholder

/** Decide a card's face: real art when present, otherwise a data-driven placeholder. */
export function cardFace(def: CardDef): CardFace {
  if (def.art) return { kind: 'art', src: def.art, name: def.name }
  return { kind: 'placeholder', name: def.name, attack: def.attack, defense: def.defense }
}
