/// <reference types="vite/client" />

/**
 * UI version string (git tag), injected as a build-time constant by `vite.config.ts`'s `define`
 * — see `scripts/uiVersion.ts` for the env-var / git-describe / package.json fallback chain.
 * Displayed by `hud/common/VersionBadge.tsx`.
 */
declare const __UI_VERSION__: string
