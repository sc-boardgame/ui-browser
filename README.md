# ui-browser

The browser client for the digital *StarCraft: The Board Game* — a full-screen 3D map of the
galaxy plus a DOM HUD overlay, and a console panel that talks to a real [`server`](../server).

## What it solves

The [`rulesEngine`](../rulesEngine) knows the rules and the [`server`](../server) exposes them
over HTTP/SSE, but a board game is a *spatial* thing: you need to see planets, routes, units, and
cards laid out to play it. `ui-browser` is that surface.

- **Map + HUD** — one React-Three-Fiber `<Canvas>` (pan, zoom, click-to-focus, drag unit tokens
  between areas, real per-race unit models painted in faction colors) framed by DOM chrome: phase
  strip, opponent rail, hand, resource panel, card enlarge.
- **Console panel** — a browser rendering of the sibling [`ui-console`](../ui-console) terminal
  client, consuming its isomorphic core (`sc-console/core`) directly. Log, actions, and overview
  tabs beside the map.
- **Live mode** — `src/live/` projects the server's wire `PlayerView`/catalog into the shape the
  map already renders, and bridges UI gestures (unit drags, order-stack clicks, planet clicks)
  into real server commands, gated purely on what `legal-commands` offers. Commands needing a
  payment hand off to the console panel's confirm/editor flow.
- **Mock mode** — with no seat connected, the whole map runs off hand-authored fixtures behind a
  typed `EngineClient` seam, so the UI can be developed without a server at all.

## Quickstart

Requires **Node ≥ 22**.

```sh
npm install
npm run dev        # Vite dev server (also builds ../ui-console first)
npm run build      # tsc -b && vite build — must be clean
npm run lint       # oxlint, silent on success
npm test           # vitest
```

That alone gets you the mock-driven map. To play the real game, start a server alongside it:

```sh
cd ../server && ./gradlew run          # prints a seat token per player
```

The dev server proxies `/api` and `/admin` to `http://localhost:7070` (override with
`VITE_SC_SERVER`), so the app talks to the game server **same-origin** — the server sends no CORS
headers, so this proxy is the permanent architecture, not a dev hack. Paste a seat token into the
console panel's connection form, then flip the "Map: live" toggle.

For production the same routing is baked into the container image: nginx serves the built SPA and
reverse-proxies `/api` + `/admin` to the game server. The image, the Helm chart, the Argo CD
wiring and the CI/CD pipeline all live under [`deploy/`](deploy/README.md) — along with the
nginx/Caddy references for fronting the SPA yourself, and the one hard requirement either way:
**never buffer `/api/events`** (SSE).

```sh
cd .. && docker build -f ui-browser/Dockerfile -t ui-browser:dev .   # context = the PARENT dir
docker run --rm -p 8080:8080 -e SC_SERVER_UPSTREAM=host.docker.internal:7070 ui-browser:dev
```

The parent build context is not a quirk: `sc-console` is a `file:../ui-console` dependency, so
the sibling checkout has to be inside the context — exactly like `../server`'s Dockerfile and
`rulesEngine/`.

Art assets are already committed under `public/assets/`; re-run `npm run prep-assets` after
changing which files the fixtures reference.

## Layout

```
src/
  App.tsx        composes the providers → MapViewport + HudOverlay
  engine/        the EngineClient seam + mock fixtures ("the server", to the rest of the app)
  state/         two zustand stores: gameStore (server snapshot) + uiStore (local interaction)
  scene/         everything inside the <Canvas>
  hud/           the DOM overlay
  console/       the real-server console panel (sc-console/core in the browser)
  live/          wire → mock-shaped projection, live mode, gesture → command bridge
```

## Docs

- [`docs/design/summarization.md`](docs/design/summarization.md) — fast-start contributor guide.
- [`docs/design/ui-design.md`](docs/design/ui-design.md) — the as-built design doc, chaptered
  under [`docs/design/ui-design/`](docs/design/ui-design/) (architecture, screen areas, map
  viewport, card model, data contracts, design tokens, testing, known limitations, the console
  panel, live map).
- [`docs/ui-element-hookup-guide.md`](docs/ui-element-hookup-guide.md) — how to wire a new UI
  affordance to a real server command.
- [`deploy/README.md`](deploy/README.md) — deployment: the container image, the Helm chart
  ([`deploy/helm/ui-browser/`](deploy/helm/ui-browser/README.md)), Argo CD, the GitHub → Gitea →
  Harbor → Argo CD pipeline, and the reverse-proxy references.
