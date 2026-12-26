/**
 * Small, unobtrusive UI version readout — the maintainer's CI/deployment request: "the version
 * number of the ui (git tag) is somewhere displayed in the ui". `__UI_VERSION__` is a build-time
 * constant.
 *
 * The component itself is unchanged apart from its positioning — same `__UI_VERSION__` constant,
 * same `aria-hidden`, same `pointer-events: none` (purely informational, never intercepts a
 * click).
 */
import './VersionBadge.css'

export function VersionBadge() {
  return (
    <div className="hud-version-badge" aria-hidden="true">
      {__UI_VERSION__}
    </div>
  )
}
