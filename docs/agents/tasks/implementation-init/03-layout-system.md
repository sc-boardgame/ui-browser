# 03 — Layout System: the four areas

This defines the geometry and stacking of the screen. All areas are laid out relative to the viewport
(`100vw × 100vh`). The map Canvas is full-screen underneath; the panels overlay it.

## 1. Area geometry (from the brief + mockup)

| Area           | Edge   | Width                                   | Height                                                           | Notes                                                |
| -------------- | ------ | --------------------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------- |
| 3 — Main (map) | —      | 100vw                                   | 100vh                                                            | Full-screen `<Canvas>`, z-index 0, behind everything |
| 1 — Left rail  | left   | ~1/8 vw (`clamp(140px, 12.5vw, 220px)`) | ~4/5 vh, **vertically centered / top-aligned below the top bar** | Opponent overview cards, stacked vertically          |
| 2 — Bottom bar | bottom | 100vw                                   | ~1/6 vh (`clamp(120px, 16.5vh, 200px)`)                          | Player play area; spans full width                   |
| 4 — Top strip  | top    | 100vw                                   | thin (`clamp(40px, 6vh, 56px)`)                                  | Phase indicator + menu; light, mostly transparent    |

The mockup shows a **green rectangular frame** inset from the edges — this is the _map play-boundary_
indicator, and it is **in scope** (maintainer). Implement per [`04`](./04-main-viewport.md) §6.6 (screen-fixed
CSS border in this HUD layer matches the mockup most directly, or an in-scene frame if it should track the
world). It is **not** a layout container. The Left rail overlaps the frame's left; the Bottom bar sits
below it.

### Sizing philosophy

- Use `clamp()`/`vw`/`vh` so the layout is **fluid** across window sizes without media-query breakpoints.
  The brief's fractions ("1/8 width", "1/6 height", "4/5 height") are targets, not pixel-perfect rules.
- Define the numbers **once** as CSS custom properties on `:root` (or a TS `layout.ts` consumed by both
  CSS and the Canvas for viewport insets):

```css
:root {
  --rail-w: clamp(140px, 12.5vw, 220px);
  --bottom-h: clamp(120px, 16.5vh, 200px);
  --topbar-h: clamp(40px, 6vh, 56px);
  --hud-gap: 8px;
  --z-canvas: 0;
  --z-hud: 10;
  --z-hud-pop: 40; /* expanded hand, tooltips */
}
```

## 2. Overlay stacking & pointer routing

```
z 0    <MapViewport/> …………………… full-screen Canvas, receives pan/zoom/drag
z 10   <HudOverlay/> …………………… position:fixed; inset:0; pointer-events:NONE  (transparent, click-through)
         ├ <TopBar/>     pointer-events:auto   (top strip)
         ├ <LeftRail/>   pointer-events:auto   (left column)
         └ <BottomBar/>  pointer-events:auto   (bottom strip)
z 40   transient pop layers (expanded hand, tooltips) — pointer-events:auto
```

Rules (implementing [`02`](./02-tech-architecture.md) §1 pointer routing):

- Only the panels themselves capture pointer events. The overlay's empty regions (the middle of the
  screen) are click-through so the map underneath pans/zooms.
- Panels use opaque or semi-opaque backgrounds (dark, matching the mockup's near-black UI chrome) so the
  map behind them is masked where a panel is.
- When the **hand opens (hover/click)** or a **card enlarges on hover** ([`05`](./05-component-specs.md) §2.6,
  §4.1), it grows upward _above_ the bottom bar into the `z-40` pop layer; it must not shift map layout (it
  overlaps, doesn't push).

## 3. Map viewport insets (so nothing important hides under panels)

The map fills the whole screen, but the panels cover its left/top/bottom edges. Two consequences the
dev team must handle:

1. **Camera framing / centering** should account for the _visible_ map region — the rectangle bounded by
   `--rail-w` on the left, `--topbar-h` on top, `--bottom-h` on the bottom, full width on the right.
   Provide these insets to the camera rig so "center on selected planet" centers within the visible area,
   not the raw viewport. A simple approach: offset the camera's look-at target by half the horizontal and
   vertical inset delta.
2. **Pan/zoom hit region**: pointer events on the panels are consumed by the DOM overlay (they don't reach
   the Canvas), so the map only pans when dragging over the _visible_ map area. This falls out naturally
   from the pointer routing above — no extra masking needed.

## 4. Responsive / degradation behavior (prototype-level)

- Target **desktop landscape** (the game is a tabletop board; this is not a mobile-first build). Assume a
  reasonable minimum like 1280×720. No mobile/portrait layout this iteration.
- Below the minimum, allow content to clip/scroll rather than reflow into a new layout. Do not invest in
  breakpoints now — note it as future work.
- The Left rail should **scroll internally** if there are more opponent cards than fit (`overflow-y:auto`),
  though the prototype's mock has ≤3 opponents and will fit.

## 5. Visual tokens (align to the mockup, all placeholder-friendly)

Centralize a small design-token set (CSS variables or a TS theme object) so panels look cohesive without
real art:

- **Chrome background**: very dark blue/near-black (`#0b0e14`–`#12151d`), semi-opaque over the starfield.
- **Panel border/accent**: thin cyan/green line echoing the mockup's frame (`#3ad0b0`-ish) — used sparingly.
- **Faction/player colors**: a fixed palette mapping player → color (red, blue, green, yellow, orange,
  purple). Defined in [`06`](./06-assets-and-data.md) §4; reused for badges, conquest chips, unit-group tokens.
- **Radii/spacing**: consistent small radii (2–6px) and 4/8px spacing steps.
- The starfield map background can be a simple dark color for the prototype (the scaffold already uses
  `#16171d`); a subtle star texture is optional polish.
