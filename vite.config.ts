// `defineConfig` from 'vitest/config' re-exports Vite's own defineConfig merged with
// the `test` option's types, so this one file configures both Vite and Vitest — no
// separate vitest.config.ts needed. Scene/HUD agents extending the test suite should
// keep using this file (or add project-local `*.test.ts` — no per-package config).
import { defineConfig } from 'vitest/config'
import { loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // Dev proxy target for the game server. Default: the same-box server on :7070. Override
  // with VITE_SC_SERVER (shell env or an .env file) to aim dev at a server on another
  // host/port — e.g. the Stream-A de-risking spike points it at a scratch server without
  // disturbing the committed default.
  const env = loadEnv(mode, process.cwd(), '')
  const serverTarget = env.VITE_SC_SERVER || 'http://localhost:7070'

  return {
    plugins: [react()],
    server: {
      // Same-origin transport (hookup Phase 2 §1.3, doc 01): the console panel issues
      // RELATIVE requests (`ServerClient.baseUrl = ''`), and this proxy same-origins the API
      // in dev exactly as a reverse proxy does in prod (see `deploy/` for the nginx/Caddy
      // reference incl. the mandatory SSE un-buffering). The game server sends no CORS headers
      // and never answers the preflight an `Authorization` header triggers, so cross-origin
      // browser calls are impossible — same-origin via a proxy is the PERMANENT architecture,
      // not a dev hack. SSE (`GET /api/events`) streams through Vite's http-proxy un-buffered
      // (proven by the Stream-A spike), and `changeOrigin` rewrites the Host to the target.
      proxy: {
        '/api': { target: serverTarget, changeOrigin: true },
        '/admin': { target: serverTarget, changeOrigin: true },
      },
    },
    preview: {
      // `vite preview` (a production-like static serve of `dist/`) uses its OWN proxy key — it does
      // NOT inherit `server.proxy`. Without this, a `preview` origin has no `/api` proxy, so the
      // same-origin console (blank baseUrl) would hit a dead `/api` and report "same-origin /api not
      // reachable". Mirror `server.proxy` so a preview build same-origins the API exactly as dev and
      // a prod reverse proxy do.
      proxy: {
        '/api': { target: serverTarget, changeOrigin: true },
        '/admin': { target: serverTarget, changeOrigin: true },
      },
    },
    test: {
      // Pure-logic tests (constants, fixtures, stores) need no DOM — default 'node'
      // environment. If a future test needs the DOM (e.g. a component test), opt in
      // per-file with a `// @vitest-environment jsdom` docblock (requires `npm i -D
      // jsdom` first) rather than flipping the default for every test.
      environment: 'node',
      // scripts/**/*.test.ts added in iteration 2 for asset-pipeline tests (e.g.
      // assetDimensions.test.ts) that check files under public/assets/, not src/.
      include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'scripts/**/*.test.ts'],
      globals: false, // import describe/it/expect explicitly from 'vitest' (matches the strict/verbatim TS setup)
    },
  }
})
