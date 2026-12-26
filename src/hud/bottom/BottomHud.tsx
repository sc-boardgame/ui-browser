/**
 * Area 2 — the floating bottom HUD. There is no bar any more — the map runs to the very bottom
 * of the screen (`index.css`'s `.map-viewport { inset: 0 }`, unchanged — it was always
 * full-bleed) and the HUD's former contents now float over it as three independently
 * bottom-anchored clusters.
 *
 * Three clusters, left / centre / right, each `position: absolute`, each anchored to its own
 * screen edge, plus `<FactionPanel />` rendered as a bare fourth child — NOT a cluster, see
 * below.
 */
import { LocalPlayerCard } from './LocalPlayerCard'
import { BuildOverlay } from '../build/BuildOverlay'
import { ResourceModalHost } from './ResourceModalHost'
import { CardHand } from './CardHand'
import { DrawDiscardPiles } from './DrawDiscardPiles'
import './BottomHud.css'

export function BottomHud() {
  return (
    <div className="hud-bottom-hud">
      {/*
       * NOT a cluster — a bare child of this (pointer-events: none) container, self-positioned
       * via its own `position: fixed; left: 0; width: var(--rail-w)`.
       */}
      <LocalPlayerCard />
      {/*
       * What each was and where it went:
       * - `<ResourceSummaryPanel />` — *"remove the resource overview in the bottom hud (the
       *   new player cards replace it)"*.
       * - `<InventoryButton />` — *"remove the inventory button — instead pressing the own
       *   player card should open the inventory"*.
       */}
      <ResourceModalHost />
      <BuildOverlay />
      <div className="hud-bottom-hud__cluster hud-bottom-hud__cluster--right">
        <CardHand />
        <DrawDiscardPiles />
      </div>
    </div>
  )
}
