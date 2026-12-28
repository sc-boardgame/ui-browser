import type { MapView, Rect } from '../lib/edgeScroll'

const rectsOf = (selector: string): Rect[] =>
  [...document.querySelectorAll(selector)]
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.width > 0 && r.height > 0)

/** Measures the map canvas and the permanent HUD panels that cover its edges. */
export function measureMapView(canvas: HTMLElement): MapView {
  return {
    canvas: canvas.getBoundingClientRect(),
    panels: {
      left: rectsOf('.player-seat'),
      top: rectsOf('.hud-topbar__plate'),
      bottom: rectsOf('.hud-bottom-hud__cluster'),
    },
  }
}
