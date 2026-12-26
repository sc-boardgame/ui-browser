# ui-browser

[![CI](https://github.com/sc-boardgame/ui-browser/actions/workflows/ci.yml/badge.svg)](https://github.com/sc-boardgame/ui-browser/actions/workflows/ci.yml)
[![CodeQL](https://github.com/sc-boardgame/ui-browser/actions/workflows/codeql.yml/badge.svg)](https://github.com/sc-boardgame/ui-browser/security/code-scanning)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/sc-boardgame/ui-browser/badge)](https://scorecard.dev/viewer/?uri=github.com/sc-boardgame/ui-browser)
[![Security Rating](https://sonarcloud.io/api/project_badges/measure?project=sc-boardgame_ui-browser&metric=security_rating)](https://sonarcloud.io/summary/overall?id=sc-boardgame_ui-browser)
[![License](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)

The browser client for the digital *StarCraft: The Board Game* — a full-screen 3D map of the
galaxy plus a DOM HUD overlay, and a console panel that talks to a real [`server`](https://github.com/sc-boardgame/server).

## What it solves

The [`rulesEngine`](https://github.com/sc-boardgame/rulesEngine) knows the rules and the [`server`](https://github.com/sc-boardgame/server) exposes them
over HTTP/SSE, but a board game is a *spatial* thing: you need to see planets, routes, units, and
cards laid out to play it. `ui-browser` is that surface.

- **Map + HUD** — one React-Three-Fiber `<Canvas>` (pan, zoom, click-to-focus, drag unit tokens
  between areas, real per-race unit models painted in faction colors) framed by DOM chrome: phase
  strip, opponent rail, hand, resource panel, card enlarge.
- **Console panel** — a browser rendering of the sibling [`ui-console`](https://github.com/sc-boardgame/ui-console) terminal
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
`VITE_SC_SERVER`), so a blank base URL just works locally. Paste a seat token into the console
panel's connection form, then flip the "Map: live" toggle.

In production the app talks to the game server **cross-origin**, at whatever base URL the console
panel is pointed at — the server implements CORS. The container image is therefore a plain static
file server: no `/api`, no `/admin`, nothing that needs to know where the server lives. The image,
the Helm chart, the Argo CD wiring and the CI/CD pipeline are all under
[`deploy/`](deploy/README.md).

```sh
cd .. && docker build -f ui-browser/Dockerfile -t ui-browser:dev .   # context = the PARENT dir
docker run --rm -p 8080:8080 ui-browser:dev
```

The parent build context is not a quirk: `sc-console` is a `file:../ui-console` dependency, so
the sibling checkout has to be inside the context — exactly like `../server`'s Dockerfile and
`rulesEngine/`.

Art assets are already committed under `public/assets/`; re-run `npm run prep-assets` after
changing which files the fixtures reference.

**Nothing serves `public/` directly.** It is the pristine, print-resolution archive (893 MB), and
`npm run prep-derivatives` builds `public-derived/` from it — every image resized to what its
surface can actually display, plus `@256w`/`@512w` card variants for `<img srcset>` — which is what
`vite.config.ts` points `publicDir` at, in dev and in the production build alike. `predev` and
`prebuild` run it automatically; it is gitignored, incremental, and takes about a minute cold. The
result is a 415 MB `dist/` and a phone that fetches ~0.2 MB for a hand of eight cards instead of
~14 MB. See [`docs/design/ui-design/18-gpu-budget.md`](docs/design/ui-design/18-gpu-budget.md) §18.5
for where every budget number comes from.

## Layout

```
src/
  App.tsx        composes the providers → MapViewport + HudOverlay
  engine/        the EngineClient seam + mock fixtures ("the server", to the rest of the app)
  state/         zustand stores: gameStore (server snapshot), uiStore (local interaction) and per-feature stores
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
  Harbor → Argo CD pipeline.

## Releasing

Merging release-please's release PR tags the release, and Gitea deploys it. Renovate keeps
`.console-ref` current through `fix(deps)` PRs. Use conventional commit subjects (`feat:`, `fix:`,
…), or a change never triggers a release. Which release PRs to merge across the repos, and in
which order, is in [the cross-repo release
guide](https://github.com/sc-boardgame/manager/blob/master/docs/releasing.md).

## License

[AGPL-3.0-or-later](LICENSE). Unofficial fan project, not affiliated with Blizzard
Entertainment or Fantasy Flight Games; see [NOTICE](NOTICE).
