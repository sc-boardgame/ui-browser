/**
 * Runtime configuration — the handful of values an OPERATOR sets per deployment, read at page load
 * rather than compiled into the bundle.
 *
 * ## Why not `import.meta.env` / a `VITE_*` variable
 *
 * Vite bakes those in at `vite build`, i.e. into the container image. This chart deploys ONE image
 * to whatever cluster wants it (`deploy/helm/ui-browser/values.yaml`), and the maintainer asked for
 * the manager URL to be *"configurable via helm values"* — which a compiled-in constant cannot be
 * without rebuilding and re-pushing the image for a URL change. So the value arrives the way a
 * static SPA's runtime config always has to: as a small script the server serves beside the bundle.
 *
 * ## The mechanism, and why it cannot 404
 *
 * `index.html` loads `/config.js` (a classic script, before the module bundle), which assigns
 * {@link RUNTIME_CONFIG_GLOBAL} on `window`. A **default copy ships in the image**
 * (`public/config.js`, copied verbatim into `dist/` by Vite), and the chart mounts a ConfigMap over
 * that one file when an operator overrides it.
 *
 * Shipping the default file is not belt-and-braces, it is load-bearing: `deploy/nginx/default.conf`
 * answers anything it cannot find with the SPA history fallback (`try_files … /index.html`), so a
 * MISSING `/config.js` would be served as `text/html` and the browser would try to execute
 * `<!doctype html>` as JavaScript. A file that always exists makes that unreachable. (The conf also
 * gives `/config.js` its own `no-store` location, for the same reason `index.html` has one — a
 * cached config outlives the deployment that set it.)
 *
 * ## Everything here is total, and nothing here trusts its input
 *
 * The global is written by a file outside the bundle — an operator's values file, rendered through
 * Helm — so it is treated as untrusted text, not as configuration this code authored:
 *
 *  - anything that is not a syntactically valid absolute `http:`/`https:` URL is **discarded** in
 *    favour of the built-in default. `javascript:` is the case that matters: this value reaches
 *    `location.assign`, and `location.assign('javascript:…')` executes it. A typo should degrade to
 *    the default; a hostile values file should not become script execution.
 *  - a missing/absent global, a non-object global, a missing key, a non-string value and a blank
 *    string are all the same answer: the default.
 *
 * There is no throwing path and no `null` return: callers get a usable URL or the default, never a
 * decision to make.
 */

/** The `window` property `public/config.js` (and the chart's ConfigMap) assigns. */
export const RUNTIME_CONFIG_GLOBAL = '__SC_UI_CONFIG__'

/**
 * The manager this build points at when nothing overrides it — the maintainer's own instance.
 *
 * Duplicated, deliberately and in exactly two places: here, and `public/config.js`. They are not a
 * source and a copy — the file is what the browser reads and this constant is what the app falls
 * back to if that file is absent or malformed, so neither can be derived from the other at runtime.
 * `runtimeConfig.test.ts` asserts they agree, which is what keeps the duplication honest.
 */
export const DEFAULT_MANAGER_URL = 'https://starcraft.copjo.de'

export interface RuntimeConfig {
  /** Where "Open Manager" sends the player. */
  managerUrl: string
}

/** Only `http:`/`https:`, and only as an absolute URL. See this file's header on `javascript:`. */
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
 * Where the "Open Manager" menu item sends the player. Never throws, never returns an empty string,
 * and never returns a non-`http(s)` scheme — see this file's header.
 *
 * Read at CALL time, not at module load: `public/config.js` is a classic script and the bundle is a
 * module, so the ordering is guaranteed by the document — but reading late also means a test (and a
 * console-poked override) takes effect without a reload, and costs nothing at menu-click frequency.
 */
export function managerUrl(): string {
  const value = rawConfig()?.managerUrl
  if (typeof value !== 'string') return DEFAULT_MANAGER_URL
  const trimmed = value.trim()
  if (trimmed.length === 0 || !isSafeHttpUrl(trimmed)) return DEFAULT_MANAGER_URL
  return trimmed
}
