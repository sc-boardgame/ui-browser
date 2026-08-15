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
 * No overflow/label-reposition/count-badge rework here — that is M5's.
 */
import { useGameStore } from '../../state/gameStore'
import { useUiScale } from '../../state/uiScale'
import { cardBackArtFromHeroArt } from '../../state/cardBackArt'
import { CardBack } from '../common/CardBack'
import { Card } from '../common/Card'
import { pileCardWidthPx } from '../common/bottomCardSizes'
import { CARD_ASPECT } from '../common/cardGeometry'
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

  const localPlayer = players.find((p) => p.id === localPlayerId)
  // `undefined` (not the generic shared back) when the local player isn't resolvable yet —
  // `<CardBack>` falls back to `catalog.cardBackArt` itself in that case.
  const drawBackArt = localPlayer ? cardBackArtFromHeroArt(localPlayer.heroArt) : undefined

  return (
    <div className="hud-draw-discard" aria-label="Draw and discard piles">
      <div className="hud-draw-discard__pile">
        <CardBack count={drawCount} width={pileWidth} artOverride={drawBackArt} />
        <span className="hud-draw-discard__label">Draw</span>
      </div>
      <div className="hud-draw-discard__pile">
        {discardTopId !== undefined ? (
          <Card id={discardTopId} width={pileWidth} />
        ) : (
          <DiscardEmptySlot count={discardCount} width={pileWidth} />
        )}
        <span className="hud-draw-discard__label">Discard</span>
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
