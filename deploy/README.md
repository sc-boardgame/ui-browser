# Production reverse-proxy reference (`deploy/`)

The ui-browser console panel talks to the game server **same-origin**: the app issues relative
requests (`ServerClient.baseUrl = ''`) and a proxy in front routes `/api` + `/admin` to the game
server and serves the static SPA for everything else. This is a **permanent architecture with two
implementations of one pattern** — Vite's dev proxy (`../vite.config.ts`) in dev, a reverse proxy
in prod — so application code is identical in both. See
[`../docs/agents/tasks/hookup1-plan/hookup1-phase2/01-core-consumption-and-transport.md`](../docs/agents/tasks/hookup1-plan/hookup1-phase2/01-core-consumption-and-transport.md) §1.3.

Why a proxy at all: the game server sends **no CORS headers** and never answers the preflight an
`Authorization` header triggers, so a browser cannot call it cross-origin. Same-origin sidesteps
CORS entirely and matches the server's own design (ch. 07: it expects to sit behind a trusted
gateway that also terminates TLS).

## Files
- `nginx.conf.example` — full nginx server block (SPA + `/api` + `/api/events` SSE + `/admin`).
- `Caddyfile.example` — the shorter Caddy equivalent.

## The one hard requirement: **do not buffer `/api/events`**
SSE through a buffering proxy is the #1 prod footgun — frames arrive in a lump or the stream
appears to hang. The nginx SSE block therefore sets:
- `proxy_buffering off;`
- `proxy_read_timeout 1h;` (tolerate long-idle streams)
- `proxy_http_version 1.1;`
- `gzip off;` (never gzip `text/event-stream`)
- and passes `Last-Event-ID` through so core's resume/reconnect works end to end.

Caddy flushes `text/event-stream` un-buffered by default (`flush_interval -1` makes it explicit);
only the idle timeout needs raising.

## Escape hatch (not preferred): cross-origin + server CORS
If a deployment ever points the browser at a genuinely different API origin, that requires adding
CORS to the **server** (OPTIONS preflight; `Access-Control-Allow-Origin`/`-Headers` incl.
`Authorization` + `Last-Event-ID`). That is upstream server work and weakens the posture — see doc
01 §1.3 and the `TODO(phase-prod)` in `src/console/connectionConfig.ts`.

## Open upstream dependency: production identity
Seat tokens are printed at server startup / returned by `POST /admin/bootstrap`; there is **no
login/token-issuance endpoint** yet. Manual token entry + localStorage (`src/console/connectionConfig.ts`)
is the dev stand-in. A real product needs a login/gateway that hands the browser its seat token —
server/identity territory beyond Phase 2.
