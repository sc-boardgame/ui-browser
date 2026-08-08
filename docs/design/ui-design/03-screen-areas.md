*Part of [UI Design — As-Built](../ui-design.md).*


## 3. The four screen areas

Layout tokens live on `:root` in `src/index.css` and are the single source of truth for every
panel's geometry:

| Token | Value | Used by |
|---|---|---|
| `--rail-w` | `clamp(calc(140px * var(--ui-scale)), 12.5vw, calc(220px * var(--ui-scale)))` | Left rail width |
| `--bottom-h` | `clamp(calc(120px * var(--ui-scale)), 16.5vh, calc(200px * var(--ui-scale)))` | Bottom bar height |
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

### Area 2 — Bottom bar (local play area)

- **Geometry**: `position: fixed; left: 0; bottom: 0; width: 100vw;
  height: calc(var(--bottom-h) + var(--safe-bottom)); padding-bottom: var(--safe-bottom)`,
  `pointer-events: auto`. The safe-area term is additive and `0px` on any non-notched device
  (Iteration 13).
- **Overflow (Iteration 13)**: `overflow-x: auto; overflow-y: hidden; flex-wrap: nowrap;
  touch-action: pan-x`. Before this the bar was `overflow: hidden` with no wrap and no scroll, so on
  a narrow viewport it did not overflow — it **silently truncated**, and the segments past the fold
  were simply unreachable. Segment order and every segment's `flex-shrink: 0` are unchanged; the
  card widths scale via `scaledPx()` at each `<Card width>` call site.
  ⚠️ **`flex-wrap` must stay `nowrap`.** Wrapping would double the bar's height, eat the map, and
  produce a layout that exists nowhere on desktop — a redesign, not a scale.
  ⚠️ **`.hud-event-cards` carries the bar's only `flex-grow: 1`** — it is a content segment that
  also plays the growing-spacer role. Zeroing it leaves nothing absorbing free space, and since
  `.hud-bottom-bar` declares no `justify-content` the segments bunch left and the right cluster
  pulls off the right edge, at *every* viewport. Iteration 13's plan asked for exactly that change
  (it assumed a dedicated spacer element, which does not exist); it was caught before landing and
  the invariant is now pinned by `BottomBar.test.ts`. `flex: 1 1 auto` with `min-width: 0` already
  collapses before any segment, because every sibling is `flex-shrink: 0`.
- **Layout** (`src/hud/bottom/BottomBar.tsx`): a flex row —
  `[FactionPanel][BuildableUnits][ModuleSlots]` (left cluster) → flex spacer →
  `[ResourceSummaryPanel][divider][EventCardsInPlay][divider][TechnologiesInPlay]` →
  `[CardHand][DrawDiscardPiles]` (right cluster). **Iteration
  2** pulled `ResourceCards` and `CardHand` out of this row entirely (see below) — the bar shrank
  and lost the divider that used to separate `ResourceCards` from `ModuleSlots`. **Iteration 2.1
  moved `CardHand` back into this row** — a compact inline slot in the right cluster, between
  `EventCardsInPlay` and `DrawDiscardPiles` (see "The hand" below and §5) — after it had briefly
  been its own screen-centered overlay in Iteration 2. **Iteration 3.1 (item 1) moved
  `ResourceSummaryPanel` back into this row too** — reversing Iteration 3's choice to make it a
  fixed top-of-map overlay; a **follow-up placed it to the LEFT of `EventCardsInPlay`** (panel,
  then its divider, then the event cards) per maintainer feedback (see "Resource summary panel"
  below for why and what changed). **Iteration 6, Stream H3** (doc
  `.../iteration6/10-technology-purchase.md` §9) added `TechnologiesInPlay` immediately to the
  RIGHT of `EventCardsInPlay`, across its own divider — a purchased technology with a permanent
  play-area effect, rendered read-only exactly like an event card (see §13.18 of "The build
  modal").
- **Segments and files**:

  | Segment | File | Renders |
  |---|---|---|
  | Faction panel | `src/hud/bottom/FactionPanel.tsx` | 56px `<FactionBadge>` showing the local player's real `heroArt` (iter. 2; falls back to the `[PLACEHOLDER]` initials fill when `imageSrc` is absent) + leader name |
  | Buildable units | `src/hud/bottom/BuildableUnits.tsx` | `[PLACEHOLDER]` tiles, one per `localPlayer.buildableUnits`, resolved through `catalog.units`; non-interactive in mock mode (live mode adds a drag-to-build affordance per tile, unrelated to the Build button below — see [`12-live-map.md`](./12-live-map.md) §12.4.6). Also renders the **Build** button (building-modal task) — see "The build modal" below |
  | Module slots | `src/hud/bottom/ModuleSlots.tsx` | `[PLACEHOLDER]` `<SlotBox filled?>` grid from `localPlayer.moduleSlots` |
  | Event cards in play | `src/hud/bottom/EventCardsInPlay.tsx` | `<Card>` (real card model) per `localPlayer.eventCardsInPlay`, width `CARD_W_INPLAY = 72`px (iter. 2 bump, was 56) |
  | Technologies in play | `src/hud/bottom/TechnologiesInPlay.tsx` | (Iteration 6, Stream H3) `<Card>` per `localPlayer.playAreaTechnologies` — the server's own list; the client never inspects a technology's `outcome` to decide placement (doc 10 §9.1). Same width as event cards in play, fixed-width (not the flex spacer) |
  | Resource summary panel | `src/hud/bottom/ResourceSummaryPanel.tsx` | (iter. 3.1, moved inline — see below) compact 4-field summary (unavailable workers / worker pool / crystal / gas); click opens the detail `<Modal>` |
  | Hand | `src/hud/bottom/CardHand.tsx` | (iter. 2.1, back inline) compact, heavily-overlapped fan of `<Card>`s for `localPlayer.hand`, capped to ~8vw wide at rest; click a card to persistently enlarge it — see §5 "The hand" |
  | Draw/discard piles | `src/hud/bottom/DrawDiscardPiles.tsx` | `<CardBack count={drawCount}>`; discard is `<Card>` if `discardTopId` is set, else `<CardBack count={discardCount}>`; width `CARD_W_DRAW_DISCARD = 68`px (iter. 2 bump, was 54) |

- **File**: `src/hud/bottom/BottomBar.tsx` + `BottomBar.css`.

**Resource summary panel** (`src/hud/bottom/ResourceSummaryPanel.tsx` + `ResourceSummary.css`,
**Iteration 3** — renamed and rewritten from `ResourceCards.tsx`, which read-only rendered every
resource card in full at the top of the play area; **relocated in Iteration 3.1**):

- **Iteration 3** originally mounted it as its own fixed, top-of-play-area overlay (a sibling of
  `<BottomBar>` inside `<HudOverlay>`), floating over the top-left of the map. **Iteration 3.1
  (item 1)** moved it INLINE into `<BottomBar>`'s flex flow — no longer a fixed overlay, no longer
  rendered by `<HudOverlay>` at all; it sits in the bottom play-area row like every other bar
  segment, `flex-shrink: 0`, sized to fit `--bottom-h`. Maintainer feedback + the
  `iteration3/current-2.png` screenshot flagged the old floating placement as reading wrong. A
  **follow-up positioned the panel to the LEFT of `<EventCardsInPlay>`** (panel → divider → event
  cards) and **restacked its fields vertically**: the worker-pool strip sits on top, with the
  crystal + gas fields in a row beneath it (`.resource-summary` is `flex-direction: column`, the
  two resource fields wrapped in `.resource-summary__resources-row`; the per-field widths were
  shrunk so both stacked rows fit under `--bottom-h`). This replaced the intermediate single
  horizontal-row layout.
- **Iteration 3.1 (item 1) also removed the `[PLACEHOLDER]` "MODULES" stub** that used to sit
  beside the four fields — it duplicated the real `<ModuleSlots>` already in the bar's left
  cluster, so it's gone entirely (component markup + its CSS), not just relabeled. The panel is now
  exactly the four fields below, driven by server-provided aggregates
  (`localPlayer.workers` / `.resourceSummary`, §6):
  1. **Unavailable Workers** / **Worker Pool** — one `resources/workerpool.png` background (both
     labelled halves in one image) with two number overlays centered at fractions `0.25`/`0.75` of
     the strip width (`resourceLayout.ts`'s `workerPoolHalfCenters()`), showing
     `workers.unavailable`/`workers.available` verbatim. **Iteration 3.1 (item 3)**: the two
     numbers no longer sit at the same height — the `workerpool.png` art's two labelled halves are
     inset differently (the "Unavailable Workers" half reserves empty backdrop above it), so the
     Worker Pool number stays vertically centered while the Unavailable Workers number is nudged
     down by `resourceLayout.ts`'s `unavailableWorkerYOffsetPx(stripHeightPx)` —
     `UNAVAILABLE_WORKER_Y_OFFSET_FRACTION = 0.15` of the strip's own rendered height, not a fixed
     px literal.
  2. **Crystal** / **Gas** — `crystal-blank.png`/`gas-blank.png` card art with a worker-symbol +
     placed-count cluster on the left (`RESOURCE_FIELD_ANCHORS.worker = 0.22`) and the type's value
     on the right (`RESOURCE_FIELD_ANCHORS.value = 0.78`), from `resourceSummary.crystal`/`.gas` —
     these are **independent server aggregates**, not summed client-side from `resourceCards`
     (the UI never computes a total, per the cardinal rule the plan set out).

  Every field's rendered height is derived from its asset's **measured** pixel aspect (never a
  literal), via `resourceLayout.ts`'s `workerPoolHeightPx`/`resourceFieldHeightPx` — same pattern
  `STRIP_HEIGHT_PX` used in Iteration 2. `groupResources`/`stackOffset` (Iteration 2's per-planet
  grouping/stacking helpers) still live in `resourceLayout.ts` but are now used only by the modal's
  detail view (below), not the compact panel.

  **The worker-symbol icon is doubled in size, both here and in the modal (Iteration 3.1, items
  2/6A)**: `--worker-icon-size: 52px` (was 26px) for this compact panel and
  `--worker-icon-size-detail: 60px` (was 30px) for the modal — two `:root` custom properties in
  `index.css`, since the two contexts render at different overall scales. The doubled compact-panel
  icon is deliberately allowed to overflow its (shorter) crystal/gas field art.

  **Interaction, unchanged since Iteration 3 except for its dismissal policy (see below)**: the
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

**The hand — inline again as of Iteration 2.1** (`src/hud/bottom/CardHand.tsx` + `.css`): Iteration
2 briefly made the hand its own fixed, horizontally-centered, screen-protruding MTG-Arena overlay
(`position: fixed; left: 50%; bottom: 0`, protruding past the viewport at rest, full-reveal on
hover). **Iteration 2.1 retired that model entirely** and moved the hand back inline into
`<BottomBar>`'s right cluster (see the segments table above) — compact, heavily overlapped, and
not meant to be readable except when a card is explicitly clicked. See §5 "The hand" for the full
current interaction model.

**The build modal (building-modal task)** — `<BuildableUnits>` renders a dedicated **Build**
button (`src/hud/bottom/BuildableUnits.css`'s `.hud-buildable-units__open-build`) alongside its
tile grid, calling `buildStore.openOverlay()`. It opens `<BuildOverlay>` — a **coordinated pair**
of `<Modal>`s (a right-side Building modal + a center-top Staging modal) that render/close
together, drag-linked so a tile dragged out of the Building modal can be dropped into the Parking
space. This is a **client-only prototype**: nothing it does is sent to the server. Full detail,
including the live catalog data (`Catalog.buildTracks`/`raceBuildCosts`) it's built on: see
[§13 · The build modal](./13-build-modal.md).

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
  so it never encroaches on the bottom bar beneath it.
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
