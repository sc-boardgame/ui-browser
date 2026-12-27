# ─────────────────────────────────────────────────────────────────────────────────────────────
# ui-browser production image: the `vite build` output served by nginx. A STATIC file server —
# no /api or /admin proxying.
#
# That is a deliberate reversal of an earlier draft, which proxied the game server so the browser
# reached it same-origin. The reason for that proxy — the server sending no CORS headers — is
# being fixed at the source, so the SPA now calls the game server's own origin directly and this
# image has no business knowing where that server is. See deploy/nginx/default.conf and
# deploy/README.md.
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
# Node 22+ is the floor (ui-console's `engines`, and ui-browser's README quickstart). 26 is the
# current LTS line and satisfies both.
FROM node:26-bookworm-slim AS build
WORKDIR /workspace

# Manifests first, so `npm ci` caches independently of sources. Both are copied before either
# install: ui-browser's lockfile links `sc-console` at `file:../ui-console`, and npm needs that
# directory's package.json present to resolve the link.
COPY ui-console/package.json ui-console/package-lock.json ui-console/
COPY ui-browser/package.json ui-browser/package-lock.json ui-browser/

RUN --mount=type=cache,target=/root/.npm \
    cd ui-console && npm ci --no-audit --fund=false --ignore-scripts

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

# UI version (git tag), baked into the JS bundle as a build-time constant — see
# ui-browser/scripts/uiVersion.ts for the full fallback chain and ui-browser/vite.config.ts for
# where it's read. This image copies SOURCES ONLY, not `.git` (see the header above: the context
# is trimmed by Dockerfile.dockerignore, which excludes `**/.git/`), so a `git describe` run
# inside this build stage would always fail — `--build-arg UI_VERSION=...` is the only way a
# built image gets the real tag. Defaulted to empty (not unset) so a plain
# `docker build -f ui-browser/Dockerfile .` with no `--build-arg` still succeeds: an empty
# `UI_VERSION` env var is treated by `resolveUiVersion` as absent and falls through to
# `package.json`'s version, never failing the build.
# .gitea/workflows/build-deploy.yml passes the real value computed for each CI run.
ARG UI_VERSION=""
ENV UI_VERSION=${UI_VERSION}

# ── Where this build is served from ───────────────────────────────────────────────────────────
# `/play/`, because the manager and this SPA share ONE origin (https://starcraft.copjo.de): the
# manager owns `/`, this app is mounted under `/play/`. Same-origin is the point — it puts a game
# inside the manager's installed-PWA `scope`, which `scope_extensions` cannot do on a phone.
#
# It must be a build ARG and cannot be a Helm value the way `manager.url` is: Vite bakes `base`
# into every absolute URL in `index.html` and into the module graph's dynamic imports, so it is
# fixed when the bundle is written, not when the container starts. See `vite.config.ts`.
#
# The SAME ARG is re-declared in the runtime stage below and used to strip the prefix in nginx.
# One value drives both halves, so the URLs the browser requests and the prefix the server removes
# cannot drift apart.
ARG UI_BASE_PATH=/play/
ENV UI_BASE_PATH=${UI_BASE_PATH}

# `npm run build` = `prebuild` (build ui-console, then `prep-derivatives`) && `tsc -b` &&
# `vite build`. Running the repo's own script rather than the underlying commands keeps this
# honest: if the build contract changes in package.json, the image follows.
#
# `prep-derivatives` is the step that decides how big this image is. `public/assets` is ~893 MB of
# print-resolution art; it builds `public-derived/` — every image resized to what its surface can
# actually display, plus `@256w`/`@512w` card variants — and `vite.config.ts` points `publicDir`
# there, so `dist/` (and therefore the runtime stage) carries ~415 MB instead. It needs `sharp`,
# which is a devDependency and is present because the `npm ci` above installs dev dependencies;
# `--ignore-scripts` does not affect it, since sharp ships prebuilt platform packages rather than
# an install script. Cold-building the whole tree takes about a minute, parallel across cores.
#
# NODE_OPTIONS raises the heap because Vite's asset pass is memory-hungry on a constrained CI
# runner even at the derived size.
ENV NODE_OPTIONS=--max-old-space-size=4096
RUN cd ui-browser && npm run build

# ---- runtime stage -----------------------------------------------------------
# `nginx-unprivileged` rather than `nginx`: it runs as a non-root user, listens on 8080 instead
# of 80 (no CAP_NET_BIND_SERVICE), and is explicitly built to tolerate an arbitrary UID — which
# is exactly what OpenShift's `restricted-v2` SCC assigns. The stock nginx image needs root to
# start and would be rejected outright.
FROM nginxinc/nginx-unprivileged:1.31-alpine AS runtime

USER root

# A finished conf, not an envsubst template. With the reverse proxy gone there is nothing left to
# parameterise at container start, so the image ships the real file and the entrypoint's envsubst
# step finds no /etc/nginx/templates directory and returns silently. That also means the running
# container never needs to WRITE to /etc/nginx/conf.d — one less emptyDir under a read-only root
# filesystem.
COPY ui-browser/deploy/nginx/default.conf /etc/nginx/conf.d/default.conf

# The other half of `UI_BASE_PATH` (see the build stage). The Route forwards the ORIGINAL path — an
# OpenShift Route with `path: /play` matches the prefix but does not remove it — so nginx has to
# strip it before its own `location` blocks, which are all written in terms of the app's own paths.
#
# Two `rewrite`s on one line: `/play/anything` -> `/anything`, and bare `/play` -> `/`. `last`
# rather than `break` so location matching restarts against the rewritten URI.
#
# Skipped entirely when the base path is `/` OR empty: `rewrite ^/(.*)$ /$1` matches its own output
# and loops until nginx aborts the request with a 500. The `-n` half of the guard is not redundant
# — `printf '%s' ""` emits no line at all, so `sed` has nothing to process and `base` comes back
# empty rather than as `/`, which would otherwise walk straight into that loop.
#
# `nginx -t` at the end turns a malformed substitution into a FAILED BUILD rather than a container
# that crash-loops after it is pushed.
ARG UI_BASE_PATH=/play/
RUN base="$(printf '%s' "$UI_BASE_PATH" | sed -e 's|/*$||' -e 's|^/*|/|')" ; \
    if [ -n "$base" ] && [ "$base" != "/" ]; then \
      sed -i "s|# __BASE_PATH_REWRITE__|rewrite ^${base}/(.*)\$ /\$1 last; rewrite ^${base}\$ / last;|" \
        /etc/nginx/conf.d/default.conf ; \
    fi ; \
    grep -n 'rewrite\|__BASE_PATH_REWRITE__' /etc/nginx/conf.d/default.conf ; \
    nginx -t

# `worker_processes auto` (the image default) counts the HOST's cores — 58 workers on this
# build machine — because nginx cannot see a container's CPU limit. For a static file server
# behind a modest CPU request that is pure per-worker memory overhead. Two workers saturate a
# gigabit link serving files; raise it here if that ever stops being true.
RUN sed -i 's/^worker_processes.*/worker_processes  2;/' /etc/nginx/nginx.conf

COPY --from=build /workspace/ui-browser/dist /usr/share/nginx/html

# Group 0 with group-read (and write where nginx needs it) on the paths the container touches.
# OpenShift runs it as a random UID that is always a member of GID 0, so this is what makes an
# arbitrary-UID start work.
RUN chgrp -R 0 /usr/share/nginx/html /etc/nginx/conf.d /var/cache/nginx \
 && chmod -R g=u /usr/share/nginx/html /etc/nginx/conf.d /var/cache/nginx

USER 101

EXPOSE 8080

# /healthz is served by nginx itself — deliberately NOT `/`, so a probe reports on this
# container's own liveness and nothing else.
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 \
    CMD ["/bin/sh", "-c", "wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1"]
