// `defineConfig` from 'vitest/config' re-exports Vite's own defineConfig merged with
// the `test` option's types, so this one file configures both Vite and Vitest — no
// separate vitest.config.ts needed. Scene/HUD agents extending the test suite should
// keep using this file (or add project-local `*.test.ts` — no per-package config).
import { defineConfig } from 'vitest/config'
import { loadEnv, type ProxyOptions } from 'vite'
import react from '@vitejs/plugin-react'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { readFileSync } from 'node:fs'
import { gitDescribeVersion, resolveUiVersion } from './scripts/uiVersion.ts'

// Dev/preview proxy for the game API. The ONE hard requirement (see `deploy/README.md`, "do not
// buffer `/api/events`"): the SSE feed must reach the browser un-buffered. Node's `ServerResponse`
// withholds the proxied response headers until the first body byte is written — and an IDLE SSE
// stream (no game events yet, e.g. fresh SETUP) produces no bytes — so without an explicit flush the
// browser's `fetch()` promise never resolves. Core's `EventStream` then sits forever in `connecting`
// and the console's connection indicator is stuck on "reconnecting" (the real browser-only bug; curl
// sees it too — headers arrive only when the first event flows). Flushing headers the moment the
// upstream response arrives releases `fetch()` immediately, so the stream reaches `live` while idle.
// Only `text/event-stream` is flushed early; a normal buffered JSON GET is left untouched. This is
// the dev/preview analog of the prod nginx `proxy_buffering off` / Caddy `flush_interval -1`.
function apiProxy(target: string): ProxyOptions {
  return {
    target,
    changeOrigin: true,
    configure: (proxy) => {
      proxy.on(
        'proxyRes',
        (proxyRes: IncomingMessage, _req: IncomingMessage, res: ServerResponse) => {
          const contentType = proxyRes.headers['content-type']
          if (typeof contentType !== 'string' || !contentType.includes('text/event-stream')) return
          // http-proxy-3 emits `proxyRes` BEFORE it runs its outgoing header passes (which
          // `res.setHeader(...)` the upstream headers, incl. Content-Type, then set the status —
          // without flushing). Flushing synchronously here would commit an empty header block and
          // make those passes no-op (`res.headersSent` already true), dropping Content-Type. Defer
          // to a microtask so the flush runs AFTER the synchronous passes have populated `res` but
          // BEFORE the (idle, maybe far-off) first SSE frame — releasing the browser fetch at once.
          queueMicrotask(() => {
            if (!res.headersSent && !res.writableEnded) res.flushHeaders()
          })
        },
      )
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // Dev proxy target for the game server. Default: the same-box server on :7070. Override
  // with VITE_SC_SERVER (shell env or an .env file) to aim dev at a server on another
  // host/port — e.g. the Stream-A de-risking spike points it at a scratch server without
  // disturbing the committed default.
  const env = loadEnv(mode, process.cwd(), '')
  const serverTarget = env.VITE_SC_SERVER || 'http://localhost:7070'

  // ── The path this build is served under ────────────────────────────────────────────────────
  // `/` in dev and by default; `/play/` in the deployed image, so that the manager and this app
  // can share ONE origin (https://starcraft.copjo.de) instead of sitting on two hostnames. That
  // sharing is the whole reason this exists: same-origin puts the game inside the manager's
  // installed-PWA `scope`, which `scope_extensions` cannot do on a phone.
  //
  // It has to be a BUILD-time value and cannot be a Helm value like `manager.url` is: Vite bakes
  // `base` into every absolute URL in `index.html` and into the module graph's dynamic imports, so
  // it is decided when the bundle is written, not when the container starts. `process.env` (not
  // `loadEnv`'s result) because it arrives as a plain Docker build ARG — same as `UI_VERSION`.
  //
  // ⚠️ `deploy/nginx/default.conf` must strip the SAME prefix, or the browser asks for
  // `/play/assets/…` and nginx looks for a `play/` directory that does not exist. The Dockerfile
  // derives both from one ARG so they cannot drift; see its `UI_BASE_PATH` block.
  //
  // Normalised to Vite's required shape — a leading AND trailing slash — so `UI_BASE_PATH=play`
  // and `UI_BASE_PATH=/play` mean the same thing as `/play/` rather than silently producing
  // `playassets/index.js`.
  const rawBase = (process.env.UI_BASE_PATH || '/').trim()
  const basePath = `/${rawBase.replace(/^\/+/, '').replace(/\/+$/, '')}/`.replace(/^\/{2,}/, '/')

  // UI version (git tag) displayed by `hud/common/VersionBadge.tsx` — see scripts/uiVersion.ts
  // for the full env-var / git-describe / package.json fallback chain and WHY a bare
  // `git describe` can't just run unconditionally here (CI/Docker build contexts routinely have
  // neither `git` nor `.git`). `process.env` (not `loadEnv`'s result), because `UI_VERSION` is a
  // plain build ARG/CI env var, not a `VITE_`-prefixed `.env` value.
  const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
    version?: string
  }
  const uiVersion = resolveUiVersion({
    env: process.env,
    gitDescribe: gitDescribeVersion,
    packageVersion: pkg.version,
  })

  return {
    base: basePath,
    plugins: [react()],
    // ── Assets are served from the DERIVED tree, not the committed one ───────────────────────
    //
    // `public/` is the pristine, print-resolution archive: 893 MB, every card scanned at ~1350 x
    // 2100, and the input `scripts/assetDimensions.test.ts` measures. `public-derived/` is what
    // `scripts/prep-derivatives.mjs` builds from it — the same tree under the same `/assets/...`
    // URLs, with every image resized to what its surface can actually display and `@256w`/`@512w`
    // variants written beside each card for `<img srcset>` to choose from.
    //
    // Pointing `publicDir` here rather than post-processing `dist/` means the dev server and the
    // production build serve the same files, so a size defect cannot hide until deploy. Both
    // `predev` and `prebuild` regenerate the tree first (package.json), and it is gitignored —
    // nothing about the committed originals changes. See `src/assets/assetBudgets.ts` for where
    // each budget number comes from.
    publicDir: 'public-derived',
    build: {
      chunkSizeWarningLimit: 1200,
      rolldownOptions: {
        output: {
          // Libraries change far less often than the game, so returning players keep them cached.
          codeSplitting: { groups: [{ name: 'vendor', test: /node_modules/ }] },
        },
      },
    },
    // Replaced with a JSON-stringified literal at build/transform time (also picked up by
    // Vitest, which shares this same config) — see src/vite-env.d.ts for the ambient
    // `declare const __UI_VERSION__: string`.
    define: {
      __UI_VERSION__: JSON.stringify(uiVersion),
    },
    server: {
      // Same-origin transport for DEV. The console panel issues RELATIVE requests
      // (`ServerClient.baseUrl = ''`) and this proxy same-origins the API, so a scratch server on
      // :7070 is usable from `npm run dev` on :5173 without configuring CORS on it.
      //
      // This used to say same-origin was the PERMANENT architecture, because the game server sent
      // no CORS headers and never answered an `Authorization` preflight. Both halves are stale:
      // the server implements CORS (contracts.md §2.3), and the deployment is one shared
      // `ui-browser` talking to a per-game Route whose host does not exist until the manager
      // provisions the game — so no proxy baked into the image could reach it. Cross-origin is the
      // primary path now (`src/console/connectionConfig.ts`, `deploy/README.md`); this is a dev
      // convenience. SSE (`GET /api/events`) streams through Vite's http-proxy un-buffered
      // (proven by the Stream-A spike), and `changeOrigin` rewrites the Host to the target.
      // `apiProxy` adds the mandatory SSE header-flush (see its comment) so an idle event stream
      // does not leave the browser fetch (and the connection indicator) stuck in "connecting".
      proxy: {
        '/api': apiProxy(serverTarget),
        '/admin': { target: serverTarget, changeOrigin: true },
      },
    },
    preview: {
      // `vite preview` (a production-like static serve of `dist/`) uses its OWN proxy key — it does
      // NOT inherit `server.proxy`. Without this, a `preview` origin has no `/api` proxy, so the
      // same-origin console (blank baseUrl) would hit a dead `/api` and report "same-origin /api not
      // reachable". Mirror `server.proxy` so a preview build same-origins the API exactly as dev
      // does. (Note this is NOT what the deployed container does — see `deploy/nginx/default.conf`,
      // which serves static files only and 404s `/api` on purpose.)
      proxy: {
        '/api': apiProxy(serverTarget),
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
