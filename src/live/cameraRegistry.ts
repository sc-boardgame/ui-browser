/**
 * cameraRegistry — a tiny module-level holder for the scene's live `CameraController`, mirroring
 * `sessionRegistry.ts`'s pattern.
 *
 * `BuildableUnits` (a DOM HUD component, a sibling of the `<Canvas>` — see `MapViewport.tsx`)
 * needs to hit-test a build-tile drop against the scene's ground plane via
 * `groundHitFromClient`, but `CameraControlProvider`'s React context lives INSIDE the Canvas/R3F
 * tree — a plain DOM component outside that tree cannot `useContext` it.
 */
export interface LiveCameraController {
  /** Ground hit (world XZ) for a client-space pointer position, or null off-map/no camera yet. */
  groundHitFromClient(clientX: number, clientY: number): { x: number; z: number } | null
}

let current: LiveCameraController | null = null

/** Record the scene's live camera controller (called by `CameraControlProvider`'s mount/unmount). */
export function setLiveCameraController(ctrl: LiveCameraController | null): void {
  current = ctrl
}

/** The active camera controller, or `null` when no `<MapViewport>` is mounted. */
export function getLiveCameraController(): LiveCameraController | null {
  return current
}
