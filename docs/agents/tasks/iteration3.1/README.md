# Iteration 3.1 — fix pass on Iteration 3

Six targeted fixes on top of Iteration 3 (already merged to `main`). Driven by maintainer feedback +
two fresh screenshots. Still a mock-data prototype; no engine/server. Keep the green bar
(`npm run build` exit 0, `npm run lint` clean, `npm test` all-pass) and keep unit tests for any pure
logic touched.

Reference images (in this folder unless noted):
- `iteration3/current-2.png` — current map+resource-panel state (defects 1, 3, 4 visible).
- `iteration3/cards.png` — current enlarged-card state (defect 5).
- `../../design/main-screen-figma.png` — **the target for the z-axis look** (defect 4): above Tarsonis /
  below Vyctor V the yellow half-circle is a semicircle **as wide as the stub bridge**, sitting **flush
  at the stub end**, arc bulging outward, value centered.
- `iteration3/resource-overview.png` — the four compact resource fields target (defect 3: note the
  "Unavailable Workers" strip sits LOWER than the "Worker Pool" strip — the numbers are at different heights).

## Streams

### Stream C2 — resource panel relocation + worker art + modal detail (items 1, 2, 3, 6)
1. **Relocate the resource summary panel.** It currently renders as a fixed top-left overlay OVER the
   map (`ResourceSummaryPanel` mounted in `HudOverlay`). Move it INTO the bottom bar, next to the event
   cards (`EventCardsInPlay` segment in `BottomBar.tsx`). It must sit in the bottom play-area row, not
   float over the map.
2. **Remove the "MODULES" placeholder** element from the resource panel entirely — the real module
   slots already exist in the bottom bar (`ModuleSlots`); the placeholder is a duplicate.
3. **Double the worker asset size** everywhere it renders (compact panel + modal) — item 2 & 6A are the
   same fix. The worker symbol/icon is currently too small.
4. **Worker-pool number heights:** in the compact worker strip, the "Unavailable Workers" number must
   sit a little LOWER than the "Worker Pool" number (the background art's two halves are at different
   heights — see `resource-overview.png`). Currently both are at the same height.
5. **Resource modal detail (item 6):**
   - **B — remove the blue/green value numbers** from the per-planet resource cards **in the modal
     only** (the compact panel keeps its values). Keep the orange worker count.
   - **B — add default-resource "headers":** above the crystal column show
     `assets/main/shared/cards/Resources/resource-crystal-default-processed.png`; above the gas column
     show `.../resource-gas-default-processed.png`. These are the default resource everyone always has —
     always shown in the modal. Add both to `scripts/prep-assets.mjs` + `assetDimensions.test.ts`
     (measure real dims).
   - **C — snappoints at the TOP-LEFT of EACH resource card**, including cards that are overlaid/stacked
     behind another card (every card gets its own reachable top-left snappoint/drop target).
   - **A — worker icons in the modal too small** → same 2× fix as item 2.

### Stream B2 — z-axis: larger + connect like a planet (item 4)
The z-axis markers are STILL wrong after multiple iterations. Diagnosis from comparing
`current-2.png` vs `main-screen-figma.png`: the orientation (flat edge toward planet, arc outward) is
correct, but the half-circle is **too small and reads detached** from the stub. Target (figma):
- **Larger** — the semicircle's diameter ≈ the **width of the stub bridge**, so it caps the bridge.
- **Connect like a planet** — the flat/diameter edge sits **flush at the stub's outer end** with no
  gap, so the bridge visually terminates into the half-circle exactly the way a neighbouring planet's
  edge meets a normal route. It must read as a continuation of the route, not a floating disc.
Read the actual bridge/stub geometry (`routes.ts`, `constants.ts`, the World OBJ split) to size it;
retune `Z_AXIS_MARKER_RADIUS` and the seam position. Keep the B3 z-axis route snappoint aligned with
the resized marker. **Mandatory: screenshot-compare against `main-screen-figma.png`** — unit tests
alone have not caught this.

### Stream D2 — enlarged cards must actually move UP (item 5)
Hover/click-enlarged cards (event cards, hand cards) STILL appear at the same height (see `cards.png`)
— the Iteration-3 lift is insufficient/ineffective. They must appear clearly HIGHER so the lower
play-area cards remain visible and clickable beneath them. Increase the lift so the enlarged card is
biased toward the top of the viewport (not centered on its low preview), while the on-screen clamp
still keeps it fully visible. Verify with a screenshot that the bottom-bar cards are no longer covered.

## Ownership / sizing
- C2 → Sonnet 5 (DOM/CSS + asset + modal restructure; large surface but not algorithmic).
- B2 → Opus 4.8 (the recurring-hard 3D calibration; screenshot-driven).
- D2 → Sonnet 5 (small position tweak; must be screenshot-verified this time).

Streams are file-disjoint (B2 = scene; C2 = hud/bottom + assets; D2 = hud/common card position) and run
in parallel. Update `docs/design/` after landing.
