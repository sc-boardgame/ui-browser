# Deploying `ui-browser`

Everything needed to get this SPA from a git push to a running pod: the container image, the
Helm chart, the Argo CD wiring, and the CI/CD pipeline that connects them.

```
deploy/
  nginx/default.conf   the conf the IMAGE runs (baked in, finished — not a template)
  helm/ui-browser/     the chart
  argocd/              Application + one-time cluster bootstrap
../Dockerfile          the image (build context = the PARENT directory)
../.github/workflows/  GitHub -> Gitea mirror
../.gitea/workflows/   verify -> build/push to Harbor -> bump the ops branch
```

## The shape of the deployment

```
                    push                     mirror                    build
  developer ────────────► GitHub ──────────────────► Gitea ──────────────────► Harbor
                       (source of truth)      (.github/workflows)   (.gitea/workflows, kaniko)
                                                     │                            │
                                              tag → commits image.tag             │ image
                                                to the `ops` branch               ▼
                                                     └────────────► Argo CD ──► OpenShift
                                                          (watches ops)      (sc-boardgame ns)
```

One pod runs nginx serving static files. It does **not** proxy the game server.

## One origin with the manager — this SPA lives at `/play/`

`ui-browser` no longer has a hostname of its own. The manager owns `https://starcraft.copjo.de/`
and this SPA is served **under `/play/` on that same host**; `game.starcraft.copjo.de` is retired.

**Why.** Pressing Play used to be a navigation to another origin, and a browser treats that as
leaving an installed app — so a manager added to a phone's home screen handed the game to Safari or
Chrome instead of opening it in-app. `scope_extensions` is the standards answer to that and is
desktop-only as of Chromium 138, i.e. absent exactly where the problem is. One origin makes `/play/`
fall inside the manager's existing `scope: "/"`, so the handoff stays inside the installed app with
no per-browser feature to wait for.

**This is unrelated to the game server**, which stays firmly cross-origin — see the next section.
Nothing below changes.

### The three values that must agree

The prefix is spelled in three places, in two repositories, and **nothing checks them against each
other**:

| Where | Value | What it does |
|---|---|---|
| `Dockerfile` ARG `UI_BASE_PATH` | `/play/` | becomes Vite's `base`, i.e. the prefix baked into every URL in `index.html`, and is substituted into the nginx `rewrite` that strips it again |
| `deploy/helm/ui-browser/values.yaml` → `route.path` | `/play` | the prefix the OpenShift router matches on |
| the manager's `config.UI_BROWSER_BASE_PATH` | `/play` | the prefix its Play button builds into the join URL |

Each mismatch fails differently, and none of them says so:

* **Route path wrong** → requests never reach this pod; the manager's own 404 answers instead.
* **`UI_BASE_PATH` wrong** → the shell loads and every asset 404s, which reads as a broken game.
* **Manager's base path wrong** → Play lands on the manager's 404, or on `//join`, which nginx
  answers with the SPA shell (HTTP 200) so the player sees a seatless game rather than an error.

### Why the image has to strip the prefix itself

An OpenShift Route with `path: /play` matches on the prefix but **forwards the original path** — it
does not strip it. So every request arrives spelled `/play/…`. The image removes it once, at the top
of the server block, before any `location` is matched:

```nginx
rewrite ^/play/(.*)$ /$1 last; rewrite ^/play$ / last;
```

That one line is why every `location` in `deploy/nginx/default.conf` is still written in terms of the
app's own paths (`/assets/`, `= /config.js`, `^~ /api/`) instead of each carrying the prefix. The
Dockerfile writes it from the same `UI_BASE_PATH` ARG that produced Vite's `base`, so the URLs the
browser asks for and the prefix the server removes cannot drift. When the base path is `/` the line
is left out entirely — `rewrite ^/(.*)$ /$1` matches its own output and loops until nginx 500s.

### The cluster prerequisite

The manager's Route (in `sc-manager`) already claims `starcraft.copjo.de`. OpenShift's default
`routeAdmission.namespaceOwnership: Strict` refuses a second namespace claiming the same host, so
this Route is rejected until the cluster is told otherwise:

```bash
oc patch ingresscontroller default -n openshift-ingress-operator --type merge \
  -p '{"spec":{"routeAdmission":{"namespaceOwnership":"InterNamespaceAllowed"}}}'
```

With that set, the router resolves the two claims by **longest path**: `/play` wins for this SPA and
`/` keeps everything else. Patching the IngressController rolls the router pod — on this single-node
cluster that is a few seconds of ingress downtime for every app, so do it deliberately.

### Cutover has a gap, and the order that makes it shortest

The new image only works under `/play/`, and the old manager only knows `game.starcraft.copjo.de`,
so there is no ordering that is seamless. Release **`ui-browser` first, then the manager**, close
together. In between, Play links fail; they are one-shot and short-lived, so a player simply presses
Play again afterwards. Do not leave the two releases a day apart.

## Cross-origin is the architecture

An earlier version of this deployment made nginx reverse-proxy `/api` + `/admin` so the browser
reached the game server same-origin, and this file described cross-origin as an escape hatch that
was "not preferred". **That is no longer true, and the reasoning has been overtaken twice over.**

- **The topology settled on one shared `ui-browser` and one Route per game.** The manager
  provisions a game server per session and gives it its own Route
  (`game-<shortId>.apps.<cluster-domain>`). That host does not exist until the game is created,
  so no proxy baked into *this* image could ever same-origin it. Cross-origin is not a fallback
  here; it is the only shape the topology admits.
- **The server implements CORS** (`manager/docs/implementation/contracts.md` §2.3): preflight on
  `/api/*`, the request `Origin` echoed only when it appears in `SCBG_CORS_ALLOWED_ORIGINS`,
  `Authorization`/`Content-Type`/`Last-Event-ID` allowed, `Last-Event-ID` exposed for the SSE
  resume path, and `/admin/*` deliberately excluded — the admin token never enters a browser.

So:

- the SPA calls the game server's **own origin**, either from the console panel's connect bar or —
  the normal path — from the manager's `/join` handoff, which writes it into
  `sc-console:connection` (`src/join/`, `src/console/connectionConfig.ts`);
- this container knows nothing about any server: no upstream, no env var, no coupling between a
  front-end rollout and where a back end happens to live;
- **each game must list this deployment's origin in its allow-list.** The manager passes
  `cors.allowedOrigins` into the chart at provision time, so the value is baked in when the game
  is created and does not follow a later rename. A game whose allow-list names an origin this SPA
  is not served from fails with a browser CORS error while the manager still reports the game
  `READY` — the asymmetry m5 warns about.

**Consequence to keep in mind:** a blank base URL resolves to *this* origin, which serves no
`/api`. Until the console is pointed at a real server, the deployment is the SPA in mock mode —
which is fully functional, just not a real game.

### `/join` — the connection handoff

`https://<this origin>/join#b=<base64url(baseUrl)>&t=<seatToken>&p=<playerId>` is what the manager
sends a player to. Two things this deployment has to keep true:

- **The SPA history fallback must answer `/join` with `index.html`** (`location /` in
  `nginx/default.conf`; the `helm test` pod asserts the fallback). There is no router in the app —
  `src/main.tsx` checks `location.pathname` — so `/join` is served by the same shell as `/`.
- **Nothing may be added that logs or forwards the fragment.** It never reaches this server (a
  fragment is not sent in a request), which is the entire reason the seat token travels that way.
  The app reads it once and `history.replaceState`s it away.

**SSE still must not be buffered** — that requirement moved rather than disappeared. Whatever
fronts the *server* (its own Route, an ingress, a gateway) must not buffer `text/event-stream`,
must allow long-idle streams, and must pass `Last-Event-ID` through. It is no longer this pod's
problem; it is entirely the server deployment's.

## The image

**Build context is the parent directory holding both `ui-browser/` and `ui-console/`:**

```sh
cd ..                                    # sc-boardgame/
docker build -f ui-browser/Dockerfile -t ui-browser:dev .
```

`package.json` declares `"sc-console": "file:../ui-console"` and `prebuild` runs
`npm --prefix ../ui-console run build`, so the sibling checkout must be inside the context.
Building from inside `ui-browser/` fails at `npm ci`. `server/Dockerfile` takes the same parent
context for the same reason (`rulesEngine/`).

Context trimming is `../Dockerfile.dockerignore` — BuildKit's per-Dockerfile ignore-file. A plain
`.dockerignore` committed here would be silently inert, because Docker only reads one from the
context root. Kaniko does not implement the per-Dockerfile variant, so the CI job copies it to
the context root first.

Run it:

```sh
docker run --rm -p 8080:8080 ui-browser:dev
```

No environment variables: with the proxy gone there is nothing to parameterise, so the conf ships
as a finished file at `/etc/nginx/conf.d/default.conf` rather than an envsubst template.

Notes worth knowing:

- **Size.** `public/assets/` is ~400 MB of committed art, so the image is ~450 MB and a cold pull
  is slow. Nothing is wrong; budget for it on first rollout.
- **Runs as any UID.** Base is `nginx-unprivileged` on port 8080 with the writable paths owned by
  GID 0, which is what lets OpenShift's `restricted-v2` SCC assign an arbitrary UID. No SCC
  binding is needed. Do not pin `runAsUser` in the chart.
- **`/healthz`** is answered by nginx itself, so probes report on this container and nothing
  else.

## The chart

```sh
helm lint deploy/helm/ui-browser
helm template rel deploy/helm/ui-browser -f deploy/helm/ui-browser/ops-values.yaml
helm upgrade --install ui-browser deploy/helm/ui-browser -n sc-boardgame \
  --set image.tag=<tag>
helm test ui-browser -n sc-boardgame
```

Defaults target this cluster (Harbor at `registry.example.com`, Route on
`ui-browser.apps.example.com`, `restricted-v2` SCC). Everything cluster-specific is a value, so
`route.enabled=false ingress.enabled=true` renders on vanilla Kubernetes. `values.schema.json`
type-checks the values whose mistakes are otherwise invisible until runtime.

Rendered objects: Deployment, Service, ServiceAccount, Route (or Ingress), optional
ConfigMap / HPA / PDB / NetworkPolicy, and a `helm test` pod that asserts `/healthz`, the SPA
shell, and the history fallback.

Three defaults that are deliberate, not accidental:

- **`podDisruptionBudget.enabled: false`** — `master-1` is the only node, so a PDB that must keep
  a pod running is a PDB that can stall the drain a MachineConfig reboot performs.
- **`replicaCount: 1`** — a second replica lands on the same (only) node, so it buys no
  availability and costs another copy of a ~450 MB image in page cache.
- **`securityContext.readOnlyRootFilesystem: true` with `writableVolumes.enabled: true`** — the
  emptyDirs at `/var/cache/nginx` and `/tmp` are exactly what nginx needs to write. Turning them
  off while the root FS stays read-only is a CrashLoopBackOff, not a subtle degradation.

## GitOps

```sh
oc apply -f deploy/argocd/bootstrap.yaml     # namespace + scoped RBAC for the Argo CD controller
oc apply -f deploy/argocd/application.yaml   # the Application itself
```

The Application tracks the **`ops` branch**, not `main`:

- `main` is mirrored from GitHub and never carries a machine-written commit.
- `ops` exists only in Gitea. The deploy job merges the released tag into it and rewrites
  `image.tag` in `deploy/helm/ui-browser/ops-values.yaml`.
- **A change reaches the cluster when it is tagged, not when it is pushed.** That is the gate.

To roll back, edit `image.tag` on `ops` directly (Argo CD syncs whatever is committed) or re-tag.

## CI/CD

| File | Runs on | Does |
|---|---|---|
| `.github/workflows/push-to-gitea.yml` | GitHub | mirrors every branch + tag to Gitea. One-way, no force-push; a diverged branch fails loudly. |
| `.gitea/workflows/build-deploy.yml` | Gitea runner | `verify` (lint + tests) → `build` (kaniko → Harbor) → `deploy` (tags only: bump `ops`) |

Both jobs that touch the source check out **two** repos side by side — `ui-browser/` and
`ui-console/` — because the build genuinely needs both. `UI_CONSOLE_REF` (default `main`) selects
which ui-console revision gets baked in; pin it to a tag for a reproducible release. The resolved
commit is recorded as an image label (`de.copjo.sc-boardgame.ui-console-revision`) so a running
image can always be traced back to the exact console core it contains.

Image tags: branch builds get `<short-sha>`; tag builds get `<tag>-<short-sha>` (what
`ops-values.yaml` pins) plus a human-readable `<tag>`.

### Configuration checklist

**GitHub** (Settings → Secrets and variables → Actions)

| Kind | Name | Value |
|---|---|---|
| Variable | `GITEA_HOST` | `gitea.example.com` — the PUBLIC Gitea Route (`gitea/gitea-copjo`). Not `gitea.apps.example.com`, which only resolves inside the LAN and is unreachable from GitHub-hosted runners |
| Secret | `GITEA_TOKEN` | Gitea token with `write:repository` on `gitea_admin/ui-browser` |

**Gitea** (Settings → Actions → Secrets / Variables)

| Kind | Name | Value |
|---|---|---|
| Secret | `HARBOR_USERNAME` | robot account, e.g. `robot$sc-boardgame+ci` |
| Secret | `HARBOR_PASSWORD` | robot secret (needs push on `sc-boardgame/ui-browser` **and** `…/ui-browser-cache`) |
| Secret | `HARBOR_CA` | PEM of the CA signing the Harbor route cert, so kaniko verifies TLS |
| Secret | `SIBLING_REPO_TOKEN` | Gitea token that can read `gitea_admin/ui-console`. **Not** `GITEA_TOKEN` — Gitea reserves the `GITEA_` prefix and rejects such secret names with HTTP 400 |
| Variable | `UI_CONSOLE_REPO` | optional, default `gitea_admin/ui-console` |
| Variable | `UI_CONSOLE_REF` | optional, default `main` |

**Cluster** (created out of band — never committed)

| What | Where |
|---|---|
| `harbor-pull` docker-registry secret | namespace `sc-boardgame` |
| Argo CD repo credential for the Gitea repo | namespace `openshift-gitops`, if the repo is private |

Both `oc create secret` commands are spelled out in `argocd/bootstrap.yaml`'s header.

### Bring-up notes — things that only surfaced by running it

Every one of these cost a failed pipeline run on `gitea.apps.example.com`:

- **Gitea reserves the `GITEA_` prefix for Actions secret names.** `PUT .../actions/secrets/GITEA_TOKEN`
  returns HTTP 400 with no useful message. Hence `SIBLING_REPO_TOKEN`. GitHub has the same rule
  for `GITHUB_`, which is why the GitHub side can still call its secret `GITEA_TOKEN`.
- **The runner's egress to GitHub is unreliable.** `actions/setup-node` downloads Node from
  GitHub releases and stalled for 20+ minutes (a 6-minute request timeout, a retry, then a hung
  socket to a GitHub CDN address). Docker Hub pulls are healthy, so the verify job runs inside
  `node:24-bookworm` instead. Avoid any action that fetches a release asset from GitHub.
- **A job with `container:` gets `sh -e {0}`, not bash.** Every `set -euo pipefail` block dies
  with "Illegal option -o pipefail" before running a line. The workflow sets
  `defaults.run.shell: bash`.
- **`github.server_url` inside a Gitea run is `http://gitea-http.gitea.svc:3000`** — the
  in-cluster Service URL, not the public host. That is what makes both the mirror guard
  (`github.server_url == 'https://github.com'`, false on Gitea, so the job self-skips) and the
  deploy job's push remote work without extra configuration.
- **Only one runner, single-slot.** A hung job blocks everything behind it, and this Gitea
  version has no run-cancel API endpoint — kill the step's process in the job container, or
  restart the runner pod.
- **Argo CD can create this Route's host and never change it.** Moving the app to
  `game.starcraft.copjo.de` failed on the Route alone, with
  `spec.host: ... you do not have permission to set the host field of the route` — the `admin`
  ClusterRole grants only `create` on the `routes/custom-host` subresource, never `update`. The
  rest of the sync applies, so the Deployment and ConfigMap carry the new value while the Route
  still serves the old host, and it reads as "the change did not take". `bootstrap.yaml` now
  carries the `argocd-route-host-admin` Role that closes it; re-apply that file once:

  ```sh
  oc apply -f deploy/argocd/bootstrap.yaml
  oc auth can-i --list -n sc-boardgame \
    --as=system:serviceaccount:openshift-gitops:openshift-gitops-argocd-application-controller \
    | grep custom-host                    # -> [create update patch]
  ```

  Before that grant exists, `oc delete route ui-browser -n sc-boardgame` and let the next sync
  recreate it — creating with a custom host *is* permitted. And note that
  `oc auth can-i update routes/custom-host` answers `yes` either way: the CLI reads it as "update
  the *route named* custom-host". Only the `--list` form above names the subresource.

### Prerequisite: mirror `ui-console` to Gitea too

The build checks out `gitea_admin/ui-console` from the same Gitea instance, so that repo must
exist there. Giving `ui-console` the same `.github/workflows/push-to-gitea.yml` (with
`REPO_PATH: gitea_admin/ui-console`) is the least-surprising way to keep it current. Without it,
`build` fails at the second checkout.

## Upstream dependencies — both closed

Both of these used to be listed here as open and blocking a real (non-mock) game. They shipped:

1. **CORS** — implemented in the server (contracts §2.3) and driven per game by
   `SCBG_CORS_ALLOWED_ORIGINS`. Verified on the cluster: preflight answered on `/api/*` including
   `/api/events`, the `Origin` echoed only for allow-listed origins, `Last-Event-ID` allowed and
   exposed, and `/admin/*` carrying no CORS headers at all.
2. **Identity** — the manager mints seat tokens, holds them in a per-game Kubernetes Secret, and
   hands one to a player through the `/join` fragment. Manual token entry into the connect bar
   survives for a locally-run server; it is no longer the only way in.

What is left is operational, not architectural: **the origin each game trusts is fixed at
provision time**, so this deployment's hostname and the manager's `UI_BROWSER_ORIGIN` must agree
before a game is created. They are two separate deployments and nothing enforces the agreement.
