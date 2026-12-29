# Deploying `ui-browser`

Everything needed to get this SPA from a git push to a running pod: the container image, the
Helm chart, and the workflow that publishes both.

```
deploy/
  nginx/default.conf   the conf the IMAGE runs (baked in, finished — not a template)
  helm/ui-browser/     the chart
../Dockerfile          the image (build context = the PARENT directory)
../.github/workflows/  packages.yml publishes the image and the chart for every tag
```

## The shape of the deployment

A release tag starts `.github/workflows/packages.yml`, which publishes the image
`ghcr.io/sc-boardgame/ui-browser` and the chart `oci://ghcr.io/sc-boardgame/charts/ui-browser`. Both
carry the tag without its `v` as their version. The cluster installs the chart from there.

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

### `/assets` is routed here too, and that is not optional

`vite build`'s `base` rewrites the URLs it can **see**: the module graph, and the references in
`index.html`. It cannot rewrite a URL the app **builds at runtime** — and this SPA is full of those.
The card, planet, hero and model URLs in `src/engine/**` are plain data, written `/assets/...`
absolutely, on the assumption that the app owns its origin root.

Under `/play/` those requests still go to `/assets/...`, which on a shared host is the **manager's**
territory. Every one 404s, and because the map's geometry is among them the game opens as a black
screen:

```
Could not load /assets/models/WorldLR.obj:
fetch for "https://starcraft.copjo.de/assets/models/WorldLR.obj" responded with 404
```

So `route.extraPaths` routes `/assets` to this app as well — a second Route on the same host. The
image needs no change: its nginx `rewrite` only strips `route.path`, so an unprefixed `/assets/...`
falls straight through to `location /assets/` and is served from the same web root as
`/play/assets/...`.

This is safe because the manager serves nothing under `/assets`: its `public/` holds only
`favicon.ico` and `icons/`, and Nuxt puts its build output under `/_nuxt/`. Checked against the
running deployment rather than assumed.

> ⚠️ It does mean this app owns **two** prefixes on a host it shares, and the longest-path rule
> cannot arbitrate a future collision between `/assets` and `/assets` — they are the same length.
> The durable fix is to make the app base-path-aware, resolving every asset URL through
> `import.meta.env.BASE_URL`, after which `extraPaths` can be emptied. That is a change across the
> game data and its tests, not a deployment change, which is why it was not done under an outage.

### Why this app now lives in `sc-manager`

Sharing a hostname across namespaces is what OpenShift's route admission exists to prevent. The
default, `namespaceOwnership: Strict`, refuses a second *namespace* claiming a host another one
already owns — and the manager (in `sc-manager`) owns `starcraft.copjo.de`.

There is a documented escape, `InterNamespaceAllowed` on the default IngressController, and it was
**rejected deliberately**. It is cluster-wide: it would let any principal who can create a Route in
any namespace claim a path under any existing hostname — `starcraft.copjo.de/anything`, or a path on
the console's host — permanently, to solve one app's layout problem. It also rolls the router pod,
which on a single-node cluster is a brief outage for everything.

`Strict` only arbitrates **across** namespaces. Two Routes *inside* one namespace may share a host
with different paths freely. So this app is deployed into `sc-manager` instead, the cluster keeps its secure default, and the router resolves
the two claims by **longest path** — `/play` here, `/` to the manager.

The move was cheap because `sc-boardgame` held nothing else: one Deployment, one Service and
one Route. No PVC, no database, no bespoke RBAC. Co-tenancy widens nothing for this app: the chart sets
`serviceAccount.automountServiceAccountToken: false`, so the pod holds no API token at all.

One consequence worth knowing, because it is load-bearing rather than incidental: the Route is
**created** in `sc-manager` rather than **updated** in place. The Argo CD controller holds only
`create` on the `routes/custom-host` subresource (see the bring-up note at the end of this file), so
a move is permitted where an in-place host change would have been refused mid-sync.

Afterwards the empty `sc-boardgame` namespace can be deleted by hand — nothing does it for you.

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
context root.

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
helm template rel deploy/helm/ui-browser
helm upgrade --install ui-browser deploy/helm/ui-browser -n sc-manager \
  --set image.tag=<tag>
helm test ui-browser -n sc-manager
```

Defaults target OpenShift (a Route, the `restricted-v2` SCC). Everything cluster-specific is a value, so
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

## Releasing

Merging release-please's release PR tags the release. A change reaches the cluster when it is tagged,
not when it is merged. To roll back, install the previous chart version.

The build checks out `ui-console` at the revision in `.console-ref` beside this repository.

## Bring-up notes

- **Argo CD can create this Route's host and never change it.** Moving the app to
  `game.starcraft.copjo.de` failed on the Route alone, with
  `spec.host: ... you do not have permission to set the host field of the route` — the `admin`
  ClusterRole grants only `create` on the `routes/custom-host` subresource, never `update`. The
  rest of the sync applies, so the Deployment and ConfigMap carry the new value while the Route
  still serves the old host, and it reads as "the change did not take". The `argocd-route-host-admin`
  Role that closes it lives in the **manager repo's** `deploy/argocd/bootstrap.yaml`, alongside the
  namespace it applies to. Verified on 2026-08-16: it is written down there but **has never been
  applied to this cluster** — the controller still holds only `[create]` in `sc-manager`,
  `sc-boardgame` and `sc-games`. Apply it once and re-check:

  ```sh
  oc apply -f ../manager/deploy/argocd/bootstrap.yaml
  oc auth can-i --list -n sc-manager \
    --as=system:serviceaccount:openshift-gitops:openshift-gitops-argocd-application-controller \
    | grep custom-host                    # -> [create update patch]
  ```

  The move to `sc-manager` does **not** need that grant, and that is not luck: a Route in a new
  namespace is a `create`, which is permitted. It is the *next* host change, made in place, that
  would fail without it.

  Before the grant exists, the fallback is to delete the Route and let the next sync recreate it —
  creating with a custom host *is* permitted. And note that `oc auth can-i update
  routes/custom-host` answers `yes` either way: the CLI reads it as "update the *route named*
  custom-host". Only the `--list` form above names the subresource.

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
