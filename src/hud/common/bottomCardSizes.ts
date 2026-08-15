/**
 * Bottom-HUD card widths (Iteration 14, docs `.../iteration14/04-cards-piles-hand.md`
 * §2). The source of truth for how wide a card is in the piles, the hand, and the two
 * in-play strips (`EventCardsInPlay` / `TechnologiesInPlay`) — replaces the old flat
 * constants `CARD_W_INPLAY` / `CARD_W_DRAW_DISCARD` (`cardSizes.ts`), which did not vary
 * with viewport at all.
 *
 * Each function has three terms, and each earns its place:
 *  - the `vw` term is the design intent (a proportion of the screen, like the
 *    MTG-Arena reference measures at ~6.5% per hand card — 04 §1);
 *  - the `vh` term stops a wide-but-short viewport (852×393 — a phone in landscape)
 *    from deriving a card taller than the screen, which the `vw` term alone does;
 *  - the `clamp` floor/cap are `* scale`, exactly like `--rail-w` / `--bottom-h` /
 *    `--topbar-h` in `index.css` (iteration 13 M1), so a phone's 0.5 scale halves them.
 *
 * PURE and DOM-free: viewport and `--ui-scale` are parameters, not reads, so every
 * number in `docs/agents/tasks/iteration14/04-cards-piles-hand.md` §2.2 is reproducible
 * in a test with no browser — see `bottomCardSizes.test.ts`, ported from
 * `verify-geometry.mjs`'s output (hazard H9: 852×393 is `--ui-scale` 0.546, not 0.5).
 *
 * ⚠ These three functions are the SOURCE OF TRUTH, consumed by TS only — do NOT mirror
 * them as a CSS custom property (hazard H1, `06-milestones.md` §5). The old
 * `--hand-card-w` / `--hand-max-fan-w` "documentation mirrors" in `index.css` are
 * deleted in M6 for exactly this reason.
 */

function clamp(lo: number, v: number, hi: number): number {
  return Math.min(Math.max(v, lo), hi)
}

/** A hand card's width, px, at a given viewport and `--ui-scale`.
 *
 *  [Iteration 14, live feedback: *"Card hand is just a little bit too large (make the individual
 *  cards a bit smaller and bring them closer together)"*] The two proportional terms and the CAP
 *  come down by 10% — `0.088 → 0.080` vw, `0.155 → 0.140` vh, `175 → 158` cap — which is the
 *  "a bit smaller" half of that feedback (the "closer together" half is `handLayout.ts`'s
 *  `restOverlap`). 10% is deliberately modest: the whole point of this iteration was that the
 *  resting hand stopped being a 19.4px sliver, and shrinking the card cuts into that gain twice
 *  over (once here, once through `HAND_OVERFLOW.rest`, which drops in the same pass).
 *
 *  ⚠ The CAP moves and the FLOOR does not, and the asymmetry is the point: the cap binds only on
 *  large displays (≥ ~1975×1130 at scale 1), i.e. exactly the case the feedback is about — without
 *  moving it, a 2560×1440 monitor would have stayed at 175px and seen no change at all. The floor
 *  (`80 * scale`) binds only on a narrow phone (40px at 393×852), where the hand is already the
 *  smallest thing on screen and is reached by tap-then-hold anyway (04 §2.1); shrinking it there
 *  would answer a desktop complaint by damaging a phone. The piles' floor staying ABOVE the hand's
 *  is unchanged and still deliberate. */
export function handCardWidthPx(vw: number, vh: number, scale: number): number {
  return clamp(80 * scale, Math.min(0.080 * vw, 0.140 * vh), 158 * scale)
}

/** A draw/discard pile card's width, px. The floor (84) is deliberately ABOVE the
 *  hand's (80): at phone sizes the piles are the more important of the two to keep
 *  legible, since they are static reference art with a count badge, while the hand is
 *  reached by tap-then-hold anyway (04 §2.1). */
export function pileCardWidthPx(vw: number, vh: number, scale: number): number {
  return clamp(84 * scale, Math.min(0.082 * vw, 0.145 * vh), 160 * scale)
}

/** An in-play strip card's width, px (`EventCardsInPlay` / `TechnologiesInPlay`). */
export function inPlayCardWidthPx(vw: number, vh: number, scale: number): number {
  return clamp(76 * scale, Math.min(0.072 * vw, 0.128 * vh), 140 * scale)
}
