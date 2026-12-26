/**
 * Bottom-HUD card widths.
 * - the `vw` term is the design intent;
 * - the `vh` term stops a wide-but-short viewport (852×393 — a phone in landscape) from deriving
 *   a card taller than the screen, which the `vw` term alone does;
 * - the `clamp` floor/cap are `* scale`, exactly like `--rail-w` / `--bottom-h` / `--topbar-h`
 *   in `index.css`, so a phone's 0.5 scale halves them.
 *
 * ⚠ These three functions are the SOURCE OF TRUTH, consumed by TS only — do NOT mirror them as a
 * CSS custom property.
 */

function clamp(lo: number, v: number, hi: number): number {
  return Math.min(Math.max(v, lo), hi)
}

/**
 * A hand card's width, px, at a given viewport and `--ui-scale`.
 *
 * 10% is deliberately modest: the whole point of this iteration was that the resting hand
 * stopped being a 19.4px sliver, and shrinking the card cuts into that gain twice over (once
 * here, once through `HAND_OVERFLOW.rest`, which drops in the same pass).
 */
export function handCardWidthPx(vw: number, vh: number, scale: number): number {
  return clamp(80 * scale, Math.min(0.08 * vw, 0.14 * vh), 158 * scale)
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
