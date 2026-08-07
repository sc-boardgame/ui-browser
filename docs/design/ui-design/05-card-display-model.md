*Part of [UI Design — As-Built](../ui-design.md).*


## 5. The card display model

One component owns preview, hover-enlarge, and on-demand loading for **every** card anywhere in the
app — the hand, event cards in play, the discard pile, and (Iteration 11) the event-card tray all
reuse it.

**Iteration 2 — larger playfield cards**: in-play and draw/discard cards were bumped ~25% wider,
centralized in `src/hud/common/cardSizes.ts` (`CARD_W_INPLAY = 72` for `EventCardsInPlay`,
`CARD_W_DRAW_DISCARD = 68` for `DrawDiscardPiles` — both were previously 56/54px), mirrored as
`--card-w-inplay`/`--card-w-draw-discard` custom properties in `src/index.css` for visibility (the
CSS vars are documentation only — components pass plain TS numbers as the `width` prop). Resource
cards (§7 below) are explicitly exempt — they keep their own, smaller sizing.

### `<Card>` (`src/hud/common/Card.tsx`)

- Renders a small **preview** `<img>` (`loading="lazy"`, `decoding="async"`) inside a fixed-size
  `div` (width prop, height derived from `CARD_ASPECT`), plus a lightweight CSS placeholder shown
  until the image is `loaded`.
- On `pointerenter` (after `ENLARGE_DELAY_MS = 130`) or `focus` (immediate, for keyboard/a11y),
  portals a full-quality `<img>` into the shared pop layer (see below), positioned by
  `src/hud/common/cardPosition.ts`'s `computeEnlargedPosition` — centers on the preview's screen
  rect, then clamps so the enlarged box (24% of viewport width, clamped to `[220, 340]`px) never
  overflows the viewport (`margin = 12`px). Collapses on `pointerleave` (`COLLAPSE_DELAY_MS = 100`,
  cancelled if the pointer re-enters either the preview or the portaled overlay) or `blur`.
- **Iteration 3, D1 — lifted higher**: `computeEnlargedPosition` gained a `liftPx` parameter
  (default `0`, so every pre-existing caller is unaffected) that subtracts from the computed
  `idealTop` **before** the clamp runs — the enlarged box floats above the preview's center rather
  than being centered exactly on it, while the clamp still guarantees it never leaves the viewport
  (a large lift on an already-top-of-screen card just clamps to `margin`, never pushed off-screen).
  `Card.tsx` passed `height * ENLARGED_LIFT_FRACTION` (`ENLARGED_LIFT_FRACTION = 0.35`) to both
  triggers that share the one `computeEnlargedStyle` call.
- **Iteration 3.1, Stream D2 — top-anchored instead (D1's lift was ineffective)**: a fresh
  screenshot (`iteration3/cards.png`) showed enlarged cards STILL appearing at effectively the
  same height as before D1 — for a preview near the bottom of the screen (the hand, event cards,
  discard), the un-lifted "ideal" top already lands well past the clamp's bottom-anchored max, and
  D1's modest, card-height-relative lift (`~0.35 * ~470px ≈ 165px`) wasn't enough to pull the ideal
  top back under that max, so the clamp kept winning and the box stayed pinned low in practice. The
  fix scales the lift by the **viewport height** instead of the card's own height:
  `ENLARGED_TOP_ANCHOR_FRACTION = 1` (replacing `ENLARGED_LIFT_FRACTION`), fed into
  `computeEnlargedPosition` as `window.innerHeight * ENLARGED_TOP_ANCHOR_FRACTION`. Since the
  pre-clamp ideal top is at most `viewport.height`, subtracting a full viewport height from it
  always drives the ideal top to `<= 0`, i.e. below the clamp's `margin` floor — so the existing
  clamp reliably pins the enlarged card to the **top margin** regardless of card size, preview
  position, or viewport size, rather than depending on a lift magnitude tuned relative to the card.
  A preview already near the top clamps to the same margin either way (no regression). Both
  triggers that share `computeEnlargedStyle` — the hover-enlarge and the hand's
  click-`forceEnlarged` — get this top-anchor, so a hovered event/discard card and a clicked hand
  card now reliably float near the top of the viewport, clearing the lower play-area UI (other
  cards, piles, panels — including the bottom bar's cards) underneath; verified with new
  `cardPosition.test.ts` cases (a bottom-of-screen preview, a mid-screen preview, a top-of-screen
  no-regression check, and a grid sweep asserting the box never overflows the viewport) and a
  screenshot comparison confirming the bottom-bar cards stay visible/clickable underneath.
- Hover/enlarge state routes through `uiStore.hoveredCardId`/`enlargedCardId` — not local
  component state — so only one card is ever enlarged app-wide.

### `useCardImage` (`src/hud/common/useCardImage.ts`)

- Gates loading behind an `IntersectionObserver` (`rootMargin: '200px'`) on the preview element, so
  off-screen/collapsed-hand cards never load — **or** an explicit `prefetch()` call (which `<Card>`
  fires on `pointerenter`, so the enlarge feels instant rather than waiting on scroll-into-view).
- Every load funnels through one **module-level, shared, concurrency-capped queue**
  (`src/hud/common/loadQueue.ts`'s `createConcurrencyQueue(4)`), so many simultaneously-visible
  cards don't all decode at once. An `inFlight: Map<url, Promise>` additionally de-dupes loads of
  the same asset across multiple `<Card>` instances (e.g. a card visible in both a hand sliver and
  the open fan).
- Environments without `IntersectionObserver` fall back to loading immediately (documented as a
  deliberate "load rather than never load" choice).

### The hand (`src/hud/bottom/CardHand.tsx`) — reworked again in Iteration 2.1

Iteration 2 rebuilt the Iteration-1 collapsed-stack-that-opens-on-hover hand as an **always
revealed face-up**, MTG-Arena-style fan: a fixed, horizontally-centered overlay that protruded past
the bottom of the viewport at rest, with a reachability-invariant hover-lift model for enlarging a
card. **Iteration 2.1 retired that model entirely** in favor of a much smaller, quieter hand that
behaves like an ordinary bar segment rather than a floating overlay:

- **Mounting**: `<CardHand>` is back inline — a compact slot in `<BottomBar>`'s right cluster,
  between `<EventCardsInPlay>` and `<DrawDiscardPiles>` (see §2.2/§3) — no longer its own
  `<HudOverlay>`-mounted fixed overlay. `uiStore.handOpen` had already been retired in Iteration 2
  and stays retired; the hand's own hover state (`handHovered`) is still local component state.
- **Rest state**: the whole fan is capped to a total width of ~8vw
  (`handMaxFanWidthPx(viewportWidth)`, `HAND_MAX_WIDTH_VW_FRACTION = 0.08`, in
  `src/hud/common/handLayout.ts`) with heavy overlap (`DEFAULT_HAND_CONFIG.restOverlap = 0.85`,
  `cardWidth: 84`) — only a thin sliver of each card shows; the hand is explicitly not meant to be
  readable at rest.
- **Hover**: hovering anywhere in the hand's hit-area (`.hud-hand`) produces only a **slight**
  overlap-preserving spread (`hoverOverlap = 0.68`, still `< 1` so cards keep overlapping) — cards
  remain not readable from hover alone. This replaces Iteration 2's full-reveal hover-lift.
- **Click-to-enlarge, not hover-to-enlarge**: clicking a card sets `uiStore.selectedCardId`
  (`src/state/uiStore.ts` — a new field, distinct from the pre-existing hover-driven
  `enlargedCardId`; see "The shared pop layer" below) via `CardHand`'s `clickCard`, which toggles
  it (clicking the already-selected card clears it). `<CardHand>` passes
  `forceEnlarged={isSelected}` to that card's `<Card>` (`enlargeOnHover={false}` still suppresses
  the hover path on every hand card, as in Iteration 2). The enlarge is **persistent** — it stays
  open until another card is clicked, or the user clicks away — via a `document`-level
  `pointerdown` listener in `CardHand` that clears `selectedCardId` when the click target is
  outside both the hand's own container and the portaled `.hud-card-enlarged` overlay (so clicking
  the enlarged card itself, which is portaled elsewhere in the DOM, doesn't dismiss it).
- **`<Card forceEnlarged>`** (`src/hud/common/Card.tsx`, an additive prop): drives `isEnlarged =
  forceEnlarged || enlargedCardId === id`, independent of hover/focus timers and of the shared
  `enlargedCardId` field, so a clicked hand card reuses `<Card>`'s existing preview/enlarge/portal
  machinery — the same shared-pop-layer presentation used by a hovered event-in-play or discard
  card — just triggered by click and held open rather than timing out on `pointerleave`.
- **What was retired**: the old whole-hand-lift, per-card focus-lift, `focusedCardScale`, arc-droop
  (`arcCurvePx`), and the **reachability invariant** (`handHoverLift`/`focusedCardLift`, derived so
  a focused card's enlarge could never block a neighbor's hover target) are all gone — that
  machinery existed only to make a large hover-driven overlay usable, and the hand no longer has
  one.
- **Iteration 3, D2 — hover-expand isolated from its neighbors**: hovering the hand used to grow
  `CardHand`'s `containerWidth` from whichever step (rest/hover) was active; since the hand is an
  inline flex item in `BottomBar`'s right cluster (`[divider][CardHand][divider][DrawDiscardPiles]`),
  that reflowed the divider + `<DrawDiscardPiles>` and dragged `<EventCardsInPlay>` sideways with
  it, and the growth was one-sided (only rightward, within the flex item's slot). The fix takes the
  hover spread out of layout flow: `.hud-hand` (the flex slot) now has a **fixed** width — always
  derived from the **rest** step via the new pure helper `handContainerWidth(count, cfg)`
  (`handLayout.ts`), never the hover step — and `overflow: visible`, so the container's flex
  footprint never changes between rest and hover and nothing else in the bar reflows. The `.hud-hand__fan`
  stays centered inside that fixed box; on hover, only the per-card `translateX` (still driven by
  `handHoverStep`) grows, spreading cards symmetrically both left and right past the fixed box's
  edges via `overflow: visible`, rather than growing the box itself. A `--hand-shift-left: 28px`
  custom property (`index.css`, applied as `margin-right` on `.hud-hand` in `BottomBar.css`, plus
  `flex: 0 0 auto` so the slot truly never grows) nudges the whole hand a bit further from
  `<DrawDiscardPiles>` so the widened hover fan has room to spread without overlapping the piles.

All remaining layout math is pure and lives in `src/hud/common/handLayout.ts` (rewritten again,
unit-tested in `handLayout.test.ts`): `handRestStep(count, cfg)` / `handHoverStep(count, cfg)`
derive the per-card center-to-center step for the two states — rest is constrained by both a
heavy-overlap floor (`cardWidth * (1 - restOverlap)`) and the ~8vw budget spread across the gaps,
whichever is smaller; hover uses a fixed, smaller overlap and is allowed to exceed the rest budget
a little. `computeHandLayout(count, index, cfg, step, selectedIndex)` returns each card's
`translateX`, `rotateDeg` (a small fanned tilt, `maxRotateDeg: 6` — much less than Iteration 2's
`16`), and `zIndex` (base per-card stacking, with the selected card boosted to
`SELECTED_Z_INDEX = 5000`). **(Iteration 3)** `handContainerWidth(count, cfg)` derives the hand's
outer container width purely from `handRestStep` — the fan span (center-to-center, first to last
card) at rest, plus one card width so the outermost cards' halves aren't clipped — deliberately
taking no `step`/hover-state input, per the D2 fix above. There is no `translateYRest`/protrusion/
arc-droop math anymore — the hand renders inline in normal flex flow, not as a floating/clipped
overlay, so none of that is needed.

### The event-card tray — a fourth `<Card forceEnlarged>` consumer (Iteration 11)

`src/hud/event/EventCardTray.tsx` is the fourth consumer of the click-to-select-and-persist
mechanism the hand established: `<Card forceEnlarged={selectedCardId === id}>`, the exact prop
`CardHand.tsx` drives, reused with **zero** second implementation. Selecting a card in the tray
toggles it enlarged (selecting the already-selected card deselects it, the same "click again to
close" gesture `CardHand.tsx`'s `clickCard` uses); clicking away — outside the tray's own container
*and* outside the portaled `.hud-card-enlarged` overlay — clears the selection, a verbatim copy of
`CardHand.tsx`'s own click-away effect.

**The tray's selection is deliberately its own store, `src/live/hud/eventCardPlayStore.ts`'s
`selectedCardId`, never `uiStore.selectedCardId`.** That field belongs to the combat hand, for an
unrelated decision (which combat-hand card is enlarged); sharing it would mean selecting a card in
one surface silently deselects whatever was selected in the other. Two independent surfaces get two
independent selection cursors, each read by exactly the surface that owns it —
`EventCardTray.test.tsx` pins the independence with its own named test ("the tray's selection is
independent of `uiStore.selectedCardId`"). This is the same shape the hand and the tray each already
have with `enlargedCardId` (the shared *hover* slot, `<Card>`'s own field) — a third, `forceEnlarged`-
driven cursor that neither surface's click path ever touches.

Cards in the tray render at `CARD_W_EVENT_TRAY = 150` (`src/hud/common/cardSizes.ts`), a new sibling
of `CARD_W_INPLAY`/`CARD_W_DRAW_DISCARD` — deliberately larger than either, and larger than the
hand's own compact rest width, because the tray is meant to be read side-by-side (the maintainer's
"prominently... in the centre of the screen"), not skimmed as a thin sliver. `cardSizes.test.ts`
pins that at least four cards fit side by side, with margin to spare, at a conservative 16:9 desktop
width — the row's own width budget enforces that constraint, not the constant alone. Full account of
why the *component*, though not its store, lives at `src/hud/event/` rather than `src/live/hud/`:
[`16-event-cards.md`](./16-event-cards.md) §16.2.1.

### The shared pop layer (`src/hud/common/PopLayer.tsx` / `popLayerContext.ts`)

A single DOM node (`.hud-pop-layer`, `z-index: var(--z-hud-pop)` = 40) is created once by
`<PopLayerProvider>` (wrapping `TopBar`/`LeftRail`/`BottomBar`/`ResourceSummaryPanel` — renamed
from `ResourceCards` in iter. 3 — inside `<HudOverlay>` — `<CardHand>` is inside this tree too,
iter. 2.1, as a child of `<BottomBar>`) and
exposed via `usePopLayer()`. `<Card>`'s built-in enlarge overlay portals into this one node, so
expanded content renders above the bottom bar without shifting page layout. Consumers must
tolerate `null` on the very first render (the ref hasn't committed yet) and simply skip portaling
until it appears. **Iteration 2** briefly took `<CardHand>` out of this mechanism entirely (its own
fixed overlay, each hand card's focused-enlarge rendered in place rather than portaling).
**Iteration 2.1 reverses that**: hand cards go back through the same shared portal as every other
`<Card>` — a click sets `uiStore.selectedCardId`, `<CardHand>` passes `forceEnlarged={isSelected}`
to that card's `<Card>`, and `<Card>`'s existing `isEnlarged`/portal-into-`popLayer` logic (already
used for hover) does the rest; `forceEnlarged` is just a second trigger for the one presentation
path, independent of hover's `enlargedCardId`. **Iteration 3**: the new reusable `<Modal>`
(`src/hud/common/Modal.tsx`, §6/§2 — first consumed by the resource summary panel) portals into
this exact same `usePopLayer()` node, so the resource detail modal floats above the HUD the same
way an enlarged card does, without a second portal target.

### Event-card art — Iteration 2 retired the sprite-sheet slicing pipeline

Iteration 1 shipped 2 event cards sliced at runtime-adjacent build time from a 5000×4900 sprite
sheet (`eventcardsfront.jpg`, 10 columns × 45 cells) via `src/engine/eventCardGrid.ts`'s
`EVENT_GRID`/`eventCardRect(index)`. **Iteration 2 switched to individual, high-quality,
phase-sorted source files** instead — the upstream `assets/main/shared/cards/event/` sprite sheet
was replaced by per-card files (e.g. `.../event/1/Aggressive Strategy x2.jpg`), copied by
`scripts/prep-assets.mjs` straight to `public/assets/cards/event/{101,102,103}.jpg` (ids in the
100+ range, distinct from combat-card ids 0–20 in the same `Catalog.cards` map) and treated by
`<Card>` exactly like any other card. **`eventCardGrid.ts` and its test are left in the tree but are
now unused/dead code** — the plan only asked to "wire the new high-quality event-card files," but
the source sprite sheet it depended on was actually removed upstream, so the slicing module has no
live caller (see §8's Iteration 2 note and §10).

**Full per-card live mapping.** The 3 mock samples above (`101/102/103.jpg`) covered mock mode
only; **live mode** left every event card's `art` undefined (placeholder faces). That gap is now
closed by `src/live/projection/eventCardArtManifest.ts` — a hand-verified table mapping each of the
70-card base-game deck's **38 distinct `(printedName, stage)` designs** to its real source file
under `../assets/main/shared/cards/event/{1,2,3}/` (stage I/II/III → dir 1/2/3), copied by
`prep-assets.mjs` to `public/assets/cards/event/<name-slug>-<stage>.jpg`. `projectCatalog.ts` now
sets `art: eventCardArt(printedName, stage)` per event card, so live event cards render their real
images. The manifest documents its verification (the ` x2`/` x3` copy-count suffixes checked 1:1
against the engine's `event(name, count, …)` data, all ` - BW` Brood-War files excluded as
out-of-base-game, two rulesEngine↔filename spelling mismatches reconciled by content, and "Retreat"
correctly treated as two distinct designs — one at stage I, one at stage II — via the
stage-qualified key). Technology-card art stays a separate future follow-up.

### Technology-card art (Iteration 6, Stream H4 — `src/live/projection/technologyArtManifest.ts`)

The gap the previous paragraph called out is now closed for Technology cards too. All **36
distinct base-game Technology designs** (11 protoss + 12 terran + 13 zerg —
`rulesEngine`'s `TechCardFixtures.techCards(Race)`, one list per race, shared by both of that
race's leaders) resolve to real source files via `src/live/projection/technologyArtManifest.ts`,
a hand-verified table in the same shape as `cardArtManifest.ts`/`eventCardArtManifest.ts` above,
cross-checked on disk by `technologyArtManifest.test.ts` (self-skips without `../assets`, per
commit `5faa30f`'s established convention).

The source pack made this the messiest of the three manifests (docs/agents/tasks/iteration6/
10-technology-purchase.md §8, budgeted as the largest single item in that stream):

- **Technologies are race-level, but the art is filed per LEADER**, in three different filename
  conventions (`aldaris`'s `Title Case With Spaces.jpg`, `tassadar`'s `squashedlowercase.jpg`,
  and a Title Case convention shared by the other four leaders) — and **one leader,
  `terran/arcturusmengsk`, has no `technology/` directory on disk at all**. The manifest picks
  exactly **one leader per race as the sole source** for both of that race's leaders
  (`aldaris`/protoss, `jimraynor`/terran — the only option — `theovermind`/zerg), so
  `arcturusmengsk`'s missing directory is simply never read, and the manifest's own header
  records why each leader was picked over its same-race sibling.
- **Numeric-suffix files are printed-combat-value variants of one design**, not different
  technologies (e.g. `Yamato Gun 10-8.jpg` vs `Yamato Gun 9-9.jpg` are two printed copies of the
  same Terran technology with different footer values). Since art resolves by printed name only
  (cost never comes from name or art — see doc 10 §5), exactly one variant ships per name; opening
  a sample per race confirmed each depicts its named technology correctly regardless of the
  specific footer values.
- **Two entries are combined-printing scans**: `Summon Archon and Dark Archon.jpg` (protoss) and
  `Guardian and Devourer Aspect.jpg` (zerg) each depict the base-game unlock this catalog
  implements PLUS a Brood War unlock it does not. No base-game-only file exists for either design
  in the source pack; both were opened and read in full — the base-game ability text appears
  verbatim as a strict subset of the printed card. Recorded as a known limitation (see
  [`10-known-limitations.md`](./10-known-limitations.md)), not silently shipped.
- Every Brood War-only file (`Charon Boosters`, `Khaydarin Core`, `Lurker Aspect`, and 12 others
  across the three races) was excluded — none of them appear in `TechCardFixtures.java`'s
  base-game lists.

**Coverage: all 36 base-game technologies are verified — there is no unverified technology to
report.** Public path: `/assets/cards/technology/<race>/<slug>.jpg`, **race-keyed rather than
leader-keyed** (both of a race's leaders share one copied file), which is also what keeps the two
same-named-but-different designs (`Cloaking Field`: protoss 0m/1g, terran 0m/2g — doc 10 §5's own
example) from colliding on disk.

> **SUPERSEDED, post-Iteration-6 (see [`13-build-modal.md`](./13-build-modal.md) §13.28.5).** Two of
> the claims in this section are no longer true, and the manifest has been reworked accordingly.
> **(1) The art is per FACTION, not per race.** `terran/arcturusmengsk` now HAS its own
> `cards/technology/` directory (22 files), so all six leaders have one, and the files genuinely
> differ between the two leaders of a race (`md5sum`-verified on `Nuke`, `Recall`, `Consume`) — a
> technology is race-level as a *rule*, but its printed card is faction-specific art. The
> one-leader-per-race source rule and `TECHNOLOGY_SOURCE_LEADER` are gone; every leader's own
> directory is read. **(2) A numeric-suffix sibling is a different printed COPY, not an
> interchangeable variant of one design.** The catalog carries two or three separate `CardId` copies
> of most designs, and every value-bearing design's copies print different combat values, so shipping
> "exactly one variant per name" gave copies a player can hold at once the same card face. Each entry
> now lists one source file per printed copy, and `projectCatalog.ts` assigns them per `CardId` by
> matching each copy's own printed values against the filename's `<attack>-<health>` suffix. Public
> path is now `/assets/cards/technology/<leader>/<slug>-<copy>.jpg`. The combined-printing-scan and
> Brood-War-exclusion notes above are unchanged and still accurate.

**Now wired into `projectCatalog.ts`** (Iteration 6, Stream H3, doc 10 §8.0/§9). A sibling
`technologyCardArtById(catalog)` walks `catalog.raw.factionCardPool` — the exact same walk
`combatCardArtById` (above) already does — and matches by printed name against
`technologyArt(leader, printedName)` instead of `combatCardArt`. Its results merge into the same
`Catalog.cards[...].art` field: `art: artByCardId.get(c.id) ?? technologyArtByCardId.get(c.id)`.
The two never overlap on a real id (a card is either a real combat design or a real technology
design, never both), so the fallback order is immaterial. `TechnologyTile.tsx` and the staging
canvas's parked model both start showing real technology art with **zero** further changes — the
tile because it already rendered through `<Card id={cardIdForTech}>`, the parked model because
`buildModels.tsx`'s `ModelView` already had a `technologyArt` prop waiting to be threaded in
(`StagingCanvas.tsx`'s `ParkedItem` now resolves it via `catalog.technologyCardIds` → `catalog.cards[...].art`,
the same bridge the tile uses).

**The pre-existing `projectCatalog.test.ts` case this legitimately changed.** That file used to pin
"a Technology card never resolves art via this path" using id 31 ('Bunker') as its example — which,
it turns out, IS one of the 36 verified base-game technologies, so it now resolves real art rather
than staying undefined. The test was updated, not silently dropped: it now asserts (a) the
technology DOES resolve real art through the technology manifest, and (b) the ORIGINAL guarantee
that test protected — a technology card never inheriting a COMBAT card's art via the shared
`factionCardPool` entry (Bug B's original bug) — still holds, re-pinned inline via
`combatCardArt('jimraynor', 'Bunker')` staying `undefined`, and independently guaranteed by a
`cardArtManifest.test.ts` case that exercises the combat manifest directly and has nothing to do
with the technology manifest's existence. A second new test proves the negative case doc 10 §8.2
requires: a technology whose printed name has no manifest entry still degrades to `art: undefined`,
even when it rides a real `factionCardPool` entry the resolver walks — never a guessed path.

### Draw & discard piles — per-faction back, face-up discard (`src/hud/bottom/DrawDiscardPiles.tsx`)

Two corrections to the far-right piles:

- **Draw pile shows the LOCAL player's own faction card back**, not the single shared image every
  player used to see. Each base-game leader prints its own faction-colored `genericcardbg`
  (`../assets/main/<race>/<leader>/cards/genericcardbg.<ext>` — the extension is genuinely mixed
  jpg/png across leaders, so `src/state/cardBackArt.ts` is the hand-verified single source of truth
  both `prep-assets.mjs` and the runtime resolver read from; copied to `cards/back/<leader>.<ext>`).
  The pile resolves the local player's leader slug from `heroArt` (the same path `factions.ts`
  already uses) and passes it to `<CardBack>` via a new additive `artOverride?` prop — every other
  `<CardBack>` caller (collapsed-hand slivers) is unchanged and still uses the shared
  `Catalog.cardBackArt`, which also remains the fallback when the local player isn't resolvable yet.
- **Discard pile is public/face-up.** A combat discard is not secret, so it must never render a
  face-down back. With `discardTopId` it renders a face-up `<Card>` (unchanged); without one it now
  renders a neutral dashed **empty slot** (with the count when > 0), NOT a `<CardBack>` — there is no
  hidden discard card to represent. **Live-mode fix:** the wire discard is an unordered set (no ordered "top"), but it DOES carry the cards, so `projectLocalPlayer` now projects a deterministic representative (`discardPile[last]`) as `discardTopId` — a non-empty live discard shows a real face-up card, and `undefined`/the empty slot is reserved for a genuinely empty pile.

---

[← 4 · The 3D map viewport](./04-map-viewport.md) · [Overview](../ui-design.md) · [6 · Data & contracts →](./06-data-contracts.md)
