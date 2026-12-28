// `defineConfig` from 'vitest/config' re-exports Vite's own defineConfig merged with
// the `test` option's types, so this one file configures both Vite and Vitest — no
// separate vitest.config.ts needed. Scene/HUD agents extending the test suite should
// keep using this file (or add project-local `*.test.ts` — no per-package config).
import { defineConfig } from 'vitest/config'
import { loadEnv, type ProxyOptions } from 'vite'
import react from '@vitejs/plugin-react'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { readFileSync } from 'node:fs'
import { artVersionPlugin } from './scripts/artVersion.ts'
import { gitDescribeVersion, resolveUiVersion } from './scripts/uiVersion.ts'

// Dev/preview proxy for the game API. The ONE hard requirement: the SSE feed must reach the
// browser un-buffered.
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
          // without flushing). Flushing synchronously here would commit an empty header block
          // and make those passes no-op, dropping Content-Type.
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

  // ── The path this build is served under ──
  // `/` in dev and by default; `/play/` in the deployed image, so that the manager and this app
  // can share ONE origin (https://starcraft.copjo.de) instead of sitting on two hostnames. That
  // sharing is the whole reason this exists: same-origin puts the game inside the manager's
  // installed-PWA `scope`, which `scope_extensions` cannot do on a phone.
  const rawBase = (process.env.UI_BASE_PATH || '/').trim()
  const basePath = `/${rawBase.replace(/^\/+/, '').replace(/\/+$/, '')}/`.replace(/^\/{2,}/, '/')

  // UI version (git tag) displayed by `hud/common/VersionBadge.tsx` — see scripts/uiVersion.ts
  // for the full env-var / git-describe / package.json fallback chain and WHY a bare `git
  // describe` can't just run unconditionally here (CI/Docker build contexts routinely have
  // neither `git` nor `.git`).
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
    plugins: [artVersionPlugin(), react()],
    // ── Assets are served from the DERIVED tree, not the committed one ──
    // `public/` is the pristine, print-resolution archive: 893 MB, every card scanned at ~1350 x
    // 2100, and the input `scripts/assetDimensions.test.ts` measures. `public-derived/` is what
    // `scripts/prep-derivatives.mjs` builds from it — the same tree under the same `/assets/...`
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
      // (`ServerClient.baseUrl = ''`) and this proxy same-origins the API, so a scratch server
      // on:7070 is usable from `npm run dev` on:5173 without configuring CORS on it.
      proxy: {
        '/api': apiProxy(serverTarget),
        '/admin': { target: serverTarget, changeOrigin: true },
      },
    },
    preview: {
      // `vite preview` (a production-like static serve of `dist/`) uses its OWN proxy key — it
      // does NOT inherit `server.proxy`. Without this, a `preview` origin has no `/api` proxy,
      // so the same-origin console (blank baseUrl) would hit a dead `/api` and report
      // "same-origin /api not reachable".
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
