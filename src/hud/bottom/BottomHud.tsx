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
 * its own screen edge, plus `<FactionPanel />` rendered as a bare fourth child — NOT a cluster,
 * see below.
 *
 * [Live feedback, iteration 14 follow-up — four related changes to this bottom-left area]
 *  1. *"Move the player icon + 'player name' out of the map viewport in the bottom left corner"* —
 *     `<FactionPanel />` no longer renders inside `.hud-bottom-hud__cluster--left`. It renders as
 *     its own direct child of `.hud-bottom-hud`, self-positioned (`FactionPanel.css`:
 *     `position: fixed; left: 0; width: var(--rail-w)`) in the LeftRail's own screen column,
 *     strictly left of `hud/PlayBoundary.css`'s left edge — genuinely outside the map viewport,
 *     unlike every other element here, which deliberately floats OVER the map (README commitment
 *     1). See `FactionPanel.tsx`'s own header for the full reasoning and why `PlayBoundary.css`
 *     needed no change.
 *  2. *"Make the inventory button a bit larger"* — `InventoryButton.css`'s own change; see that
 *     file's header for the before/after numbers.
 *  3. *"Swap places of inventory button and resource overview"* — the left cluster's DOM order
 *     inverts: it was resource-overview-FIRST (doc §1.3, closing open question Q1's default —
 *     "move the entire resource overview section further to the left" put it ahead of the faction
 *     panel); it is now `<InventoryButton />` first, `<ResourceSummaryPanel />` second, by DOM
 *     order — the same convention `ResourceSummaryPanel.tsx`'s own crystal/gas ordering uses
 *     (DOM order, not CSS `order`), kept for the same reason: a screen reader / focus order that
 *     matches the visual one.
 *  4. Everything else about `FactionPanel`/`InventoryButton`/`ResourceSummaryPanel` is unchanged.
 *
 * `centreClusterInsets.ts`'s `leftClusterContentWidthPx` is updated in the same commit for both
 * (1) and (2)/(3) — see that module's own header for the corrected arithmetic.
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
import { LocalPlayerCard } from './LocalPlayerCard'
import { BuildOverlay } from '../build/BuildOverlay'
import { ResourceModalHost } from './ResourceModalHost'
import { EventCardsInPlay } from './EventCardsInPlay'
import { TechnologiesInPlay } from './TechnologiesInPlay'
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
      {/* [Live feedback, iteration 14 follow-up, item 1] NOT a cluster — a bare child of this
          (pointer-events: none) container, self-positioned via its own
          `position: fixed; left: 0; width: var(--rail-w)`. See this component's own header for why
          it is deliberately outside the three floating clusters.
          [Iteration 16] `<FactionPanel />` (badge + leader name) is replaced here by
          `<LocalPlayerCard />` — the local player's own copy of the redesigned
          `hud/left/PlayerCard.tsx`, in the same screen box and with the same rationale. The
          positioning declarations moved with it, into `PlayerCard.css`'s `.player-card--local`. */}
      <LocalPlayerCard />
      {/* [Iteration 16 follow-up] The bottom HUD's LEFT CLUSTER IS GONE — both of its members were
          removed by the same round of maintainer asks, and an empty positioned box is worse than no
          box (it still participates in the centre cluster's inset arithmetic and still sits over the
          map). What each was and where it went:
            - `<ResourceSummaryPanel />` — *"remove the resource overview in the bottom hud (the new
              player cards replace it)"*. The READOUT is genuinely replaced: minerals, gas and
              workers are all on every player card now, the viewer's own included. Its MODAL is not
              a readout and is not replaced — it is the worker-placement surface every Build and
              Research order is paid through — so it lives on as `<ResourceModalHost />` below.
            - `<InventoryButton />` — *"remove the inventory button — instead pressing the own player
              card should open the inventory"*. `<PlayerCard variant="local">` is now the trigger
              (and a toggle); `<BuildOverlay />`, which that button also mounted, is mounted here
              instead. It renders into the shared `<Modal>` portal, so its position in the tree was
              never load-bearing — it only needs a live mount point. */}
      <ResourceModalHost />
      <BuildOverlay />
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
