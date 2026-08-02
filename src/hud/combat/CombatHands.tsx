/**
 * CombatHands — band 5: both players' hands (doc 05 §4).
 *
 * Two clusters in one row: the opponent's backs on the left, the viewer's real faces on the right —
 * matching the Figma, which anchors each fan to its own bottom corner rather than centering it.
 *
 * ## Right — the viewer's hand
 *
 * Real faces through **`hud/common/Card.tsx`** — reused, not reimplemented (H4: Iteration 7's own
 * live report, *"it looks like the agents completely recreated a staging area instead of reusing
 * it"*, is why this rule is a review gate now). `<Card>` already owns art resolution, the
 * data-driven `[PLACEHOLDER]` face for an art-less card, and hover/focus enlarge — nothing here
 * re-implements any of that; each viewer card is exactly one `<Card id .../>` wrapped in a
 * positioning `<div>`.
 *
 * `enlargeAnchor="preview"` is passed explicitly (it is also `<Card>`'s own default) because it is
 * the specific answer to *"enlarging must grow upward into band 3, not off the bottom edge"*:
 * `Card.tsx`'s `ENLARGED_TOP_ANCHOR_FRACTION` already biases every `'preview'`-anchored overlay by a
 * full viewport height before clamping, which — per that file's own header comment — is "right for
 * previews that sit LOW (hand, discard, event cards)", exactly this case. The OTHER anchor,
 * `'stagingBelow'`, pins into `hud/build/buildLayout.ts`'s `mapDropBandPx` — the BUILD screen's free
 * band, a different layout entirely from combat's five bands — so it is the wrong tool here, not an
 * oversight in not using it.
 *
 * ## Left — the opponent's hand
 *
 * `<CardBack>` × `hands.opponentCount`, the opponent's own leader back
 * (`state/cardBackArt.ts#cardBackArtFromHeroArt`, resolved from the opponent's `PlayerSummary` in
 * `gameStore.players`) — never card identities, which the viewport cannot see (doc 05 §4.2). Same
 * fan geometry as the viewer's hand, MIRRORED: both `translateX` and `rotateDeg` negated, so the fan
 * opens away from the viewer's side, toward the centre of the screen, matching the Figma.
 *
 * ## The fan
 *
 * `hud/common/handLayout.ts`'s `computeHandLayout`/`handRestStep`/`handContainerWidth`, reused AS
 * FUNCTIONS, driven by this file's own `COMBAT_HAND_CONFIG` (`combatHandConfig.ts`) — no new layout
 * maths, `handLayout.ts` itself untouched. Only the REST step is used: unlike the bottom bar's
 * `CardHand.tsx`, this hand does not widen further on hover — it is sized to already be legible at
 * rest (`combatHandConfig.ts`'s own reasoning), so there is no second, wider hover geometry to
 * compute or to keep the container's fixed width in sync with (`handContainerWidth` is REST-only by
 * contract regardless).
 *
 * ## Not in band 5, deliberately (doc 05 §4.3)
 *
 * No draw pile, no discard pile, no deck count, no drag (README, out of scope this iteration — the
 * seam is a second `payload.kind` on `CombatDragContext`'s controller, doc 04 §1).
 */
import { useEffect, useState } from 'react'
import { Card } from '../common/Card'
import { CardBack } from '../common/CardBack'
import { computeHandLayout, handContainerWidth, handCardHeight, handRestStep } from '../common/handLayout'
import { useCombatStore, selectHand } from '../../state/combatStore'
import { useGameStore } from '../../state/gameStore'
import { cardBackArtFromHeroArt } from '../../state/cardBackArt'
import type { CombatState } from './combatTypes'
import { viewerBattleSide } from '../../state/combatModel'
import { COMBAT_HAND_CONFIG, combatHandMaxFanWidthPx } from './combatHandConfig'
import './CombatHands.css'

/**
 * The opponent's `PlayerId` — the one bridge from `combatStore`'s attacker/defender axis to
 * `gameStore.players` needed to look up their leader's card back. Mirrors `combatModel.ts`'s
 * `sideOfUnit` spectator fallback exactly (a spectator sees the ATTACKER on the right/viewer side,
 * so the opponent — left — is the DEFENDER) rather than importing a helper that doesn't exist there:
 * `combatModel.ts` is A.1's file and exports no player-id resolver, only `viewerBattleSide`.
 */
function opponentPlayerId(s: CombatState): string {
  const rightSide = viewerBattleSide(s) ?? 'ATTACKER'
  return rightSide === 'ATTACKER' ? s.defender : s.attacker
}

/** Live viewport width, the same resize-tracked seam `CardHand.tsx`'s `useHandConfig` uses for the
 *  bottom bar's `handMaxFanWidthPx`. */
function useViewportWidth(): number {
  const [width, setWidth] = useState(() => (typeof window === 'undefined' ? 1280 : window.innerWidth))
  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return width
}

export function CombatHands() {
  const hand = useCombatStore((s) => selectHand(s))
  const opponentCount = useCombatStore((s) => s.hands.opponentCount)
  const opponentId = useCombatStore((s) => opponentPlayerId(s))
  const opponentHeroArt = useGameStore((s) => s.players.find((p) => p.id === opponentId)?.heroArt)
  const opponentBackArt = cardBackArtFromHeroArt(opponentHeroArt)

  const viewportWidth = useViewportWidth()
  const cfg = { ...COMBAT_HAND_CONFIG, maxFanWidthPx: combatHandMaxFanWidthPx(viewportWidth) }

  const cardHeightPx = Math.round(handCardHeight(cfg))
  const viewerStep = handRestStep(hand.length, cfg)
  const opponentStep = handRestStep(opponentCount, cfg)
  const viewerWidth = handContainerWidth(hand.length, cfg)
  const opponentWidth = handContainerWidth(opponentCount, cfg)

  return (
    <div className="hud-combat-hands">
      <div
        className="hud-combat-hands__cluster hud-combat-hands__cluster--opponent"
        role="group"
        aria-label={`Opponent hand, ${opponentCount} cards`}
        style={{ width: opponentWidth, height: cardHeightPx }}
      >
        {Array.from({ length: opponentCount }, (_, i) => {
          const layout = computeHandLayout(opponentCount, i, cfg, opponentStep)
          return (
            <div
              key={i}
              className="hud-combat-hands__card"
              style={{
                // MIRRORED (doc 05 §4.2): negate both translateX and rotateDeg so the opponent's
                // fan opens toward the centre of the screen instead of toward the left edge.
                transform: `translate(calc(-50% + ${-layout.translateX}px), -50%) rotate(${-layout.rotateDeg}deg)`,
                zIndex: layout.zIndex,
              }}
            >
              <CardBack width={cfg.cardWidth} artOverride={opponentBackArt} />
            </div>
          )
        })}
      </div>
      <div
        className="hud-combat-hands__cluster hud-combat-hands__cluster--viewer"
        role="group"
        aria-label={`Your hand, ${hand.length} cards`}
        style={{ width: viewerWidth, height: cardHeightPx }}
      >
        {hand.map((id, i) => {
          const layout = computeHandLayout(hand.length, i, cfg, viewerStep)
          return (
            <div
              key={id}
              className="hud-combat-hands__card"
              style={{
                transform: `translate(calc(-50% + ${layout.translateX}px), -50%) rotate(${layout.rotateDeg}deg)`,
                zIndex: layout.zIndex,
              }}
            >
              <Card id={id} width={cfg.cardWidth} enlargeAnchor="preview" />
            </div>
          )
        })}
      </div>
    </div>
  )
}
