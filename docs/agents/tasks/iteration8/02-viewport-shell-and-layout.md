# 02 — The viewport shell: modal, bands, header, exit

What this doc owns: the full-screen container, the five horizontal bands it divides into, the
header bar, the exit path, where it mounts, and how it layers against the existing HUD. The 3D
content inside band 3 is doc 03; the drag is doc 04; the cards and hands are doc 05.

---

## 1. The architecture, in one sentence

**The combat viewport is the app's own architecture, scaled down into a modal:** one full-bleed
`<Canvas>` for the 3D battlefield, with a `pointer-events: none` DOM overlay on top of it carrying
the header, the staging panels, the modules strip and the hands — each of which re-enables
`pointer-events: auto` on itself.

That is exactly what `src/App.tsx` does (`<MapViewport/>` + `<HudOverlay/>`, `.hud-overlay` being
`position: fixed; inset: 0; pointer-events: none`), and it is what makes the ask's "3d scope: main
area, skirmishes, placed cards" fall out naturally: the things in 3D are the things in the canvas;
everything else is DOM chrome above it.

```
┌─ CombatViewport ─────────────────────────────────────────────── (Modal, full-screen) ─┐
│  <CombatScene/>          ONE <Canvas>, position:absolute; inset:0; z-index:0          │
│  <CombatChrome/>         DOM overlay,  position:absolute; inset:0; pointer-events:none│
│      ├── CombatHeader        band 1   pointer-events: auto                            │
│      ├── CombatStagingArea × 2  band 2   pointer-events: auto (right only accepts drag)│
│      │   (band 3 is left empty in the DOM — the canvas shows through)                 │
│      ├── CombatModulesStrip × 2 band 4   pointer-events: auto                         │
│      └── CombatHands         band 5   pointer-events: auto                            │
└───────────────────────────────────────────────────────────────────────────────────────┘
```

**Do not build a second full-band canvas.** The staging areas render their units as `StagingTile`
mini-canvases (§2.2), which is a *different* thing — the repo's existing shared per-tile component,
already used on two surfaces.

---

## 2. The five bands

Proportions measured off [`combat-design-figma-ROUGH.png`](./combat-design-figma-ROUGH.png)
(1426 × 1026), rounded to sane tokens. All five live in one place —
`src/hud/combat/combatLayout.ts` — as CSS-length constants that the component writes onto the root
element as custom properties, so the whole vertical rhythm is one file (the same discipline
`hud/build/buildLayout.ts` established).

| # | Band | Figma px | Share | Token | Contents |
|---|---|---|---|---|---|
| 1 | Header | 0–101 | 10% | `--combat-header-h: clamp(44px, 7vh, 64px)` | back button, title, two player names |
| 2 | Staging | 101–320 | 21% | `--combat-staging-h: 21vh` | two dark panels, one per side |
| 3 | Battlefield | 320–770 | 44% | *(remainder — `flex: 1`)* | **canvas only**; no DOM |
| 4 | Modules | 770–870 | 10% | `--combat-modules-h: 10vh` | "Active Modules" 2D strip, one per side |
| 5 | Hands | 870–1026 | 15% | `--combat-hands-h: 15vh` | opponent backs (left), viewer hand (right) |

Band 3 is the **remainder**, not a fixed share: it is what absorbs an unusual viewport aspect, and
it is the one band whose content (the 3D scene) already handles being reframed, because the camera's
own framing maths takes the live canvas aspect as a parameter (doc 03 §2).

**The canvas is full-bleed, not band-3-shaped.** It spans all five bands, and the ground/backdrop
horizon is *positioned* so that the visible battlefield falls inside band 3's window (doc 03 §2.2).
Two reasons: (a) the Figma shows the background image continuing up behind the staging panels, which
is only possible if the canvas extends there; (b) a canvas that resizes when a band's height changes
would re-derive its projection mid-drag, and the drag's hit test is the exact inverse of that
projection (doc 04 §2).

### 2.1 Why `pointer-events` matters more here than on the map

On the map the empty centre of `.hud-overlay` deliberately click-throughs to the canvas so the
player can pan. In combat the canvas is only *hit-tested* (a drag release, a slot hover) — there is
no free pan gesture except the x-axis rail (doc 03 §5), which is driven by a DOM rail in band 3's
gutter, not by dragging the ground. So band 3's DOM is genuinely empty and the canvas beneath it
receives pointer events directly through R3F's own event system, as `StagingCanvas` already does.

### 2.2 Band 2 — the two staging areas

The ask: *"Above the skirmishes, we have staging areas for both players on both sides. When combat
is started, these contain the units that are currently in the area. Only the right staging area is
actually controllable, the other just updates accordingly to how the other player places units."*

`src/hud/combat/CombatStagingArea.tsx`, rendered **twice** (`side="opponent"` left,
`side="viewer"` right), each a dark rounded panel with a small "Staging Area" caption — the Figma's
two black rectangles.

**The tiles are real 3D assets, not text or flat images.** Each unit in the panel renders through
`hud/common/staging/StagingTile.tsx`, the shared component that frames a piece's real `.obj` in its
own mini `<Canvas>` (with `PieceLights`) — already used by both `hud/build/ModelTile.tsx` and
`hud/setup/SetupStaging.tsx`. This is not a style preference: Iteration 7's live report was
*"it looks like the agents completely recreated a staging area instead of reusing it"*, and
`StagingTile` is the component that report produced. **Reuse it; do not author a third staging
tile.**

A tile needs `{ unitDefId, race, color }`, all of which `CombatUnit` carries (doc 06 §1); the model
resolves through `unitModelFor` and the colour through `state/palette.ts`'s `playerColor()`.

> **CORRECTION (B.6).** `color` is not literally a `CombatUnit` field — `combatTypes.ts`'s
> `CombatUnit` carries `id`/`owner`/`unitDefId`/`race`/`assist` only, no `color`. Resolving it needs
> a second lookup: `owner` (a bare `PlayerId`) is cross-referenced against `gameStore.players`
> (`PlayerSummary[]`) for its `colorIndex`, then `playerColor(colorIndex)` — the same
> `owner -> gameStore.players.find(...)` bridge `CombatHands.tsx`'s `opponentPlayerId` already
> crosses. This must degrade, not throw: `EXAMPLE_BATTLE`'s opponent (`'tassadar'`) is deliberately
> **not** in the mock `players` fixture (doc 06 §3.1 only ever seeds the local player), so a real
> prototype run reaches an unresolvable owner on every opponent tile. `CombatStagingArea.tsx` falls
> back to `raceColor(unit.race)` (still `state/palette.ts`, still a real `playerColor()` index, never
> a guessed hex) in that case. Any later milestone resolving a unit's colour (B.5's
> `CombatUnitSlots`, C.1's card placements) needs the same two-step resolve-then-degrade, not a bare
> `playerColor(unit.colorIndex)` that assumes a field which does not exist.
>
> **CORRECTION (E.1, follow-up).** `EXAMPLE_BATTLE`'s opponent is no longer `'tassadar'` — B.6 and
> B.2 found this degrade path firing live on the one demo the iteration ships (raw id as the header
> name, `raceColor` fallback instead of a real per-player colour), which doc 07 §9's definition of
> done ("real unit models and real card art") means it shouldn't be doing by default. The opponent
> is now `'aldaris'`, a real seeded `PlayerSummary` (`engine/fixtures/playerView.ts`), so
> `gameStore.players.find(...)` resolves for it. **The degrade path documented above is unchanged
> and still correct** — nothing here removes it, an unseeded/unknown owner must still fall back
> exactly as described — it is simply no longer what `EXAMPLE_BATTLE` itself exercises.

| | Left panel (opponent) | Right panel (viewer) |
|---|---|---|
| Contents | `selectStaging(state, 'opponent')` | `selectStaging(state, 'viewer')` |
| Drag source | **no** — `pointerdown` does nothing | **yes** — begins a `combatUnit` drag (doc 04 §2) |
| Drop target | **no** | **yes** — a miss from a support slot returns the unit here (doc 04 §6) |
| Empty state | the caption alone; the panel keeps its height | same |

The left panel is inert, not disabled-looking: it renders at full opacity, because the opponent's
units are real information, not a greyed-out affordance. It simply has no pointer handlers. (Contrast
`StagingCanvas`'s `INERT_OPACITY` dimming, which means *"you may drag this but it is currently
illegal"* — a different statement entirely, and the wrong one here.)

Both panels are **fixed-height with internal horizontal scroll** (`overflow-x: auto`), so a side
holding many leftover units never grows band 2 and pushes the battlefield off-screen. Band heights
are constants (§2); nothing in band 2 may change them.

**The background shows through around and between the panels** — the Figma's rocky image is visible
in the gap between the two staging rectangles, which is only possible because the canvas is
full-bleed (§2). With the placeholder backdrop (README D5) that gap shows the backdrop wall's flat
colour, which is correct and will become the real image with no layout change.

---

## 3. The container: `Modal`, not a new overlay

`src/hud/combat/CombatViewport.tsx` renders `hud/common/Modal.tsx` with:

```tsx
<Modal
  open={open}
  onClose={closeCombat}
  ariaLabel="Combat"
  placement={COMBAT_PLACEMENT}
  dismissOnClickAway={false}   // a click on the battlefield must never close the viewport
  dismissOnEscape={true}       // Escape IS a legitimate exit here — see §4
/>
```

`COMBAT_PLACEMENT` (in `combatLayout.ts`) is full-screen:
`{ top: '0', left: '0', right: '0', bottom: '0', width: '100vw', height: '100vh' }`.

Three notes on this choice:

1. **`dismissOnClickAway={false}` follows `BuildOverlay`/`SetupStaging`.** Both set it for the same
   reason — a modal that owns the interaction surface must not be dismissable by interacting with
   that surface. Here it is stronger still: with a full-screen placement there is no "away".
2. **`dismissOnEscape` stays `true`, unlike `SetupStaging`.** `SetupStaging` disables it because it
   has *no manual reopen affordance* and closing would strand the player. The combat viewport has
   two reopen affordances (the debug menu item, and — later — the frame itself), and a full-screen
   modal with no keyboard exit is an accessibility problem. Escape does exactly what the back button
   does.
3. **`Modal` already portals into the shared `usePopLayer()` node**, so no new z-layer is created;
   see §5.

`Modal` renders its own `×` close button unconditionally. Here that is a *real* close (unlike
`SetupStaging`'s no-op), wired to the same `closeCombat` as the back button — so the header's back
button and the modal's `×` are the same action, not two.

> **CORRECTION (later task — a live browser check, not this doc's own author, found the ×
> non-functional).** "Real close, wired to `closeCombat`" was true of the `onClick` handler but not
> of hit-testing: `Modal.tsx` renders `.hud-modal__close` BEFORE `.hud-modal__content` as z-index:auto
> siblings of the same `.hud-modal.hud-combat-modal` stacking context, and CSS paints z-index:auto
> siblings in tree order (later wins) — so band 1's own opaque header, nested inside
> `.hud-modal__content`, painted straight over the × corner. `getBoundingClientRect()` returned a
> real, on-screen box; `document.elementFromPoint()` at that exact box returned the header, not the
> button, so every click on it hit the header instead. The back button (§4 below) was, in practice,
> the ONLY working way to close the combat viewport short of Escape. Fixed in
> `CombatViewport.css` (`.hud-combat-modal .hud-modal__close { z-index: 2; }`, scoped to the combat
> modal only — the base `Modal.css` rule, and every other `Modal` consumer, is untouched). This
> section's claim is correct again as of that fix.

## 4. Band 1 — the header

```
┌────────────────────────────────────────────────────────────────────────────────┐
│ [←]   Player 1                Combat — Tarsonis Area 2               Player 2   │
│                                  [PLACEHOLDER background]                       │
└────────────────────────────────────────────────────────────────────────────────┘
```

`src/hud/combat/CombatHeader.tsx`. A three-column CSS grid (`auto 1fr auto` with the title
absolutely centred so an unusually long player name can't shift it off-centre).

| Element | Source | Absent-data behaviour |
|---|---|---|
| Back button | — | always present |
| Left name | opponent's `PlayerState.name` | falls back to the player id, then `"Opponent"` |
| Title | `"Combat — {planetName} Area {areaIndex + 1}"` | planet name via `catalog.planets[...]`; unresolvable → `"Combat"` alone, never `"Combat — undefined"` |
| Right name | viewer's `PlayerState.name` | falls back to `"You"` |
| `[PLACEHOLDER]` badge | constant | present for as long as `CombatBackdrop` has no `textureUrl` (README D5). Rendered by the same rule `<Card>`'s placeholder face uses — see hookup guide §1.4 |

**Area numbering.** The engine's `areaIndex` is 0-based (`Frame.BattleFrame.areaIndex`), and the
printed board numbers areas from 1. The Figma title reads "Area 2". Display `areaIndex + 1` and say
so in a code comment — the exact same off-by-one convention already applied by
`scene/map/areas.ts`'s clockwise-from-top-left `CENTROIDS` table, whose own transposition bug
(Iteration 5, B1) is a standing reminder that these conventions must be written down where they are
used, not remembered.

The header is tinted with the **viewer's faction accent** (`--faction-accent`, already kept in sync
globally by `hud/useFactionTheme.ts`'s `<FactionTheme/>`), not with the orange of the Figma mock —
the Figma's orange is placeholder chrome, and the repo has one accent system already.

### 4.1 The exit path

`closeCombat` does exactly one thing: `combatStore.close()`. It does **not** touch camera state, the
game store, or any live session. The map keeps rendering underneath the whole time (the modal covers
it; nothing unmounts), so "exit combat back to the normal map/play-area view" is free — no state to
restore, nothing to re-seed, no re-entry animation to get wrong.

This is worth stating because the obvious alternative — unmounting `<MapViewport>` while combat is
open to save a render loop — would lose the map camera position and force a re-seed on exit. **Do
not do that.** R3F's `frameloop="always"` on a covered canvas is not a measured problem, and the
`MapViewport` teardown/rebuild cost is real (OBJ caches, textures).

---

## 5. Mount point and layering

`<CombatViewport/>` mounts in `src/hud/HudOverlay.tsx`, as a sibling after `<FactionPicker/>`,
**inside** `<PopLayerProvider>` — it must be inside for `Modal`'s portal to find the pop layer node.

It follows the same discipline `<BuildOverlay>`, `<SetupStaging>` and `<FactionPicker>` all state in
their own headers: **mounted unconditionally, renders `null` itself** when
`combatStore.open === false`. (Here the reason is weaker than theirs — combat has an explicit
trigger, so it does not need to *observe* a transition — but consistency with the four existing
overlays is worth more than the saved mount, and part two *will* need it to observe a `BattleFrame`
appearing.)

**Z-index.** `Modal` portals into the shared `z-hud-pop` layer (`--z-hud-pop: 40`, `src/index.css`).
The combat viewport must sit above the *panels* in that layer but below the genuinely-blocking
dialogs, so it uses **`--z-pop-raised`** (`calc(var(--z-hud-pop) + 5)`), which index.css already
defines as *"transient, non-blocking overlays that must float OVER the panels"*.

Consequences, both deliberate:

- `<ConfirmModal/>` (`--z-pop-blocking`, +10) still appears **over** the combat viewport. Correct —
  a confirm is blocking by definition, and part two will need one here.
- `<LiveHud/>`'s toasts sit at z-index 60, **outside** the pop layer, and therefore also over the
  combat viewport. Also correct: a rejection toast must be visible wherever it is raised.

**No new z-index constant is introduced.** If a milestone finds itself wanting one, that is a signal
the layering above was misread, not that a sixth layer is needed.

> **CORRECTION (B.1, live smoke run, closing phase).** This section's "consequences, both
> deliberate" list is **incomplete, not wrong** — it misses a third thing that must float above the
> combat viewport: `<ConsolePanel/>` (`src/console/ConsolePanel.css`'s `.console-toggle` /
> `.console-panel`), the dev/live console. The live smoke run found opening combat **completely
> hides the console panel** (`/tmp/smoke8-shots/29-console-panel-open.png` vs.
> `/tmp/smoke8-shots/30-console-panel-plus-combat.png`), and doc 07 §7 step 14's acceptance script
> independently — and correctly — requires the console panel to stay visible above the viewport, a
> requirement this section never accounted for when it picked `--z-pop-raised` for `.hud-combat-modal`.
>
> Measured cause: `ConsolePanel.css` sets both rules to `z-index: var(--z-hud-pop)` (40) — the SAME
> ordinary-panel baseline every other `--z-hud-pop` resident sits at — and, per that file's own
> header, is **deliberately not portaled** into the shared `.hud-pop-layer` node, so it never got
> folded into this section's "panels vs. raised vs. blocking" analysis in the first place. Once
> combat raised itself to `--z-pop-raised` (45) specifically to sit above every ordinary
> `--z-hud-pop` resident, the console panel — an ordinary `--z-hud-pop` resident it never occurred to
> anyone to exempt — went from "same tier, order decided by DOM/portal position" to "reliably
> covered".
>
> This is a scope-boundary exception, not a mechanical fix: `src/console/**` is out of scope for
> this iteration (doc 08 §3), and the fix genuinely requires editing it, since no tier choice on the
> combat side alone can satisfy "combat sits above the ordinary HUD panels, but the console panel
> specifically sits above combat" — that needs the console panel to occupy a tier of its own.
> `ConsolePanel.css` (B.1, sanctioned single-property exception) now sets `.console-toggle` and
> `.console-panel` to `calc(var(--z-pop-raised) + 1)` (46) instead — one tier above combat,
> comfortably below `--z-pop-blocking` (50, so `<ConfirmModal>` still dominates the console exactly
> as before) and the toast layer (60, unaffected). The full, corrected ordering:
> `--z-hud-pop` (40, ordinary panels) < `--z-pop-raised` (45, combat) < console panel (46) <
> `--z-pop-blocking` (50, `<ConfirmModal>`) < toasts (60). Pinned by
> `CombatViewport.test.tsx`'s `'z-index tier source of truth'` block, which reads the shipped CSS
> text the same way `cardEnlargeStacking.test.tsx` already does for the panel/raised/blocking tiers
> (jsdom applies no real stylesheet — `vite.config.ts`'s `test.css: false` — so a computed-style
> assertion cannot prove this; a text-pin against the shipped rule can).

---

## 6. Files this doc creates

```
src/hud/combat/
  CombatViewport.tsx      — the Modal shell; mounts CombatScene + CombatChrome; renders null when closed
  CombatChrome.tsx        — the pointer-events:none DOM overlay; composes the four DOM bands
  CombatHeader.tsx        — band 1
  CombatStagingArea.tsx   — band 2, rendered twice (§2.2); tiles via hud/common/staging/StagingTile
  combatLayout.ts         — PURE: band tokens, COMBAT_PLACEMENT, header/area-label helpers
  combatLayout.test.ts    — colocated
  CombatViewport.css      — the band grid + the four bands' own chrome
```

`combatLayout.ts` holds **only DOM/CSS layout**. The 3D slot geometry is a separate pure module
(`combatSceneLayout.ts`, doc 03 §3) — they are different coordinate systems and a single file
holding both is how `stagingLayout.ts`'s predecessor constants drifted out of agreement with their
own camera in the first place.

### 6.1 The CSS token budget

New custom properties, all declared on `.hud-combat` (the viewport root), **not** on `:root`:
`--combat-header-h`, `--combat-staging-h`, `--combat-modules-h`, `--combat-panel-bg`,
`--combat-ground`, `--combat-backdrop`. Scoping them to the root element rather than `:root` keeps
the global token surface (`src/index.css`) untouched by a prototype — nothing outside the viewport
can accidentally depend on them, and deleting the feature deletes the tokens.

> **CORRECTION (A.4).** This list undercounts by one: §2's own band table above already specifies a
> fifth band token, `--combat-hands-h: 15vh` (band 5, the hands), which this section's list omits.
> The shipped budget is **7** custom properties, not 6 — `combatBandVars()` in `combatLayout.ts`
> returns exactly `--combat-header-h`, `--combat-staging-h`, `--combat-modules-h`,
> `--combat-hands-h`, `--combat-panel-bg`, `--combat-ground`, `--combat-backdrop`. Band 3's
> `min-height` floor (doc 02 §7) is deliberately **not** an 8th token — `combatLayout.ts` exports it
> as a plain mirrored literal (`COMBAT_BATTLEFIELD_MIN_H_PX = 120`), the same
> `SPACE_2_PX`/`MODAL_BORDER_PX` discipline `hud/build/buildLayout.ts` already uses for a value a
> pure module needs to agree with a CSS file it doesn't own; `CombatViewport.css` (B.1) mirrors it by
> hand as `min-height: 120px`. `--combat-sky` is likewise not a `.hud-combat` token: `COMBAT_SKY` is
> consumed directly as a Three.js `<color>` prop (doc 03 §6), never through CSS.

---

## 7. Responsive behaviour, and what is explicitly not handled

**Handled:** viewport resize. The bands are `vh`-relative, the canvas is `inset: 0`, and the camera
framing takes the live aspect (doc 03 §2), so a resize reframes correctly and mid-drag hit tests
stay correct (the aspect is read per-frame from R3F's `size`, exactly as
`StagingCanvas.useStagingAspect` does).

**Not handled, deliberately, and each fails gracefully rather than breaking:**

- **Very short viewports** (< ~600px tall). The five bands compress; band 3 can approach zero. The
  bands use `min-height` floors so the header/hands never vanish, and band 3 clamps to a minimum
  before the layout begins to overflow — at which point the canvas simply shows less battlefield.
  No mobile/portrait layout is designed.
- **Very many skirmish rows.** Doc 03 §3.4 caps the *rendered* rows at `MAX_RENDERED_ROWS` and logs
  what was dropped rather than silently truncating. A real base-game battle is bounded by the area
  unit limit, so this is a defensive cap, not an expected path.
- **Very long player names.** Truncated with an ellipsis and a `title` attribute. The title stays
  centred regardless (§4).
