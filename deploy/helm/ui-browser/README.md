# `ui-browser` chart

Deploys the built SPA, served by nginx as static files. The pod does **not** proxy the game
server: the app reaches it cross-origin and the server implements CORS. The deployment story as a
whole — image, GitOps, CI/CD — is in
[`../../README.md`](../../README.md); this file is the values reference.

```sh
helm upgrade --install ui-browser . -n sc-manager \
  --set image.tag=v0.2.0-1a2b3c4d
helm test ui-browser -n sc-manager
```

## Values

### Image & registry

| Key | Default | Notes |
|---|---|---|
| `image.registry` | empty | the deploy job sets it in `ops-values.yaml`; empty uses a bare repository name |
| `image.repository` | `sc-boardgame/ui-browser` | required |
| `image.tag` | `""` | falls back to `.Chart.AppVersion`; CI writes this into `ops-values.yaml` |
| `image.digest` | `""` | `sha256:…` — wins over `tag` |
| `image.pullPolicy` | `IfNotPresent` | |
| `imagePullSecrets` | `[{name: harbor-pull}]` | referenced by name; created out of band |

### nginx

| Key | Default | Notes |
|---|---|---|
| `nginx.customConfig` | `""` | full replacement for `default.conf`; mounted as a ConfigMap, and the pods roll on change via a checksum annotation |

There is deliberately no `server.*` or `admin.*`: this chart does not know where the game server
lives. Point the console panel's connect bar at it directly.

### Exposure

| Key | Default | Notes |
|---|---|---|
| `service.type` / `service.port` | `ClusterIP` / `8080` | the port is **named** `http`; Route/Ingress target it by name |
| `route.enabled` | `true` | OpenShift Route |
| `route.host` | `ui-browser.apps.example.com` | |
| `route.tls` | edge + Redirect | |
| `route.annotations` | `{}` | |
| `ingress.*` | disabled | plain-Kubernetes alternative |

### Workload

| Key | Default | Notes |
|---|---|---|
| `replicaCount` | `1` | ignored when `autoscaling.enabled`. One is right on a single-node cluster: a second pod shares the node's fate |
| `resources` | 25m/64Mi req, 256Mi mem limit | no CPU limit on purpose — throttling a request-serving process buys nothing here |
| `strategy` | RollingUpdate, surge 1 / unavailable 0 | |
| `probes.{startup,liveness,readiness}` | enabled, on `/healthz` | answered by nginx itself |
| `podSecurityContext` | `runAsNonRoot`, RuntimeDefault seccomp | **no `runAsUser`** — `restricted-v2` assigns one and rejects a pin |
| `securityContext` | no privilege escalation, read-only root FS, all caps dropped | |
| `writableVolumes.enabled` | `true` | the `/var/cache/nginx` + `/tmp` emptyDirs a read-only root FS makes necessary; disabling them is a CrashLoopBackOff |
| `serviceAccount.automountServiceAccountToken` | `false` | this container never calls the API server |
| `autoscaling.enabled` | `false` | CPU/memory HPA |
| `podDisruptionBudget.enabled` | `false` | see the single-node caveat in the parent README |
| `networkPolicy.enabled` | `false` | when on: ingress from the router only, and no egress at all — a static file server initiates nothing |
| `nodeSelector` / `tolerations` / `affinity` / `topologySpreadConstraints` | empty | spread constraints stay empty because on SNO a `DoNotSchedule` constraint leaves replica 2 Pending |
| `extraEnv` / `extraVolumes` / `extraVolumeMounts` | `[]` | additive escape hatches |
| `tests.enabled` | `true` | `helm test` pod; runs the release's own image by default |

## Files

| File | Role |
|---|---|
| `values.yaml` | the defaults documented above |
| `ops-values.yaml` | **machine-written** — the CI deploy job rewrites `image.tag` here on the `ops` branch |
| `values.schema.json` | type-checks the values whose mistakes are otherwise invisible until runtime |
