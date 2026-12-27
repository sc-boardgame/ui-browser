import type { ModalPlacement } from '../Modal'

/** Where every "drag this onto the map" panel sits: under the phase strip and only as wide as its
 *  tiles, so the map stays visible. The two variables come from `index.css`. */
export const STAGING_PANEL_PLACEMENT: ModalPlacement = {
  top: 'var(--hud-safe-top)',
  left: 'var(--staging-center)',
  transform: 'translateX(-50%)',
  // Not fit-content: that is at most what is left of the viewport right of its centre.
  width: 'max-content',
  maxWidth: 'var(--staging-max-w)',
  height: 'auto',
}
