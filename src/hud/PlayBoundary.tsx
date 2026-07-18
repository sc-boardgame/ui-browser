/**
 * Screen-fixed green play-boundary frame (mockup + doc 04-main-viewport.md §6.6 /
 * 03-layout-system.md §1).
 *
 * CHOSEN APPROACH: CSS overlay in the HUD layer (not the in-scene alternative left by the
 * Scene agent at src/scene/PlayBoundary.tsx, which stays gated off behind
 * `SHOW_IN_SCENE_PLAY_BOUNDARY = false` in src/scene/sceneConstants.ts). Rationale: the
 * mockup's frame does not pan/zoom with the board — it stays put relative to the screen
 * edges regardless of camera movement — so a `position: fixed` overlay matches the design
 * intent exactly and needs no extra scene geometry, texture, or per-frame update. It is
 * inset from the left rail / top bar / bottom bar by `--hud-gap`, and from the screen's
 * right edge by the same gap (there is no panel on the right per the mockup and layout
 * doc §1). `pointer-events: none` so it never intercepts map pan/zoom/drag underneath.
 *
 * Pure CSS positioning (`calc()` against the existing layout custom properties) — no
 * layout math lives in JS here, so there's nothing to unit test.
 */
import './PlayBoundary.css'

export function PlayBoundary() {
  return <div className="hud-play-boundary" aria-hidden="true" />
}
