/**
 * Area 2 — Bottom bar (docs .../05-component-specs.md §2, .../03-layout-system.md §1).
 * Full width, `--bottom-h` tall, `pointer-events: auto`, dark chrome. Horizontal flex
 * row left->right: [FactionPanel][BuildableUnits][ModuleSlots] (left cluster) ... flex
 * spacer / [EventCardsInPlay] ... [CardHand][DrawDiscardPiles] (right cluster).
 *
 * Iteration 2 (docs .../iteration2/04-resources-and-faction-ui.md §1): `<ResourceCards>`
 * moved out of this left cluster — it's now its own fixed, top-of-play-area overlay
 * (rendered by `HudOverlay.tsx`, a sibling of this bar) so real resource-card art can
 * sit where the mockup puts it instead of stretching this bar's left cluster further
 * across the screen. The trailing divider that used to separate it from ModuleSlots
 * went with it.
 *
 * `<CardHand>` (Iteration 2, docs .../iteration2/03-cards-and-hand.md §3.3) was
 * originally pulled out into its own fixed, centered overlay. Reworked again: it's now
 * back INLINE here, in its own dedicated slot in the right cluster, immediately before
 * `<DrawDiscardPiles>` — compact and heavily overlapped (see `CardHand.tsx` +
 * `handLayout.ts`), it no longer needs to protrude past the viewport or float above the
 * bar, so there's no reason for it to live outside the normal flex flow anymore.
 */
import { FactionPanel } from './FactionPanel'
import { BuildableUnits } from './BuildableUnits'
import { ModuleSlots } from './ModuleSlots'
import { EventCardsInPlay } from './EventCardsInPlay'
import { CardHand } from './CardHand'
import { DrawDiscardPiles } from './DrawDiscardPiles'
import './BottomBar.css'

export function BottomBar() {
  return (
    <div className="hud-bottom-bar">
      <div className="hud-bottom-bar__left-cluster">
        <FactionPanel />
        <div className="hud-bottom-bar__divider" />
        <BuildableUnits />
        <div className="hud-bottom-bar__divider" />
        <ModuleSlots />
      </div>

      <EventCardsInPlay />

      <div className="hud-bottom-bar__right-cluster">
        <div className="hud-bottom-bar__divider" />
        <CardHand />
        <div className="hud-bottom-bar__divider" />
        <DrawDiscardPiles />
      </div>
    </div>
  )
}
