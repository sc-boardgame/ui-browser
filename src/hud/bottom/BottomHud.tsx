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
 * its own screen edge. Left-cluster order is "resource overview first" (doc §1.3, closing open
 * question Q1's default) — item 3's "move the entire resource overview section further to the
 * left", the part of that move this milestone's container can express on its own.
 *
 * [M1b, closing 08-open-questions.md Q2] M1 originally shipped the centre cluster with a plain
 * CSS interim (`left: 50%; transform: translateX(-50%)`) because the pure size table needed to
 * compute real insets (`bottomCardSizes.ts`, `handLayout.ts`) was M4's deliverable and did not
 * exist yet. M4 has since landed, so the centre cluster's `left`/`right` are now computed by
 * `centreClusterInsets` (`centreClusterInsets.ts`, a sibling pure module — kept out of this file
 * per `react/only-export-components`, see that module's own header) and written as inline styles,
 * per Q2's default. Nothing else about the container changes.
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
import { useEffect, useMemo, useState } from 'react'
import { useGameStore } from '../../state/gameStore'
import { useUiScale } from '../../state/uiScale'
import { centreClusterInsets } from './centreClusterInsets'
import { FactionPanel } from './FactionPanel'
import { InventoryButton } from './InventoryButton'
import { EventCardsInPlay } from './EventCardsInPlay'
import { TechnologiesInPlay } from './TechnologiesInPlay'
import { ResourceSummaryPanel } from './ResourceSummaryPanel'
import { CardHand } from './CardHand'
import { DrawDiscardPiles } from './DrawDiscardPiles'
import './BottomHud.css'

/** The live viewport, as the two numbers `handCardWidthPx`/`pileCardWidthPx` need — the same
 *  private hook `CardHand.tsx` keeps for the same reason (not shared: neither file is allowed to
 *  import from the other's file-scope for this milestone/M9's concurrent one). No `ResizeObserver`
 *  — Q2 explicitly rejects that; this is a `resize` listener, the same mechanism `<UiScale/>`
 *  itself uses to keep `--ui-scale` live. */
function useViewportSize(): { width: number; height: number } {
  const [size, setSize] = useState(() => ({
    width: typeof window === 'undefined' ? 1280 : window.innerWidth,
    height: typeof window === 'undefined' ? 720 : window.innerHeight,
  }))

  useEffect(() => {
    const onResize = () => setSize({ width: window.innerWidth, height: window.innerHeight })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  return size
}

export function BottomHud() {
  const handCount = useGameStore((s) => s.localPlayer.hand.length)
  const uiScale = useUiScale()
  const { width, height } = useViewportSize()
  const centreInsets = useMemo(
    () => centreClusterInsets(width, height, uiScale, handCount),
    [width, height, uiScale, handCount],
  )

  return (
    <div className="hud-bottom-hud">
      <div className="hud-bottom-hud__cluster hud-bottom-hud__cluster--left">
        <ResourceSummaryPanel />
        <FactionPanel />
        <InventoryButton />
      </div>
      <div className="hud-bottom-hud__cluster hud-bottom-hud__cluster--centre" style={{ left: centreInsets.left, right: centreInsets.right, bottom: centreInsets.bottom }}>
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
