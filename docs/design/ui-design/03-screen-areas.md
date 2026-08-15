*Part of [UI Design — As-Built](../ui-design.md).*


## 3. The four screen areas

Layout tokens live on `:root` in `src/index.css` and are the single source of truth for every
panel's geometry:

| Token | Value | Used by |
|---|---|---|
| `--rail-w` | `clamp(calc(140px * var(--ui-scale)), 12.5vw, calc(220px * var(--ui-scale)))` | Left rail width |
| `--bottom-h` | `clamp(calc(120px * var(--ui-scale)), 16.5vh, calc(200px * var(--ui-scale)))` | Bottom HUD reserve band (see Area 2) |
| `--topbar-h` | `clamp(calc(40px * var(--ui-scale)), 6vh, calc(56px * var(--ui-scale)))` | Top bar height |
| `--hud-gap` | `calc(8px * var(--ui-scale))` | Play-boundary inset from the panels |
| `--z-canvas` | `0` | `.map-viewport` |
| `--z-hud` | `10` | `.hud-overlay` |
| `--z-hud-pop` | `40` | Expanded hand / enlarged-card portal target; (iter. 3) also the reusable `<Modal>`'s portal target |
| `--chrome-bg` / `--chrome-bg-alt` | `#0b0e14` / `#12151d` | Panel backgrounds |
| `--panel-accent` | `#3ad0b0` | Borders, active-phase highlight, play boundary |
| `--radius-sm` / `--radius-md` | `2px` / `6px` | Corner radii |
| `--space-1` / `--space-2` | `calc(4px * var(--ui-scale))` / `calc(8px * var(--ui-scale))` | Spacing steps |

**Iteration 13 made every fixed-px term above scale.** Only the fixed terms — each token's
proportional `vw`/`vh` term is untouched, and `--ui-scale` is exactly `1` at any viewport
≥ 1280×720, so `calc(Npx * 1)` resolves to `Npx` and **no desktop geometry moved**. The old floors
(`--rail-w` never below 140px, `--bottom-h` never below 120px) were desktop floors chosen before
phones were a consideration; they consumed ~36% of a portrait phone's width, and ~41% of a
landscape phone's height. See [`07-design-tokens.md`](./07-design-tokens.md)'s Iteration 13 section
for `--ui-scale` itself, the safe-area insets, and the `dvh`-for-fills rule.

`src/scene/constants.ts` re-declares the chrome colors (`CHROME_BG`, `PANEL_ACCENT`,
`PLAY_BOUNDARY_COLOR`, etc.) as TS constants for the Canvas side (JS can't read CSS custom
properties inside `three` materials), so the same visual language is expressed twice by
necessity — once in CSS, once in TS — kept in sync by convention, not by a shared build step.

### Area 1 — Left rail (opponents)

- **Geometry**: `position: fixed; left: 0; top: var(--topbar-h); width: var(--rail-w); height: calc(100vh - var(--topbar-h) - var(--bottom-h))`.
- **Renders**: one `<PlayerOverviewCard>` (`src/hud/left/PlayerOverviewCard.tsx`) per **opponent**
  (never the local player), via `src/hud/common/opponents.ts`'s `selectOpponents(players, localPlayerId)`.
  Each card: a `<FactionBadge>` (color + leader initials), name/leader text, a conquest-points
  number + `<TokenChip>`, a static 4-swatch "unit strip," and — if `player.isActive` — a red
  `.hud-player-card__active-indicator` dot.
- **Pointer routing**: `pointer-events: auto` on the whole rail (`src/hud/left/LeftRail.css`);
  `overflow-y: auto` for more opponents than fit. Clicking a card does nothing (documented,
  matches D13 in the plan — camera focus is planet-click only).
- **File**: `src/hud/left/LeftRail.tsx`.

### Area 2 — the floating bottom HUD (local play area)

**As of Iteration 14, this is no longer a bar.** There is no chrome — no background, no
border, no fixed height — sitting between the play area and the bottom edge of the screen; the
3D map (`.map-viewport { inset: 0 }`, always full-bleed) runs all the way down, and what used to
be "the bottom bar's contents" now float directly over it as three independently
bottom-anchored clusters.

- **The container** (`src/hud/bottom/BottomHud.tsx` + `BottomHud.css`, renamed from
  `BottomBar`/`BottomBar.css` — the old name described a chrome element that no longer exists):
  `position: fixed; left: 0; right: 0; bottom: 0`, no `height`, no `background`, no `border`, and
  `pointer-events: none` — the same inverted pattern `.hud-overlay` already uses for its
  top-level panels. The container itself must not eat map drags/clicks in the *gaps* between the
  three clusters, so each cluster re-enables `pointer-events: auto` on itself; a click or drag
  that lands between two clusters reaches the canvas underneath.
- **Three clusters**, siblings in DOM order (left → centre → right), each `position: absolute`
  and each `bottom: var(--safe-bottom)`:

  ```
  ┌─ .hud-bottom-hud (fixed, bottom: 0, pointer-events: none) ────────────────────────────────┐
  │                                                                                            │
  │  ┌ --left ────────────────┐   ┌ --centre ───────────────────┐   ┌ --right ───────────────┐│
  │  │ InventoryButton        │   │ EventCardsInPlay            │   │ CardHand               ││
  │  │ ResourceSummaryPanel   │   │ TechnologiesInPlay          │   │ DrawDiscardPiles       ││
  │  └────────────────────────┘   └─────────────────────────────┘   └────────────────────────┘│
  │  left: rail-w + gap            left/right: computed insets       right: gap                │
  └────────────────────────────────────────────────────────────────────────────────────────────┘
  ```

  `<FactionPanel />` is NOT one of the three clusters — it renders as a bare fourth child of
  `.hud-bottom-hud`, self-positioned in the left rail's own screen column (see "The faction panel,"
  below), the one element of this floating HUD deliberately pulled clear of the map viewport rather
  than floated over it.

  DOM order also settles the one place the clusters can visually overlap: the hand's widened
  hover fan reaches leftward past the centre cluster, and — being later in DOM order — paints
  over it. No cluster carries its own `z-index`.

- **`--bottom-h` survives, and now documents a reserve band, not a bar height.** Its `clamp()`
  declaration in `index.css` is unchanged; what it *means* changed: "how far up from the bottom
  edge is the map effectively covered by floating HUD," not "how tall is the opaque bar." Five
  consumers outside `hud/bottom/**` still read it for exactly that question and are unaffected by
  the chrome's removal — `scene/camera/cameraController.ts`'s focus inset, `hud/PlayBoundary.css`
  (whose own bottom edge *does* move, to `calc(var(--safe-bottom) + var(--hud-gap))`, since the
  green frame is decorative and the floating clusters are allowed to overlap it), the left rail's
  own height clamp, `--hud-safe-bottom` (the line six further build/modal/commands surfaces
  anchor their own bottom clearance to), and `buildLayout.ts`'s `bottomBarHeightPx` (the Build
  overlay's drop-band bottom edge). All five keep the exact number they always had.
- **The shared overflow primitive** (`src/hud/common/bottomOverflow.ts`): the piles, the hand,
  and both in-play strips are one mechanism at three settings, not three separate
  implementations. A cluster is anchored to the bottom safe-area line; each card is pushed
  **down**, off the screen, by however much of it should be hidden at the current interaction
  state (`rest` / `clusterHover` / `cardHover`):

  ```ts
  export function hiddenPx(cardHeightPx: number, spec: OverflowSpec, state: OverflowState): number
  export function visiblePx(cardHeightPx: number, spec: OverflowSpec, state: OverflowState): number
  ```

  Three specs, each a `{ rest, clusterHover, cardHover }` fraction triple (1 = fully visible):

  | Spec | rest | clusterHover | cardHover | Used by |
  |---|---|---|---|---|
  | `PILE_OVERFLOW` | 1/3 | 1/3 | 1/3 | Draw/discard piles — static; a pile has no hover behaviour of its own |
  | `HAND_OVERFLOW` | 0.48 | 0.8 | 1.0 | The hand — three genuine tiers. `rest` was 0.55 as first shipped; the live-feedback re-tune (*"make the overflow of the hand outside of the screen a bit more"*) moved it. The other two are quoted from the ask verbatim and are not ours to change |
  | `IN_PLAY_OVERFLOW` | 0.7 | 0.9 | 0.9 | Both in-play strips — two tiers; the individual card is reached by click, not hover, so `cardHover` is set equal to `clusterHover` |

  A cluster's own on-screen footprint is sized to its cards' **resting** visible height —
  `clusterHover` is transient and pointer-driven, and nothing else in the layout is ever sized
  from it. Card sizes themselves come from a sibling pure module, `bottomCardSizes.ts`
  (`handCardWidthPx`/`pileCardWidthPx`/`inPlayCardWidthPx`), each a `vw`/`vh`-derived width
  clamped between a `--ui-scale`-scaled floor and cap, in the same three-term shape `--rail-w`/
  `--bottom-h`/`--topbar-h` already use. At the documented desktop reference (1280×720,
  `--ui-scale: 1`): hand cards are 100.8px wide (was 84px pre-Iteration-14), piles 104.4px (was
  68px), in-play cards 92.2px (was 72px) — and because the hand's resting visible *fraction* rose
  from 0.15 to 0.48 at the same time, the hand's resting visible face goes from ~19.4px to ~75px,
  a 3.8× jump. This growth-plus-overflow combination, not the width alone, is what delivers the
  ask's *"much larger"* hand.

  The hand's three numbers were re-tuned once after shipping, on live feedback (*"Card hand is
  just a little bit too large (make the individual cards a bit smaller and bring them closer
  together)"*, *"Also make the overflow of the hand outside of the screen a bit more"*): the card
  width's `vw`/`vh` terms and its cap each came down 10%, `restOverlap` went 0.55 → 0.60, and
  `HAND_OVERFLOW.rest` went 0.55 → 0.48. The figures above are post-re-tune. Only the HAND moved —
  the piles and both in-play strips are untouched, because the feedback names the hand only.

- **Left cluster** — `InventoryButton`, then `ResourceSummaryPanel`, anchored at
  `left: calc(var(--rail-w) + var(--hud-gap))` (flush against the left rail). **Post-testing fix —
  three changes, landed together.** (1) The buildable-unit grid and module slots no longer sitting
  between the resource panel and the faction badge (both deleted, see below) delivered the original
  ask's *"move the entire resource overview section further to the left"*, but a later live-feedback
  round asked to go further — *"move the player icon + 'player name' out of the map viewport in the
  bottom left corner"* — and the faction badge/name **left this cluster, and the map viewport,
  entirely**; see "The faction panel," below. (2) *"Swap places of inventory button and resource
  overview"*: the cluster's remaining two children swapped DOM order, so `<InventoryButton>` renders
  **first** and `<ResourceSummaryPanel>` second (`BottomHud.tsx`) — the reverse of how the panel
  first shipped. (3) *"Make the inventory button a bit larger"*: see "The Inventory button," below.
- **The faction panel — pulled clear of the map viewport, not floated over it.** `FactionPanel`
  (badge + leader name) is the one element of this HUD that does **not** join the three floating
  clusters. It renders as a bare sibling of `.hud-bottom-hud`'s cluster children, self-positioned
  via `FactionPanel.css`'s `position: fixed; left: 0; width: var(--rail-w)` — the *exact* box
  `hud/left/LeftRail.css`'s `.hud-left-rail` occupies, so its right edge sits at `--rail-w`, strictly
  left of `hud/PlayBoundary.css`'s own left edge (`--rail-w + --hud-gap`, the map's visual boundary)
  — genuinely outside the map, unlike every other bottom-HUD element, which deliberately floats OVER
  it. `bottom: var(--safe-bottom)` is the same anchor the three clusters use, so it lines up
  vertically with the left cluster even from a different horizontal column. The phone-compaction
  rule that used to hide the leader name at 393×852 (below) is **removed**, not carried over: once
  the panel owns its own box with no sibling competing for width, the name fits with real margin at
  both phone reference viewports — the overrun that rule existed to fix was the OLD three-member
  cluster's, and this panel no longer belongs to that cluster.
- **Centre cluster** — `EventCardsInPlay`, then `TechnologiesInPlay`. Its `left`/`right` insets
  are **computed in TypeScript**, not measured: `src/hud/bottom/centreClusterInsets.ts` derives
  both from the same pure size table the left and right clusters' own contents are built from
  (`bottomCardSizes.ts`, `handLayout.ts`'s `handContainerWidth`/`handHoverOvershootPx`, and the
  left cluster's own known width — now `InventoryButton` + `ResourceSummaryPanel` only, corrected
  352 → 222px at scale 1 by the same post-testing pass that moved the faction panel out and swapped
  the remaining two), and `BottomHud.tsx` writes the result as inline `left`/`right`/`bottom`
  styles. No `ResizeObserver` — the arithmetic is viewport-and-scale-derived and therefore testable
  without measuring anything live.
- **Right cluster** — `CardHand`, then `DrawDiscardPiles`, anchored at
  `right: var(--hud-gap)`.

- **Files removed from the bar entirely**: `BuildableUnits.tsx`/`.css` and `ModuleSlots.tsx`/
  `.css` are deleted outright — the ask's *"remove the 'Buildable units' section completely
  (only keep the inventory button). Remove the module slots completely."* The Inventory button
  itself survives, extracted byte-identically into its own `InventoryButton.tsx` (same `title`/
  `aria-label`, same click target, same `<BuildOverlay>` mount) — since enlarged by ~30% on later
  live feedback (padding `6px 10px` → `8px 13px`, font-size `11px` → `12px`; `title`/`aria-label`
  stay byte-identical on the maintainer's explicit instruction). `localPlayer.moduleSlots` is
  untouched in the data model — this removed a renderer, not a wire field; see
  [`10-known-limitations.md`](./10-known-limitations.md) for the one loose end this deletion
  left behind (`SlotBox`).

**Segments and files, as they stand now**:

| Segment | File | Renders |
|---|---|---|
| Inventory button | `src/hud/bottom/InventoryButton.tsx` | The one surviving affordance of the deleted buildable-units grid; opens `<BuildOverlay>` (its "Inventory" label hides on a phone-sized viewport) |
| Resource summary panel | `src/hud/bottom/ResourceSummaryPanel.tsx` | Three stacked rows — see "Resource summary panel" below |
| Faction panel | `src/hud/bottom/FactionPanel.tsx` | 56px `<FactionBadge>` + leader name, self-positioned in the left rail's own screen column, **outside** the three clusters and the map viewport — see "The faction panel," above |
| Event cards in play | `src/hud/bottom/EventCardsInPlay.tsx` | `<Card>` per `localPlayer.eventCardsInPlay`, width `inPlayCardWidthPx(vw, vh, scale)` |
| Technologies in play | `src/hud/bottom/TechnologiesInPlay.tsx` | `<Card>` per `localPlayer.playAreaTechnologies`, same width formula, `flex: 0 0 auto` (bounded by the faction's own pool, unlike the event strip) |
| Hand | `src/hud/bottom/CardHand.tsx` | Overflowing, hover-lifted fan of `<Card>`s for `localPlayer.hand` — see "The hand" below |
| Draw/discard piles | `src/hud/bottom/DrawDiscardPiles.tsx` | Overflowing draw/discard piles, labels above — see "The piles" below |

- **Files**: `src/hud/bottom/BottomHud.tsx` + `BottomHud.css` + `centreClusterInsets.ts`.

**Resource summary panel** (`src/hud/bottom/ResourceSummaryPanel.tsx` + `ResourceSummary.css`,
reworked again in Iteration 14, item 3):

The panel is now three stacked rows, worker row on top:

```
┌ .resource-summary ────────────────┐
│ [dim worker] 0        [worker] 8  │  row 1 — the worker row, "relatively small"
│ [worker] 0                     8  │  row 2 — crystal
│ [worker] 0                     4  │  row 3 — gas, now BELOW crystal
└────────────────────────────────────┘
```

- **The `workerpool.png` background strip is gone entirely.** In its place, `.resource-summary
  __workers` renders two small hoverable halves — an unavailable half (left) and an available
  half (right) — each a worker icon with its count overlapping it (not beside it, unlike the
  existing per-field `__worker-cluster` inside the crystal/gas rows below, which is untouched).
  The unavailable half's **icon** is desaturated/dimmed (`grayscale(1) brightness(0.65);
  opacity: 0.55`); its **number** is not, so the count stays readable. Each half carries a native
  `title`/paired `aria-label` — `"Unavailable workers"` / `"Available workers"` — so hovering (or
  focusing, for keyboard users) either half surfaces exactly the text the ask names, with no new
  tooltip component. Neither half has its own `onClick`; the whole panel is still one click
  target, `role="button"`, opening the same detail `<Modal>`.
- **Gas now renders below crystal, by DOM order** (`.resource-summary__resources-column`,
  `flex-direction: column`, crystal first) — not CSS `order`, so the visual order and the DOM
  order stay in step for a screen reader.
- **The panel is further left**: the deleted buildable-units grid + module slots no longer sit
  between it and the faction badge — the original Iteration 14 ask's *"move the entire resource
  overview section further to the left"*. `RESOURCE_FIELD_WIDTH_PX` dropped from 108 to 100 and the
  panel's own padding/gap tightened from `--space-2` to `--space-1`, so its now-three-row total
  height still clears `--bottom-h` at the tightest reference viewport (852×393, a phone in
  landscape — 62.5px against a 65.5px band, a 3.0px margin at `--ui-scale: 0.546`, not the `0.5`
  floor a naive read of that viewport would assume). **Post-testing fix — the left cluster was
  reworked twice more after this shipped; see "Left cluster," above, for its current membership and
  DOM order** (the faction badge/name left the cluster entirely, and the panel is now the *second*
  child, after `<InventoryButton>`, not the first).
- **The `unavailableWorkerYOffsetPx` asymmetric-halves compensation from Iteration 3.1 — needed
  because the old `workerpool.png` art's two labelled halves sat at different heights — is gone
  along with the art it existed for.** With no background image, the two worker-row numbers sit
  at the same height for the first time.
- The crystal/gas fields themselves (blank card art, worker cluster + value overlay, per-type
  depletion badge) are otherwise unchanged from Iteration 3.1/the issue #9 fix — see below.

  Every field's rendered height is still derived from its asset's **measured** pixel aspect,
  via `resourceLayout.ts`'s `resourceFieldHeightPx`. `groupResources`/`stackOffset` (Iteration 2's
  per-planet grouping/stacking helpers) still live in `resourceLayout.ts` and are used only by the
  modal's detail view (below), not the compact panel.

  **The worker-symbol icon has three sizes now, one per context**: `--worker-icon-size: 52px`
  for the crystal/gas fields' placed-worker badge, `--worker-icon-size-detail: 60px` for the
  modal, and (Iteration 14) `--worker-icon-size-summary: 22px` for the new worker row — smaller
  than the other two by design ("relatively small" is the ask, and 22px is the largest size for
  which the panel's total height still clears `--bottom-h` at 852×393).

  **Post-testing fix — the worker row's icon was rendering invisible, not just small.**
  `markers/special/worker.png` is a 6000×9000 scan whose actual pictogram occupies only ~22% of
  the canvas (the non-transparent pixels are confined to x:[867,5133], y:[2513,6633]); with the
  icon rendered as a plain `<img>`/`object-fit: contain` into the new 22px summary box, the
  scan's mostly-empty canvas was what got fitted, so the pictogram itself drew at roughly 10×10
  CSS px — imperceptible, reported as "no worker icon." The fix is a plain `background-image`
  div instead of an `<img>`, sized so `background-size`/`background-position` scale and centre
  the CONTENT box (the measured x/y span above) rather than the full canvas — `.resource-summary
  __workers-icon`'s `background-size: 117% 182%` (`ResourceSummary.css`). This is a rendering fix
  only; it did not touch the source asset, and the same 6000×9000 file, cropped the same way, is
  what the two larger contexts (`--worker-icon-size`/`--worker-icon-size-detail`) still resolve —
  see [`10-known-limitations.md`](./10-known-limitations.md) for why those two are not (yet) fixed
  the same way.

  **Interaction, unchanged since Iteration 3.1 except for the new worker-row tooltips above**: the
  whole panel is a single click target (`role="button"`, `tabIndex=0`, `Enter`/`Space`,
  `aria-label="Resources — open detail"`) — clicking anywhere opens a `<Modal>`
  (`src/hud/common/Modal.tsx`, a **generic**, feature-free reusable overlay — portals into the
  shared pop layer, `~80vh × 25vw`, anchored far-left/far-top via
  `--modal-inset`/`--modal-w`/`--modal-h` in `index.css`) containing `<ResourceModal>`
  (`src/hud/bottom/ResourceModal.tsx` + `.css`): the resource cards **in
  detail** (large, `groupResources`/`stackOffset`-laid-out, each card showing its own
  `workersPlaced`) plus a worker-pool region a player can drag tokens out of. Dragging a worker onto
  a card's snappoint calls `gameStore.placeWorkerOnResource(cardId, +1)`; dragging one back to the
  pool calls it with `-1` — optimistic, `// TODO: reconcile with server events`, matching every other
  prototype mutation. The drag itself runs on a reusable DOM drag-and-drop-with-snappoints
  mechanism (`src/hud/common/dnd/{useDomDrag.ts, snapRegistry.ts}`) — the DOM sibling of the scene's
  `useDragToken`/registry (same shape: register snap targets, resolve nearest-within-radius on
  drop), continuous pointer position written straight to a ref/CSS transform (never per-frame
  `setState`), so it's reusable by a future DOM drag unrelated to resources. `snapRegistry.ts`'s pure
  `nearestSnap` is unit-tested in `snapRegistry.test.ts` (§9).

  **Dismissal policy — closes only via `×`**: `<Modal>` gained `dismissOnClickAway`/
  `dismissOnEscape` props (both default `true`, preserving every other caller's existing behavior —
  see `src/hud/common/modalDismissPolicy.ts`'s pure `shouldDismissOnClickAway`/
  `shouldDismissOnEscape` gates). The resource detail modal is the one caller that opts out of both
  (`dismissOnClickAway={false}` `dismissOnEscape={false}`), so a click on the map/HUD behind it or
  an Escape press no longer closes it — only its `×` button does (which always closes, regardless
  of either prop). The build modal (below) also opts out of both, for the same reason: neither
  modal should vanish from an incidental click while the player is still working in it.

  **Resource modal detail, reworked in Iteration 3.1 (item 6)**: three changes to
  `<ResourceModal>`'s per-planet cards, all screenshot-driven —
  - **6B — no per-card value overlay.** The blue/green resource-value number that used to sit on
    each card is gone in the modal (the compact panel above still shows its own value fields — this
    only removes the *duplicate* per-card number in the detail view); the orange worker-count badge
    stays.
  - **6B — default-resource column headers.** Above the crystal column and above the gas column,
    the modal now renders the "everyone always has this" default-resource header art once each —
    `catalog.resourceHeaders.crystal` / `.gas` (fixture-provided `header-crystal.png` /
    `header-gas.png`, already copied by `prep-assets.mjs` and measured by `assetDimensions.test.ts`
    since Iteration 2 for the since-retired `ResourceCards.tsx`, and wired to a live consumer again
    here — no new asset files). **Follow-up: each default header is itself a worker drop target.**
    It is backed by a dedicated `ResourceCardState` in the fixture (`default-crystal` /
    `default-gas`, flagged `isDefault: true`, `planetId: ''`) so the *unchanged*
    `gameStore.placeWorkerOnResource(id, ±1)` reducer handles it exactly like a planet card; the
    header shares the per-card snap-anchor + worker-badge component (`CardSnapOverlay`). The
    per-planet grid filters out `isDefault` cards (`resourceCards.filter(c => !c.isDefault)`), so
    each default card renders once — only as its header, never duplicated in the grid.
  - **6C — top-left-anchored snap targets.** Each card's DnD snap target is now a small anchor
    pinned to the card's own top-left corner (`.resource-modal__card-snap-anchor`, sized to that
    column's `stripHeightPx`) instead of the card's full bounding rect — a stacked/covered card's
    exposed pixels are exactly its own top strip, which always contains its own top-left corner, so
    every card in a stack (not just the topmost) stays reachable for a worker drop. The worker-count
    badge on a covered card is repositioned to the same always-exposed strip for the same reason.
  - **6A — same worker-icon 2× fix** as the compact panel, via `--worker-icon-size-detail`.

  **Depletion indicators and a staging force-mine hint, added for
  [sc-boardgame/ui-browser#9](https://github.com/sc-boardgame/ui-browser/issues/9).** Until this
  fix, depletion was communicated ONLY implicitly — which jpg `resourceArtManifest.ts` picked (the
  baked-in "PARTIALLY DEPLETED RESOURCE" banner) — and a staged assignment about to force-mine or
  destroy a card gave no indication at all. `CardSnapOverlay` now takes the whole
  `ResourceCardState` (rather than four scattered `cardId`/`cardType`/`cardValue`/`workersPlaced`
  props) and renders, in EVERY mode, a depletion badge (`resourceLayout.ts`'s `depletionLabel`,
  `undefined`/nothing for a non-depleted card) bottom-anchored beneath the item-6C snap
  anchor/worker badges; and, in `'staging'` mode only (the mode gate this modal already had, §13),
  a force-mine consequence line (`live/paymentClassification.ts`'s `classifyStaging`, bridging the
  sibling `ui-console` core's new `classifyPayment` — `hud/**` never imports `sc-console/core`
  directly) styled amber for a single force mine and red (`resourceModalPolicy.ts`'s
  `isSevereForceMineOutcome`) for a full depletion or an outright-illegal assignment. Both are
  additive: a card with nothing depleted and a `NORMAL`/no outcome renders neither line, unchanged
  from before this fix. `ResourceSummaryPanel`'s compact crystal/gas fields gained a matching
  per-type WORST-state badge (`resourceLayout.ts`'s `worstDepletionOfType`, reduced over the
  player's own real, non-default cards of that type). No client-side clamp was added anywhere by
  this fix — see [`13-build-modal.md`](./13-build-modal.md) §13.4 and
  [`06-data-contracts.md`](./06-data-contracts.md) for the full account, including the
  `state/buildStaging.ts` header-comment correction this fix made along the way.

**The hand — overflowing off the bottom edge as of Iteration 14** (`src/hud/bottom/CardHand.tsx` +
`.css`, in the right cluster). Where earlier iterations made the hand either a screen-centred
overlay (Iteration 2) or a compact, near-invisible inline sliver (Iteration 2.1 — a 15% resting
sliver, `restOverlap: 0.85`), Iteration 14 keeps the hand right-of-centre next to the piles (not
screen-centred — *"leave enough space for play-area cards"*) but makes it large, overlapping far
less, and deliberately overflowing the bottom of the screen at rest rather than sitting fully
in-frame. Three discrete overflow states — `rest` (0.48 visible, re-tuned post-testing from the
0.55 first shipped — see the fraction table above), `clusterHover` (0.8, all cards
lift together on hovering/tapping anywhere in the hand), `cardHover` (1.0, the one card under the
pointer rises fully into view; desktop-only, gated on `useHoverCapable()`) — reuse the same
`bottomOverflow.ts` primitive the piles and the in-play strips use. `hovered` is one piece of
state with three meanings (`CardId | 'cluster' | null`), so the two hover tiers can never both be
active. The fan itself is still `translateX` + a subtle `rotateDeg` (now up to 10°, was 6°) — no
arc, no droop, no per-card scale-on-hover; the MTG-Arena reference is cited for size and overflow
only. `handContainerWidth` still derives the container's fixed footprint from the **rest** step
only (Iteration 3's D2 fix, now serving a new purpose: it is what the right cluster's own width is
computed from), and the widened hover fan's overshoot past that footprint — `handHoverOvershootPx`
— is applied as the hand's own `margin-right`, replacing the old static `--hand-shift-left: 28px`
(deleted; it was tuned against numbers this iteration retunes). Clicking a card still writes
`uiStore.selectedCardId` and portals through `<Card forceEnlarged>`, but the click-away logic that
used to be `CardHand`'s own effect is now the shared `useCardSelection` hook (see "The card display
model," §5, for both that extraction and the prominent display's new fixed position). See
[§5 · The card display model](./05-card-display-model.md) for touch, sizing, and the overflow
mechanism in full.

**The in-play strips — same overflow, click instead of hover-enlarge, as of Iteration 14**
(`src/hud/bottom/EventCardsInPlay.tsx` + `TechnologiesInPlay.tsx`, centre cluster). Both strips now
overflow the bottom edge at rest (`IN_PLAY_OVERFLOW`: 0.7 visible resting, 0.9 on cluster hover —
"slightly moved up," no third per-card tier) and lift together on hover/tap, exactly like the
piles/hand mechanism above. The behaviour change with the most reach: both strips' cards used to
enlarge on hover (`<Card>`'s default `enlargeOnHover={true}`); they now pass
`enlargeOnHover={false}` and open the fixed prominent display on **click** instead, through the
same shared `useCardSelection` slot the hand uses — selecting a card in one cluster clears any
selection in the other two. This is a deliberate exception, scoped to exactly these three
surfaces; `<Card>`'s own default stays `true` everywhere else (`ResourceModal`, `EventCardTray`,
`CommonPlayArea`, the combat surfaces, the discard card).

**Post-testing fix — the strips were under-visible, ~39% shown where the spec asks for 70%.** Each
card in both strips used to be a single, top-anchored element sitting inside a container sized to
its RESTING visible height — the same shape of bug the piles shipped (below), and it produced the
same kind of result, just less total: at 1280×720 a card showed ~56px of its own face rather than
the ~99px `IN_PLAY_OVERFLOW.rest` (0.7) actually calls for. The fix is the piles' own `frame`/`shift`
split: `.hud-event-cards__card` (`.hud-technologies-in-play__card`) is the FRAME, a flex item pinned
to the resting `frameHeight`; `.hud-event-cards__card-shift` is the SHIFT, `position: absolute;
bottom: 0` inside it, carrying `translateY(hiddenPx(...))` — see "The bottom-anchor contract," below,
for why this two-layer split is the fix and not a cosmetic rewrite. `EventCardsInPlay`'s own
horizontal scroll container (`overflow-x: auto`, moved here from the old bar) still needs a padding
allowance so `overflow-x: auto` forcing `overflow-y` non-`visible` doesn't clip the deliberate
overflow — but bottom-anchoring flipped which side needs it: it is now `padding-TOP`, sized to
`visiblePx(h, IN_PLAY_OVERFLOW, 'clusterHover') − frameHeight` (the room `clusterHover`'s larger
reveal needs ABOVE the frame's fixed rest footprint), not the `padding-bottom` a top-anchored card
needed. `TechnologiesInPlay` never scrolls, so it needs no padding companion at all — the frame/shift
split alone is its whole fix.

**The piles — labels above, counts top-anchored, overflow 2/3, as of Iteration 14**
(`src/hud/bottom/DrawDiscardPiles.tsx` + `.css`, right cluster). The `Draw`/`Discard` label is now
the *first* DOM child of its pile (above the card, not below — a JSX reorder of the pre-existing
`flex-direction: column`, not a new CSS `order`, so DOM order and screen-reader order stay in
step), and each pile hangs two-thirds off the bottom edge at rest via the same shared
`PILE_OVERFLOW` spec (`rest === clusterHover === cardHover`, all 1/3 — a pile has no hover
behaviour of its own). Both count badges moved from bottom-anchored to top-anchored
(`.hud-cardback__count`, `.hud-draw-discard__empty-count`) so they stay inside the third of the
card that is actually on screen, and the non-empty discard — previously numberless, since only the
*empty* slot ever showed a count — now carries a matching `.hud-draw-discard__count` overlay
reading `discardCount`.

**Post-testing fix — the piles were completely invisible, not merely mis-sized.** `.hud-draw-
discard__frame` is sized to the pile's resting visible height (h/3) and is itself bottom-anchored to
the safe-area line; a card dropped into it top-anchored, in normal flow, would ALREADY show exactly
its top third with no transform applied at all — the frame's own reduced height does that for free.
The shipped `translateY(hiddenPx(...))` = `2h/3` then pushed the card down a SECOND time, landing its
top edge a further h/3 *below* the bottom of the screen (at 1280×720: frame 54px, shift 107px, top of
card 53px past the bottom edge) — nothing rendered, at every viewport, and no test caught it because
the frame height and the transform value were each individually correct, only their combination
wrong. The fix bottom-anchors the shift layer itself (`.hud-draw-discard__shift { position: absolute;
left: 0; bottom: 0 }`), so `translateY(0)` means "flush with the anchor line, fully visible" and
`translateY(hiddenPx)` hides exactly `hiddenPx` and no more — see "The bottom-anchor contract," below.

**The build modal (building-modal task)** — `<InventoryButton>` (the sole surviving affordance of
the deleted `<BuildableUnits>` grid) calls `buildStore.openOverlay()`, opening `<BuildOverlay>` — a
**coordinated pair** of `<Modal>`s (a right-side Building modal + a center-top Staging modal) that
render/close together, drag-linked so a tile dragged out of the Building modal can be dropped into
the Parking space. This is a **client-only prototype**: nothing it does is sent to the server. Full
detail, including the live catalog data (`Catalog.buildTracks`/`raceBuildCosts`) it's built on: see
[§13 · The build modal](./13-build-modal.md).

**Touch (Iteration 14)**: every gesture in the bottom HUD is gated on the *pointer type of the
event*, never on viewport width. A tap anywhere in a cluster's own hit area lifts it to
`clusterHover` (the mouse-hover equivalent); tapping again, or anywhere outside, drops it. Holding
a card for `SELECT_PRESS_MS` (700ms — longer than the pre-existing `LONG_PRESS_MS` 400ms hover
substitute, so the two are distinguishable on a hand card that carries both) opens the fixed
prominent display; a plain tap on a card does **not** select (`onClick` fires for touch too, so it
is gated on the pointer type of the gesture that produced it). There is no per-card hover tier on
touch at all — `useHoverCapable()` (`matchMedia('(hover: hover)')`) is a capability gate, not a
device branch, so a touchscreen laptop keeps the per-card tier for its mouse. All three clusters
share this via two hooks, `useClusterLift`/`useHoverCapable`, and the click-away/tap-away
dismissal for both the selection and the lift piggybacks on the *same* single `document`-level
`pointerdown` listener `useCardSelection` already installs, rather than a second one.

**The phone compaction — one licensed exception to "capability gates, not viewport branches."** At
393×852 and smaller, `PHONE_MEDIA_QUERY` (verbatim, from `phoneViewport.ts`) hides one pure-text
term — the word "Inventory" (`InventoryButton`) — and raises the centre cluster onto its own
full-width row above the other two (`bottom: calc(var(--safe-bottom) + var(--bottom-h))`), because
compaction alone leaves it a 15px-wide sliver at that width. This is the one layout decision
`phoneViewport.ts`'s own header licenses as "the composition being abandoned, not shrunk," and it
is the only viewport-width branch anywhere in this iteration. Because the centre cluster's
`left`/`right` are computed inline styles (see "Centre cluster," above) rather than stylesheet
rules, the phone case is decided in `centreClusterInsets.ts` itself, in TypeScript — a CSS rule
using the same media query would compile cleanly, read correctly in review, and silently lose to
the inline style every time (see "Two implementation contracts," in
[§5 · The card display model](./05-card-display-model.md), for this hazard stated as a general
rule — it caught this exact block, the combat hand's hover lift, and, in a different guise, both
of this section's own bottom-anchor bugs above).

**Post-testing fix — the leader-name rule above is retired, not carried forward.** `PHONE_MEDIA_
QUERY` used to hide the leader's name (`FactionPanel`) too, because the old three-member left
cluster (resource panel + faction badge + Inventory button) totalled more width than a 393px
viewport allows. Once the faction panel left the cluster entirely (see "The faction panel," above)
it stopped sharing that width budget — the question "does the name fit" is now local to its own
`--rail-w`-wide box, and it does, at both phone reference viewports, with real margin to spare (see
`FactionPanel.css`'s own header for the arithmetic). The Inventory-button rule stays: that button
remains a shared-budget member of the (now two-member) left cluster and, having grown by the same
post-testing pass, needs the compaction more than before, not less.

### Live-only: the Commands area (Iteration 6, Stream E)

A fourth, **live-only** overlay sits just above the bottom bar, horizontally centred — the
**Commands** strip (`src/live/hud/CommandsArea.tsx` + `.css`, classification logic in
`src/live/commandsArea.ts`). It shows, as plain buttons, the legal commands that need no board
target at all: "pass mobilize step," "draw research combat cards," "decline event cards." Mock mode
mounts nothing new here — it is hosted by `<LiveHud>`, which already gates its whole tree on
`useIsLiveMode()`.

- **Geometry**: `position: fixed; bottom: var(--hud-safe-bottom, calc(var(--bottom-h) + 8px)); left:
  50%; transform: translateX(-50%)`, `pointer-events: auto` on itself (like every interactive HUD
  panel). Anchored to the same `--hud-safe-bottom` token the build/resource modals use for their own
  bottom inset (§13), so the two can never drift apart — the fallback above is byte-identical to
  that token's own definition, so this renders correctly whether or not the token has landed yet in
  a given checkout. It grows upward from that fixed bottom edge as rows are added, never downward,
  so it never encroaches on the floating clusters beneath it (Area 2, above).
- **The governing rule**: if a command acts on a thing drawn on the board, clicking that thing is
  the interaction — this bar is only for commands with no board target at all. Destroying a unit,
  for instance, is a click on the unit (a chooser row, §8/`08-destroy-targeting.md`), never a button
  here.
- **Two tiers**: Tier 1 ("prompted") auto-expands whenever the engine is waiting on the *viewed*
  seat specifically — a seat-aware read of the view's top frame (`commandsArea.ts`'s
  `promptedCommandTypes`), since there is no wire-level "awaiting your answer" flag. Tier 2
  ("common but rare," today just `UseDoubleTime` — the three destroy commands moved to entity clicks
  during review) sits behind a "Commands ▲" toggle that is itself **absent** whenever Tier 2 is
  empty. **The whole bar renders nothing at all** the moment neither tier has anything to show — the
  one behaviour worth stating twice, since a bar that never disappears is the most likely way this
  feature ships wrong.
- **Classification is a hand-maintained allowlist**, not derived from any `COMMAND_SPECS` field —
  `commandsArea.ts`'s header comment and `12-live-map.md` §12.4.7 have the full account, including
  the drift-alarm test that keeps the table honest as the engine's command roster grows.
- Every button submits the offered command **verbatim** — either via the shared `submitAndReport`
  (also used by the chooser popover and every scene gesture) or, for the two Strategy-family
  exceptions below, via `submitStrategyChoice`. Neither path is a second submit MECHANISM in the
  no-client-side-rulebook sense — both still only ever select from `legal` and submit it unmodified
  — and neither is ever a hand-off to the console panel.
- **The Strategy-family exception (Iteration 6, M11, doc 07 §4(b); narrowed by the iteration6
  integration fix — see below).** `UseSpecializedStrategy` carries an `editable` aspect, which would
  normally exclude it from this bar entirely (§1's rule) and route it to the console's
  confirm/editor flow if submitted through `submitAndReport`. The maintainer decision bends that
  rule for the Strategy family alone — never `DiscardCombatCards`, which keeps its own console
  editor — and keeps the refinement **in the bar**: `UseSpecializedStrategy` opens a small checkbox
  menu **in the bar itself** (never a popover, never the console) listing the viewer's own discard
  pile + combat-card draw pile (`sc-console/core`'s pure `recoverableCardChoices`, the same helper
  `CardSetEditor.tsx` drives), Confirm submits the edited set via `withCards`, Cancel sends nothing.
  It submits through `liveGestures.submitStrategyChoice` — a submit path deliberately scoped to only
  this one command type, so that neither this bend nor `submitAndReport`'s ordinary console hand-off
  has to change for any other editable command. `UseProgressiveStrategy` needs no such menu (a plain
  Tier-1 row — it carries no `editable` aspect at all) and shares this bullet's roster but not its
  bend.
- **Correction (iteration6 integration fix — a two-surfaces defect): `UseIndustrialStrategy` used to
  bend the same rule, exactly like `UseSpecializedStrategy` above — a plain row submitting the
  engine's canonical payment verbatim.** It moved OUT of this bar entirely, because the overlay's
  Strategy page ([§13.16](./13-build-modal.md)) renders its own Pay button for the SAME command,
  composed from staged workers, and its own Decline button for `DeclineStrategyChoice` — and doc
  05's acceptance checklist pins that overlay page, not this bar, as the one offering "Pay and
  Decline." Both `UseIndustrialStrategy` and `DeclineStrategyChoice` now live in this bar's
  `EXCLUDED_COMMAND_TYPES`, each with a named reason pointing at the overlay page; the bar renders
  nothing for either even when they are legal. **The rule, stated once for this section,
  [`12-live-map.md`](./12-live-map.md) §12.4.7 and [`13-build-modal.md`](./13-build-modal.md)
  §13.16: every command has exactly one surface, and for the Strategy family that surface is either
  this bar (`UseProgressiveStrategy`, `UseSpecializedStrategy`) or the overlay's Strategy page
  (`UseIndustrialStrategy`, `DeclineStrategyChoice`) — never both.**

### Area 3 — Main map (3D viewport)

Covered in full in §4. Geometry: `position: fixed; inset: 0; z-index: var(--z-canvas)` — it is the
one element that fills the entire screen; the other three areas overlay its edges.

### Area 4 — Top bar (phase strip + menu)

- **Geometry**: `position: fixed; top: 0; left: 0; width: 100vw; height: var(--topbar-h)`, the
  strip itself `pointer-events: none` — only its two interactive children re-enable pointer events.
- **Renders**: a centered phase-strip (`PLANNING` / `EXECUTION` / `REGROUPING`, highlighting
  `gameStore.phase`, presentational only) and a top-right hamburger menu button that toggles a
  small popover reading "Not implemented in this prototype" (see §8 for how this evolved past the
  plan's "console.log" suggestion).
- **File**: `src/hud/top/TopBar.tsx` + `TopBar.css`.

### The play-boundary frame (not a fifth area, but cross-cutting)

The mockup's green rectangular frame is rendered as `src/hud/PlayBoundary.tsx`, a pure-CSS
`position: fixed` div inset from the panels by `--hud-gap` on all four sides (`top`/`left`/`bottom`
computed against `--topbar-h`/`--rail-w`/`--bottom-h`; `right` is a flat `--hud-gap` since there is
no right panel), `pointer-events: none`, rendered first inside `<HudOverlay>` so it paints behind
the panels. This is the **chosen** implementation — see §4.7 and §8 for the in-scene alternative
that exists but is disabled.

---

[← 2 · Architecture](./02-architecture.md) · [Overview](../ui-design.md) · [4 · The 3D map viewport →](./04-map-viewport.md)
