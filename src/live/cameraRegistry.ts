/**
 * cameraRegistry — a tiny module-level holder for the scene's live `CameraController`, mirroring
 * `sessionRegistry.ts`'s pattern (hookup Phase 3, M4, doc 03 §3.5's BuildUnit DOM→scene drop).
 *
 * `BuildableUnits` (a DOM HUD component, a sibling of the `<Canvas>` — see `MapViewport.tsx`) needs
 * to hit-test a build-tile drop against the scene's ground plane via `groundHitFromClient`, but
 * `CameraControlProvider`'s React context lives INSIDE the Canvas/R3F tree (its own header
 * comment: "so the controller context reaches the scene subtree across the R3F reconciler
 * boundary") — a plain DOM component outside that tree cannot `useContext` it. And `src/live/**`
 * may never import `src/scene/**` (the import boundary is one-directional, `scene/hud -> live`
 * only — see `src/live/importBoundary.test.ts`), so this file can't import the real
 * `CameraController` type either.
 *
 * Resolved the same way `sessionRegistry` resolves the analogous problem for `GameSession`: a
 * plain ref, written by the scene side (`CameraControlProvider`, on mount/unmount) and read by the
 * live side (`buildDrop.ts`). Typed STRUCTURALLY (only the one method a release hit-test needs) so
 * no `scene/**` import is required — `CameraController` already has a same-signature
 * `groundHitFromClient`, so it satisfies this interface without adaptation.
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
