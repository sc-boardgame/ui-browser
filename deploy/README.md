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

## Cross-origin, not same-origin

An earlier version of this deployment made nginx reverse-proxy `/api` + `/admin` so the browser
reached the game server same-origin. The reason was that the server sent **no CORS headers** and
never answered the preflight an `Authorization` header triggers, so a browser could not call it
cross-origin at all.

That is now being fixed where it belongs — **in the server** — so the workaround is gone:

- the SPA calls the game server's **own origin**, at whatever base URL the console panel's
  connect bar is pointed at (`src/console/connectionConfig.ts`);
- this container knows nothing about the server: no upstream, no env var, no coupling between a
  front-end rollout and where the back end happens to live;
- the server owns its CORS posture (allowed origins, the `Authorization` preflight, and the
  `Last-Event-ID` header the SSE resume path depends on) — get those wrong and the console fails
  to connect while the rest of the app carries on in mock mode.

**Consequence to keep in mind:** a blank base URL now resolves to *this* origin, which serves no
`/api`. Until the console is pointed at a real server, the deployment is the SPA in mock mode —
which is fully functional, just not a real game.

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

### Prerequisite: mirror `ui-console` to Gitea too

The build checks out `gitea_admin/ui-console` from the same Gitea instance, so that repo must
exist there. Giving `ui-console` the same `.github/workflows/push-to-gitea.yml` (with
`REPO_PATH: gitea_admin/ui-console`) is the least-surprising way to keep it current. Without it,
`build` fails at the second checkout.

## Open upstream dependencies

Two things live in the **server** repo, not here, and both gate a real (non-mock) game in the
cluster:

1. **CORS** — allowed origins, the `Authorization` preflight, and `Last-Event-ID` on
   `/api/events`. Without it the console panel cannot connect to anything.
2. **Production identity** — seat tokens are printed at server startup / returned by
   `POST /admin/bootstrap`; there is no login or token-issuance endpoint yet. Manual token entry
   + localStorage (`src/console/connectionConfig.ts`) is the dev stand-in.
