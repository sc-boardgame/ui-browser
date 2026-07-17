/**
 * STUB — owned by the HUD agent from here on. Empty pointer-events:none overlay
 * container per docs .../03-layout-system.md §2. Do not add panel content here.
 */

export function HudOverlay() {
  return (
    <div className="hud-overlay">
      {/* HUD agent fills this: <TopBar/>, <LeftRail/>, <BottomBar/>, each re-enabling
          pointer-events:auto on itself. See docs .../03-layout-system.md and
          05-component-specs.md for the target component tree. */}
    </div>
  )
}
