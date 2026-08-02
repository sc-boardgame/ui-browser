/**
 * CombatViewport — the full-screen combat modal (Iteration 8 part one, doc 02 §1 / §3 / §5).
 *
 * ⚠ **Wave-0 SKELETON — renders `null`.** Milestone **B.1** owns this file, `CombatChrome.tsx` and
 * `CombatViewport.css`, and fills in the body below. No other milestone edits them.
 *
 * ## The architecture, in one sentence
 *
 * **The combat viewport is the app's own architecture, scaled down into a modal:** one full-bleed
 * `<Canvas>` for the 3D battlefield, with a `pointer-events: none` DOM overlay on top of it
 * carrying the header, the staging panels, the modules strip and the hands — each of which
 * re-enables `pointer-events: auto` on itself. That is exactly what `src/App.tsx` does
 * (`<MapViewport/>` + `<HudOverlay/>`), and it is what makes the ask's *"3d scope: main area,
 * skirmishes, placed cards"* fall out naturally: the things in 3D are the things in the canvas.
 *
 * ```
 * ┌─ CombatViewport ─────────────────────────────── (Modal, full-screen) ─┐
 * │  <CombatScene/>    ONE <Canvas>, position:absolute; inset:0; z:0      │
 * │  <CombatChrome/>   DOM overlay, inset:0; pointer-events:none          │
 * └───────────────────────────────────────────────────────────────────────┘
 * ```
 *
 * ## What B.1 fills in
 *
 *  1. `useCombatStore((s) => s.open)`; **render `null` when closed** — see the mount note below.
 *  2. Derive, ONCE per battle (`useMemo`), the slot table and the camera distance:
 *     `combatSlots(layoutInput)` → `combatCameraDistance(table.rowCount)` →
 *     `combatPanLimit(table.halfExtentX, aspect, distance)`. Passing them down as props is what
 *     keeps the leaf renderers store-free and keeps the derivation off the `getSnapshot` path (H3).
 *  3. `<Modal open onClose={close} ariaLabel="Combat" placement={COMBAT_PLACEMENT}
 *     dismissOnClickAway={false} dismissOnEscape>`. `Modal` renders its own `×` unconditionally;
 *     here that is a REAL close (unlike `SetupStaging`'s no-op), wired to the same action as the
 *     header's back button — one action, not two.
 *  4. `<CombatDragProvider>` wrapping **both** `<CombatScene/>` and `<CombatChrome/>` (doc 04 §7):
 *     the drag's source is DOM (a staging tile) and its target is R3F — the exact heterogeneity
 *     `BuildDragContext.tsx`'s header exists to explain.
 *  5. The band custom properties from `combatBandVars()` on the root element.
 *
 * ## Mount point and layering (doc 02 §5)
 *
 * Mounted in `src/hud/HudOverlay.tsx` as a sibling after `<FactionPicker/>`, **inside**
 * `<PopLayerProvider>` — it must be inside for `Modal`'s portal to find the pop-layer node.
 *
 * Follows the same discipline `<BuildOverlay>`, `<SetupStaging>` and `<FactionPicker>` all state in
 * their own headers: **mounted unconditionally, renders `null` itself** when the store is closed.
 * ⚠ That is also doc 08 §8's second named crash class — *a component gated on a condition that was
 * never true never appears at all*, which Iteration 7's live smoke run caught and no unit test did.
 * Run the smoke check as soon as anything renders.
 *
 * **Z-index:** `Modal` portals into the shared `z-hud-pop` layer; the viewport uses
 * `--z-pop-raised`. Two consequences, both deliberate: `<ConfirmModal/>` (`--z-pop-blocking`) still
 * appears OVER the viewport, and `<LiveHud/>`'s toasts (z-index 60, outside the pop layer) do too.
 * **No new z-index constant is introduced** — wanting one means the layering was misread.
 *
 * ## The exit path (doc 02 §4.1)
 *
 * Closing does exactly one thing: `combatStore.close()`. It does **not** touch camera state, the
 * game store, or any live session. The map keeps rendering underneath the whole time (the modal
 * covers it; nothing unmounts), so "exit back to the normal map view" is free. **Do not** unmount
 * `<MapViewport>` while combat is open to save a render loop — that loses the map camera position
 * and pays a real teardown/rebuild cost (OBJ caches, textures).
 */
export function CombatViewport() {
  return null
}
