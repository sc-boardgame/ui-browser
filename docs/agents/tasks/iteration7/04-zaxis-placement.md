# 4. The z-axis route — one item, two ends

**Step:** `PLACE_Z_AXIS_ROUTES`. **Command:** `PlaceZAxisRoute { player, majorEnd, minorEnd }`.
**Stream:** B, after doc 03 (shares the staging component and the drop machinery).

---

## 1. Why this one is different

Every other Setup gesture is *one drag → one command*. `PlaceZAxisRoute` names **two** endpoints in
a single command, on two **different** planets (`GAL-BG-110`), and the engine distinguishes the
**major** end (which carries a transport, `MOB-BG-110`) from the **minor** end. One drag cannot
express that.

So the gesture is **two placements, one command**: pick the major end, then the minor end, then the
command is submitted. The staging item stays in the staging area, visibly half-placed, in between.

This is also the gesture most exposed to the endpoint-asymmetry bug fixed in
`sc-boardgame/ui-browser#36` — read that fix's note in `commandBridge.ts`'s `routeTouchesPlanet`
before starting, because the same "the ui id names only the major end" trap is right here.

---

## 2. The gesture

1. Staging shows one `{ kind: 'zaxis' }` item (decision **D5**'s table) while
   `SetupFrame.step === 'PLACE_Z_AXIS_ROUTES'` **and** at least one `PlaceZAxisRoute` is legal
   (the turn signal, decision **D1**).
2. Dragging it highlights every **distinct major endpoint** among the legal candidates — a stub on a
   placed planet, addressed by the existing `zaxis-<uiPlanet>-<Direction>` snap id (the id
   convention is already in the hookup guide's table and already produced by
   `galaxyLayout.zAxisSnapId`).
3. Dropping on one records the major end **locally** (nothing is sent) and re-derives the highlight
   set: now every **minor** endpoint of the candidates whose major end matches the one just chosen.
   `GAL-BG-110` means none of them is on the same planet — that falls out of the filtered candidate
   set, it is not a client-side check.
4. Dropping the second end resolves to exactly one candidate ⇒ submit it verbatim.
   (If more than one candidate survives — it shouldn't, since a `(majorEnd, minorEnd)` pair is the
   command's whole identity — open the shared chooser rather than picking arbitrarily.)
5. Escape / clicking the staging item again clears the half-placed state and returns to step 2.

The half-placed state lives in `src/state/setupPlacementStore.ts` (doc 03's store) as one extra
discrete field: `zAxisMajorEnd: { uiPlanetId: string; direction: Direction } | null`. It is
client-local, cleared on any re-seed that changes the setup step, and is **never** treated as
progress the server knows about.

---

## 3. Highlighting endpoints

The candidates are `PlaceZAxisRoute` commands carrying `RouteEndpoint = { planet, side }` in the
**printed** frame. Convert with `SIDE_TO_DIR` and address the stub with `zAxisSnapId(uiPlanetId,
dir)` — the same id the scene already uses for its stub snap points, so **no new drop-target kind
is needed for the endpoints themselves**; only the payload kind (`'setupZAxis'`) is new.

```ts
// commandBridge.ts
export function matchPlaceZAxisRouteMajor(
  legal: readonly Command[], index: ProjectionIndex,
  gesture: { uiPlanetId: string; direction: Direction },
): GestureMatch
export function matchPlaceZAxisRouteMinor(
  legal: readonly Command[], index: ProjectionIndex,
  gesture: { major: { uiPlanetId: string; direction: Direction }
             minor: { uiPlanetId: string; direction: Direction } },
): GestureMatch
```

Both are plain structural filters over `legal` — endpoint planet id via `index.planetIdMap`, side via
`SIDE_TO_DIR`. Neither knows `GAL-BG-110`, `GAL-BG-120`, or which stubs are free; all of that is
already baked into which candidates the server offered.

A **third** helper, pure and testable, produces the highlight sets:

```ts
// src/live/setupZAxis.ts
export function zAxisMajorEndpoints(legal): { uiPlanetId: string; direction: Direction }[]
export function zAxisMinorEndpointsFor(legal, major): { uiPlanetId: string; direction: Direction }[]
```

Deduplicated (several candidates share a major end), stably ordered.

> **CORRECTION (post-implementation, iteration 7 as-built) — both signatures above are missing a
> parameter.** The shipped functions are `zAxisMajorEndpoints(legal, planetIdMap)` and
> `zAxisMinorEndpointsFor(legal, major, planetIdMap)`. A `planetIdMap: PlanetIdMapping` argument is
> required because `RouteEndpoint.planet` (the wire shape both functions read) is an **engine** id,
> while the return type's `uiPlanetId` is a **UI** id — that conversion needs `planetIdMap.toUi`,
> exactly like every other matcher in `commandBridge.ts` that crosses the same boundary. `src/live/
> setupZAxis.ts`'s own header comment calls this out explicitly as a citation this section left
> implicit, not an instruction to invent an engine-id lookup elsewhere. See
> [`../../design/ui-design/14-setup-phase.md`](../../design/ui-design/14-setup-phase.md) §14.6.

---

## 4. Rendering the half-placed route

While `zAxisMajorEnd` is set, render a distinct marker on that stub — reuse the z-axis marker art the
map already ships (`assets/.../marker/planetary/z-axis/`, already in the prep-assets allowlist and
already colour-assigned by `projection/zAxisColors.ts`) at reduced opacity, so "I have chosen this
end" reads as the same object that will land there.

Do **not** draw a line/arc between the chosen major end and the hovered minor end. The real
z-axis route has no drawn connection on the board (both ends are separate cardboard pieces; the
minor end's "warning" flip is explicitly cosmetic per `rules.md`'s note under `MOB-BG-120`), and
inventing one would teach the wrong mental model.

---

## 5. When nothing is legal — `GAL-BG-120`

"If there are not enough available slots to legally place both ends of a player's z-axis route,
neither end is placed and the route is returned to the box." The engine implements this as: the
whole candidate set is empty on your own turn, and the step advances without you doing anything.

From the client, an empty candidate set is **indistinguishable** from "not your turn" (decision
**D1**). Two consequences:

- Render the staging z-axis item **only** when candidates exist. A player whose route went back in
  the box simply never sees it — honest, if terse.
- Do **not** write a "your z-axis route could not be placed" message. We cannot tell that case from
  "waiting for another player" without a wire field that does not exist, and guessing would be a
  client-side rule (hookup guide §2.5 option 2). If this proves confusing in live verification,
  the fix is an upstream request for a `SetupFrame` field, not a client inference — record it in
  doc 06 §6 rather than papering over it.

---

## 6. Tests

| Test | Asserts |
|---|---|
| `commandBridge.test.ts` | `matchPlaceZAxisRouteMajor` selects every candidate sharing that major end; `…Minor` narrows to exactly one for a full pair; a minor end on the major's own planet never appears (because the server never offered it — assert against a legal set that genuinely omits it, not against a client check) |
| `setupZAxis.test.ts` | `zAxisMajorEndpoints` dedupes; `zAxisMinorEndpointsFor` excludes the major's planet; both stably ordered; empty legal ⇒ empty |
| `setupPlacementStore.test.ts` | `zAxisMajorEnd` clears on a setup-step change; clearing mid-gesture returns to the major-end highlight set |
| `liveGestures.test.ts` | two-drop sequence submits exactly one command, verbatim; a single drop submits nothing |
