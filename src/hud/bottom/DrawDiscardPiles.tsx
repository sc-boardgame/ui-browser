/**
 * Draw + discard piles, far right (docs .../05-component-specs.md §2.7).
 *
 * Draw pile: a face-down card back — but the LOCAL player's own per-leader faction back
 * (`src/state/cardBackArt.ts`), not the one generic shared image every player used to see.
 * Resolved from `localPlayerId`/`players` (the same `heroArt` -> leader-slug path
 * `src/state/factions.ts` already establishes), falling back to the shared
 * `catalog.cardBackArt` only when the local player can't be found in `players` at all (e.g.
 * before the store finishes seeding) — `<CardBack>` itself does that fallback whenever
 * `artOverride` is undefined.
 *
 * Discard pile is PUBLIC/face-up — a combat discard is not secret information (unlike a
 * player's hand or draw pile), so it must never render a face-down card back.
 * `LocalPlayerState.discardTopId` (Phase 7 addition, optional) is the id of a representative
 * discard card; when present, discard renders via the shared `<Card>` (preview + hover-enlarge,
 * §4.1), face-up, to match the mockup's reference card. In live mode the wire discard is an
 * unordered set (no semantically-ordered "top card"), so `projectView.ts` picks a deterministic
 * representative (the last element) rather than a true "most recently discarded" card — see that
 * file's own comment. `discardTopId` is absent ONLY when the discard is genuinely empty, in which
 * case this renders a neutral empty/placeholder slot with the count, NOT a face-down back (there
 * is no "hidden" discard card to represent).
 *
 * [Iteration 14, M4] Width source swapped from the flat `CARD_W_DRAW_DISCARD` constant to
 * the viewport-derived `pileCardWidthPx` (`bottomCardSizes.ts`) — call-site plumbing only.
 *
 * [Iteration 14, M5] The overflow rework (docs .../iteration14/04-cards-piles-hand.md §3):
 *  - The `Draw`/`Discard` label is now the FIRST DOM child of its pile, above the card, not
 *    below it — `.hud-draw-discard__pile` was already `flex-direction: column`, so this is a
 *    JSX reorder, not a CSS change (`order` is deliberately not used, so DOM order and visual
 *    order stay in step for a screen reader).
 *  - Each pile's card/card-back sits in two nested wrappers, the shared
 *    `bottomOverflow.ts` mechanism every bottom-HUD cluster uses:
 *    `.hud-draw-discard__frame` is sized to `visiblePx(pileHeight, PILE_OVERFLOW, 'rest')` —
 *    the pile's on-screen LAYOUT footprint (what the flex column actually reserves space
 *    for) — with `overflow: visible` so its content isn't clipped; `.hud-draw-discard__shift`
 *    is anchored to the frame's BOTTOM edge (`position: absolute; bottom: 0`, exactly as
 *    `.hud-hand__card` is) and carries the `translateY(hiddenPx(...))` that pushes the
 *    full-height card down so only its top third renders inside the frame and the rest paints
 *    past the viewport's bottom edge. The bottom anchor is load-bearing, not cosmetic — see
 *    `DrawDiscardPiles.css`'s own warning on that rule: in normal flow the frame's reduced
 *    height applies the offset once by itself and the `translateY` applies it a second time,
 *    which put the whole pile below the bottom of the screen.
 *    `PILE_OVERFLOW` is static (`rest === clusterHover === cardHover`, all `1/3`) — a pile has
 *    no hover behaviour of its own, so this always resolves at the `'rest'` state.
 *  - Both count badges are top-anchored now (`CardBack.css`'s `.hud-cardback__count`,
 *    `.hud-draw-discard__empty-count` below) so they stay inside the third of the card that's
 *    actually on screen.
 *  - [08-open-questions.md Q5, default taken: yes] The non-empty discard pile gets a matching
 *    `.hud-draw-discard__count` overlay reading `discardCount` — previously only the EMPTY
 *    discard slot showed a number. Deliberately NOT a `<Card count>` prop (that would push
 *    pile-specific chrome into the one shared card component every surface reuses) — it's a
 *    sibling overlay inside `.hud-draw-discard__discard-card` (`position: relative`) instead.
 */
import { useGameStore } from '../../state/gameStore'
import { useUiScale } from '../../state/uiScale'
import { cardBackArtFromHeroArt } from '../../state/cardBackArt'
import { CardBack } from '../common/CardBack'
import { Card } from '../common/Card'
import { pileCardWidthPx } from '../common/bottomCardSizes'
import { CARD_ASPECT } from '../common/cardGeometry'
import { PILE_OVERFLOW, hiddenPx, visiblePx } from '../common/bottomOverflow'
import './DrawDiscardPiles.css'

export function DrawDiscardPiles() {
  const drawCount = useGameStore((s) => s.localPlayer.drawCount)
  const discardCount = useGameStore((s) => s.localPlayer.discardCount)
  const discardTopId = useGameStore((s) => s.localPlayer.discardTopId)
  const localPlayerId = useGameStore((s) => s.localPlayerId)
  const players = useGameStore((s) => s.players)
  const uiScale = useUiScale()
  const pileWidth = pileCardWidthPx(
    typeof window === 'undefined' ? 1280 : window.innerWidth,
    typeof window === 'undefined' ? 720 : window.innerHeight,
    uiScale,
  )
  const pileHeight = Math.round(pileWidth * CARD_ASPECT)
  const frameHeight = visiblePx(pileHeight, PILE_OVERFLOW, 'rest')
  const shiftY = hiddenPx(pileHeight, PILE_OVERFLOW, 'rest')

  const localPlayer = players.find((p) => p.id === localPlayerId)
  // `undefined` (not the generic shared back) when the local player isn't resolvable yet —
  // `<CardBack>` falls back to `catalog.cardBackArt` itself in that case.
  const drawBackArt = localPlayer ? cardBackArtFromHeroArt(localPlayer.heroArt) : undefined

  return (
    <div className="hud-draw-discard" aria-label="Draw and discard piles">
      <div className="hud-draw-discard__pile">
        <span className="hud-draw-discard__label">Draw</span>
        <div className="hud-draw-discard__frame" style={{ width: pileWidth, height: frameHeight }}>
          <div className="hud-draw-discard__shift" style={{ transform: `translateY(${shiftY}px)` }}>
            <CardBack count={drawCount} width={pileWidth} artOverride={drawBackArt} />
          </div>
        </div>
      </div>
      <div className="hud-draw-discard__pile">
        <span className="hud-draw-discard__label">Discard</span>
        <div className="hud-draw-discard__frame" style={{ width: pileWidth, height: frameHeight }}>
          <div className="hud-draw-discard__shift" style={{ transform: `translateY(${shiftY}px)` }}>
            {discardTopId !== undefined ? (
              <div className="hud-draw-discard__discard-card">
                <Card id={discardTopId} width={pileWidth} />
                {discardCount > 0 && (
                  <span className="hud-draw-discard__count">{discardCount}</span>
                )}
              </div>
            ) : (
              <DiscardEmptySlot count={discardCount} width={pileWidth} />
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

/**
 * Neutral empty/placeholder slot for the discard pile when no `discardTopId` is available.
 * Deliberately NOT `<CardBack>` — the discard is public/face-up, so an empty (or count-only)
 * discard has no card to show face-down; this renders a plain dashed slot instead, with the
 * count when it's genuinely > 0 (a non-empty pile the data layer just didn't give us an id for).
 */
function DiscardEmptySlot({ count, width }: { count: number; width: number }) {
  const heightPx = Math.round(width * CARD_ASPECT)
  return (
    <div
      className="hud-draw-discard__empty"
      style={{ width, height: heightPx }}
      role="img"
      aria-label={count > 0 ? `Discard pile, ${count} cards` : 'Discard pile, empty'}
    >
      {count > 0 && <span className="hud-draw-discard__empty-count">{count}</span>}
    </div>
  )
}
