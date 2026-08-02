/**
 * CombatCardSlots — the placed standard/reinforcement cards, as flat quads on the ground
 * (doc 05 §3). Mounted by `<CombatSkirmishRows>`.
 *
 * ⚠ **Wave-0 SKELETON — renders `null`.** Milestone **C.2** owns this file and `combatCardFace.ts`.
 *
 * Two slots per side per skirmish: `standardCard` (inner, `CBT-BG-120`) and `reinforcementCard`
 * (outer, `CBT-BG-130`). Each renders one of **three** states, decided by the pure
 * `combatCardFace()` so the renderer stays a thin switch over a unit-tested seam:
 *
 * | State | Renders | When |
 * |---|---|---|
 * | **Empty** | a dashed ground outline at the slot's footprint | `standard === null` **and** this is the viewer's own side |
 * | **Face-up** | `<CardMarker textureUrl={art} />` with the real face | the id resolves, and it is the viewer's side or `faceUp` |
 * | **Hidden** | `<CardMarker textureUrl={cardBackArt} />` — a card **back** | opponent's side, not face-up |
 *
 * > **The honesty rule (doc 05 §3, doc 01 §5).** `PlayerView.of`'s `withoutHiddenBattleCards`
 * > redacts opposing sides' card ids to `null`, so on the opponent's side `standard === null` is
 * > **ambiguous** between *not yet placed* and *placed but hidden*. Rendering an empty outline
 * > there would be a lie half the time. **On the opponent's side, a card slot always renders a
 * > card back, never an empty outline.** A back is honest under both readings. This costs nothing
 * > in the prototype (the fixture places every card) and is exactly right the moment part two
 * > projects a real frame — which is why it is decided now.
 *
 * **Reuse, not reimplementation (H4):** the quad is the extracted `<CardMarker>` (C.1), which keeps
 * its texture-aspect derivation and its `fallbackColor` degrade path — `textureUrl={null}` renders
 * an untextured faction-coloured quad, never a broken texture. Card art comes from the ordinary
 * `gameStore.catalog.cards[id].art`; backs from `state/cardBackArt.ts` (the **opponent's** leader
 * back, a real identity cue for one lookup).
 *
 * Empty **card** slots still render an outline, never nothing — the Figma draws every card
 * rectangle, and an outlined empty slot is what tells the player where a card *goes* (doc 03 §6.3).
 */
import type { CombatSlotTable } from './combatTypes'

export interface CombatCardSlotsProps {
  table: CombatSlotTable
}

export function CombatCardSlots(_props: CombatCardSlotsProps) {
  return null
}
