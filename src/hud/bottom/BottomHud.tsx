/**
 * Area 2 — the floating bottom HUD (Iteration 14, M1, docs/agents/tasks/iteration14/
 * 02-architecture.md §1). Renamed from `BottomBar`/`BottomBar.css`: the old name described a
 * chrome element (a dark, `--bottom-h`-tall row with a gradient background and a border) that no
 * longer exists. There is no bar any more — the map runs to the very bottom of the screen
 * (`index.css`'s `.map-viewport { inset: 0 }`, unchanged — it was always full-bleed) and the HUD's
 * former contents now float over it as three independently bottom-anchored clusters.
 *
 * `.hud-bottom-hud` itself (see `BottomHud.css`) is `position: fixed`, has no `height`, no
 * `background`, no `border`, and is `pointer-events: none` — the same inverted pattern
 * `.hud-overlay` already uses for its top-level panels (doc §1.1's own comment): the container
 * must not eat map drags/clicks in the GAPS between clusters, so each cluster re-enables
 * `pointer-events: auto` on itself.
 *
 * Three clusters, left / centre / right (doc §1.3), each `position: absolute`, each anchored to
 * its own screen edge (or, for the centre one, centred between the outer two — see `BottomHud.css`
 * for why this milestone does not yet compute exact insets from a size table: that table is M4's
 * deliverable and does not exist yet). Left-cluster order is "resource overview first" (doc §1.3,
 * closing open question Q1's default) — item 3's "move the entire resource overview section
 * further to the left", the part of that move this milestone's container can express on its own.
 *
 * ⚠ This milestone (M1) does NOT touch any child component. `BuildableUnits` and `ModuleSlots`
 * were still rendered here, in their pre-existing relative order inside the left cluster, exactly
 * as they rendered on `main` at the time. [Iteration 14, M2] Both are now deleted outright (item 2
 * of the ask — "Remove the 'Buildable units' section completely... Remove the module slots
 * completely"); `BuildableUnits`' surviving Inventory button lives on as its own
 * `InventoryButton.tsx`, rendered in the same slot. Every other one of the nine components in the
 * old bar still renders unchanged; only their container changed.
 *
 * No divider elements between children (the old bar's `.hud-bottom-bar__divider` hairlines were
 * part of the chrome item 1 removes — a border between segments makes no sense once there is no
 * shared bar background for it to sit on).
 */
import { FactionPanel } from './FactionPanel'
import { InventoryButton } from './InventoryButton'
import { EventCardsInPlay } from './EventCardsInPlay'
import { TechnologiesInPlay } from './TechnologiesInPlay'
import { ResourceSummaryPanel } from './ResourceSummaryPanel'
import { CardHand } from './CardHand'
import { DrawDiscardPiles } from './DrawDiscardPiles'
import './BottomHud.css'

export function BottomHud() {
  return (
    <div className="hud-bottom-hud">
      <div className="hud-bottom-hud__cluster hud-bottom-hud__cluster--left">
        <ResourceSummaryPanel />
        <FactionPanel />
        <InventoryButton />
      </div>
      <div className="hud-bottom-hud__cluster hud-bottom-hud__cluster--centre">
        <EventCardsInPlay />
        <TechnologiesInPlay />
      </div>
      <div className="hud-bottom-hud__cluster hud-bottom-hud__cluster--right">
        <CardHand />
        <DrawDiscardPiles />
      </div>
    </div>
  )
}
