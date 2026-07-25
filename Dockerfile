# ─────────────────────────────────────────────────────────────────────────────────────────────
# ui-browser production image: `vite build` output served by nginx, which ALSO reverse-proxies
# /api + /admin to the game server.
#
# The proxy is not optional packaging convenience: the app issues RELATIVE requests
# (`ServerClient.baseUrl = ''`) and the game server sends no CORS headers, so the browser can
# only reach it same-origin. This image is the prod half of the pattern Vite's dev proxy
# implements in dev — see deploy/README.md and deploy/nginx.conf.example.
#
# ── BUILD CONTEXT: the PARENT directory holding both `ui-browser/` and `ui-console/` ──────────
#
#   cd sc-boardgame/ && docker build -f ui-browser/Dockerfile -t ui-browser:dev .
#
# NOT `docker build .` from inside ui-browser/. package.json declares
# `"sc-console": "file:../ui-console"` and its `prebuild` runs `npm --prefix ../ui-console run
# build`, so the sibling checkout must be inside the context or `npm ci` fails at dependency
# resolution before a line is compiled. This mirrors server/Dockerfile, which takes the same
# parent context for the same reason (rulesEngine/).
#
# Context trimming lives in `Dockerfile.dockerignore` (BuildKit's per-Dockerfile ignore-file,
# colocated with this file), NOT `.dockerignore` — a plain `.dockerignore` is only ever read from
# the context ROOT (sc-boardgame/, which is not a git repository), so one committed here would be
# silently inert. See that file's header. Kaniko does not implement the per-Dockerfile variant;
# .gitea/workflows/build-deploy.yml therefore copies it to the context root as `.dockerignore`
# before building.
# ─────────────────────────────────────────────────────────────────────────────────────────────

# ---- build stage -------------------------------------------------------------
# Node 22+ is the floor (ui-console's `engines`, and ui-browser's README quickstart). 24 is the
# current LTS line and satisfies both.
FROM node:24-bookworm-slim AS build
WORKDIR /workspace

# Manifests first, so `npm ci` caches independently of sources. Both are copied before either
# install: ui-browser's lockfile links `sc-console` at `file:../ui-console`, and npm needs that
# directory's package.json present to resolve the link.
COPY ui-console/package.json ui-console/package-lock.json ui-console/
COPY ui-browser/package.json ui-browser/package-lock.json ui-browser/

RUN --mount=type=cache,target=/root/.npm \
    cd ui-console && npm ci --no-audit --fund=false

# `--ignore-scripts` is deliberate here: ui-browser's `prepare`/lifecycle hooks are not needed to
# populate node_modules, and the real `prebuild` (which builds ui-console) runs below, once, with
# sources present. Installing with scripts enabled at this point would build ui-console against a
# source tree that has not been copied yet.
RUN --mount=type=cache,target=/root/.npm \
    cd ui-browser && npm ci --no-audit --fund=false --ignore-scripts

# Sources. ui-console first: `npm run build` in ui-browser triggers `prebuild`, which compiles
# ui-console into the `dist/` its package `exports["./core"]` points at.
COPY ui-console/tsconfig.json ui-console/tsconfig.build.json ui-console/
COPY ui-console/src ui-console/src

COPY ui-browser/tsconfig.json     ui-browser/tsconfig.app.json \
     ui-browser/tsconfig.node.json ui-browser/tsconfig.test.json \
     ui-browser/vite.config.ts     ui-browser/index.html \
     ui-browser/
COPY ui-browser/scripts ui-browser/scripts
COPY ui-browser/public  ui-browser/public
COPY ui-browser/src     ui-browser/src

# `npm run build` = `prebuild` (build ui-console) && `tsc -b` && `vite build`. Running the
# repo's own script rather than the underlying commands keeps this honest: if the build contract
# changes in package.json, the image follows.
#
# NODE_OPTIONS raises the heap because `public/assets` is ~400 MB of art and Vite's asset pass
# is memory-hungry on a constrained CI runner.
ENV NODE_OPTIONS=--max-old-space-size=4096
RUN cd ui-browser && npm run build

# ---- runtime stage -----------------------------------------------------------
# `nginx-unprivileged` rather than `nginx`: it runs as a non-root user, listens on 8080 instead
# of 80 (no CAP_NET_BIND_SERVICE), and is explicitly built to tolerate an arbitrary UID — which
# is exactly what OpenShift's `restricted-v2` SCC assigns. The stock nginx image needs root to
# start and would be rejected outright.
FROM nginxinc/nginx-unprivileged:1.29-alpine AS runtime

USER root

# The conf is a TEMPLATE, not a finished file: the stock nginx entrypoint runs `envsubst` over
# /etc/nginx/templates/*.template into $NGINX_ENVSUBST_OUTPUT_DIR at startup, so one image serves
# any upstream. Only variables that actually exist in the environment are substituted, so nginx's
# own `$uri`/`$host` survive untouched — NGINX_ENVSUBST_FILTER pins that belt-and-braces.
COPY ui-browser/deploy/nginx/default.conf.template /etc/nginx/templates/default.conf.template

# `worker_processes auto` (the image default) counts the HOST's cores — 58 workers on this
# build machine — because nginx cannot see a container's CPU limit. For a static file server
# behind a modest CPU request that is pure per-worker memory overhead. Two workers saturate a
# gigabit link serving files; raise it here if that ever stops being true.
RUN sed -i 's/^worker_processes.*/worker_processes  2;/' /etc/nginx/nginx.conf

# NOTE for the chart's `nginx.customConfig` path: when a ConfigMap is mounted over
# /etc/nginx/conf.d, the Deployment sets NGINX_ENVSUBST_TEMPLATE_DIR to a path that DOES NOT
# EXIST (/etc/nginx/templates-disabled — deliberately not created here). The entrypoint's
# envsubst step returns silently when its template dir is missing; pointing it at an existing
# but empty directory instead makes it log `ERROR: ... conf.d is not writable`, which is
# harmless but reads like a fault. Verified both ways against this image.

COPY --from=build /workspace/ui-browser/dist /usr/share/nginx/html

# Group 0 with group-write on the paths the entrypoint and nginx must write to. OpenShift runs
# the container as a random UID that is always a member of GID 0, so this is what makes an
# arbitrary-UID start work.
RUN chgrp -R 0 /usr/share/nginx/html /etc/nginx/conf.d /var/cache/nginx \
 && chmod -R g=u /usr/share/nginx/html /etc/nginx/conf.d /var/cache/nginx

USER 101

ENV SC_SERVER_UPSTREAM=sc-server:7070 \
    SC_ADMIN_ENABLED=false \
    SC_CLIENT_MAX_BODY_SIZE=8m \
    NGINX_ENVSUBST_FILTER=^SC_ \
    NGINX_ENVSUBST_OUTPUT_DIR=/etc/nginx/conf.d

EXPOSE 8080

# /healthz is served by nginx itself (see the conf template) — deliberately NOT `/`, so a probe
# reports on this container only and never turns a game-server outage into a restart loop of the
# static front end.
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 \
    CMD ["/bin/sh", "-c", "wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1"]
