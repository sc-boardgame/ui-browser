/**
 * Small, unobtrusive UI version readout — the maintainer's CI/deployment request: "the version
 * number of the ui (git tag) is somewhere displayed in the ui". `__UI_VERSION__` is a build-time
 * constant (`vite.config.ts`'s `define`, resolved by `scripts/uiVersion.ts`'s env-var /
 * git-describe / package.json fallback chain — see that file's header for why a bare
 * `git describe` at config-eval time is unsafe: CI/Docker build contexts routinely have neither
 * `git` nor `.git`).
 *
 * Mounted as its OWN top-level sibling in `HudOverlay` (a single line, like `<PlayBoundary>`)
 * rather than nested inside any panel — panels under `src/hud/**` are edited frequently by
 * in-flight iteration work, and this display has nothing to do with any of them.
 *
 * Fixed in the top-left corner: inside `TopBar`'s own screen-fixed strip (`--topbar-h` tall, full
 * width), but away from both its centered phase-strip and its right-aligned menu button
 * (`hud/top/TopBar.css`), so it never visually overlaps existing chrome regardless of paint
 * order. `pointer-events: none` — purely informational, never intercepts a click/drag/pan.
 */
import './VersionBadge.css'

export function VersionBadge() {
  return (
    <div className="hud-version-badge" aria-hidden="true">
      {__UI_VERSION__}
    </div>
  )
}
