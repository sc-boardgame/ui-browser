*Part of [UI Design — As-Built](../ui-design.md).*

## 12. The live map (hookup Phase 3)

**Status:** landed and green. All new code lives under `src/live/` (projection, session
unification, gesture bridge, live-mode HUD), landed across five milestones — `5b9cc86` (M0, layout
spike), `ff1311a` (M1, projection), `5267b7a` (M2, session unification & live mode), `ec1ad11` (M3,
map command affordances), `ad229dc` (M4, confirm handoff & truthfulness). Touches outside
`src/live/` are small and targeted: `src/console/{ConsoleProvider,consoleStore,sessionWiring,
sessionActions,connectionConfig,ConsolePanel,DoMenu,ConnectBar}` (provider hoist + the confirm
mailbox + the widened view-refresh gate + the "Map: live/mock" toggle), `src/engine/
{EngineProvider,engineClient}` (client selection between mock and live), `src/App.tsx` /
`src/hud/HudOverlay.tsx` (the provider hoist + mounting `<LiveHud>`), and live-mode branches on
existing scene/HUD components (`AreaMarkers.tsx`, `OrderSlots.tsx`, `BuildableUnits.tsx`,
`ResourceModal.tsx`, `TopBar.tsx`, `Card.tsx`/`cardFace.ts`, `CameraControlProvider.tsx`). The suite
grew from Phase 2's 407 tests/34 files to **721 tests / 55 files** at Phase 3 landing —
`npm run build`/`lint`/`test` all clean. Two live-testing bug-fix passes followed Phase 3 (see
[`10-known-limitations.md`](./10-known-limitations.md)): the first removed z-axis markers and
re-keyed order markers per-leader (55 files / 697 tests); the second closed the planet/combat-card/
resource-card art-coverage gaps §12.2.4 used to describe (57 files / 789 tests). **Iteration 4**
(the Build overlay wired to a real `BuildUnit` command, see [`13-build-modal.md`](./13-build-modal.md))
then added a second gesture that reuses this bridge — §12.4's matcher table and §12.4.6 — landing
at **96 files / 1614 tests**, current; that iteration also fixed a `flow.stack` head/tail read this
bridge's `topFrame` gate depends on (a cross-repo fix, `sc-console/core` commit `512b40c`) and an
id-space split between the build catalog and the live legality gate — see
[`10-known-limitations.md`](./10-known-limitations.md) and [`08-deviations.md`](./08-deviations.md).

The plan lives in
[`../../agents/tasks/hookup1-plan/hookup1-phase3/`](../../agents/tasks/hookup1-plan/hookup1-phase3/README.md)
(a README plus five docs: 01 live-view-projection, 02 session-unification-and-live-mode, 03
map-command-affordances, 04 console-interplay-and-shared-flows, 05 milestones-testing-acceptance);
where it and the code disagree, this section documents the difference and the code wins — the
deviations are collected in §12.10.

### 12.1 Why this exists / what's real

Through Phase 2, the console panel ([§11](./11-console-panel.md)) was a fully real server client,
but the map/HUD still rendered entirely from `MockEngineClient` fixtures (§2.6) — every map
gesture was a labeled no-op or an optimistic local mutation with a `TODO: reconcile with server
events` marker. Phase 3 is the "hookup existing UI elements" phase from the task prompt: it makes
the **existing** map/HUD elements render the real game and act on it, using the console panel as
the "same interface" for whatever a map gesture can't express by itself. Two ideas anchor the whole
design (the plan README's own framing):

1. **You cannot act on a game you aren't looking at.** Before any map gesture can send a real
   command, the map must *render* the real game. A pure projection layer
   (`src/live/projection/`, §12.2) turns the wire `PlayerView`/catalog (`sc-console/core`) into the
   *exact* `PlayerView`/`Catalog` shapes `gameStore.seed()` already takes, so the entire existing
   render tree — scene, HUD, every prior iteration's refinement — renders real data **unchanged**.
   The data is adapted to the UI, never the UI to the data.
2. **One session, one legality authority, two frontends.** The console panel's `GameSession` is
   hoisted to the App root (§12.3) so the map shares it: map gestures translate to the same wire
   `Command` objects the console's menu produces, submitted through the same `session.submit()`,
   gated by the same `GET /api/legal-commands` — no client-side rulebook, ever (§12.4). Where a
   command has degrees of freedom the server doesn't enumerate (payments, card sets), the map hands
   off to the console panel's own confirm/editor flow (§12.5).

**What's real:** the map/HUD render a real, live, per-seat-redacted game that grows during Setup as
the console places tiles; unit-group drags issue `MoveUnit`/`TransportUnit`; planet clicks in
Planning offer `PlaceOrder`; the top order token in Execution reveals via `RevealOrder` and then
offers `ExecuteOrder`/`TakeEventCardOption`; Setup area clicks issue `PlaceBase`/
`DeclineBasePlacement`; dragging a buildable-unit tile onto an area opens the console's
payment-confirm flow for `BuildUnit`. Rejections render the server's own explanation
(`formatRejection`), never a client-guessed one.

**What's still console-only** (the prompt's own scope guard — "where the UI already supports it"):
~~combat/battle UI~~, Setup's `PlacePlanet`/`PlaceZAxisRoute`/`PlaceStartingForces` gestures (the map
*renders* the growing galaxy live; placing it stays console-driven), tech purchase
(`PurchaseBuildingOrModule`), and `PassMobilizeStep` (no map affordance for "pass"). **Update,
Iteration 5** (doc `.../iteration5/09-build-overlay-step-flow.md`, [§13.11](./13-build-modal.md)):
`PassBuildStep` is no longer console-only — the Build overlay's Next-step button submits it
directly, and the overlay's own PAGE is now derived from the same `BuildFrame.step` the console
reads, so the two never disagree about which sub-step is showing. `PurchaseBuildingOrModule` itself
(the Buildings/Modules tile content) remains console-only for now — see §13.11's placeholder-seam
note. **Update, Iteration 8**: combat/battle UI is no longer console-only — a full-screen combat
viewport (`src/hud/combat/`) now hooks to a real `BattleFrame` and drives the whole nine-step battle
flow through commands selected from `legal`, opened from a battle marker on the map; see
[§15](./15-combat-viewport.md). A handful of battle commands remain deliberately console-only
within that viewport for their own reasons (a payment/card-set choice, or `WithdrawCloakedUnit`'s
destination-not-unit shape) — §15.9/§15.13 list them; that is a narrower, different claim than "no
battle UI exists on the map at all." See [`10-known-limitations.md`](./10-known-limitations.md) for
the full open-items list.

### 12.2 The projection layer (`src/live/projection/`)

Pure, colocated-tested, no React/I/O/store access anywhere in this directory — the same discipline
as `scene/lib/*` and `core`'s own pure modules. Two entry points:

```ts
projectView(wire: WirePlayerView, catalog: CatalogIndex): { view: UiPlayerView, index: ProjectionIndex }
projectCatalog(catalog: CatalogIndex): UiCatalog
```

#### 12.2.1 The galaxy-layout derivation (`galaxyLayout.ts`) — the M0 spike

The wire `PlayerView` carries **no geometry** — no planet grid positions, no rotations; the engine
derives placement itself (a BFS over `NormalRoute`s) and never stores it. `deriveGalaxyLayout`
(`src/live/projection/galaxyLayout.ts`) mirrors that derivation purely from the routes:

- **Conventions** (pinned forever by `planetIdMap.test.ts` cross-checking all 12 engine planets
  against `PLANET_MANIFEST`): engine printed `Side` → ui `Direction` is `NORTH→U, EAST→R, SOUTH→D,
  WEST→L`; grid deltas `U=(0,-1), R=(+1,0), D=(0,+1), L=(-1,0)` are a **local literal** hand-kept
  consistent with `src/scene/constants.ts`'s `DIRECTION_AXIS` (asserted by `galaxyLayout.test.ts`,
  since `src/live/**` may not import `src/scene/**`); `rotationY = -quarterTurns · π/2`, sign proven
  against `AreaMarkers.tsx`'s `rotateY` convention by the same test, not guessed.
- **Algorithm**: process `NormalRoute`s in ascending `RouteId` order (creation order replays
  placement order — the anchoring route first, then any forced `GAL-BG-060` extras). The very first
  route anchors its first endpoint at grid `(0,0)`, rotation 0. Every later placement steps from an
  already-positioned neighbour's world-frame side and rotates the new planet so its printed
  connector faces back (`placeNeighbour`). A route whose *both* endpoints are already positioned (a
  forced extra) is a **consistency check only** (`checkConsistency`) — a disagreement is recorded
  as a diagnostic string, never thrown. Z-axis routes carry no geometric constraint; they only map
  their wire `RouteId` to the `majorEnd` stub's snap id, and deliberately do **not** consume a
  printed stub (a stub may carry a z-axis route and still renders as a stub).
- **Output** (`GalaxyLayout`): `planets: Map<uiId, PlanetPlacement>` (`pos`, `quarterTurns`,
  `rotationY`, `printedDirections`, `zAxisStubs` — printed connectors carrying no normal route),
  `connections: [uiA, uiB][]` (one per `NormalRoute`, feeding `routeSnappoints`),
  `routeIdByUiRoute`/`uiRouteByRouteId` (ui route/snap id ↔ wire `RouteId`), and `diagnostics: string[]`
  (unknown planets, inconsistent forced routes, provisional placement — never a throw).
  **[z-axis policy]** The deprecated `zAxisStubs` derivation (every printed connector still open
  during Setup) is still computed for diagnostics but never rendered — projecting it drove a
  half-disc on every dangling stub, which was semantically wrong (see
  [`10-known-limitations.md`](./10-known-limitations.md)). It has been **replaced** by real z-axis
  route rendering (below): `deriveGalaxyLayout` now also returns `zAxisRoutes: { id, ends: [{
  uiPlanetId, direction }] }[]` — one entry per wire `ZAxisRoute`, with BOTH endpoints resolved
  (each end skipped independently, with a diagnostic, if its planet isn't placed). `projectView.ts`
  assigns each z-axis route one color from a stable ordered palette (`zAxisColors.ts`, sorted by
  wire `RouteId` — **one pair, one color**) and fans `{ direction, colorName }` onto BOTH endpoint
  planets' new `PlanetState.zAxisRouteMarkers?` field. `zAxisStubs?` stays in the contract
  (deprecated, mock-seeded) but nothing renders from it.
- **Z-axis marker rendering** (`ZAxisMarkers.tsx`, mounted as a child of `Planet.tsx` so the
  planet group's `rotationY` carries it onto the right world stub): a `square.obj` tile placed at
  planet-local `DIRECTION_AXIS[dir] · STUB_REACH` (the connector), textured with the pair's
  `/assets/markers/planetary/z-axis/<color>.jpg`. The source art is a half-disc-on-black; the tile
  gets full-image UVs (`useZAxisMarkerModel.ts`) and a **luminance alpha-key** (`lumaAlphaKey.ts` +
  `useZAxisMarkerTexture.ts` → a `CanvasTexture` with `transparent`/`alphaTest`), so only the
  half-disc silhouette shows — it reads as a half circle, not a square. Orientation
  (`zAxisMarkerGeometry.ts`'s `zAxisMarkerRotationY` + the `Z_AXIS_MARKER_YAW_ADJUSTMENT`
  screenshot-tuning knob) points the arrow **onto the planet** (inward along the stub), so the
  marker reads as connected to and pointing at its planet. Transports can also sit on a z-axis connector: `routes.ts`'s new `zAxisSnappoints(planets)` emits a `RouteSnap` (`zaxis-<planet>-<dir>`) at each z-axis connector's stub tip (world = `gridToWorld(pos) + rotateY(DIRECTION_AXIS[dir]·STUB_REACH, rotationY)`), merged into `RouteMarkers`' snap set so a transport whose `routeId` resolves to a z-axis connector renders there and can be dragged/dropped onto it exactly like a normal-route snappoint.
- **Provisional placement**: a planet placed by Setup but not yet reached by any route (before its
  second endpoint lands) is laid out on a provisional row past the positioned cluster
  (`nextProvisionalCell`) so it still renders, flagged in `diagnostics`.
- **The spike's exit criterion (M0)**: a route list recorded from a real completed Setup
  (`src/live/projection/__fixtures__/galaxySetup.json`, provenance noted in its own `_provenance`
  field) lays out fully placed, collision-free, with every route's endpoints mutually adjacent and
  facing — `galaxyLayout.golden.test.ts`, kept forever as the permanent golden test.

#### 12.2.2 The planet id mapping (`planetIdMap.ts`)

A hand-authored bidirectional table between engine `PlanetId` strings (`antiga_prime`) and the
ui/manifest planet ids (`antigaprime`) `PLANET_MANIFEST`/`src/scene/**` already use. Only five
multi-word planets differ in spelling (`antiga_prime`, `bhekar_ro`, `chau_sara`, `dylar_iv`,
`vyctor_v`); the other seven engine ids are already spelled identically. `planetIdMap.test.ts`
cross-checks all 12 engine planets' directions + `areaCount` against `PLANET_MANIFEST`, pinning the
`SIDE_TO_DIR` convention forever. Lookups never throw (`toUi`/`toEngine` return `undefined` on an
unknown id) — the manifest's five extra station planets (`avernusstation`, `erebusstation`,
`gehennastation`, `hydrax`, `paladinobelt`) are simply unused in live mode.

#### 12.2.3 Field-by-field projection (`projectView.ts` / `projectCatalog.ts`)

Per placed planet (`inPlayerHand == null` — a planet still in a player's hand during Setup is not a
map planet yet):

- **Orders**: `wire.orderStacks[planet]`, bottom→top, id `order-<planet>-<i>`, **always**
  `kind: 'unknown'` — a face-down order's type is hidden from *everyone*, including its owner; never
  inferred, even for the revealed order (that surfaces through the chooser separately, §12.4).
- **Unit groups**: `wire.state.units` on the planet grouped by `(areaIndex, controller)`, id
  `ug-<planet>-a<areaIndex>-<controller>`; member `UnitId`s (stable order: type then index) recorded
  in `ProjectionIndex.unitsByGroup` so the command bridge can pick a concrete unit off a group.
- **Route markers (transports)**: projected from `wire.state.transports` (the *real* thing the
  iteration-3 placeholder route markers were anticipating), id `tr-<owner>-<index>`, `routeId` via
  `uiRouteByRouteId`, plus `heroArt` resolved from the transport owner's faction
  (`HERO_ART_BY_FACTION`). **Not draggable in live mode** — there is no move-transport command.
  Rendered as a real **textured coin** (`RouteMarkerToken.tsx`): `coin8.obj` (loaded UV-preserving
  via `useTransportModel.ts`) textured with the owner's per-leader
  `/assets/markers/special/transport/<leader>.jpg` (resolved by `transportArt.ts` from
  `leaderSlugFromHeroArt(heroArt)`; `DEFAULT_LEADER_SLUG` fallback keeps mock-mode placeholders
  rendering something real), replacing the old neutral placeholder hex-prism. Coin size/orientation
  are two isolated constants in `sceneConstants.ts` (`TRANSPORT_COIN_DIAMETER`,
  `TRANSPORT_COIN_FLIP_X`); the source `transport.jpg` packs two identical faces, so the up-facing
  cap looks correct either way.
- **Base**: from `wire.state.bases`, `{ ownerId }` only (the UI doesn't render the base's area yet).
- **Players**: ordered by `wire.state.flow.turnOrder`; `colorIndex` = turn-order position;
  `race`/`heroArt` from `FACTION_RACE` (a `core` export) + a small hand-verified faction→asset table
  (all six base-game leaders now have hero art — Overmind and Tassadar were newly copied via
  `prep-assets.mjs` this phase); `isActive` = whoever the top frame names as acting
  (`ExecutionFrame.current`, `PlanningFrame.pending[0]`, a `BattleFrame`'s awaiting side,
  `BuildFrame`/`MobilizeFrame`'s order owner, or `SetupFrame`'s pending decision/route-placement
  player).
- **Phase/round**: from the bottom-most phase-bearing frame of `flow.stack` — the ui `Phase` union
  (`src/engine/types.ts`) grew `'SETUP'` and `'GAME_OVER'` for this (§12.7 covers the render-side
  consequence).
- **Local player (bottom bar)**: own `hand`/`drawCount`/`discardCount` verbatim (others' hands are
  zeroed server-side); `discardTopId` **omitted** — the wire discard is an unordered set, no "top
  card," and `DrawDiscardPiles` already falls back to a card back when absent; `eventCardsInPlay`
  filtered to `InPlayArea(me)`/`InCommonPlayArea`; `buildableUnits` = my race's units in catalog
  order (true buildability is the bridge's legality overlay, §12.4, not projection data);
  `moduleSlots` from `me.moduleCounts`; `workers`/per-card `workersPlaced` from `workerPool`,
  including the two synthetic `default-crystal`/`default-gas` header cards fed from the *permanent*
  resource entries of `workerPool.working` (preserving the iteration-3.1 modal contract).
- **`MINERAL` → `crystal`**: `wireResourceTypeToUi` in `projectView.ts` is the **one** place the
  engine word becomes the UI word — every resource-type projection routes through it.
- **Event-card id namespacing**: wire `EventCardId`s and combat/tech `CardId`s are separate integer
  namespaces on the wire, but the UI `Catalog.cards` is one map keyed by a bare number. Every event
  card is offset by `EVENT_CARD_ID_OFFSET = 1_000_000` (`projectCatalog.ts`'s `uiEventCardId`) —
  far larger than any real engine `CardId`, asserted by `projectCatalog.test.ts`.
- **The `ProjectionIndex`** (frozen shape, grown only by need): `unitsByGroup` (ui group id → member
  `UnitId[]`), `routeIdByUiRoute`/`uiRouteByRouteId` (ui route id ↔ wire `RouteId`), `planetIdMap`,
  and `layout` (the full `GalaxyLayout`, for anyone needing world math beyond `PlanetState`) — the
  lookup tables the command bridge (§12.4) needs to translate a ui-side gesture back to wire ids.

Id-format quick reference:

| Prefix | Format | Meaning |
|---|---|---|
| `order-` | `order-<uiPlanet>-<i>` | One order slot (bottom→top index `i`) |
| `ug-` | `ug-<uiPlanet>-a<areaIndex>-<controller>` | One unit group (by area + controller) |
| `tr-` | `tr-<owner>-<index>` | One route marker (from a wire `Transport`) |
| `route-` | `route-<uiA>-<uiB>` | A normal route's ui drop-target/snap id |
| `zaxis-` | `zaxis-<uiPlanet>-<Direction>` | A z-axis stub snap id |
| `res-` | `res-<uiPlanet>-<n>` | One resource card (n = 1-based area index) |

#### 12.2.4 The art gap (decided policy — now closed for planets, combat cards, and resource cards)

**[Live-testing bug-fix pass]** All three art-coverage gaps this section used to describe are
closed, in a bug-fix pass following live play against the real server:

- **Planet face art** is now real for **all 12** live-mode planets (`scripts/prep-assets.mjs`'s
  `PLANET_IDS` now covers `src/live/projection/planetIdMap.ts`'s full `PLANET_ID_MAPPING.uiIds`,
  not just the 4 mock-fixture planets — `projectCatalog.ts`'s `faceArt` path itself was never the
  problem, only the missing copy).
- **Combat card art** (Standard + Reinforcement only — Technology/Event cards are still placeholder,
  deliberately out of scope) is resolved via a new hand-verified manifest,
  `src/live/projection/cardArtManifest.ts` (mirrors `planetManifest.ts`'s table + cross-check test +
  human pass): a card's file ordinal (`1.jpg`..`18.jpg` per leader) IS its printed card number,
  verified against `rulesEngine`'s `CatalogFixtures.java` combat-card value tables by opening real
  card images. `projectCatalog.ts` resolves a `CardDef`'s `art` by locating its owning `Faction` in
  `catalog.raw.factionCardPool`, mapping that to one of the six base-game leader slugs, then looking
  up the card's `printedName` in the manifest — see `cardArtManifest.ts`'s header for the full
  verification pass (same-race leaders share identical designs, differing only by border color;
  files 19-20 per leader are out-of-catalog-scope bonus scans, never referenced).
- **Resource-card art** is resolved via a second new hand-verified manifest,
  `src/live/projection/resourceArtManifest.ts`, replacing the old 6-key `RESOURCE_ART_KEYS`
  allowlist entirely: every real `(planetId, areaIndex)` pair across all 12 live-mode planets (26
  cards total) is mapped to its verified source file, including its `_depleted` variant —
  `projectView.ts` now honors the `depleted` flag for the first time (previously modeled but
  unused). See that file's header for the verification pass and a load-bearing finding: the file
  ordinal has NO derivable relationship to `areaIndex` (verified false for both ascending- and
  descending-area-index and ascending/descending-value hypotheses) — each entry was resolved by
  direct type+capacity matching per planet, not a formula.

A card/resource pair genuinely outside a manifest's coverage (a Technology/Event card; a
station/manifest-only planet like Avernus Station) still degrades honestly — `<Card>`'s
`[PLACEHOLDER]` face for cards, the crystal/gas blank for resources — never a guessed `<img>`. See
[`10-known-limitations.md`](./10-known-limitations.md) for the full bug-fix account.

### 12.3 Session unification & live mode

#### 12.3.1 Provider hoist

`ConsoleProvider` used to mount inside `HudOverlay`, wrapping only `<ConsolePanel/>` — the map side
had no way to reach the session. It is now hoisted to the App root (`src/App.tsx`):

```tsx
<ConsoleProvider>          {/* owns the ONE GameSession, internals unchanged */}
  <EngineProvider>         {/* selects mock vs. live client; seeds gameStore */}
    <MapViewport />
    <HudOverlay />          {/* <ConsolePanel/> now uses the ambient ConsoleProvider */}
  </EngineProvider>
</ConsoleProvider>
```

`HudOverlay.tsx` drops its own `ConsoleProvider` wrapper and renders `<ConsolePanel/>` bare, plus
mounts `<LiveHud/>` (§12.4.5) as a sibling after it, inside the same `<PopLayerProvider>`.
`ConsoleProvider`'s own internals (StrictMode-safe lazy construction, deferred one-way close,
`restoreConnection` one-shot — [§11.4](./11-console-panel.md#114-session--state-consoleprovider--consolestore))
are entirely unchanged; only the mount point moved. The dependency arrow stays one-directional:
`EngineProvider → useConsole()`, never the reverse.

#### 12.3.2 `SessionEngineClient` — the view/catalog seam only

`src/live/SessionEngineClient.ts` implements the existing `EngineClient` interface
(`src/engine/engineClient.ts`), backed by the shared `GameSession`:

```ts
export class SessionEngineClient implements EngineClient {
  async getCatalog(): Promise<UiCatalog> { return projectCatalog(await this.session.loadCatalog()) }
  async getView(): Promise<UiPlayerView> {
    const [{ view: wire }, catalog] = await Promise.all([this.session.view(), this.session.loadCatalog()])
    const { view, index } = projectView(wire, catalog)
    useLiveStore.getState().setProjection(wire, index)
    return view
  }
  subscribeEvents(): () => void { return () => {} }       // vestigial
  async getLegalCommands(): Promise<Command[]> { return [] } // vestigial
  async sendCommand(): Promise<void> {}                    // vestigial
}
```

This is a **deliberate, documented deviation** from the plan's sketch: the plan floated a real
`EngineClient` implementation that would also route commands through
`sendCommand`/`getLegalCommands`. The as-built decision keeps `EngineClient` as the **view/catalog
seam only** — the ui `Command`/`Event` types are a placeholder `{type, payload}` envelope, while
real commands are `sc-console/core`'s typed wire commands with strict serialization; forcing them
through the mock-shaped envelope would add a lossy translation for zero benefit. Map gestures
submit through the command bridge (§12.4) instead, which talks `core` types natively. Both
`engineClient.ts`'s and `SessionEngineClient.ts`'s header comments document this explicitly, and
`MockEngineClient.sendCommand` stays the mock-mode no-op it always was.

`EngineProvider.tsx` is the one file that constructs/selects clients: it holds a mock client in a
ref (as before) and lazily builds a `SessionEngineClient` from the ambient session (`useMemo`,
rebuilt only when the session's identity changes, i.e. a `connect()`), then picks between them with
a narrow `consoleStore` subscription:

```ts
const live = useConsoleStore((s) => isLiveMode({ activeSeat: s.activeSeat, mapLive: s.mapLive }))
const client: EngineClient = live ? sessionClient : mockClientRef.current
```

Whichever client is selected, the same bootstrap effect runs `Promise.all([client.getView(),
client.getCatalog()]).then(([view, catalog]) => seed(view, catalog))` — a full `gameStore.seed()`
overwrite, idempotent by construction, so toggling live on/off never unmounts the render tree and
mock mode's behavior is byte-identical to before Phase 3.

#### 12.3.3 The live-mode policy (`src/live/liveMode.ts`)

```ts
export function isLiveMode(s: { activeSeat: string | null; mapLive: boolean }): boolean {
  return s.mapLive && s.activeSeat !== null
}
```

Live mode turns on **automatically** once the session has an active seat, with a persisted manual
opt-out: `mapLive` (default `true`) lives in `connectionConfig.ts`'s persisted shape and
`consoleStore.mapLive` (+ `setMapLive`, same save-on-set pattern as `toggleOpen`), surfaced as the
"map: live" checkbox in `ConnectBar.tsx`. Both inputs already exist on `consoleStore` — no new
machinery — so a hotseat auto-switch or manual seat switch keeps live mode on (only the seat
changes, re-projecting the view for the new perspective).

Because the `live → console` import boundary forbids `src/console/**` from ever importing
`src/live/**` (§12.6), `sessionWiring.ts` cannot import `isLiveMode` directly. It re-expresses the
identical predicate locally as `liveMapWantsView(s)` (`s.mapLive && s.activeSeat !== null`), and
`liveMode.test.ts` asserts the two never drift apart — a cross-check test standing in for the
import that isn't allowed.

#### 12.3.4 The re-seed loop (`src/live/liveWiring.ts`)

Inherits `ui-console`'s FR-3.3 decision wholesale: **no client-side event folding.** The map updates
by re-fetching the (server-cached-per-seat) view and re-projecting it — never by folding events
itself. `sessionWiring.ts`'s existing coalesced view-refresh (one `queueMicrotask` per event burst)
stays the single owner of "when do we refetch"; its gate widened from *"panel open on a view-backed
screen"* to *"…OR the live map wants a view"* (`liveMapWantsView`, above) — otherwise the map would
go stale the moment the panel is closed. That refresh already writes `consoleStore.view`/`viewSeq`;
`wireLive(session)` subscribes to `consoleStore` and, whenever live and `viewSeq` has advanced (or
live mode itself just turned on with a view already cached), re-projects and calls
`gameStore.seed(...)`. Piggy-backed on the same subscription: the legal-command cache
(`liveStore.legal`/`legalSeq`, §12.3.5) refetches `session.legalCommands()` whenever
`consoleStore.lastSeq` advances past `legalSeq` while live — coalesced with the view refresh, so
one event burst produces exactly one legal-command refetch, never one per event.

`EngineProvider` calls `wireLive(session)` once per session instance (mirrors `wireSession`'s
one-call-per-session contract) and disposes it on cleanup; re-seeding is idempotent-by-overwrite, so
an extra call from React's dev StrictMode double-invoke is harmless — no one-shot ref guard needed,
unlike `ConsoleProvider`'s session close/restore.

`wireLive` also publishes the session to `src/live/sessionRegistry.ts` — a tiny module-level ref
(`setLiveSession`/`getLiveSession`), the same pattern `cameraRegistry.ts` uses for the camera
controller (§12.4.6) — so `liveGestures.ts` and `CommandChooser.tsx` can reach `session.submit()`
without importing `ConsoleContext`/`useConsole()`, which the import boundary forbids.

#### 12.3.5 `liveStore` (`src/live/liveStore.ts`)

A small zustand slice for what the bridge needs that `gameStore` must not carry (`gameStore` stays
exactly `PlayerView`-shaped): `wireView` (the last projected wire view — frame stack, raw ids),
`index` (the `ProjectionIndex`), `legal` (the active seat's current legal commands, core wire type),
`legalSeq` (the `lastSeq` the legal set was fetched at). Frozen shape, additive only, narrow-selector
convention throughout (`useLiveStore(s => s.legal)`, never the whole store). Populated by
`SessionEngineClient.getView()` and `liveWiring.ts` on every fetch/re-seed.

`DoMenu` keeps its own separate legal-command fetch (it must keep working with the map in mock
mode) — unifying the two caches is a noted, deliberately-not-built cleanup (§12.10).

### 12.4 The gesture → command bridge (`src/live/commandBridge.ts`)

**The one non-negotiable:** "can I do this here?" is answered *solely* by "does a matching command
exist in `liveStore.legal`" — never a rule evaluated client-side. The bridge is pure matching plus
one submit path; matchers select structurally from the server-offered legal set, never constructing
a field value the server didn't offer.

```ts
export interface GestureMatch {
  candidates: Command[]   // 0 = inert, 1 = direct submit, >1 = chooser
  needsConfirm: boolean   // true when any candidate's type has an `editable` COMMAND_SPECS aspect
}
```

| Matcher | Gesture | Matches |
|---|---|---|
| `matchUnitDrop` | Unit-group token dropped on an area | Same planet ⇒ `MoveUnit` (unit ∈ group, `destAreaIndex` match); different planet ⇒ `TransportUnit` whose route reaches the drop planet (several legal routes ⇒ chooser) |
| `matchPlaceOrder` | Planet click (Planning) | The ≤3 legal `PlaceOrder` variants for that planet |
| `matchRevealOrder` | Top order-stack token click | The legal `RevealOrder` for that planet, filtered structurally on `c.planet` (engine commit `bf6039b`, doc .../iteration5/07 §B2 — see below) |
| `matchRevealedFollowUp` | Same stack, post-reveal | Every legal `ExecuteOrder`/`TakeEventCardOption` (the legal set only ever contains the current reveal's follow-ups) |
| `matchPlaceBase` / `matchDeclineBase` | Setup area click | The legal `PlaceBase` for that planet+area, plus `DeclineBasePlacement` where legal |
| `matchBuildUnitDrop` | Buildable-unit tile dropped on an area (DOM→scene) — **[Iteration 4]** also reused verbatim, unchanged, by the parking-space → map unit placement below (its `topFrame(wireView)` gate already IS the "only during an actual building command" restriction that gesture needs) | The legal `BuildUnit` for that unit type + area, gated on the drop planet being the open `BuildFrame`'s planet |
| `buildableUnitDefIds` | (not a gesture) | Presence-check set driving `BuildableUnits`' draggable-vs-inert affordance |
| `matchDestroyUnit` / `matchDestroyBase` / `matchDestroyTransport` (**Iteration 6, Stream F**) | Entity click (unit token / base marker / route marker) | The legal `DestroyUnit`/`DestroyBase`/`DestroyTransport` naming exactly that entity, by `idKey` equality over `legal` — a presence check, never an ownership comparison (§12.4.9) |
| `submitDirect(session, cmd)` | (the one impure function) | Wraps `session.submit()`, classifies into `{kind:'ok'}` / `{kind:'rejected', rejection}` / `{kind:'error', message}` — **[sc-boardgame/ui-browser#9]** the `'ok'` case gained an optional `spent: Readonly<Record<string, number>>`, populated only by the five parking-space submit functions below (see the row after this one and 08-deviations.md); every other gesture's `submitAndReport` path simply never sets it |
| `submitBuildPlacement` (`liveGestures.ts`, **Iteration 4, item 5, NEW**) | Staging cart item (`kind: 'unit'`) dropped on an area, the SECOND DOM→scene drop this repo builds | Matches via `matchBuildUnitDrop` (above) exactly like the `BuildableUnits` tile drop, but **deviates** from every other gesture in this file: it AWAITS the outcome and returns it to its caller (`hud/build/placementDrag.ts`) instead of fire-and-forget, so the caller can roll the staging cart back on rejection; and it composes the wire payment itself from the build overlay's staged workers (`live/buildPayment.ts`'s `stagedToPaymentWire` + core's `withPayment`) and calls `submitDirect` directly, rather than routing an editable `BuildUnit` through `openConfirmFor` (§12.5) the way `submitBuildDrop` still does — see §12.10/[`08-deviations.md`](./08-deviations.md) for why (the player already composed the payment on the map, so routing through the console would ask the same question twice). **[sc-boardgame/ui-browser#9]** its (and the four sibling `submitBuild*Placement` functions') `>1`-candidate branch no longer always means an unrelated ambiguity (a tech-required unit's alternate `destroys` sets): it's also reachable for a special Build order's discounted/non-discounted `SPO-BG-060` pair of the SAME build, which `buildPayment.ts`'s `selectConstructionPayment` resolves deterministically from the staged payment before falling back to the existing chooser for a genuine multi-way case — see 06-data-contracts.md/08-deviations.md |

**Historical note, now resolved:** `matchRevealOrder` originally could not match a click to a
planet at all — `RevealOrder` named the order by `OrderId`, which bakes in the face-down order's
type (hidden from every viewer including its own owner, `PLAN-BG-060`), so every legal reveal had
to be offered as one undifferentiated chooser regardless of which planet was clicked. A planned
`core`-barrel helper (`resolveRevealOrderPlanet`) to reconstruct the join was never built — two
attempts at a local reimplementation were tried and reverted instead (doc .../iteration5/07 §B2 has
the full history; [`10-known-limitations.md`](./10-known-limitations.md) tracks it). Engine commit
`bf6039b` removed the limitation at its root: `RevealOrder` now names only the (public) `planet`,
so `matchRevealOrder` filters `legal` on `c.planet === engineId` directly — a plain structural
match, no reconstruction, no barrel addition needed. `matchBuildUnitDrop` deviates from the plan's sketched `(legal, index, gesture)`
signature: `BuildUnit`'s wire shape carries no `planet` field, only `areaIndex` — meaningless without
knowing *which* planet's `BuildFrame` is currently open — so it takes the wire `WirePlayerView`
instead of `ProjectionIndex` and checks `topFrame(view).planet` before filtering by unit+area
(commandBridge.ts's own header comment walks through the false-positive risk this avoids).

#### 12.4.1 The one-drag-one-unit decision

**Correction (Iteration 6, Stream A):** this subsection previously stated that one drag submits
"the first group member the server offers a legal move for." **That was never what the code did.**
From Phase 3 through Iteration 5, `UnitGroupTokens` dragged the whole group token and
`matchUnitDrop` matched every group member's legal `MoveUnit`/`TransportUnit`, so dropping a stack
of *N* units produced *N* legal candidates and opened the chooser popover — an *N*-row list of
near-identical `labelCommand` rows the player had to pick through blind, once per unit. The text
below describes the pre-Iteration-6 intent, not the pre-Iteration-6 behaviour; the as-built
behaviour, fixed in Iteration 6 Stream A1, follows the "As-built" paragraph.

The engine moves exactly one unit per `MoveUnit`/`TransportUnit` command; the map used to drag a
whole unit-group token regardless. The plan left the semantics as an implementer's choice ("pick
one and test it"), and the choice actually taken — before Iteration 6 — silently fell through to
the chooser rather than resolving the ambiguity itself.

**As-built (Iteration 6 Stream A1): one drag names, and submits, the DRAGGED unit — not
"the first member," the actual instance the player picked up.** `UnitGroupTokens` renders one
`<UnitModel>` per unit (`unitInstances.ts`'s `expandUnitInstances`); a pointer-down now threads
that instance's `indexInGroup` into `uiStore`'s `DragState.memberIndex` (live mode only — see
below), and `commandBridge.ts`'s `matchUnitDrop` uses it to look up
`index.unitsByGroup.get(groupId)![memberIndex]` and narrow its candidate filter to that one unit's
`UnitId`. The chooser now opens only for genuine ambiguity: several legal routes for the same
dragged unit (`TransportUnit`), or a drop for which both a Move and a Retreat (or a Move and a
Recall) are legal — never for "which of these identical marines did you mean." Moving five units is
still five drags — exactly like the physical game moving a stack piece by piece under the area
limit — but each drag now visibly picks up and moves one token instead of collapsing into a blind
chooser; the other members of the stack stay rendered on the board throughout. The group's
displayed layout catches up to the real per-unit position only when the re-seeded view arrives
(§12.4.2).

`memberIndex` is deliberately left **unset in mock mode**, so mock's whole-group drag/hide/move
path (`gameStore.moveUnitGroup`) is completely unchanged — the live/mock branch lives at the
gesture entry point, as everywhere else in this bridge. An absent or out-of-range `memberIndex`
(e.g. a stale index after the group shrank) falls back to matching the WHOLE group, deliberately:
degrading to the pre-Iteration-6 chooser is safe, degrading to zero candidates would silently make
a unit undraggable.

Batching ("drag with a modifier = repeat until illegal") is a documented, deliberate stretch, not
built (§12.10) — and, after A1, a *cheaper* stretch than before, since a single drag is now
correct; see `10-known-limitations.md`.

#### 12.4.2 The no-optimism decision

The plan also left "optimistic visual, or skip it" as an implementer's choice. **As-built: unit
drags skip optimism entirely in live mode** — submit and let the ~1-RTT re-seed move the token; the
drag layer's own snap-back is the interim feedback. On rejection, the next re-seed restores truth
and the rejection toast (§12.4.4) explains why. The mock-mode optimistic path
(`gameStore.moveUnitGroup`) is completely untouched and only ever runs when *not* live — the mode
check lives at the gesture entry point (`AreaMarkers.tsx`'s `onDrop`), never inside `gameStore`
itself, so the store stays a dumb snapshot either way.

#### 12.4.3 Legality-driven drop targets (highlight before drop)

`AreaMarkers.tsx`'s per-area `DropTarget.accepts` is extended, not replaced: in live mode it
consults `liveAcceptsUnitDrop`/`liveAcceptsBuildDrop` (`src/live/liveGestures.ts`), which read
`useLiveStore.getState().legal` **synchronously** — no fetch in the hot path, since `accepts` runs
during hover hit-tests. Mock mode's `accepts` stays byte-identical (`p.kind === 'unitGroup'`
unconditionally true). The scene never imports `sc-console/core` to do this: `liveGestures.ts` and
the reactive `liveReact.ts` hooks are the **only** surface `src/scene/**`/`src/hud/**` touch — see
§12.6's boundary diagram.

**[Iteration 6, A3] Before this, that machinery only ever lit up the ONE area under the cursor**
(`DragLayer.tsx`'s `highlightId` ring, driven by `useDragToken`'s hit-test) — there was no
affordance for "these are the areas I may go to" *before* the player started aiming. `AreaMarkers`'
own ring per area now also calls a second, independent hook, `liveReact.useUnitDropHighlight
(uiPlanetId, areaIndex)`: it reads the scene's own `useUiStore.drag` (a `'unitGroup'` drag, not
`buildDragStore`'s DOM drag), and — live mode only, unconditionally `false` in mock — asks
`liveAcceptsUnitDrop` the exact same presence-check `accepts()` already used, but for the
*specific dragged member* (`drag.memberIndex`), against *every* area, not just the one nearest the
pointer. The two ring-highlight sources are OR'd (`buildHighlight || unitHighlight`) and share
`DROP_HIGHLIGHT_COLOR`/opacity — safe, since a DOM `BuildUnit` tile drag and a scene-native unit
drag are mutually exclusive gestures and can never both be in progress. `DragLayer`'s single
under-cursor ring is untouched and still fires alongside this — one shows "I may land here," the
other (now) shows "I may land in any of these."

The hook re-subscribes to `useLiveLegalSeq()`, the same legal-cache sequence counter every other
legality-driven affordance in this file reads — so the highlight set updates on every re-seed
mid-drag, not just at pick-up. That is what makes it track `movedThisOrder` correctly even though
that flag is not itself readable client-side (`sc-console/core`'s `MobilizeFrame` mirror carries
only `order`/`planet`/`recallUsed` — doc .../iteration6/02-mobilize-drag.md §4 flags the gap
upstream): once a unit's `MoveUnit` drops out of `legal` after it moves, picking the SAME marine up
again highlights nothing anywhere, purely because the presence-check now finds no candidate — no
rule is evaluated, only re-asked.

#### 12.4.4 Submission, rejections, and toasts

`submitAndReport` (`liveGestures.ts`) is the shared submit path every gesture handler funnels
through: an editable-aspect command (currently only `BuildUnit`) never goes straight to the wire —
it hands off to the console's confirm flow instead (§12.5); everything else submits via
`submitDirect` and reports the outcome. `src/live/hud/liveToasts.ts` is the pure
outcome→lines mapping (`toastLinesForOutcome`): success renders nothing (the board moving *is* the
feedback, matching the console's own "events narrate, never re-print" discipline); a rejection
renders `core`'s `formatRejection` 3-line block; a transport error renders the bridge's one-line
mapped message. `LiveToasts.tsx` is a thin, `pointer-events: none`, top-center, auto-dismissing
(~6s) queue renderer over that pure logic (capped at `LIVE_TOAST_CAP = 4`). Every toast also lands
in `consoleStore.notices` (the existing cap-20 path, via `pushNotice`) so the panel's Log-adjacent
history agrees with what flashed by on the map.

**[Iteration 6, A2] An illegal unit drop used to fail silently, and now doesn't.** Before this
change, `useDragToken`'s pointer-up only ever called a target's `onDrop` when
`nearestValidTarget` (accepts-*aware*, `src/scene/dnd/hitTest.ts`) found one; anything else — no
target within snap range, or one that rejected the payload — snapped the token back with no
report of any kind, and no way to tell "not your turn" from "you missed by 2px" from "that area is
full." As-built: the same reversal already made for parking drags
([`10-known-limitations.md`](./10-known-limitations.md)'s parking row, `hud/build/
parkingDraggability.ts` — "always allow the drag, but show it's illegal") now applies to unit
drags too. On a miss, `hitTest.ts`'s new `nearestTarget` re-resolves the release point *ignoring*
`accepts()`, so the target the player actually aimed at can still be named; `src/live/
liveGestures.ts`'s new `reportUnitDropMiss` toasts it (live mode only — mock's `accepts` is always
true for a `unitGroup`, so this path structurally can't fire there) with a message that states
only what's true (`"no legal move for this unit into <planet> area <n>"`), never a guessed cause —
`movedThisOrder`, the order-scoped one-enemy-area allowance, and per-area unit limits are all
server-only facts (doc 01 §4.4), so the message never claims one.

The one case this must NOT toast: dropping a unit back onto its own starting area. That release
also resolves to "nothing accepted it" (a same-area `MoveUnit` isn't offered as legal, so
`accepts()` rejects it — and `nearestValidTarget`'s origin-skip can't rescue it here, because a
unit drag's origin id is a bare planet while area targets are compound `planet#areaN` ids), so
without an explicit guard it would read as a miss and toast an error for what is really just
picking the unit back up. `useDragToken.ts`'s pure `resolveUnitDropMiss` carries the drag's own
starting `(planet, area)` (`DragState.fromAreaIndex`, new) and suppresses the report when the
resolved miss target IS that origin — a cancel, not an error.

This lands the **two-way** version of the pointer-up split (commit / drag-missed-so-toast). Doc
.../iteration6/08-destroy-targeting.md §4.1 adds a third outcome later — a plain click (release ≈
press point) opening the destroy chooser instead of toasting — and notes that the drop-in-place
guard above already protects a click from a false toast, since a click's release resolves to the
same origin area; the click/drag split proper (`isClickNotDrag`/`DRAG_THRESHOLD_PX`) is that
stream's addition on top.

#### 12.4.5 The chooser popover (`src/live/hud/CommandChooser.tsx` + `chooserStore.ts`)

The one shared UI for "this gesture means one of N commands": a small anchored popover listing one
`labelCommand(...)` row per candidate, any extra non-command rows the caller supplies
(`ChooserExtraRow[]` — a generic mechanism kept in the store/component even though no current
caller uses it; `PlaceOrder`'s chooser used to add a "Focus planet" row preserving the old
camera-focus click, but that row was removed along with planet-click-to-focus itself (see
[§4.1](./04-map-viewport.md)) — `handlePlanetClick` (`liveGestures.ts`) now opens a chooser
listing only the order-type candidates), and a persistent last row **"open in console
▸"** — the literal "console as the same interface" affordance. `chooserStore` is a tiny zustand
slice (`request: ChooserRequest | null`) carrying the clamped screen `(x, y)` the triggering gesture
occurred at (`liveGestures.notePointer`, tracked by `LiveHud.tsx`'s window pointer listener, since a
drop gesture carries no coordinates of its own). Clicking a row submits via `submitChosen` (which
routes an editable candidate through `openConfirmFor` the same as a direct submit would); "open in
console" pre-navigates straight to the confirm/editor screen when exactly one candidate is showing,
or just opens the panel otherwise.

**Documented deviation**: `CommandChooser` does *not* reuse `hud/common/Modal.tsx`/the shared pop
layer, because the `live → hud` import edge is forbidden (§12.6) — it re-implements the minimal
anchored-popover behavior (fixed position, viewport-clamped, closes on outside-click/Escape)
locally, smaller than `Modal` and fully self-contained under `src/live/hud/`.

`LiveHud.tsx` is the mount point: active only when `useIsLiveMode()` is true (mock mode mounts
nothing new — no listeners, no overlays), hosting `<CommandChooser/>`, `<LiveToasts/>`, and (Iteration
6 Stream E, §12.4.7) `<CommandsArea/>` as siblings inside `HudOverlay`'s `<PopLayerProvider>`.

#### 12.4.6 The BuildUnit DOM→scene drop (the one cross-boundary drag this phase builds)

**[Iteration 4 update]** This was "the one cross-boundary drag this phase builds" at Phase-3
landing; Iteration 4, item 5 added a SECOND one — a parking-space cart item dragged out of the
Build overlay's `<ParkingCanvas>` onto a planet area. Rather than generalize both DnD systems into
one abstraction (the point the hookup guide §3.7 explicitly named for reconsidering that), the
decision taken was smaller: the shared raycast + nearest-accepting-target search below (originally
private to this section's `handleBuildUnitDrop`) is now factored into one private function with a
second public entry point, `resolveBuildPlacementTarget`, that RETURNS the resolution instead of
invoking `onDrop` — because the parking→map placement has to compose a payment and await an
outcome, neither of which fits `onDrop: (payload) => void`. See §12.4 (the matcher table above),
§12.10, and [`08-deviations.md`](./08-deviations.md) for the full account, including the deliberate
deviation this creates (a scene drop resolved but committed OUTSIDE `DropTarget.onDrop`) and
[`13-build-modal.md`](./13-build-modal.md) for the feature this drop belongs to.

Dragging a tile off `BuildableUnits` (a DOM HUD component) onto a planet area in the `<Canvas>`
scene is the ORIGINAL DOM→scene drop the plan's own §3.5/§4.1 called for. It needed two things
`src/live/` cannot reach directly:

- **A ground-plane raycast**: `CameraControlProvider`'s context lives *inside* the R3F tree, out of
  reach for a plain DOM component. `src/live/cameraRegistry.ts` mirrors `sessionRegistry.ts`'s
  pattern — a module-level ref (`setLiveCameraController`/`getLiveCameraController`), written by
  `CameraControlProvider.tsx` on mount/unmount, read by `src/live/buildDrop.ts`'s release hit-test,
  typed **structurally** (`LiveCameraController { groundHitFromClient(...) }`) so no `scene/**`
  import is needed to satisfy it.
- **The release hit-test itself** (`buildDrop.ts`'s `handleBuildUnitDrop`): raycasts the ground,
  then searches `useUiStore.getState().dropTargets` for the nearest accepting target within
  `BUILD_DROP_RADIUS` (a manually-kept-in-sync mirror of `scene/sceneConstants.ts`'s
  `DROP_SNAP_RADIUS`, same accepted pattern `state/uiStore.ts`'s `DragKind` mirror already uses) and
  invokes that target's `onDrop({kind:'buildUnit', id: unitDefId})` — so there is exactly **one**
  place area drops commit from, live or mock, unit-group or build.
- **`AreaMarkers.tsx`'s `accepts`/`onDrop`** were extended for the new `'buildUnit'` `DragKind`
  (`src/scene/dnd/types.ts`) rather than given a parallel path.
- **`BuildableUnits.tsx`** deliberately does *not* reuse `hud/common/dnd/useDomDrag` (that hook's
  hit-test targets DOM `SnapRegistry` rects, the wrong space for a 3D ground-plane hit-test) — it
  reimplements the hook's *spirit* (an imperatively-positioned floating chip, one discrete
  `dragging` boolean) directly against `buildDrop.ts` instead. A tile is draggable only when
  `useBuildableNow(unitDefId)` is true — a presence-check over `liveStore.legal` (§12.4, no rule
  math) — and only in live mode; mock mode stays display-only, unchanged.
- **`buildDragStore.ts`** is the one bit of reactive state this needs: which `unitDefId` (if any) is
  currently being drag, so `AreaMarkers` can ring-highlight legal areas via
  `liveReact.useBuildDropHighlight` — independent of the scene-native `useUiStore.drag` machinery
  (a DOM drag never touches it).

Because `BuildUnit` always carries a payment, `matchBuildUnitDrop`'s result always has
`needsConfirm: true` — every build-tile drop lands in the confirm handoff (§12.5), never a direct
submit.

**[Iteration 4, item 5] The second drop — parking-space cart item → map area, with an already-
composed payment.** Same shared search (`findBuildDropTarget` in `buildDrop.ts`, exposed here as
`resolveBuildPlacementTarget` instead of `handleBuildUnitDrop`), same `AreaMarkers` targets, same
`matchBuildUnitDrop` legality gate — but this drop DOESN'T land in the confirm handoff, because the
payment is already composed. Three differences from the original build-tile drop worth naming:

- **`DropTarget` gained `planetId?`/`areaIndex?`** (`state/uiStore.ts` / `scene/dnd/types.ts`,
  registered by `AreaMarkers.tsx`) so `resolveBuildPlacementTarget` can report the destination
  WITHOUT parsing the (deliberately not delimiter-safe) target id — see §12.2.3's id-format table
  and [`06-data-contracts.md`](./06-data-contracts.md).
- **The commit does NOT go through `AreaMarkers`' `onDrop` at all.** `resolveBuildPlacementTarget`
  only resolves the target and returns it; `hud/build/placementDrag.ts`'s `releasePlacementDrag`
  stages the pending unit, calls `submitBuildPlacement` (§12.4's table), and rolls back on
  rejection — all outside the registered `onDrop`. This is a deliberate, documented deviation (the
  gesture needs to `await` an outcome, which `onDrop: (payload) => void` cannot express) — see
  §12.10 and [`08-deviations.md`](./08-deviations.md).
- **The payment is composed on the map itself**, not edited in the console: the player drags workers
  onto resource cards while the build overlay is open (`state/buildStagingStore.ts`, gated to a new
  `resourceModalMode === 'staging'`, see [`13-build-modal.md`](./13-build-modal.md)), and
  `live/buildPayment.ts`'s `stagedToPaymentWire` turns that into the wire `PaymentWire` `withPayment`
  substitutes onto the matched candidate before `submitDirect`. `openConfirmFor` (§12.5) is
  deliberately bypassed for this one gesture — see §12.10.

**Engine M10.1 note:** `BuildUnit` later gained a trailing `destroys` field (the friendly units a
tech-required unit's build sacrifices; empty for an ordinary unit, pre-filled by the server's
`legalCommands`). It rides through this bridge with **no code change**: `matchBuildUnitDrop` returns
the server's matched `BuildUnit` array elements verbatim (never reconstructs them), and the
payment-edit path preserves the whole command object (`core`'s `withPayment` is a `{...cmd, payment}`
spread), so `destroys` survives the confirm/edit round-trip untouched — proven by
`commandBridge.test.ts`. Combat/battle UI likewise remains console-only after M9 (§12.1's scope
guard is unchanged); the console panel's own `buildBattle` screen absorbed the M9 reshape via `core`
(see [`11-console-panel.md`](./11-console-panel.md) §11.11).

#### 12.4.7 The Commands area (`src/live/commandsArea.ts` + `src/live/hud/CommandsArea.tsx`, Iteration 6 Stream E)

A third live-only overlay, alongside `CommandChooser`/`LiveToasts` (§12.4.5): a slim, bottom-centre
strip of plain buttons for the commands that have **no board target at all** — "pass mobilize
step", "draw research combat cards", "decline event cards." The governing rule, stated once because
it also explains why so much stays OUT of this bar: *if a command acts on a thing drawn on the
board, clicking that thing is the interaction; this bar is only for commands with no board target
at all.* Anything with a target (a unit, a base, an order stack, a planet) is a click on that thing
instead — including destroy, which was originally scoped for this bar and was moved to an
entity-click chooser row during review (doc 08) once that principle was named.

**The classification is hand-maintained, not derived from `COMMAND_SPECS.phase`.**
`commandsArea.ts`'s `COMMANDS_AREA_TIERS` is an allowlist of the command types this bar ever
shows (ten "prompted"/Tier-1 types, auto-expanded — including the M11 Strategy-family exception
below — plus one "common"/Tier-2 type, `UseDoubleTime`, behind a click) and `EXCLUDED_COMMAND_TYPES`
documents, by name, why every other command type stays
out — never by `spec.phase === 'combat'` or similar, because that field lies for at least one
command (`UseRecall` is declared `phase: 'combat'` but is genuinely gated on a live `MobilizeFrame`
— keying an exclusion filter on `phase` would silently misclassify it). A colocated drift-alarm test
(`commandsArea.test.ts`) asserts every one of `sc-console/core`'s `ALL_COMMAND_TYPES` is accounted
for by one table or the other, so an engine command neither table has ever seen fails a test instead
of silently doing nothing (or silently appearing in a bar with no idea how to render it).

**`promptedCommandTypes(view, seat)` is the one genuinely new piece of logic.** There is no
wire-level "awaiting your answer" flag — `src/console/contextBanner.ts` already reads every frame
field this needs for its own human-readable banner, but never compares any of them to the viewer's
own seat. `commandsArea.ts` does that comparison (a `switch` on `topFrame(view)['@kind']`, reading
e.g. `MobilizeFrame.order.owner === seat` or `PlanningFrame.pendingPreemptiveActionChoices.
includes(seat)`) to decide which Tier-1 types are prompted *right now*. This is presentation, not
legality: every command the bar ultimately renders still comes straight out of `liveStore.legal` and
is submitted verbatim (`commandsAreaEntries(legal, promptedTypes)` only ever narrows `legal`, never
constructs a candidate) — `promptedCommandTypes` only decides whether a command the server already
offered renders above the fold (Tier 1) or stays hidden behind the toggle's absence. It cannot live
beside `contextBanner.ts`: `console/**` may not import `live/**` at all, and `live/**` may import
`console/**` only for `consoleStore`/`connectionConfig` — so the two frame-reading functions
duplicate a handful of field reads for two different purposes rather than share a home.

**Visibility (doc 07 §5): the whole bar renders `null` the moment neither tier has anything to
show.** `commandsAreaVisibility(entries)` is the pure extraction of that rule (mirroring
`resourceModalPolicy.ts`'s "pure policy function, untested component" split, hookup guide §4.4);
`CommandsArea.tsx` itself owns only the Tier-2-expanded flag as component-local `useState` (not a
store — the same reasoning that keeps `menuNav`'s state out of `consoleStore`), and collapses it
automatically the moment Tier 2 goes empty so a later unrelated re-appearance never starts
pre-expanded. The "Commands ▲" toggle itself is absent whenever Tier 2 is empty — in practice, today,
always, since Tier 2's only remaining member (`UseDoubleTime`) is rare and every destroy command
moved out (doc 08) — so the shipped bar is a prompts-only strip in normal play.

**Layout**: `position: fixed`, horizontally centred, anchored to `bottom: var(--hud-safe-bottom, calc(var(--bottom-h) + 8px))` — the same token doc 06 §2.2 introduces for the build/resource modals'
bottom inset, with a fallback identical to that token's own definition so the two streams landing in
parallel this iteration wave can never collide on one `:root` declaration (`CommandsArea.css` does
not declare the token itself). The bar grows upward from that fixed bottom edge as rows are added,
never downward, so it never encroaches on the bottom bar beneath it.

**Built in M11 (doc 07 §4(b), README §5 decision 4):** the Strategy family's other two members,
`UseIndustrialStrategy` and `UseSpecializedStrategy`, both carry an `editable` aspect and would
normally stay excluded like any other payment/cardSet command (§1's rule). The maintainer decision
bends that rule for this family alone — explicitly **not** `DiscardCombatCards`, which stands apart
and keeps its own console editor (`CardSetEditor`) — and requires the refinement UI to stay **in the
bar**, never a console hand-off. `UseSpecializedStrategy` gets `CommandsArea.tsx`'s small
`StrategyCardSetRow`: collapsed, it looks like any other row; clicking it opens a checkbox menu
listing the viewer's own discard pile + combat-card draw pile via `sc-console/core`'s pure
`recoverableCardChoices` (the same helper `CardSetEditor.tsx` drives, never the component itself);
Confirm narrows the offered command's `cards` field with the pure `withCards` and submits; Cancel
closes the menu with nothing sent. It submits through a new, deliberately narrow
`liveGestures.submitStrategyChoice` rather than the ordinary `submitAndReport` — that function
treats ANY `editable`-aspect command as a candidate for `openConfirmFor`'s console confirm/editor
hand-off, which would silently reopen the console panel this whole iteration exists to close
(README §5 decision 5). `submitStrategyChoice` calls `submitDirect` + the shared `reportOutcome`
directly — the same two steps `submitAndReport`'s own non-editable branch takes — and throws if
handed any command type outside this one, so the bypass cannot be casually reused for an unrelated
editable command later.

**Correction (iteration6 integration fix — a two-surfaces defect found only once part two's Commands
area and part three's build overlay were integrated together): `UseIndustrialStrategy` originally
shipped in M11 exactly like `UseSpecializedStrategy` above — a plain bar row submitting the engine's
canonical payment verbatim through `submitStrategyChoice` — but that turned out to be wrong, not
merely provisional.** The overlay's own Strategy page (`hud/build/BuildingModal.tsx`'s
`StrategyPage`, [`13-build-modal.md`](./13-build-modal.md) §13.16) renders a Pay button for the
SAME command, composing its payment from staged workers, and a Decline button for
`DeclineStrategyChoice` — and doc 05's acceptance checklist pins that overlay page, not this bar, as
the surface offering "Pay and Decline." Shipping both meant two Decline buttons on screen at once
and two independent submit paths for `UseIndustrialStrategy`. Both command types moved OUT of this
bar's `COMMANDS_AREA_TIERS` and into `EXCLUDED_COMMAND_TYPES`, each with a named reason pointing at
the overlay's Strategy page; `liveGestures.submitStrategyChoice` was narrowed to accept only
`UseSpecializedStrategy` (and still throws on everything else, including `UseIndustrialStrategy`
now). `UseSpecializedStrategy` is unaffected — its editable aspect is a card SET, which an in-bar
menu can compose, unlike a payment, which cannot be composed without the worker-staging surface the
overlay alone provides. **The rule, stated once for both this section and
[`13-build-modal.md`](./13-build-modal.md) §13.16: every command has exactly one surface. The
Commands area and the overlay's Strategy page never both offer the same command type.**

**A second gesture-owned row, on `StartingForcesConfirmRow`'s precedent (Iteration 11, M3 —
[`16-event-cards.md`](./16-event-cards.md)).** `EventCardOptionsRow.tsx` renders the selected event
card's R4a/R4b options — one confirm button, or one button per bucket-B candidate — in its own block
inside `CommandsArea`, sourced from `useEventCardPlayOptions()`, never from `commandsAreaEntries`.
The reasoning is the same four-part argument M11's `StrategyCardSetRow` already established, applied
to a *selection* rather than a fixed card set: (a) the governing rule above forbids the flat list the
moment a command has a board target, and R1–R3's tray draws event cards as clickable things, so
`PlayEventCard` has one from the moment it is selected; (b) the hard invariant — every command has
exactly one surface — forbids adding it to the bar's flat list *and* building the tray/options-row
pair, on pain of repeating the `UseIndustrialStrategy` two-Decline-buttons defect a third time; (c)
`commandsAreaEntries` is a flat, single-level narrowing of `legal` with no selection cursor anywhere
in it, and teaching it one would change a function every other tier reads; (d) `StartingForcesConfirmRow`
is the existing precedent for a gesture-owned row rendered *beside* the flat list, reading its own
store rather than being produced by `commandsAreaEntries`. `PlayEventCard`/`ResolveDrawnEventCard`
both stay in `EXCLUDED_COMMAND_TYPES`, and — the detail the drift alarm cannot catch on its own —
**their reason strings were updated in the same commit that landed the row**, to name
`EventCardOptionsRow` explicitly rather than continuing to say only *"editable aspect
('eventCardResolution')"*, which stopped being the whole truth the moment the row existed.

Two things distinguish this row from `StartingForcesConfirmRow` rather than merely copying it: it is
**position-agnostic** on purpose (no anchoring of its own), so that if a visually distinct second
strip is ever preferred to sharing this one bar, the change is one mount point and one CSS rule; and
its `{kind:'unsupported'}` branch renders a plain, honest line plus an "open in console ▸" escape
hatch rather than nothing — the row never removes a card from the tray just because this iteration
cannot yet compose its resolution.

For R4c/R4d, this feature adds a *third* kind of thing the button area can do beside "submit a plain
candidate" (the flat list) and "submit a composed local draft" (`StartingForcesConfirmRow`): open a
surface that already exists, through a `state/`-bridge pulse (`uiStore.buildOverlayOpenRequest`)
rather than a submit at all — see [`16-event-cards.md`](./16-event-cards.md) §16.5 for why
`liveGestures.ts` itself cannot open the Build overlay directly, and §16.6 for the one target
(`grantedUnitStaging`) that renders no button at all because the staging area it would "open" has
already opened itself.

#### 12.4.8 Retreat as a map gesture, and the shared unit-drop resolver (Iteration 6, Stream B)

> **Changed by #179:** the battle view stays open and shows a Retreat button, which opens the map. There
> the player drags the units that leave to one lit area, one by one, and the retreat is sent with the
> last one (`live/retreatDraft.ts`). `RetreatPicker` and `CombatRetreatNotice` are gone.

Before Iteration 6, `Retreat` — the ask's own second half — had **no map gesture at all**. It was
reached only through the console panel: `DoMenu` → drill by route → drill by area → a collapsed
leaf → `ConfirmSend` → `RetreatEditor`. As-built: **drag a unit out of the contested area onto the
destination area, and the retreat resolves in the map/HUD, with the console panel closed.**

**One `onDrop`, several possible meanings.** `AreaMarkers.tsx`'s per-area `DropTarget.onDrop` did
not grow a branch. Instead `liveGestures.ts`'s `submitUnitDrop` — same name, same signature —
became a **multi-matcher resolver**: it builds one `UnitDropGesture` (the legal set, the projection
index, the wire view, the drop planet/area, plus the dragged `UnitId` and source planet resolved
*once* via `commandBridge`'s `draggedUnitOf`/`sourceUiPlanetOf`) and hands it to every entry of
`UNIT_DROP_MATCHERS` in turn, offering the **union** of what they select. Today that list is
Move/Transport + Retreat + `UseRecall` (doc 04 §2, §12.4.10) — the third entry appends to it
without touching `src/scene/**` at all, the whole point of routing every unit-drop gesture through
one resolver. `LiftBase` (doc 04 §3, §12.4.11) does NOT append here — its token is a separate
`DragKind` ('base', not 'unitGroup'), so it is resolved by its own pair of functions outside this
list, and does touch `src/scene/**` (a new draggable token). Two properties keep the union safe and
every new `UNIT_DROP_MATCHERS` entry must preserve them:
matchers are **disjoint by command `@type`** (so no candidate can appear twice and no
de-duplication is needed) and **pure, presence-only, order-independent** (ordering between them is
presentation, never precedence). `liveAcceptsUnitDrop` calls the same `unitDropCandidates`
function, so the hover highlight can never disagree with what the drop does.

**0 → no-op** (the miss is reported by A2's `reportUnitDropMiss` path); **1 → `submitAndReport`**;
**>1 → the chooser** — which, now that a drop can mean "move here" *or* "retreat here", is a
genuine choice between different actions rather than the near-identical rows §12.4.1 removed.

**The match is asymmetric, and deliberately so.** `matchRetreatDrop` resolves its destination
exactly like `matchUnitDrop` (`route === null` ⇒ the drop planet must BE the source planet;
a numeric `route` ⇒ that route must reach the drop planet, via the same `routeTouchesPlanet` /
`uiRouteByRouteId` lookup) — but it keys on the **destination, not on which unit was dragged**.
`Retreat` carries `units: List<UnitId>`, chosen afterwards, so the grabbed unit does not determine
what is submitted; it only expresses "retreat, that way". The dragged unit is used for exactly one
thing: **deciding whether the gesture means a retreat at all**, by requiring it to appear in a
candidate's own server-offered `units` list. That keeps the affordance off an opponent's token and
off a unit not in the battle, without evaluating a rule. When the dragged unit can't be resolved
(mock mode, or a stale `memberIndex`), the filter is *skipped* — degrade toward offering, never
toward an inert map, the same posture as §12.4.1's whole-group fallback.

**The candidates are collapsed before they are offered, and this is load-bearing.** The engine
enumerates `combinations(ownUnits, requiredCount) × destinations`, so five units owing a two-unit
retreat with three destinations is `C(5,2) × 3 = 30` legal `Retreat`s — all one `@type`, most
differing only in `units`. Offered raw, that is a 30-row popover of near-identical labels: exactly
the defect this iteration exists to remove, at ten times the scale. `matchRetreatDrop` therefore
collapses by the command's own `groupBy` key, `['route', 'destAreaIndex']`, keeping the **first**
candidate per key. Discarding the rest loses nothing — the picker rewrites `units` wholesale
through core's `withRetreatUnits`, so any representative for a given (route, area) reaches the same
submittable set; the siblings differ only in the one field about to be overwritten. The console
performs the same collapse for the same command (`grouping.ts`/`menuNav.ts`); the **key** is
reproduced here, not the code, because `grouping.ts` sits outside the `live → console` import
allowance. A ~30-candidate test in `commandBridge.test.ts` pins it with **real numeric routes** —
a `route` keyed as an object rather than a scalar would stringify to `[object Object]` and silently
collapse every route into one row, and no small fixture would catch it.

**Where the unit selection happens: `live/hud/RetreatPicker.tsx`, not the console.** `Retreat`
declares `editable: ['unitList']`, so `commandTypeNeedsConfirm('Retreat')` is `true` and the
zero-new-code path was `submitAndReport` → `openConfirmFor` → the console's `RetreatEditor`. That
path is **ruled out** by the maintainer decision recorded in the Iteration 6 README §5, decision 5
— *"the console should not be required anymore in a finished game"* — because `openConfirmFor`
opens the console panel, making a map gesture pop the console. `submitAndReport` therefore
intercepts `Retreat` **before** its `needsConfirm` branch and opens the in-HUD picker instead. The
interception lives in `submitAndReport` rather than in `submitUnitDrop` on purpose: the chooser's
row click lands in the same function, so a retreat chosen out of a Move-vs-Retreat chooser takes
the same hop — one interception point, not two.

The picker is **a second surface, not a second implementation**: it is a checkbox list plus a tally
driven by `sc-console/core`'s pure `retreatUnitChoices` / `withRetreatUnits` — *the exact two
functions the console's `RetreatEditor` is itself a thin driver over* — so no rule is duplicated,
only JSX, on a surface `live/**` is allowed to mount. (Precedent: `ResolutionEditor`'s
`InlinePaymentStep` reuses `PaymentEditor`'s pure core functions rather than the component.) It
does not reuse `hud/common/ConfirmModal`/`Modal`: `live/**` may not import `hud/**`
(`live/importBoundary.test.ts` rule 2) — the same constraint that made `CommandChooser`
re-implement its own popover — so it renders its own centred panel inside `live-hud-root`, with its
own request slice (`live/hud/retreatPickerStore.ts`) shaped after `chooserStore`. Confirm goes
through `submitRetreatFromPicker`, which submits **directly** rather than back through
`submitAndReport` (which would loop straight back into the picker). Cancel/Escape submit nothing
and leave the command still legal.

**No count validation anywhere in the picker.** `Retreat` requires exactly `requiredCount` units
and the engine enforces it; re-deriving that client-side would be a client-side rulebook, so
Confirm is always enabled and an under-selection is answered by the server's rejection toast.

**The overflow hazard, and the honest absence.** The engine does **not** reject an over-capacity
retreat destination — it accepts it and silently destroys the excess, in the client-supplied
`units` order. The picker therefore carries a **static, always-shown caution** ("units beyond the
destination's capacity are destroyed, in the order listed above — the list is a priority order"),
which costs one line of copy and cannot be wrong. Computing the overflow count was considered and
**rejected**: what counts against a destination's limit is not a static number (`MOB-BG-090`'s
`+2` enemy-area allowance is order-scoped and derived from board state), so any client count would
be a rulebook re-implementation, and a wrong one would be worse than silence — a confident wrong
number. The fix is upstream, and is recorded as an ask in
[`10-known-limitations.md`](./10-known-limitations.md).

**Nothing here decides *when* a retreat is available** — `legal` does. Two engine behaviours worth
knowing while testing: `Retreat` is never offered when no legal destination exists (the engine
destroys the required units the instant Step 9 opens), so "I can't drag anywhere" is a faithful
rendering of a real state; and the retreating side may be the **defender** under `BTL-BG-290`'s
Assist exception, so no attacker/defender assumption is written anywhere. The battle screen itself
stays console-only (§12.1's scope guard): Retreat earns a gesture because its destination is an
*area* the map can name — skirmish pairing, support assignment and target choice move no units
between areas and are unchanged.

#### 12.4.9 Entity-click destroy (Iteration 6, Stream F, doc .../iteration6/08-destroy-targeting.md)

Clicking a unit token, a base marker, or a route marker (transport) offers the SAME chooser
popover a planet or an order-stack click already opens, listing the legal `Destroy*` commands that
name that entity. Today that is exactly one candidate per entity — *Destroy* — but the mechanism
is the general chooser, not a bespoke one. **An earlier design sketched a "Destroy a unit" mode
button in a Commands area, everything destroyable highlighting red until clicked; that was dropped
during review** — the map already has an entity-click-opens-a-dropdown idiom, and destroy is the
same shape, so there is no targeting mode, no mode store, and no red hover state anywhere in this
feature. Red belongs exclusively to the confirmation modal (§12.5's sibling, the reusable
`ConfirmModal`, doc .../iteration6/09-confirm-modal.md).

**Which entities offer the action — a presence check, never an ownership check.** An entity offers
a destroy *iff* a legal `Destroy*` command already names it (`matchDestroyUnit`/`matchDestroyBase`/
`matchDestroyTransport`, §12.4's table) — no `ownerId === localPlayerId` comparison anywhere. This
is strictly *more* correct than an ownership test: it also excludes the player's own units mid-
battle (`CannotDestroyDuringBattle`) with no rule restated client-side, and it degrades silently —
clicking an entity with 0 matching candidates does nothing at all, exactly like clicking empty
space (no chooser, no toast).

**The identity gap this stream closed.** Turning a clicked marker into the wire id `Destroy*`
needs is old news for units (`ProjectionIndex.unitsByGroup` + the per-unit `memberIndex`, §12.4.1)
but was missing for bases and transports — `projectView.ts` read a base's/transport's wire id and
then discarded it. Two reverse-lookup fields were added to `ProjectionIndex`, populated in the SAME
per-planet/per-transport loops that already existed (no new traversal), mirroring the
`resourceCardIdByUiId` precedent (§12.2.3):

```ts
baseIdByUiPlanet: ReadonlyMap<string, BaseId>          // ui planet id -> the BaseId on it, if any
transportIdByUiMarker: ReadonlyMap<string, TransportId> // ui route-marker id -> the TransportId
```

**Units: distinguishing a click from a drag.** A unit token's pointer-down already starts a scene-
native drag (`UnitGroupTokens.tsx`, §12.4.1); a click must not become a zero-distance move, and a
drag must not open a chooser. `useDragToken.ts`'s pointer-up — already a two-way split after A2
(commit / drag-missed-so-toast, §12.4.4) — is now a **three-way** split:

```
pointer-up
 ├─ a valid drop target accepted     → commit the move                    (unchanged)
 ├─ no target, release ≈ press point → a plain CLICK  → open the destroy chooser
 └─ no target, release moved away    → a genuine drag MISS → the honest toast
```

The click fork reuses `hud/build/placementDrag.ts`'s existing click-vs-drag discriminator
(`isClickNotDrag`/`DRAG_THRESHOLD_PX`, a `Math.hypot` screen-pixel threshold) rather than inventing
a second one — but that module lives in `hud/**`, and a `scene → hud` import edge does not exist,
so the predicate + its constant were extracted into a small pure module,
`src/scene/dnd/clickVsDrag.ts`, that both `placementDrag.ts` (`hud → scene` is allowed) and
`useDragToken.ts` (`scene → scene`) import — one threshold, not two that drift.
`DragState`/`DragPayload` gained one more field for this, `pressScreen?: {x, y}`, set at the unit
token's own pointer-down (`UnitGroupTokens.tsx`) and compared against the release point at pointer-
up (`classifyUnitDragRelease`, a pure function pinned directly in `useDragToken.test.ts` — this
repo has no React Testing Library, so the highest-risk fork in this stream is tested the same way
the pre-existing drop-in-place guard (`resolveUnitDropMiss`) already was). **The acceptance line is
blunt: clicking a unit must never toast** — the click fork is checked *before* the miss/drop-in-
place logic, never falls through to it.

**Bases and transports: a plain click, no drag involved.** Neither was interactive before this
stream. `Planet.tsx` wraps its `<BaseMarker>` in a `<group onClick={...}>` (live mode only,
`e.stopPropagation()` so it never also reaches the planet-click `PlaceOrder` handler); `RouteMarkers.tsx`
adds the same `onClick` to a route marker's wrapping `<group>`. Neither conflicts with the existing
`onPointerDown` drag start on that same group: `routeMarkerDraggable()` already returns `false` in
live mode (§12.3.3-adjacent gate, doc .../iteration3/05 §3.6), so a transport has no competing drag
gesture there — only the mock pointer-down path is unaffected, and it is untouched.

**The chooser, then the confirmation — and the one wrinkle.** `submitAndReport`'s normal routing
(`commandTypeNeedsConfirm`, §12.4.4) is `false` for all three `Destroy*` types (none carries an
`editable` aspect), so the destroy path must NOT go through `submitChosen`'s default fire-and-
forget, or it would direct-submit with no confirmation at all. Each destroy candidate becomes a
`ChooserExtraRow` (label built via the same `labelCommand` every other chooser row uses) whose
`onPick` `await`s `requestConfirm` (§12.5's sibling reusable confirm modal — doc .../iteration6/
09-confirm-modal.md) before calling `submitAndReport`:

```
click an entity → resolve its wire id → match its legal Destroy* command
  0 candidates ⇒ nothing at all (no chooser, no toast)
  ≥1 candidates ⇒ open the SAME chooser popover, candidates: [], one destroy ChooserExtraRow each
  row picked ⇒ await requestConfirm(...)
      Deny  ⇒ nothing sent
      Confirm ⇒ submitAndReport(cmd) — exactly once
```

The confirmation here is a UI safety gate this stream adds on top for an irreversible voluntary
action (nothing in the game ever forces or prompts a destroy — rule `UNIT_BG_070`), never the
console's editor mailbox that non-`editable` commands otherwise skip entirely.

**Known limitation carried forward, not fixed here.** `CommandChooser`'s persistent "open in
console ▸" row (§12.4.5) still renders on the destroy chooser, exactly like every other chooser —
the maintainer's stated direction is that the console should not be required in a finished game, so
this is a legacy escape hatch to retire deliberately later, not a gap in this feature.

#### 12.4.10 `UseRecall` — a third entry in the shared unit-drop resolver (Iteration 6, Stream C, doc .../iteration6/04-other-movers.md §2)

`UseRecall`'s wire fields are byte-identical to `MoveUnit`'s (`player, order, unit, destAreaIndex`)
— a trap, not a shortcut. Recall's own source planet is **unconstrained**
(`LegalCommandGenerator.java` offers it for a unit on *any* planet the player controls), so
`matchUnitDrop`'s same-planet-as-source branch (§12.4.1) would silently exclude the interesting
case: recalling a unit from across the galaxy. `matchRecallDrop` is therefore **not** a copy of
`matchUnitDrop` — it mirrors `matchBuildUnitDrop` (§12.4.6) instead: it takes the wire
`WirePlayerView`, not `ProjectionIndex`, confirms the drop planet **is** the currently-open
`MobilizeFrame`'s planet (`top['@kind'] === 'MobilizeFrame'`, `top.planet`), and only then filters
`legal` by the dragged unit's identity (`idKey`) and `destAreaIndex`. The frame gate is the same
false-positive guard `matchBuildUnitDrop` uses for `BuildUnit` — area indices are not globally
unique, so "destAreaIndex matches" alone would happily match the wrong planet's area 1.

`matchRecallDrop` is a **fourth** — sorry, **third** — entry in `UNIT_DROP_MATCHERS` (§12.4.8),
appended after Move/Transport and Retreat with no change to `AreaMarkers.tsx`'s `onDrop`. When both
a `MoveUnit` and a `UseRecall` are legal for the same drop, the resolver correctly opens the
chooser — a real ambiguity ("move here" vs. "recall here"), never a duplicate: the two commands
consume different resources (`MobilizeFrame.recallUsed` caps Recall at once per order; nothing here
reads that field, since the presence check over `legal` already reflects it — an already-used
Recall is simply absent from `legal`).

**`MobilizeFrame`'s field names were verified, not assumed.** Doc 04 §2 explicitly warned that the
`@kind`/`planet` names sketched there might drift from `sc-console/core`'s actual frame types (the
same risk class `matchBuildUnitDrop`'s `'BuildFrame'` string once carried) — they were read from
`view.d.ts` before this matcher was written and matched the sketch exactly (`'@kind':
'MobilizeFrame'`, `planet: PlanetId`); no drift found.

**Unreachable in live testing, by design of the ability itself — not a gap in this feature.**
`UseRecall` needs a Protoss Arbiter on the board plus the Recall technology researched, a
combination this repo's live-verification passes have not reached. Following the precedent already
set for `ConnectBar`'s cross-server reconnect path (§12.11): `matchRecallDrop` is **unit-tested
only, not live-verified** — pure tests in `commandBridge.test.ts` pin the false-positive guard, the
"no open frame", "no dragged unit", and "wrong area" empty cases, and the cross-planet case
`matchUnitDrop` would have dropped; `liveGestures.test.ts` pins the resolver offering Move + Recall
together. No live-play claim is made anywhere for this specific gesture.

A defensive note worth recording: `matchRecallDrop`/`matchLiftBase` (§12.4.11) both read the open
frame through `safeTopFrame`, a one-line wrapper around `sc-console/core`'s `topFrame` that
tolerates a `wireView` whose `state.flow` isn't populated (`topFrame` itself indexes straight into
`view.state.flow.stack` with no guard). A real projected view always has this; the wrapper exists
because `matchRecallDrop` runs on **every** unit drop (it is now permanently in
`UNIT_DROP_MATCHERS`), including test fixtures written before any matcher read `wireView` at all —
an incomplete precondition degrades to "found nothing", the same posture every other matcher in
this file takes toward a precondition it cannot verify.

#### 12.4.11 `LiftBase` — the one new draggable token (Iteration 6, Stream C, doc .../iteration6/04-other-movers.md §3)

The base marker (`scene/map/tokens/BaseMarker.tsx`, rendered by `Planet.tsx` snapped to its own
area centroid, exactly like a unit token) existed since Iteration 2 but was never draggable — the
same starting position `BuildableUnits` tiles were in before hookup Phase 3 M4. This stream makes it
draggable in live mode, for `LiftBase` (Terran only; same planet; destination must be *genuinely
friendly*, a distinction the client never evaluates, only renders).

**A new `DragKind`, not a `UNIT_DROP_MATCHERS` entry.** Unlike Recall, a base token drag is
**scene-native** (`useUiStore.drag`/`useDragToken`, the same machinery as a unit-group drag) but
carries a *different* kind, `'base'`, because the dragged thing is never a `'unitGroup'` — so it
never reaches `unitDropCandidates`/`submitUnitDrop` at all. `DragKind` gained the member in **both**
of its hand-synced homes, `scene/dnd/types.ts` and `state/uiStore.ts` (each file's own header
already says they are kept in sync manually) — the pair is now guarded by a runtime test
(`scene/dnd/dragKindSync.test.ts`) that fails if either union gains or loses a member the other
doesn't also carry, doc 04 §5's third named load-bearing test for this iteration.

**No `BaseId` is ever named, and that is the design, not a gap.** `projectView.ts` projects a
planet's base as `{ownerId, areaIndex}` — no id — and the obvious fix (a `baseIdByUiPlanet` lookup,
the same shape §12.4.9 added for destroy) turns out to be unnecessary: at most one base exists per
planet (`BaseAlreadyOnPlanet`), and `matchLiftBase` is already gated on the open `MobilizeFrame`'s
own planet, so filtering `legal` by `destAreaIndex` alone can never cross-match a different planet's
base. The drag's own `entityId` is simply the **ui planet id** — a base has no identity of its own
to drag, only a planet to drag *from*.

**The five edits, and where each one lives:**

```
scene/dnd/types.ts, state/uiStore.ts   DragKind gains 'base' (hand-synced, now test-guarded)
BaseMarker.tsx                          pointer-down → setDrag({entityId: planetId, kind: 'base',
                                         fromPlanet: planetId}) — live mode only; mirrors
                                         UnitGroupTokens.tsx's handler (button guard,
                                         stopPropagation); coexists with Planet.tsx's existing
                                         onClick destroy wrapper (§12.4.9) the same way
                                         OrderSlots.tsx already combines a stop-propagation-only
                                         onPointerDown with an onClick on one element
DragLayer.tsx                           case 'base': floats a look-alike <BaseMarker> for the
                                         origin planet's owner — no ref/emissive highlight (that
                                         prop shape belongs to UnitModel/RouteMarkerToken, not
                                         BaseMarker), a deliberate scope call
AreaMarkers.tsx                         accepts/onDrop grows a 'base' branch alongside 'buildUnit',
                                         routing to matchLiftBase / submitLiftBaseDrop
commandBridge.ts, liveGestures.ts       matchLiftBase (frame-gated, mirrors matchRecallDrop
                                         exactly) + liveAcceptsLiftBaseDrop/submitLiftBaseDrop
                                         (mirrors liveAcceptsBuildDrop/submitBuildDrop's shape —
                                         hot-path predicate + resolve-and-act, no confirm hop:
                                         LiftBase carries no editable aspect)
```

**Coexisting with the destroy click, verified by construction, not by a component test.** Planet.tsx
already wraps `<BaseMarker>` in a live-mode-only `<group onClick={...}>` for destroy (§12.4.9); this
stream adds a pointer-down *inside* `BaseMarker.tsx` on the same rendered mesh. The two do not
conflict for the same reason `OrderSlots.tsx`'s top order token already combines both on one
element: the browser's `click` event and this repo's own `window.pointermove`/`pointerup` drag
listeners are independent systems reacting to the same underlying pointer events, so a genuine click
(press, release, no meaningful travel) still fires `onClick` even though the pointer-down also armed
`uiStore.drag`. This repo has no react-three-fiber component-render test harness (confirmed while
building this stream — every existing `scene/**` test exercises pure, three-independent logic, never
a mounted `<mesh>`), so this claim is verified by the established pattern, not by a new test; the
regression proof for "mock mode stays inert" is the existing `baseMarkerAssets`/`baseMarkerGeometry`/
`baseMarkerOwner` test files passing **unmodified**.

**No pre-drop highlight ring specific to LiftBase, and that is a deliberate scope call, not an
oversight.** `AreaMarkers.tsx`'s per-area glow (§12.4.3) is driven by two precomputed hooks,
`useBuildDropHighlight`/`useUnitDropHighlight`; a third, `useLiftBaseDropHighlight`, was not added.
A base drag still gets baseline feedback for free: `DragLayer.tsx`'s own single-nearest-target ring
(`highlightId`, computed by `useDragToken`'s hit-test, kind-agnostic) already renders under the
cursor for **any** scene-native drag, including `'base'` — the same level of feedback a `'unitGroup'`
drag had before A3 added the all-legal-areas-at-once highlight. Given `LiftBase`'s own documented low
value (doc 04 §3.4: "Terran-only and rare … the lowest value of the four built ones"), matching A3's
richer highlight was judged not worth a fourth hook for this iteration.

### 12.5 The confirm handoff (`src/live/confirmHandoff.ts`)

A map gesture that resolves to an editable-aspect command (currently only `BuildUnit`) has nowhere
honest to go except the console's existing `ConfirmSend` + editor stack (`PaymentEditor` et al.) —
duplicating that flow client-side would be exactly the kind of second implementation the repo
avoids.

> **Narrowed by Iteration 6, Stream B.** `Retreat` also carries an editable aspect
> (`editable: ['unitList']`) and used to be the second command that would have arrived here — but
> a *console redirect* is now against the direction (Iteration 6 README §5, decision 5), so
> `submitAndReport` intercepts `Retreat` ahead of this handoff and opens the in-HUD
> `live/hud/RetreatPicker` instead (§12.4.8). This mailbox is unchanged and still serves
> `BuildUnit`; the general principle it encodes — *never build a second payment/set editor* — is
> also unchanged, because the picker reuses core's own pure editor functions rather than
> re-implementing them.

- **The mailbox**: `consoleStore` gained one field at the extension point Phase 2's own frozen-shape
  comment marked — `pendingConfirm: Command | null` + `setPendingConfirm` — deliberately **not**
  menu-navigation state (`DoMenu`'s `menuReducer` stays component-local, Phase 2's original
  decision); it's a one-shot imperative channel.
- **`openConfirmFor(cmd)`** (`src/live/confirmHandoff.ts`) is the whole handoff: sets the mailbox and
  ensures the panel is open (`useConsoleStore.setState({ open: true })`) — the one `live → console`
  import the boundary allows (`consoleStore` directly, no `connectionConfig` needed here).
- **`ConsolePanel.tsx`** subscribes to `pendingConfirm` becoming non-null and flips its
  component-local `activeTab` to `'actions'` itself, rather than lifting tab state into the store.
- **`DoMenu.tsx`** consumes the mailbox: when set, it renders the *same* `ConfirmSend` screen a
  menu-selected leaf would (`screen.kind === 'confirm'`), tagged with `source: 'menu' | 'mailbox'`
  that decides only where a *resolved* confirm returns to — back into the navigated menu tree for a
  `'menu'`-sourced leaf, or to the idle `'button'` screen for a `'mailbox'`-sourced one (clearing the
  mailbox on send-success **and** on back/cancel/rejection, never left dangling). A payment-bearing
  mailbox command opens `PaymentEditor` on Edit exactly like a plain menu leaf would
  (`autoEdit: false` — the server already supplied a canonical payment; this isn't a collapsed
  combinatorial count to pre-select from).

This gives `BuildUnit`, and any future payment/set-bearing map gesture, the full existing editor
stack — `PaymentEditor` with worker-availability + cost hints included — with zero duplicated flow
logic. `confirmHandoff.test.ts` proves the mailbox→panel-open→confirm-render→clear-on-send/back
round trip against a fake session.

### 12.6 The import-boundary architecture

The wire contract (`sc-console/core`) has exactly two well-known consumers: `src/console/**` (Phase
2) and `src/live/**` (Phase 3). Everything else reaches the bridge only through a narrow,
non-core-typed surface:

```
 scene/**, hud/**  (map/HUD components — never import sc-console/core)
        │
        │  liveGestures.ts / liveReact.ts / live/hud/* (the ONLY surface scene/hud touch)
        ▼
      live/**  ────────────────►  sc-console/core   (projection, bridge, session)
        │
        │  consoleStore / connectionConfig ONLY (never sessionWiring/sessionActions/
        │  ConsoleProvider/DoMenu/etc.)
        ▼
     console/**  ────────────────►  sc-console/core   (Phase 2's seam, unchanged)
```

The rules, each enforced by a scanning test:

- **`live/**` → `console/**` is allowed only through `consoleStore` or `connectionConfig`** — never
  `sessionWiring`/`sessionActions`/`ConsoleProvider`/`DoMenu`/etc. (`src/live/importBoundary.test.ts`,
  rule 1). The arrow is `live → console`, never the reverse.
- **`console/**` never imports `live/**` at all** (`src/console/importBoundary.test.ts` has no
  `live/**` allowance whatsoever — verified with a grep pass while researching this doc: the only
  `live/` mentions under `src/console/**` are inside comments, never an actual `import`).
- **`live/**` never imports `scene/**` or `hud/**`** (that traffic runs the other way —
  `importBoundary.test.ts` rule 2).
- **`scene/**` and `hud/**` never import `sc-console/core` directly** — the phase-wide rule
  `src/live/importBoundary.test.ts`'s second `describe` block asserts across both trees; they may
  only reach the bridge through `liveGestures.ts`/`liveReact.ts`/`live/hud/*` (an *allowed*, new
  `scene/hud → live` edge Phase 3 introduces) or the projected `gameStore` shape.
- **No second wire mirror**: the cross-repo drift alarm (`ui-console`'s `wireManifest.test.ts`)
  stays `ui-console`'s; `ui-browser` still adds none of its own — the projection consumes `core`
  types only.

### 12.7 Live-mode policies on existing surfaces

Small, targeted touches so live data renders honestly on existing chrome — none of them a redesign:

- **`TopBar.tsx`**: the `Phase` union's new `'SETUP'`/`'GAME_OVER'` values would otherwise make every
  phase-strip slot go dark with no "active" tab (reading as broken, not intentional). `TopBar`
  renders a small non-tab status label instead — "Setup" / "Game Over" — while either is current,
  rather than pretending they're a 4th/5th selectable round-phase tab; the 3-phase strip
  (`PLANNING`/`EXECUTION`/`REGROUPING`) is unchanged for the phases it always covered.
- **`ResourceModal.tsx`**: per the load-bearing fact that **no standalone worker-placement command
  exists** (workers move only as the `payment` map inside `BuildWorkers`/`BuildTransport`/
  `BuildUnit`/`BuildBase`/`PurchaseBuildingOrModule`), the modal becomes **read-only** in live mode —
  `resourceModalPolicy.ts`'s `resourceModalDndDisabled(isLive)` gates both the worker drag source
  (`DraggableWorker`'s `disabled` prop) and the snap-target registration (`useSnapTarget`'s new
  `disabled` parameter, defaulting `false` so every other call site is unaffected). Per-card
  `workersPlaced` still renders exactly as projected; a footer hint
  (`RESOURCE_MODAL_LIVE_HINT`) reads *"workers are assigned when paying for builds — see the
  console's payment step."* Mock mode is untouched (`dndDisabled` is `false`, same as before this
  policy existed). The compact `ResourceSummaryPanel` needed no change — it was already truthful.
- **Route markers**: not draggable in live mode (§12.2's `routeMarkers` projection note) — there is
  no move-transport command. `liveGestures.ts`'s `routeMarkerDraggable()` gates the drag-start;
  mock mode keeps the existing placeholder-token drag. **[Live-testing bug fix]** A transport whose
  wire route resolves to a z-axis snap id (`RouteMarkerState.routeId` starting `zaxis-`) simply
  doesn't render, in either mode: `routes.ts`'s `routeSnappoints`/`routeMarkerWorldPosition` only
  ever resolve NORMAL-route ids (the z-axis half-disc marker that used to render such a route's
  own snappoint is gone, see §12.2.1), and `RouteMarkers.tsx` already null-checks
  `routeMarkerWorldPosition`'s result before rendering — no code change was needed there, it
  degrades honestly by construction.
- **`BuildableUnits.tsx`**: live-mode tiles render the projected race roster (unchanged data path)
  with a new draggable-vs-inert affordance (§12.4.6) driven by `useBuildableNow` — presence-check
  only, never rule math.
- **`Card.tsx`/`cardFace.ts`**: the placeholder-face policy (§12.2.4) applies uniformly to hand
  cards, event cards in play, and the discard pile — every consumer of `<Card>` already goes through
  one component, so this needed no per-consumer change.
- **`ConnectBar.tsx`**: gained the "map: live" checkbox (§12.3.3) as persistent chrome.

### 12.8 Tests

| Test | Proves |
|---|---|
| `src/live/projection/planetIdMap.test.ts` | All 12 engine planets resolve; directions + `areaCount` match `PLANET_MANIFEST` per entry — pins SIDE↔DIR forever |
| `src/live/projection/galaxyLayout.test.ts` | Direction-arithmetic 4-cycle; the `rotationY` sign proven against `AreaMarkers.tsx`'s `rotateY`; hand-built placement cases |
| `src/live/projection/galaxyLayout.golden.test.ts` | The recorded real-Setup fixture lays out fully placed, collision-free, facing-consistent — the M0 spike's permanent exit criterion |
| `src/live/projection/projectView.test.ts` | Top-level fields, players, planets/orders/units/base, `ProjectionIndex` round-trips, route markers from transports, local-player projection, resource cards (incl. real per-`(planet,area)` art + `depleted` variant selection, live-testing bug fix), `resourceSummary` (documented deviation), phase mapping & degradation; **[sc-boardgame/ui-browser#9]** each card's `depletionState` matches the wire depletion cell it was read from, `undefined` when the planet's depletion array has no entry for that area |
| `src/live/projection/cardArtManifest.test.ts` | [Live-testing bug fix] `combatCardArt`/`isCombatCardLeader`; the manifest's ordinal↔printedName convention matches on-disk source files per leader; `public/assets/cards/combat/<leader>/<n>.jpg` exist (run `npm run prep-assets`) |
| `src/live/projection/resourceArtManifest.test.ts` | [Live-testing bug fix] `resourceArtSlug`/`resourceArtPath`/`resourceCardArt`; no duplicate `(planetId, areaIndex)` keys; every entry is a real `PLANET_MANIFEST` id (no station/manifest-only extras); on-disk source + copied public files exist |
| `src/live/projection/projectCatalog.test.ts` | Units/planets/cards mapping; `MINERAL→crystal`; combat-card `art` resolution via `factionCardPool` → leader → `cardArtManifest` (live-testing bug fix), a Technology card sharing the same pool never resolving art; the placeholder-art policy for everything else (no `art` ⇒ `undefined`, never guessed) |
| `src/live/liveMode.test.ts` | `isLiveMode`'s truth table; agreement with `sessionWiring.liveMapWantsView` (the cross-check standing in for the forbidden import) |
| `src/live/SessionEngineClient.test.ts` | `getCatalog`/`getView` project correctly against a fake session and feed `liveStore`; the three vestigial members are inert |
| `src/live/liveWiring.test.ts` | Initial pickup of an already-live session; the ongoing re-seed loop (viewSeq-triggered, coalesced); the legal-command cache refresh |
| `src/live/liveStore.test.ts` | Initial shape; `setProjection`/`setLegal`/`clear` |
| `src/live/commandBridge.test.ts` | Every matcher against hand-built legal sets + a `ProjectionIndex` fixture; `resolveRevealOrderPlanet`; `buildableUnitDefIds`; `commandTypeNeedsConfirm`; `submitDirect`'s three outcomes; **(Iteration 4)** a `withPayment`-substituted `BuildUnit` differs from the offered candidate ONLY in `payment` — the "select, never construct" proof; **[sc-boardgame/ui-browser#9]** `SubmitOutcome.ok`'s optional `spent` field, absent for every non-construction gesture; a verification pass pins `matchBuildUnitDrop`/`buildableUnitDefIds` reporting a zero-cost-after-discount candidate as buildable, identically to an ordinary one |
| `src/live/liveGestures.test.ts` | The live-mode gate; `liveAcceptsUnitDrop`'s hot-path (no fetch); `liveAcceptsBuildDrop`/`submitBuildDrop`; `submitChosen` routing a `needsConfirm` command to the mailbox; **(Iteration 4, item 5)** `submitBuildPlacement` — 0 candidates → error without submitting; exactly 1 → submits `withPayment(candidate, staged)`; a rejection is both returned to the caller AND toasted; **[sc-boardgame/ui-browser#9]** all five parking-space submit functions route a >1-candidate case through `selectConstructionPayment` first, falling back to the chooser only when the discount flag alone doesn't explain the multiplicity |
| `src/live/buildDrop.test.ts` | `handleBuildUnitDrop`'s release hit-test against registered drop targets; **(Iteration 4, item 5)** `resolveBuildPlacementTarget` — nearest accepting target, a radius miss, no camera mounted, and the returned target's descriptive `uiPlanetId`/`areaIndex`/`ground` fields |
| `src/live/paymentClassification.test.ts` | **[sc-boardgame/ui-browser#9, NEW]** `classifyStaging` maps a `ResourceCardState` + a staged amount to `sc-console/core`'s `classifyPayment` outcome; the `isDefault` → `PermanentResourceId` stand-in is exercised for both synthetic default-header cards |
| `src/live/confirmHandoff.test.ts` | `openConfirmFor` sets the mailbox + opens the panel |
| `src/live/hud/chooserStore.test.ts` | Open/close request-state transitions |
| `src/live/hud/liveToasts.test.ts` | `toastLinesForOutcome`'s three branches; the capped toast queue |
| `src/live/importBoundary.test.ts` | Both boundary rules (§12.6) + the phase-wide scene/hud-never-imports-core rule |
| `src/console/consoleStore.test.ts` (extended) | `mapLive` persistence; `pendingConfirm` mailbox set/clear |
| `src/console/sessionWiring.test.ts` (extended) | The widened view-refresh gate (panel ∨ live map) |
| `src/console/connectionConfig.test.ts` (extended) | `mapLive?` tolerant load/save |
| `src/hud/common/cardFace.test.ts` | Art-present vs. placeholder-face decision |
| `src/hud/bottom/resourceModalPolicy.test.ts` | Originally `resourceModalDndDisabled`'s gate + hint string; **(Iteration 4, item 1)** superseded by `resourceModalMode(isLive, buildOpen)`'s full 4-cell `mock`/`staging`/`readonly` table + both hint strings — see [`13-build-modal.md`](./13-build-modal.md) and [`08-deviations.md`](./08-deviations.md) |

Every existing scene/DnD/console suite from Phase 2 stays green, unmodified except where a test's
own "extends" note above applies — the strongest regression net for mock mode.

### 12.9 Acceptance, mapped to the prompt

> *"Hookup existing UI elements … interact with ui elements to execute commands where the ui
> already supports it … use the console application as the same interface … possible to use both."*

1. **Both surfaces, one game**: one `GameSession`, one SSE stream, one legal-commands authority
   (§12.3) — any legal action taken in the console is reflected on the map within one view refetch
   (§12.3.4), and vice versa.
2. **Existing elements act**: unit tokens (drag = Move/Transport), order stacks (click = reveal,
   chooser = execute/event-card), planets (Planning popover = PlaceOrder; Setup area click =
   PlaceBase), buildable-unit tiles (drag = BuildUnit via console payment confirm) — every one an
   element that existed before Phase 3 (§12.4).
3. **Console as the shared interface**: every map gesture that needs editing/confirmation lands in
   the console's own `ConfirmSend`/editor flow (§12.5); the chooser's persistent last row is
   "open in console ▸".
4. **No client rulebook**: legality is *only* ever "does a legal command match" (§12.4's header
   comment states this as the one non-negotiable); rejections render server text via
   `formatRejection`.
5. **Mock intact**: with no connection (or the toggle off), the app is behaviorally identical to
   Phase 2 — the full pre-existing suite passes unmodified, plus 721 tests total.

### 12.10 Deviations from the plan (and why)

| Plan said | As-built | Rationale |
|---|---|---|
| A real `EngineClient` backed by the session, routing commands through `sendCommand`/`getLegalCommands` | `EngineClient` stays the view/catalog seam **only**; commands go through `commandBridge.ts`, which talks `core` types directly | The ui `Command` envelope is a lossy placeholder; forcing typed wire commands through it would add translation for zero benefit (§12.3.2) |
| `matchBuildUnitDrop(legal, index, gesture)` | `matchBuildUnitDrop(legal, wireView, gesture)` | `BuildUnit` carries no `planet` field; only `topFrame(view).planet` (the open `BuildFrame`) disambiguates which planet's area-indices apply (§12.4) |
| A small hand-authored table for `resolveRevealOrderPlanet`, preferring a `core` barrel addition | **Superseded, engine commit `bf6039b`.** Never built as a table at all — two attempts at a local reconstruction were tried and reverted (doc .../iteration5/07 §B2), and the interim console-side answer was an honest "this list isn't planet-scoped" chooser warning, not a resolver. The engine later removed the need for any join: `RevealOrder` now names only the `planet`, so `matchRevealOrder` is a plain structural filter, same shape as every other planet-targeted matcher | The barrel question is moot — there is no type↔planet join left to resolve, client-side or barrel-side |
| One-drag-semantics and optimistic-vs-reseed left as "implementer's choice, pick one" | One drag = one unit; **no optimism** — submit and let the re-seed move the token | A documented decision, not a gap — see §12.4.1/§12.4.2 |
| `CommandChooser` reuses `common/Modal.tsx` conventions/pop layer | Self-contained popover under `src/live/hud/`, not reusing `Modal` | The `live → hud` import edge is forbidden by the boundary (§12.6); `Modal` also auto-closes on any outside click/Escape, which the chooser does want (unlike the console panel), so the divergence is intentional either way |
| A generic `useLiveAccepts()` hook from `src/live/` | Split into plain `getState()`-reading functions (`liveGestures.ts`, no React) plus separate reactive hooks (`liveReact.ts`) | Keeps the hot-path `accepts` predicate allocation-free and Fast-Refresh-clean (a file that exports only hooks) |
| Multi-unit drag batching | Not built — the documented one-unit-per-drag baseline stands | Marked stretch (§12.4.1); see [`10-known-limitations.md`](./10-known-limitations.md) |
| Resource-modal DnD as a live `PaymentEditor` front-end | **Partially addressed, Iteration 4** — read-only remains the mode when no build is being composed; a NEW third mode (`'staging'`, `resourceModalPolicy.ts`) lets the modal drive `buildStagingStore` (a client-local staged-worker map) whenever the build overlay is open, and the parking→map placement's payment is composed from it. This is NOT the originally-sketched "front-end for a live `PaymentEditor`" — it's a separate staging map, not `PaymentEditor`'s own state, and it feeds only the ONE parking→map gesture (§12.4.6), not the console's general editable-command flow | Building the originally-sketched version still needs `PaymentEditor`'s state lifted out of its component scope; the confirm-handoff mailbox (§12.5) still leaves room for that later. See [`13-build-modal.md`](./13-build-modal.md) and [`08-deviations.md`](./08-deviations.md) |
| DoMenu's legal-cache and `liveStore.legal` unified into one cache | Kept as two separate caches | `DoMenu` must keep working with the map in mock mode; unifying is a noted, cheap, deliberately-deferred cleanup |
| `resourceSummary` server-computed | Computed in the projection (`projectView.ts`), documented inline as a deviation from "the UI never computes aggregates" | The wire view has no server-side summary yet; the projection is the one client-side stand-in until it does |
| **[Iteration 4]** A `BuildUnit` with an editable payment always routes through `openConfirmFor` | The parking→map placement (§12.4.6) submits directly via `submitDirect`, bypassing `openConfirmFor` for this ONE gesture | The player already composed the payment on the map (dragging workers onto resource cards); routing through the console would ask the same question twice. Every OTHER editable command, including the original `BuildableUnits`-tile drop, is unaffected — see [`08-deviations.md`](./08-deviations.md) |
| **[Iteration 4]** Every area drop commits through the target's own `DropTarget.onDrop` | The parking→map placement resolves via `resolveBuildPlacementTarget` (returns the resolution) instead of `handleBuildUnitDrop` (invokes `onDrop`) — committed by `hud/build/placementDrag.ts`, outside `AreaMarkers`' `onDrop` entirely | The gesture must `await` an outcome and roll back on rejection, which `onDrop: (payload) => void` cannot express; changing that signature for every existing caller wasn't justified by one new one — see §12.4.6, [`08-deviations.md`](./08-deviations.md), and the hookup guide §3.7 |

### 12.11 Live-testing defect fixes found after Iteration 5's own live-verification pass

Not a numbered iteration — interim fixes on the same `feat/iteration5` branch (some landing before,
some after `docs: bring summarization.md and the as-built docs current with Iteration 5`, `b706bb3`,
narrated together here since none of them made it into that doc pass). Every one below was reported
from, or independently found by, driving a real two-seat game against a real server.

#### 12.11.1 The legal-command cache didn't know which SEAT it was cached for

Reported as: "now completely unable to click planets to place orders", drag-and-drop from the
parking space not working ("via the console it works"), "'Next step' is greyed out", the Building
modal showing no buildings/modules. One root cause: `legal-commands` is answered **per seat** — the
server redacts it to the bearer token's seat, and in a turn-based phase exactly one seat is offered
anything at all. `liveStore`'s cache (`legal`/`legalSeq`) refreshed only when `consoleStore.lastSeq
> legalSeq` — keyed on the event sequence ALONE, with no record of *which seat* the cached set had
been fetched for. In a hotseat session this fails in the most damaging way: a seat submits a command
at `seq 94`, the cache refetches `legal` **as that seat** and caches `[]` (it's no longer their
turn) at `legalSeq = 94`; hotseat then switches the active seat; the view re-fetches and
`viewSeq` moves, but `lastSeq (94) > legalSeq (94)` is now false, so nothing ever refetches `legal`
for the NEW seat — the map is the new seat's, but `liveStore.legal` is still the empty set fetched
for the old one, and stays that way until some unrelated later event happens to push `lastSeq` past
94 while the right seat is active. The console panel's own `DoMenu` — a separate fetch, re-run on
every seat change — was unaffected, which is why "via the console it works" was the reported shape
of the bug.

Fix: a new pure module, `src/live/legalCache.ts`, adds the missing dimension — the cache now also
records the seat it was fetched for, and a seat change is a refetch trigger in its own right, never
something a sequence number alone can stand in for. `liveStore` gained `legalSeat`; `liveWiring.ts`
consults `legalCache.ts`'s rule instead of a bare seq comparison, and discards a late response for a
seat that is no longer active.

#### 12.11.2 Order reveal-flip timing, and a stale-response race that could vanish a placed planet

Two independent render-timing defects, fixed together (branch `fix/iter5-render`):

- **The reveal-flip animation played on execute, not on reveal** — backwards from intent (revealing
  a face-down order is the moment it turns face-up; executing an already-revealed order shouldn't
  flip it again). `OrderSlots.tsx`'s flip fires on a slot's `kind` transitioning from `'unknown'` to
  a revealed kind, and that kind used to come only from `projectView.ts`'s `revealedSlotKinds()`,
  which had exactly one way to learn a face-down order's type pre-execute:
  `ExecutionFrame.revealed` — a bare `OrderId` with no planet field, so it couldn't be matched to a
  slot at reveal time and only resolved once `BuildFrame`/`MobilizeFrame` appeared post-execute. New
  `src/live/projection/orderRevealSignal.ts` derives a per-planet reveal signal from the event
  stream itself (the `OrderRevealed` event does carry the planet) so the reveal — not the execute —
  is the moment the kind becomes knowable.
- **A newly placed planet could vanish until another placement nudged the view again.**
  `GameSession.view()` has no in-flight de-dup, and `sessionWiring.ts`'s `scheduleViewRefresh` reset
  its in-flight guard before its own network call resolved — so two overlapping refreshes (an
  ordinary occurrence; Setup permits concurrent seat actions over one shared broadcast SSE stream)
  could each fire a real fetch, and whichever HTTP response landed LAST won, regardless of which one
  reflected newer server state. A slower response for an older `viewSeq` could silently overwrite
  `consoleStore.view`/`viewSeq` back to a snapshot missing the planet just placed. Fixed by making
  `liveWiring.ts`'s `wireLive` monotonic in `viewSeq`: it now only ever re-projects/re-seeds a
  `viewSeq` strictly greater than the highest one already applied, tracked synchronously inside its
  own closure, so a late-arriving stale response is rejected the instant it lands rather than
  clobbering `gameStore`.

#### 12.11.3 The post-reveal execute / take-event-card chooser (also referred to in its own commit as "defect #6" — an informal live-testing tally not otherwise committed to this repo)

Reported as: "after an order has been revealed, clicking it again should show a dropdown modal with
execute or take event card options." `orderStackActionable`'s `follow` branch and
`matchRevealedFollowUp` already existed and were already correct — what stopped the affordance from
appearing at all was §12.11.1's seat-blind legal cache: with a stale or foreign `legal` set,
`matchRevealedFollowUp` found nothing to offer, so the top token was never even marked clickable.
Once the cache fix above landed, this "defect" turned out to need no further gesture-matching work —
verified against a running server that the branch's two preconditions really do hold post-reveal
(the revealed order's token is not popped from `orderStacks`, and `RevealOrder` is gone from `legal`
once used, so the `reveal` branch correctly falls through to `follow` instead of re-submitting a
reveal). `src/live/liveGestures.ts` gained the direct test coverage this path had been missing:
both follow-ups legal → the chooser carries both, exactly as the server offered them; exactly one
legal → direct submit, no chooser; inert on a planet the viewer's top token doesn't own or once the
reveal is no longer pending; a still-legal `RevealOrder` for the same planet wins over the follow-up.

#### 12.11.4 Unit-area labels went silently inert — `view` never reached three `LabelCtx` call sites

A verification pass (prompted by a bug report that turned out to be three commits stale) drove a
real game to check whether two previously-reported "still broken" defects were actually still
broken. One, a `PlacePlanet` attach-side label bug, was confirmed genuinely fixed. The other — unit
labels should name their own area (`Zergling #1 a1`) — was fixed in the sibling `sc-console/core`
but was **still broken here**: every one of this repo's three `LabelCtx` construction sites —
`console/DoMenu.tsx`'s `fetchAndBuild`, `console/ConfirmSend.tsx`'s confirm screen, and
`live/liveGestures.ts`'s `liveLabelCtx` — omitted the optional `view` field `labelCommand` needs to
resolve a unit's area, so the suffix silently never rendered at any of the three real call sites
even though the underlying `core` function had already been fixed to produce it. All three now
thread `view` through.

#### 12.11.5 A stale reveal signal painting a freshly placed order — a regression in §12.11.2's own fix

Reported from real play: an order placed in the Planning phase on a planet that had, at some past
point, had a DIFFERENT order revealed on it rendered as *already revealed*, and wearing the wrong
(previous) order's type — "I was just placing an order on abaddon in the planning phase and it was
immediately revealed (as build order, even though it was a research order)... this is specific to
some planets." A second symptom from the same session — clicking an order to reveal it still didn't
play the flip, only executing it did — was the same bug from the other side.

Root cause: §12.11.2's `orderRevealSignal.ts` derived a per-planet map of the newest
`OrderRevealed` event and let it ASSERT revealed-ness whenever the wire view's own `kind` was still
`'unknown'`. The event tail only ever grows and nothing ever retired an entry, so a planet that had
EVER had an order revealed on it kept that signal forever — a brand-new face-down order placed
there inherited the stale signal (and the stale order's type), and because the kind then resolved at
PLACEMENT instead of reveal, `OrderSlots.tsx`'s "unknown → revealed" flip trigger was already spent
by the time the player actually clicked reveal, regressing the flip back to firing at execute.

The fix inverts the polarity: the event's only job is to name WHICH PLANET a reveal happened on;
whether anything is currently revealed is decided by the VIEW alone.
`pendingRevealFromView(wire)` reads the view's own open reveal (`ExecutionFrame.revealed`, or
`null` — there is no `ExecutionFrame` outside the Execution Phase, so nothing can render revealed
during Planning by construction, not by a check that could be wrong). `effectiveOrderKind` grants a
reveal only when the view's pending reveal AND the planet's live signal agree with each other and
with the slot's owner, re-evaluated against the live view every time — so a signal cannot outlive
its order. `liveOrderRevealSignals` also now RETIRES a planet's signal on `OrderPlaced` (the
reported gesture), `PreemptiveActionUsed`/`UnexpectedActionUsed` (M11.6's bonus placements),
`OrderReturned`, and a whole-map clear on `PlanningPhaseBegan` (a new round, and a new game's first
round over a persisted event tail) and `GameEnded`. Separately, `projectView.ts` had resolved an
executing order's planet from `BuildFrame`/`MobilizeFrame` only; it now also recognizes
`ResearchFrame` (the engine does push one, via `ResearchApplier`), which is what makes "execute does
not re-flip" hold for a Research order specifically, not just Build/Mobilize.

Live-verified against a real two-player game over HTTP (screenshots and a 34-frame, 53fps CDP
screencast of the reveal flip under `docs/agents/tasks/iteration5/order-reveal-regression/`): a
Research order placed on a planet whose event tail still held a revealed Build order stays
FACE-DOWN through Planning, flips on reveal, and does not re-flip on execute.

### 12.12 The event-card targeting layer (Iteration 12)

**Status: landed, M0–M9, see [`16-event-cards.md`](./16-event-cards.md) for the tray/classifier
machinery this extends.** The maintainer's complaint about the merged iteration-11 build was
specific — *"there is an event card that destroys all transports on a route — I don't want to
select the route in the buttonarea, I want to click the route on the map!!"* (Stellar Maelstrom) —
but the fix generalizes past that one card: **every offered resolution that names a board thing is
now pointed at on the board, and the button area is left for genuine confirmations and
abstentions.** The plan is `docs/agents/tasks/iteration12/` (README plus 01–07); where the plan and
the shipped code disagree, this section documents the difference and the code wins.

#### 12.12.1 The projection: 13 wire cases, one switch, no card names

`src/live/eventCardTargets.ts` is the whole classifier: a pure function,
`projectResolutionTarget(res: EventCardResolution): EventCardTarget[] | null`, switching on the wire
`EventCardResolution['@kind']` — all 13 variants (`ui-console/src/core/model/commands.ts:71-93`) —
and nothing else. No design name appears anywhere in the file, so a future card built from an
existing resolution kind is contextual for free, and the module cannot rot into a client-side
rulebook the way a 38-row card→gesture table would.

| `@kind` | `EventCardTarget` |
|---|---|
| `GainUnitsChoice` | `{kind:'area', planet, areaIndex}` |
| `DepleteAreasChoice` | one `area` per entry; `areas: []` ⇒ `[{kind:'none'}]` (the "deplete nothing" abstention) |
| `UndepleteAreaChoice` | `area === null ? [{kind:'none'}] : [{area}]` |
| `ChooseRouteChoice` | `{kind:'route', route}` |
| `GainTransportsChoice` | one `route` per entry |
| `RelocateTransportsChoice` | `{kind:'transportMoves', moves}` |
| `SwapZAxisRouteEndpointsChoice` | two `{kind:'routeEnd', route, majorEnd}` |
| `RelocateUnitsChoice` | `{kind:'unitsToArea', units, planet, areaIndex}` |
| `ChooseOpponentsEventCardChoice` / `ExecuteAnotherEventCardChoice` | `{kind:'inPlayCard', card}` |
| `GainConquestPointChoice` | `{kind:'none'}` |
| `PurchaseTechnologyChoice` / `PurchaseBuildingOrModuleChoice` | `{kind:'overlay'}` (the already-shipped Build overlay handoff) |

Two properties, both load-bearing and both tested: **`null` is the only fail-safe, never `[]`.** An
unrecognised `@kind` returns `null`, which the classifier degrades to the pre-existing
`{kind:'unsupported'}` + console path — the same fail-closed polarity `needsResolutionEditor
(undefined) === true` already forced on this codebase once, mirrored deliberately rather than
re-learned. Returning `[]` would silently read as "no targets ⇒ show a confirm button," the
opposite of what an abstention (a real, offered option with no board referent) means. **A non-`null`
result is never empty** — an abstention always projects to `[{kind:'none'}]`, never to nothing.

#### 12.12.2 `WIRED_TARGET_KINDS` — the sequencing device that keeps a classifier ahead of its own wiring safe

The obvious build order — "classify everything, then wire each target kind on the map" — has a hole
in the middle: the moment the classifier starts returning `{kind:'target'}` for a kind whose map
wiring has not landed yet, that design stops rendering a button and the player can do nothing with
it at all. A half-wired board is worse than the button list it replaces.

`src/live/eventCardTargets.ts` exports one `Set`:

```ts
export const WIRED_TARGET_KINDS: ReadonlySet<EventCardBoardTargetKind> = new Set([
  'area', 'route', 'inPlayCard', 'unitsToArea', 'transportMoves', 'routeEnd',
])
```

`eventCardPlay.ts`'s classifier only emits `{kind:'target', targetKind, ...}` for a kind present in
this set; every other projected kind falls through to the pre-iteration-12 `pick`/`handoff`/
`unsupported` behaviour, unchanged. **Each wiring milestone adds exactly one entry, in the same
commit as the map wiring it names** — M2 added `'area'`, M3 added `'route'`, M5 added `'inPlayCard'`,
M7 added `'unitsToArea'`. This is also why M1 — the milestone that added the whole targeting layer,
the plan shapes, the compose store, and the branch-label module — shipped as a byte-identical no-op
on screen: it landed with the set empty, so every pre-existing `eventCardPlay` test passed
unmodified, this repo's own proof-of-faithful-extraction idiom. The set is the single fact deciding
both "is this kind classified as a target" and "can the board actually receive it," so the two can
never drift into a kind that is classified but has nowhere to land (hazard H2, the exact class of
defect iteration 11's M3×M7 merge produced from the other direction — two surfaces for one `legal`
fact instead of zero).

`'transportMoves'` is one target kind serving two different milestones: `GainTransportsChoice`
projects to `'route'` (wired since M3, reused by M9's staging-tile gain), while
`RelocateTransportsChoice` projects to `'transportMoves'` itself, added by M10's
relocate-existing-transports drag.

**CORRECTION (M11, as built) to an earlier version of this section**, which said `'routeEnd'`
(`SwapZAxisRouteEndpointsChoice`, Navigation Error) *"was never added — that milestone was cut."*
The maintainer asked for it after the fact and **M11 shipped**: `'routeEnd'` is in the set, and
unlike M7's and M10's entries it is genuinely load-bearing rather than documentation — see §12.12.6
below and the (now closed) row in [`10-known-limitations.md`](./10-known-limitations.md).

#### 12.12.3 The map wiring points

| Where | What was added |
|---|---|
| `src/scene/map/AreaMarkers.tsx` | one more handler in the existing live-mode `onAreaClick` chain (alongside `handleSetupAreaClick`); `highlight` gains one more disjunct |
| `src/scene/map/RouteMarkers.tsx` | a live-mode `onClick` + a larger invisible pick disc (`ROUTE_PICK_RADIUS = ROUTE_MARKER_RADIUS * 2.5`, `src/scene/sceneConstants.ts`) on `RouteSnapRing`, so a route is comfortably clickable at default zoom — **unverified against a running game**, see [`10-known-limitations.md`](./10-known-limitations.md) |
| `src/hud/event/OpponentPlayAreaPicker.tsx` | new — R-A's per-player grouped picker for `'inPlayCard'` targets, a sibling of `EventCardTray.tsx`, not a variant of it (their selection semantics differ: the tray toggles a selection that drives a plan, the picker submits on click) |
| `src/live/liveGestures.ts` | `UNIT_DROP_MATCHERS` gained a fourth, last entry (`matchRelocateUnitsDrop`) for `'unitsToArea'` |
| `src/hud/event/EventCardStaging.tsx` | generalized from unit tiles only to unit-or-transport tiles, for M9's transport gain |

Every new click handler follows this repo's standing H-N1 discipline: `stopPropagation` on both
`onPointerDown` and `onClick`, `onClick` stopping it as its first statement — otherwise the click
also reaches `AreaMarkers`' `PlaceOrder` submit or `Planet.tsx`'s click-to-focus, the same mistake
`BattleAreaMarker`/`RetreatDestinationMarkers`/`CloakWithdrawalDestinationMarkers` already
document.

#### 12.12.4 The one-function property, its fourth instance

`src/live/eventCardTargeting.ts` is the impure-but-synchronous read layer between the pure
classifier and the map — `activeEventCardTargets()` reads `legal` and the tray's selection off
`useLiveStore`/`useEventCardPlayStore` at call time, never cached, and a family of one-line
predicates (`eventCardAcceptsAreaClick`, `eventCardAcceptsRouteClick`,
`eventCardAcceptsInPlayCard`, …) wrap it. **Both the ring/marker highlight and the click/drop
acceptance call the exact same predicate** — [`ui-element-hookup-guide.md`](../ui-element-hookup-guide.md)
§5.2's rule, *"one function, so the highlight can never promise a destination the drop then
refuses,"* and this module is its fourth instance (after `unitDropCandidates`,
`liveAcceptsSetupUnitDrop`, `liveAcceptsGrantedUnitDrop`). As everywhere else this property holds,
**no capacity, ownership, adjacency or limit test appears anywhere in this file or downstream of
it** — the engine already crossed every printed option with every eligible board position before
offering it, so "may this go here" is answered entirely by presence in `legal`.

Reading synchronously rather than caching a target list in React state is what keeps a withdrawn
offer's highlight from outliving the offer itself (hazard H7): a re-seed that removes a candidate
from `legal` removes its highlight in the same frame, because there is no intermediate copy of the
target list to go stale.

#### 12.12.5 A note on what M4 and M2 taught this iteration, again

M2 (area clicks submit on the first match) and M4 (the multi-area composer, `compose: {min,max}`)
were each independently correct milestones that contradicted each other once merged — a board click
on a composing card (Refinery Sabotage, Materials Shortage) either submitted a premature partial
answer or matched nothing, because M2's handler never checked whether a `compose` session was
active. The fix (M4b) reads `activeEventCardTargets().compose` synchronously in the same click
handler and branches: an active composition toggles the click into `eventCardComposeStore.picked`
instead of submitting; a non-composing target still submits on the one click, unchanged. This is the
same shape of lesson iteration 11's M3×M7 merge taught (§16.6.3): two milestones can each be correct
alone and still be wrong once both read the same `legal` fact, and the fix is always to join the
paths in one place rather than add a second surface.

#### 12.12.6 Navigation Error (M11) — the two-end pick, and why it needed no new UI vocabulary

The plan sized this milestone 3.5 (against M2 = 1) and described it as *"the most genuinely new
interaction in the plan: a two-step **ordered** pick with a major/minor-end distinction that has no
existing UI vocabulary."* **Reading the engine dissolved most of that**, and the finding is worth
recording because it is the reason the milestone shipped as a wiring pass rather than a new mode:

`SwapZAxisRouteEndpointsChoice` names two ends as `{routeA, routeAMajorEnd, routeB,
routeBMajorEnd}`. Three facts, read out of `rulesEngine`:

* `LegalCommandGenerator.swapZAxisRouteEndpointsChoices` enumerates every **ordered** pair of
  distinct z-axis routes (`for i … for j … if (i == j) continue`) crossed with all four major/minor
  combinations — so the server offers both `(r1, r2)` and `(r2, r1)` itself;
* `EventCardDecider.resolveSwapsZAxisRouteEndpoints` refuses `routeA.equals(routeB)`
  (`RuleId.REGR_BG_140`) and is otherwise **symmetric** in the two slots, as are both of its
  `GAL_BG_110` post-swap guards;
* `RegroupingApplier.applyNavigationRouteEndpointsSwapped` applies the result as two **independent**
  `routes.plus(...)` writes, so `(A, B)` and `(B, A)` produce the identical `GameState`.

**So the player's answer is an unordered pair of route ends on two different routes.** `major`/
`minor` is not a first-pick/second-pick distinction at all — it is a property of *which physical end
of a route was clicked*, and the board already expresses that directly, because a z-axis route
renders **two** snappoints (`zaxis-<planet>-<direction>`, one per end,
`RouteMarkers.tsx`/`routes.ts`'s `zAxisSnappoints`). There was nothing to invent: the two ends were
already distinct clickable things.

Consequences, all of them reductions:

* **No new store state.** `eventCardComposeStore.picked` is an unordered, toggleable set, which is
  exactly the right shape. M11 added no field to it.
* **`compose: {min: 2, max: 2}`**, taken from the **wire type's own arity** (the variant has exactly
  two route/end slots) rather than from a `ResolutionModel` bound — the `swapZAxis` model carries
  neither `max` nor `optional`, because a swap's size is not a design parameter. That is hazard H6
  satisfied in the strongest available way: nothing counts candidates.
* **No new Confirm row.** M4's `ConfirmComposeRow` is already generic over
  `EventCardComposeSession`, so `EventCardOptionsRow.tsx` was not touched by this milestone at all.
* **What the player sees after the first pick** is the whole second half of the interaction: the
  highlight **narrows** to the ends that some offered candidate actually pairs with the pick (plus
  the pick itself, so a repeat click un-picks it). The "two different routes" constraint falls out
  for free — no candidate names one route twice — so it is read off `legal`, never re-derived.
* **The click order never reaches the wire.** `eventCardPlay.ts`'s `matchSwapZAxisSelection` finds
  the offered candidate naming both picked ends (in either slot order) and submits **that
  candidate's own** four field values — "matched, never constructed."

One id subtlety is worth flagging, because it is invisible until the minor end is clicked: a z-axis
route has two snappoints but only **one** entry in `routeIdByUiRoute`/`uiRouteByRouteId` — the
**major** end's (`galaxyLayout.ts` states this on both fields). The minor end's snap id therefore
comes from `index.layout.zAxisRoutes`, which carries both ends' `(uiPlanetId, direction)`, rebuilt
through `galaxyLayout.ts`'s own exported `zAxisSnapId`; which of the two is major is decided by
comparing against `uiRouteByRouteId`, not by array position (that array drops an end whose planet is
unplaced). `eventCardTargeting.ts`'s `uiSnapIdForRouteEnd` is the one place this happens, and no ui
id is ever parsed.

---

[← 11 · Console panel](./11-console-panel.md) · [Overview](../ui-design.md)
