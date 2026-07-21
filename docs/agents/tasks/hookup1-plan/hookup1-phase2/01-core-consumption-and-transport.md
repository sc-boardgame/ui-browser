# 01 — Core consumption & transport (Stream A)

The foundation. Nothing else in Phase 2 can start until `ui-browser` can (a) `import` from
`ui-console`'s `core`, (b) reach the server from the browser, and (c) hold a connection config.
This stream is small in code but is where the cross-project risk lives, so it **opens with a spike**
that proves the mechanism end-to-end before any UI is built.

Two design commitments frame everything below, both driven by the requirement that **Phase 2 works
in dev now and has a real production story** (not a dev-only hack):

- **Consume `core` across a _real package boundary_, not by reaching into sibling source.** Target: a
  workspace where `ui-console` exposes a `./core` entry point. (§1.2)
- **Same-origin is the permanent transport architecture**, implemented by a proxy in *both* dev and
  prod — Vite's dev proxy and a production reverse-proxy/gateway are two instances of one pattern,
  and the app code is identical (relative URLs) in both. (§1.3)

## Context you must hold

- **Currently not a workspace.** `sc-boardgame/` has no root `package.json`, no npm/pnpm workspaces.
  `ui-browser` and `ui-console` are independent JS packages with their own `node_modules`, beside two
  Java packages (`server`, `rulesEngine`) that are **not** npm packages and are unaffected by any npm
  workspace we add.
- **Divergent toolchains.** `ui-browser`: TS `~6.0`, Vite `^8.1`, Vitest `^4.1`, `moduleResolution:
  "bundler"`, `module: "esnext"`, `allowImportingTsExtensions: true`, `verbatimModuleSyntax: true`.
  `ui-console`: TS `~5.8`, `module/moduleResolution: "NodeNext"`, ESM, and its `core` files import
  each other with **explicit `.js` extensions** (NodeNext style). This divergence is *the* reason to
  consume **built output + `.d.ts`** rather than recompile `core`'s source under `ui-browser`'s config.
- **`core/` is browser-safe by construction** (enforced by `ui-console/src/core/isomorphic.test.ts`):
  no `node:*`, no `process`; only `fetch`/`ReadableStream`/`AbortController`/`TextDecoder`/`setTimeout`.
  Only `core/**/*.test.ts` pull in `node:`/`picocolors`/`@inquirer` — **never import test files or
  anything under `ui-console/src/tui/`**.

## 1.1 The de-risking spike (do this first, gate the stream on it)

Before writing panel code, prove the three mechanisms in a throwaway commit, against the **recommended
mechanism (§1.2, workspace + built `core`)** — and if a fast source-alias smoke test helps you move,
do that first but don't stop there:

1. **Package import + bundle.** With `ui-console` built and its `./core` export in place, from
   `ui-browser/src/console/_spike.ts` do `import { ServerClient } from 'sc-console/core'` and call a
   public read. Confirm `vite dev` bundles it and `tsc -b` type-checks it **against the shipped
   `.d.ts`** (not by recompiling `core` source).
2. **Type surface.** Confirm the generated `core` declarations are complete for what Phase 2 uses
   (`GameSession`, `ServerClient`, `build*` screens, `formatEvent`/`formatRejection`, `buildMenuTree`,
   `toWireJson`, `labelCommand`, the editors, `CatalogIndex`, model types). **Known risk to check:**
   `core/sse/stream.ts` stores `setTimeout` handles — under the DOM lib these are `number`, under
   `@types/node` `NodeJS.Timeout`; because `core` is isomorphic it must not surface a node type in its
   `.d.ts`. Verify the emitted declaration doesn't leak `NodeJS.*`.
3. **Reach the server through the proxy over SSE.** With the server up and the Vite proxy configured
   (§1.3), open a real event stream via `core`'s `ServerClient.openEventStream` / `EventStream`, and
   confirm frames arrive and `Last-Event-ID` resume works after a manual disconnect. SSE-through-a-proxy
   has a buffering failure mode — this proves it out for the dev proxy (and the same check applies to
   the prod proxy config, §1.3).

If any check fails, fall back per §1.4 **before** building UI. Delete the spike once green, and record
in the milestone log which consumption mechanism shipped.

## 1.2 Consuming `core` — the package boundary

**Best practice / target: an npm workspace in which `ui-console` publishes a `./core` entry point,
consumed by `ui-browser` as `sc-console/core`.** This is the proper answer to "how do two sibling TS
packages share code": a real, encapsulated, versioned boundary with shipped types — not an alias
reaching into another package's `src/`.

### Set up the workspace
Add a root `sc-boardgame/package.json`:
```jsonc
{
  "name": "sc-boardgame-workspace",
  "private": true,
  "workspaces": ["ui-browser", "ui-console"]   // Java siblings are not npm packages; untouched
}
```
`npm install` at the root links the packages. `ui-browser` adds a dependency
`"sc-console": "workspace:*"` (or `"*"` on npm ≥ 7 workspaces).

### Expose `core` from `ui-console` (turn it into a real library)
`ui-console` already builds `dist/` (`tsc -p tsconfig.build.json`). Make it a consumable library:
- Emit declarations: set `"declaration": true` (and `"declarationMap": true`) in `tsconfig.build.json`
  — currently `declaration: false`. This is the one substantive change to `ui-console`, and it is
  exactly the library-ification Phase 2's existence justifies.
- Add a `core` barrel `ui-console/src/core/index.ts` re-exporting the public surface (the classes,
  screens, formatters, menu/serialize/label functions, editors, `CatalogIndex`, and the model types
  Phase 2 imports). This documents the contract Phase 2/3 depend on and gives one clean import path.
- Declare the entry point in `ui-console/package.json` `exports`:
  ```jsonc
  "exports": {
    "./core": {
      "types": "./dist/core/index.d.ts",
      "default": "./dist/core/index.js"
      // optional dev ergonomics: a "development" condition → "./src/core/index.ts" so Vite bundles
      // source with HMR while `tsc`/prod still use built dist. Adds the `.js`→`.ts` resolution only
      // in dev; keep it behind the condition so the shipped contract stays the built output.
    }
  }
  ```
- Because `ui-browser` consumes **built `.js` + `.d.ts`**, it does *not* recompile `core` under its
  own tsconfig — sidestepping the TS-version/module-mode divergence entirely, and the built specifiers
  are real `.js` files that Vite resolves with zero alias trickery.

### Build ordering
`ui-console` must build before `ui-browser` type-checks/builds. Options (pick one, document it):
- a root script / `ui-browser` `"prebuild": "npm --workspace ui-console run build"`, and for dev
  either run `ui-console`'s `tsc -w` alongside, or use the `development` export condition above so dev
  needs no `core` build at all.
- (heavier, optional) TS **project references** from `ui-browser`'s solution tsconfig to a
  `composite` `ui-console` — gives `tsc -b` ordering for free but couples the two build graphs.

### Interim bootstrap (allowed to move fast, but labeled and temporary)
If restructuring into a workspace can't happen first, a **raw Vite source-alias** unblocks development
in the meantime — with eyes open that it is a bootstrap, not the shipping mechanism:
```ts
// vite.config.ts (INTERIM ONLY): alias @sc-console/core → ../ui-console/src/core,
// server.fs.allow the sibling dir, resolve.extensionAlias { '.js': ['.ts','.js'] },
// and a tsconfig `paths` + widened `include` so tsc type-checks the source.
```
This is the mechanism the original draft recommended; it works, but it reaches into `ui-console`
internals, makes `ui-browser`'s tsc compile foreign source under a different config, and carries no
version signal. **Track a migration task to the workspace/`exports` boundary** and don't let it become
the permanent state. Do not, in any case, *copy* `core` into `ui-browser` — a second wire mirror is
forbidden (design ch. 8, the drift alarm).

### Not now: publishing to a registry
Publishing `core` as a versioned package (`@sc/console-core`) to a registry is the most decoupled
option and the right move *if* the repos ever deploy fully independently. It is overkill today (the
wire contract still grows milestone-by-milestone; a workspace gives the same boundary without the
publish/version ceremony). Note it as the future escalation, don't build it.

## 1.3 Server reachability — same-origin, in dev **and** prod

The browser page and the server are different origins, and the server sends **no CORS headers** and
never answers the preflight that an `Authorization` header triggers — so a browser cannot call the
API cross-origin. The durable fix is not "a dev proxy," it is **same-origin via a proxy, as a
permanent architecture with a dev and a prod implementation of the same pattern.** The app always
issues **relative** requests (`ServerClient.baseUrl = ''`), so *application code is identical in dev
and prod*; only the proxy in front differs.

### Dev implementation — Vite proxy
```ts
// vite.config.ts → server.proxy
proxy: {
  '/api':   { target: env.VITE_SC_SERVER ?? 'http://localhost:7070', changeOrigin: true },
  '/admin': { target: env.VITE_SC_SERVER ?? 'http://localhost:7070', changeOrigin: true },
}
```
SSE streams through Vite's `http-proxy` without buffering; the spike (§1.1.3) confirms it. Target is
env-configurable, default `:7070`.

### Prod implementation — reverse proxy / gateway / ingress
The static `vite build` bundle is served by any web server; put a **reverse proxy in front that
same-origins the API**: everything under `/api` and `/admin` proxies to the game server, everything
else serves the static assets. This is aligned with — indeed *assumed by* — the server's own design
(ch. 07: it expects to sit "behind a trusted manager/gateway over TLS," which is also where TLS
termination and, eventually, seat-auth belong). Concretely, in nginx/Caddy/Traefik/an ingress:
- route `location /api/ { proxy_pass http://game-server:7070; }` and `/admin/` likewise; serve the
  SPA for everything else (with SPA history fallback).
- **SSE requires explicit un-buffering** on the `/api/events` path: nginx `proxy_buffering off;`,
  `proxy_read_timeout` long enough for idle streams (e.g. `1h`), `proxy_http_version 1.1;`, and no
  gzip on `text/event-stream`. Document this as a hard requirement — it is the #1 prod-SSE footgun.
- `/admin/*` should be network-restricted at the proxy (it is provisioning, not gameplay).

So the dev proxy is **not** a throwaway: it is the dev instance of the same same-origin design that
ships to prod. Only the proxy implementation changes; `ui-browser` never learns the server's real URL.

### The cross-origin escape hatch (documented, not the default)
`ServerClient.baseUrl` stays configurable so a deployment *can* point the browser at a genuinely
different API origin. That path requires **adding CORS to the server** — a Javalin CORS config that:
answers `OPTIONS` preflight; sets `Access-Control-Allow-Origin` to the UI origin(s);
`Access-Control-Allow-Headers` including `Authorization` and `Last-Event-ID`; and allows credentials
if used. SSE works cross-origin under correct CORS. This is **upstream server work**, weakens the
posture (the game server faces browsers directly rather than sitting behind the assumed gateway), and
is *not* preferred — but it's the sanctioned alternative if a same-origin proxy is ever impossible.
Leave a `TODO(phase-prod)` at the `baseUrl` seam pointing at this section.

### Production identity is an upstream open question (flag, don't invent)
Seat tokens today are printed at server startup / returned by `POST /admin/bootstrap`; the server has
**no login or token-issuance endpoint**. Manual token entry + `localStorage` (§1.5) is fine for dev,
but a real product needs a token-issuance/identity story (a login that hands the browser its seat
token, or a gateway that injects it). That is server/identity territory beyond Phase 2 — record it as
an open production dependency, don't paper over it with the dev token-entry UX.

## 1.4 Fallbacks (only if the spike fails)

- **If the workspace/`exports` route is blocked** (can't restructure yet): use the interim Vite
  source-alias (§1.2) to unblock, with a tracked migration task. It is strictly a bootstrap.
- **If SSE won't stream through a proxy** (dev or prod): the deeper fallback is server-side CORS
  (§1.3 escape hatch) — cross-team, out of this plan's scope; flag it to the user.
- **If the `development` source-export condition causes `.js`→`.ts` resolution trouble in dev:** drop
  the condition and run `ui-console`'s `tsc -w` so dev also consumes built `dist` (no source in the
  bundle). Costs HMR-of-core; `core` is stable, so acceptable.

## 1.5 Browser connection config

The terminal client reads flags/env/`sc-console.json` (all Node/`fs`). Browser equivalent:

- `src/console/connectionConfig.ts` reads/writes `localStorage` under one key, shape mirroring the
  terminal config:
  ```ts
  interface ConsoleConnection {
    baseUrl: string                 // default '' (same-origin via proxy, dev AND prod); editable
    seats: { player?: string; token: string }[]  // player filled in after addSeat resolves it
    adminToken?: string
  }
  ```
- Tokens are secrets; `localStorage` is the pragmatic **dev** store. Never hardcode/commit tokens.
  Optionally seed defaults from `import.meta.env.VITE_SC_*`, never require it. Production token
  handling is the open identity question in §1.3 — this module is the dev-time stand-in, and the
  `baseUrl` default of `''` means the same code works the day a prod gateway exists.
- The connect/seat UI over this lives in Stream C (§03); this module is the typed load/save helpers,
  unit-tested for round-trip + missing-key tolerance + no token leakage to logs.

## Deliverables (Stream A)

1. Root `package.json` workspace ( `ui-browser` + `ui-console`); `ui-browser` deps on `sc-console`.
2. `ui-console`: `declaration` (+ map) on in `tsconfig.build.json`, `src/core/index.ts` barrel,
   `exports: { "./core": … }` in `package.json` (optionally with a `development` source condition).
3. `ui-browser`: dependency + import of `sc-console/core`; build-ordering script (`prebuild` / project
   reference / dev `tsc -w`).
4. `vite.config.ts`: `server.proxy` for `/api`+`/admin` (env-driven target). **Plus** a committed
   prod reverse-proxy reference config (nginx/Caddy snippet) with the SSE un-buffering settings, in
   the repo (e.g. `ui-browser/deploy/`), so the prod path is concrete, not aspirational.
5. `src/console/connectionConfig.ts` + `connectionConfig.test.ts`.
6. The spike, run green, then removed; a milestone-log note recording the shipped mechanism + why.

## Acceptance (Stream A)

- `npm run dev` and `npm run build` (`tsc -b && vite build`) in `ui-browser` are **green**, importing
  `sc-console/core` **through its `exports`/`.d.ts`** (or, if interim, the labeled alias with a
  migration task filed).
- `npm run lint` silent; nothing imports `ui-console/src/tui` or any `core/**/*.test.ts`.
- With the server up, a scratch `core` call returns a real `GET /api/health`/`status`, and an
  `EventStream` delivers a live frame and resumes after a disconnect — **through the dev proxy, and
  verified against the committed prod-proxy config's SSE settings**, no CORS error in the console.
- The dev↔prod story is coherent: `baseUrl` is `''` in both; only the proxy implementation differs;
  the cross-origin+server-CORS escape hatch and the open production-identity dependency are documented.
</content>
