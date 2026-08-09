// ─────────────────────────────────────────────────────────────────────────────────────────────
// Runtime configuration for the ui-browser SPA. NOT part of the bundle — Vite copies this file
// verbatim from `public/` into `dist/`, and `index.html` loads it as a classic script before the
// module bundle. See `src/platform/runtimeConfig.ts` for the whole contract.
//
// ── This file exists in the image so that it can never 404 ───────────────────────────────────
// `deploy/nginx/default.conf` answers unknown paths with the SPA history fallback, so a MISSING
// /config.js would be served as index.html and the browser would try to execute `<!doctype html>`
// as JavaScript. Shipping a real default makes that unreachable.
//
// ── Overriding it ────────────────────────────────────────────────────────────────────────────
// An operator does NOT edit this file. `deploy/helm/ui-browser/values.yaml` has `manager.url`;
// the chart renders this same shape into a ConfigMap and mounts it over this one path. Rebuild
// the image only to change the DEFAULT below.
//
// Every value is validated by `runtimeConfig.ts` and falls back to a compiled-in default if it is
// missing, blank, or not an absolute http(s) URL — so a broken override degrades rather than
// breaking the app.
// ─────────────────────────────────────────────────────────────────────────────────────────────
window.__SC_UI_CONFIG__ = {
  // Where the top-bar menu's "Open Manager" sends the player.
  managerUrl: 'https://starcraft.copjo.de',
}
