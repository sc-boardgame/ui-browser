# Deploying `ui-browser`

Everything needed to get this SPA from a git push to a running pod: the container image, the
Helm chart, the Argo CD wiring, and the CI/CD pipeline that connects them.

```
deploy/
  nginx/default.conf.template   the conf the IMAGE runs (baked in, env-parameterised)
  nginx.conf.example            reference conf for operators running their own nginx
  Caddyfile.example             the Caddy equivalent
  helm/ui-browser/              the chart
  argocd/                       Application + one-time cluster bootstrap
../Dockerfile                   the image (build context = the PARENT directory)
../.github/workflows/           GitHub -> Gitea mirror
../.gitea/workflows/            verify -> build/push to Harbor -> bump the ops branch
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

One pod runs nginx, which serves the built SPA **and** reverse-proxies `/api` + `/admin` to the
game server. That second job is not packaging convenience — see below.

## Why the image contains a reverse proxy

The console panel talks to the game server **same-origin**: the app issues relative requests
(`ServerClient.baseUrl = ''`) and something in front routes `/api` + `/admin` to the server. The
server sends **no CORS headers** and never answers the preflight an `Authorization` header
triggers, so a browser cannot call it cross-origin at all. Same-origin is the architecture, not a
workaround — one pattern with two implementations: Vite's dev proxy (`../vite.config.ts`) in dev,
this nginx in prod. Application code is identical in both. See hookup Phase 2's
[doc 01 §1.3](../docs/agents/tasks/hookup1-plan/hookup1-phase2/01-core-consumption-and-transport.md).

**The one hard requirement: do not buffer `/api/events`.** SSE through a buffering proxy is the
#1 prod footgun — frames arrive in a lump, or the stream appears to hang and core's `EventStream`
never leaves `connecting`. `nginx/default.conf.template` therefore sets `proxy_buffering off`,
`proxy_read_timeout 1h`, `proxy_http_version 1.1`, `gzip off`, and passes `Last-Event-ID`
through. The chart's Route annotation (`haproxy.router.openshift.io/timeout: 1h`) is the same
requirement one layer out: the OpenShift router's 30s default would cut the stream.

If you front the SPA with your own proxy instead, `nginx.conf.example` / `Caddyfile.example` are
the vendor-neutral references for exactly this. Caddy flushes `text/event-stream` un-buffered by
default (`flush_interval -1` makes it explicit); only the idle timeout needs raising.

### Escape hatch (not preferred): cross-origin + server CORS

Pointing the browser at a genuinely different API origin requires adding CORS to the **server**
(OPTIONS preflight; `Access-Control-Allow-Origin`/`-Headers` incl. `Authorization` and
`Last-Event-ID`). That is upstream server work and weakens the posture — see doc 01 §1.3 and the
`TODO(phase-prod)` in `src/console/connectionConfig.ts`.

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
docker run --rm -p 8080:8080 \
  -e SC_SERVER_UPSTREAM=host.docker.internal:7070 \
  ui-browser:dev
```

| Env var | Default | Meaning |
|---|---|---|
| `SC_SERVER_UPSTREAM` | `sc-server:7070` | game server, `host:port`, **no scheme** |
| `SC_ADMIN_ENABLED` | `false` | `true` proxies `/admin/`; anything else 404s it |
| `SC_CLIENT_MAX_BODY_SIZE` | `8m` | nginx `client_max_body_size` |

The conf is rendered from `/etc/nginx/templates/default.conf.template` by the stock nginx
entrypoint at startup, so one image serves any upstream — nothing about the API location is baked
in at build time.

Notes worth knowing:

- **Size.** `public/assets/` is ~400 MB of committed art, so the image is ~450 MB and a cold pull
  is slow. Nothing is wrong; budget for it on first rollout.
- **Runs as any UID.** Base is `nginx-unprivileged` on port 8080 with the writable paths owned by
  GID 0, which is what lets OpenShift's `restricted-v2` SCC assign an arbitrary UID. No SCC
  binding is needed. Do not pin `runAsUser` in the chart.
- **`/healthz`** is answered by nginx itself. Probes point there on purpose: pointing liveness at
  a proxied path turns a game-server outage into a restart loop of the static front end.

## The chart

```sh
helm lint deploy/helm/ui-browser
helm template rel deploy/helm/ui-browser -f deploy/helm/ui-browser/ops-values.yaml
helm upgrade --install ui-browser deploy/helm/ui-browser -n sc-boardgame \
  --set image.tag=<tag> --set server.host=sc-server
helm test ui-browser -n sc-boardgame
```

Defaults target this cluster (Harbor at `registry.example.com`, Route on
`ui-browser.apps.example.com`, `restricted-v2` SCC). Everything cluster-specific is a value, so
`route.enabled=false ingress.enabled=true` renders on vanilla Kubernetes. `values.schema.json`
type-checks the values that break a deployment when wrong — a scheme accidentally left on
`server.upstream`, for instance, is an nginx syntax error that would otherwise surface only as a
CrashLoopBackOff.

Rendered objects: Deployment, Service, ServiceAccount, Route (or Ingress), optional
ConfigMap / HPA / PDB / NetworkPolicy, and a `helm test` pod that asserts `/healthz`, the SPA
shell, and the history fallback.

Three defaults that are deliberate, not accidental:

- **`podDisruptionBudget.enabled: false`** — `master-1` is the only node, so a PDB that must keep
  a pod running is a PDB that can stall the drain a MachineConfig reboot performs.
- **`admin.enabled: false`** — `/admin` mints seats and provisions games. Prefer a second release
  behind an internal-only Route over enabling it on the public one.
- **`securityContext.readOnlyRootFilesystem: true` with `writableVolumes.enabled: true`** — the
  emptyDirs at `/etc/nginx/conf.d`, `/var/cache/nginx` and `/tmp` are exactly what the entrypoint
  and nginx need to write. Turning the volumes off while the root FS stays read-only is a
  CrashLoopBackOff, not a subtle degradation.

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
| Variable | `GITEA_HOST` | public Gitea host, e.g. `gitea.example.com` — must be reachable from GitHub runners |
| Secret | `GITEA_TOKEN` | Gitea token with `write:repository` on `gitea_admin/ui-browser` |

**Gitea** (Settings → Actions → Secrets / Variables)

| Kind | Name | Value |
|---|---|---|
| Secret | `HARBOR_USERNAME` | robot account, e.g. `robot$sc-boardgame+ci` |
| Secret | `HARBOR_PASSWORD` | robot secret (needs push on `sc-boardgame/ui-browser` **and** `…/ui-browser-cache`) |
| Secret | `HARBOR_CA` | PEM of the CA signing the Harbor route cert, so kaniko verifies TLS |
| Secret | `GITEA_TOKEN` | token that can read `gitea_admin/ui-console` |
| Variable | `UI_CONSOLE_REPO` | optional, default `gitea_admin/ui-console` |
| Variable | `UI_CONSOLE_REF` | optional, default `main` |

**Cluster** (created out of band — never committed)

| What | Where |
|---|---|
| `harbor-pull` docker-registry secret | namespace `sc-boardgame` |
| Argo CD repo credential for the Gitea repo | namespace `openshift-gitops`, if the repo is private |

Both `oc create secret` commands are spelled out in `argocd/bootstrap.yaml`'s header.

### Prerequisite: mirror `ui-console` to Gitea too

The build checks out `gitea_admin/ui-console` from the same Gitea instance, so that repo must
exist there. Giving `ui-console` the same `.github/workflows/push-to-gitea.yml` (with
`REPO_PATH: gitea_admin/ui-console`) is the least-surprising way to keep it current. Without it,
`build` fails at the second checkout.

## Open upstream dependency: production identity

Seat tokens are printed at server startup / returned by `POST /admin/bootstrap`; there is **no**
login or token-issuance endpoint yet. Manual token entry + localStorage
(`src/console/connectionConfig.ts`) is the dev stand-in. A real product needs a login/gateway that
hands the browser its seat token — server/identity territory, and part of why `admin.enabled`
defaults to `false` here.
