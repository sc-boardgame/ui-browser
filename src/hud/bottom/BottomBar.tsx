/**
 * Area 2 — Bottom bar (docs .../05-component-specs.md §2, .../03-layout-system.md §1).
 * Full width, `--bottom-h` tall, `pointer-events: auto`, dark chrome. Horizontal flex
 * row left->right: [FactionPanel][BuildableUnits][ModuleSlots][ResourceCards] (left
 * cluster, reaching ~mid-screen) ... flex spacer / [EventCardsInPlay] ...
 * [CardHand][DrawDiscardPiles] (right cluster).
 */
import { FactionPanel } from './FactionPanel'
import { BuildableUnits } from './BuildableUnits'
import { ModuleSlots } from './ModuleSlots'
import { ResourceCards } from './ResourceCards'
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
        <div className="hud-bottom-bar__divider" />
        <ResourceCards />
      </div>

      <EventCardsInPlay />

      <div className="hud-bottom-bar__right-cluster">
        <CardHand />
        <DrawDiscardPiles />
      </div>
    </div>
  )
}
