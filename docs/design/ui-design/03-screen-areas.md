*Part of [UI Design — As-Built](../ui-design.md).*


## 3. The four screen areas

Layout tokens live on `:root` in `src/index.css` and are the single source of truth for every
panel's geometry:

| Token | Value | Used by |
|---|---|---|
| `--rail-w` | `clamp(140px, 12.5vw, 220px)` | Left rail width |
| `--bottom-h` | `clamp(120px, 16.5vh, 200px)` | Bottom bar height |
| `--topbar-h` | `clamp(40px, 6vh, 56px)` | Top bar height |
| `--hud-gap` | `8px` | Play-boundary inset from the panels |
| `--z-canvas` | `0` | `.map-viewport` |
| `--z-hud` | `10` | `.hud-overlay` |
| `--z-hud-pop` | `40` | Expanded hand / enlarged-card portal target |
| `--chrome-bg` / `--chrome-bg-alt` | `#0b0e14` / `#12151d` | Panel backgrounds |
| `--panel-accent` | `#3ad0b0` | Borders, active-phase highlight, play boundary |
| `--radius-sm` / `--radius-md` | `2px` / `6px` | Corner radii |
| `--space-1` / `--space-2` | `4px` / `8px` | Spacing steps |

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

- **Geometry**: `position: fixed; left: 0; bottom: 0; width: 100vw; height: var(--bottom-h)`, `pointer-events: auto`.
- **Layout** (`src/hud/bottom/BottomBar.tsx`): a flex row —
  `[FactionPanel][BuildableUnits][ModuleSlots]` (left cluster) → flex spacer → `[EventCardsInPlay]`
  → `[CardHand][DrawDiscardPiles]` (right cluster). **Iteration 2** pulled `ResourceCards` and
  `CardHand` out of this row entirely (see the overlay below) — the bar shrank and lost the
  divider that used to separate `ResourceCards` from `ModuleSlots`. **Iteration 2.1 moved
  `CardHand` back into this row** — a compact inline slot in the right cluster, between
  `EventCardsInPlay` and `DrawDiscardPiles` (see "The hand" below and §5) — after it had briefly
  been its own screen-centered overlay in Iteration 2. `ResourceCards` is unaffected.
- **Segments and files**:

  | Segment | File | Renders |
  |---|---|---|
  | Faction panel | `src/hud/bottom/FactionPanel.tsx` | 56px `<FactionBadge>` showing the local player's real `heroArt` (iter. 2; falls back to the `[PLACEHOLDER]` initials fill when `imageSrc` is absent) + leader name |
  | Buildable units | `src/hud/bottom/BuildableUnits.tsx` | `[PLACEHOLDER]` tiles, one per `localPlayer.buildableUnits`, resolved through `catalog.units`; non-interactive |
  | Module slots | `src/hud/bottom/ModuleSlots.tsx` | `[PLACEHOLDER]` `<SlotBox filled?>` grid from `localPlayer.moduleSlots` |
  | Event cards in play | `src/hud/bottom/EventCardsInPlay.tsx` | `<Card>` (real card model) per `localPlayer.eventCardsInPlay`, width `CARD_W_INPLAY = 72`px (iter. 2 bump, was 56) |
  | Hand | `src/hud/bottom/CardHand.tsx` | (iter. 2.1, back inline) compact, heavily-overlapped fan of `<Card>`s for `localPlayer.hand`, capped to ~8vw wide at rest; click a card to persistently enlarge it — see §5 "The hand" |
  | Draw/discard piles | `src/hud/bottom/DrawDiscardPiles.tsx` | `<CardBack count={drawCount}>`; discard is `<Card>` if `discardTopId` is set, else `<CardBack count={discardCount}>`; width `CARD_W_DRAW_DISCARD = 68`px (iter. 2 bump, was 54) |

- **File**: `src/hud/bottom/BottomBar.tsx` + `BottomBar.css`.

**Iteration 2 — one fixed overlay, no longer part of the bar's flex flow** (mounted by
`<HudOverlay>`, a sibling of `<BottomBar>`, see §2.2):

- **Resource-card panel** (`src/hud/bottom/ResourceCards.tsx` + `.css`) — replaces the old
  `[PLACEHOLDER]` `<TokenChip>`-per-card row. Anchored top-left of the play area:
  `position: fixed; top: calc(var(--topbar-h) + var(--hud-gap) * 2); left: calc(var(--rail-w) +
  var(--hud-gap) * 2)`, `pointer-events: auto`. Renders the two default resource-field headers
  (`catalog.resourceHeaders.crystal`/`.gas`) side by side, then one row per planet (first-appearance
  order in `localPlayer.resourceCards`) with a crystal column and a gas column, each holding that
  planet's real resource-card art (`ResourceCardState.art`). Same-planet, same-type cards
  overlap-stack (see §6/§7 for the layout math). Read-only, no interaction.

**The hand — inline again as of Iteration 2.1** (`src/hud/bottom/CardHand.tsx` + `.css`): Iteration
2 briefly made the hand its own fixed, horizontally-centered, screen-protruding MTG-Arena overlay
(`position: fixed; left: 50%; bottom: 0`, protruding past the viewport at rest, full-reveal on
hover). **Iteration 2.1 retired that model entirely** and moved the hand back inline into
`<BottomBar>`'s right cluster (see the segments table above) — compact, heavily overlapped, and
not meant to be readable except when a card is explicitly clicked. See §5 "The hand" for the full
current interaction model.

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
