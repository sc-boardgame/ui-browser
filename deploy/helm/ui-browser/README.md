# `ui-browser` chart

Deploys the built SPA plus the nginx that serves it and reverse-proxies `/api` + `/admin` to the
game server. The deployment story as a whole — image, GitOps, CI/CD — is in
[`../../README.md`](../../README.md); this file is the values reference.

```sh
helm upgrade --install ui-browser . -n sc-boardgame \
  --set image.tag=v0.2.0-1a2b3c4d \
  --set server.host=sc-server
helm test ui-browser -n sc-boardgame
```

## Values

### Image & registry

| Key | Default | Notes |
|---|---|---|
| `image.registry` | `registry.example.com` | set empty to use a bare repository name |
| `image.repository` | `sc-boardgame/ui-browser` | required |
| `image.tag` | `""` | falls back to `.Chart.AppVersion`; CI writes this into `ops-values.yaml` |
| `image.digest` | `""` | `sha256:…` — wins over `tag` |
| `image.pullPolicy` | `IfNotPresent` | |
| `imagePullSecrets` | `[{name: harbor-pull}]` | referenced by name; created out of band |

### The game server it proxies to

| Key | Default | Notes |
|---|---|---|
| `server.host` | `sc-server` | Service name or any resolvable host |
| `server.port` | `7070` | |
| `server.upstream` | `""` | overrides host:port wholesale. **No scheme** — it lands verbatim in an nginx `upstream server` directive |
| `admin.enabled` | `false` | `true` proxies `/admin/`; otherwise it 404s |
| `nginx.clientMaxBodySize` | `8m` | |
| `nginx.customConfig` | `""` | full replacement for `default.conf`; mounted as a ConfigMap, and the pods roll on change via a checksum annotation |

### Exposure

| Key | Default | Notes |
|---|---|---|
| `service.type` / `service.port` | `ClusterIP` / `8080` | the port is **named** `http`; Route/Ingress target it by name |
| `route.enabled` | `true` | OpenShift Route |
| `route.host` | `ui-browser.apps.example.com` | |
| `route.tls` | edge + Redirect | |
| `route.annotations` | `haproxy.router.openshift.io/timeout: 1h` | **load-bearing**: the router's 30s default cuts the SSE stream |
| `ingress.*` | disabled | plain-Kubernetes alternative; the default annotations are the nginx-ingress equivalents of un-buffered SSE |

### Workload

| Key | Default | Notes |
|---|---|---|
| `replicaCount` | `2` | ignored when `autoscaling.enabled` |
| `resources` | 25m/64Mi req, 256Mi mem limit | no CPU limit on purpose — throttling a request-serving process buys nothing here |
| `strategy` | RollingUpdate, surge 1 / unavailable 0 | |
| `probes.{startup,liveness,readiness}` | enabled, on `/healthz` | never point these at a proxied path |
| `podSecurityContext` | `runAsNonRoot`, RuntimeDefault seccomp | **no `runAsUser`** — `restricted-v2` assigns one and rejects a pin |
| `securityContext` | no privilege escalation, read-only root FS, all caps dropped | |
| `writableVolumes.enabled` | `true` | the emptyDirs a read-only root FS makes necessary; disabling one is a CrashLoopBackOff |
| `serviceAccount.automountServiceAccountToken` | `false` | this container never calls the API server |
| `autoscaling.enabled` | `false` | CPU/memory HPA |
| `podDisruptionBudget.enabled` | `false` | see the single-node caveat in the parent README |
| `networkPolicy.enabled` | `false` | when on: ingress from the router only, egress to DNS + the game server only |
| `nodeSelector` / `tolerations` / `affinity` / `topologySpreadConstraints` | empty | spread constraints stay empty because on SNO a `DoNotSchedule` constraint leaves replica 2 Pending |
| `extraEnv` / `extraVolumes` / `extraVolumeMounts` | `[]` | additive escape hatches |
| `tests.enabled` | `true` | `helm test` pod; runs the release's own image by default |

## Files

| File | Role |
|---|---|
| `values.yaml` | the defaults documented above |
| `ops-values.yaml` | **machine-written** — the CI deploy job rewrites `image.tag` here on the `ops` branch |
| `values.schema.json` | type-checks the values whose mistakes are otherwise invisible until runtime |
