/**
 * Runtime configuration — the handful of values an OPERATOR sets per deployment, read at page
 * load rather than compiled into the bundle.
 */

/** The `window` property `public/config.js` (and the chart's ConfigMap) assigns. */
export const RUNTIME_CONFIG_GLOBAL = '__SC_UI_CONFIG__'

/**
 * The manager this build points at when nothing overrides it — the maintainer's own instance.
 *
 * Duplicated, deliberately and in exactly two places: here, and `public/config.js`.
 */
export const DEFAULT_MANAGER_URL = 'https://starcraft.copjo.de'

export interface RuntimeConfig {
  /** Where "Open Manager" sends the player. */
  managerUrl: string
}

/** Only `http:`/`https:`, and only as an absolute URL. */
function isSafeHttpUrl(value: string): boolean {
  let parsed: URL
  try {
    parsed = new URL(value)
  } catch {
    return false // not absolute, or not a URL at all
  }
  return parsed.protocol === 'http:' || parsed.protocol === 'https:'
}

/** The raw global, if it is an object at all. Reads `globalThis` rather than `window` so this is
 *  safe to call from a non-DOM context (a node-environment test, SSR) — where it simply finds
 *  nothing and every getter below returns its default. */
function rawConfig(): Record<string, unknown> | null {
  const value = (globalThis as Record<string, unknown>)[RUNTIME_CONFIG_GLOBAL]
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null
}

/**
 * Where the "Open Manager" menu item sends the player. Never throws, never returns an empty
 * string, and never returns a non-`http(s)` scheme.
 */
export function managerUrl(): string {
  const value = rawConfig()?.managerUrl
  if (typeof value !== 'string') return DEFAULT_MANAGER_URL
  const trimmed = value.trim()
  if (trimmed.length === 0 || !isSafeHttpUrl(trimmed)) return DEFAULT_MANAGER_URL
  return trimmed
}
