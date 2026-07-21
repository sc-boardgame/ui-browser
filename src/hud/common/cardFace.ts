/**
 * Pure decision seam for how a `<Card>` should render its face (hookup Phase 3, doc 01 §1.6).
 *
 * A `CardDef` may have no `art` (the live projection leaves it undefined until a hand-verified
 * per-faction card-art manifest lands — see `projectCatalog`). When there is no art, the card
 * renders a data-driven `[PLACEHOLDER]` face (printed name + printed attack/defense values)
 * instead of a broken/guessed `<img>`. The mock catalog always sets `art`, so mock mode renders
 * the real image and is visually unchanged.
 *
 * Kept pure (no React, no store, no `sc-console/core`) so the placeholder-vs-art decision is
 * unit-tested directly and `<Card>` stays a thin renderer over it.
 */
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
