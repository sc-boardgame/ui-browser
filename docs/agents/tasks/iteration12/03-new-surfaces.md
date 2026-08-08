# 03 — The three new surfaces (R-A, R-B, R-C)

Three maintainer rulings that each need something rendered that does not exist today. All three are
**display** work plus one small **projection** addition; none of them submits a command by itself
(R-A's click submits through the targeting layer of
[`02-architecture.md`](./02-architecture.md), not through anything in this document).

---

## 1. R-A — the opponents' play-area picker

> *"Choosing an opponents in play area card — when this is executed, show all of the opponents in
> play area event cards (display them similar as event cards during event card selection). Above
> each of the event cards, show the players name. Clicking a card should select the card."*

Serves **Saboteur**, **Informant** (`ChooseOpponentsEventCardChoice`) and **The End Draws Near**
(`ExecuteAnotherEventCardChoice`).

### 1.1 The blocker this removes

`src/live/projection/projectView.ts:805-813` builds `eventCardsInPlay` from an **allowlist**:

```ts
(loc['@kind'] === 'InPlayArea' && loc.player === wire.player) || loc['@kind'] === 'InCommonPlayArea'
```

An **opponent's** `InPlayArea` card is projected nowhere. `hud/bottom/EventCardsInPlay.tsx` renders
only that own-player list. So today Saboteur's and Informant's targets are not on screen anywhere,
which is why the matrix rated them "medium" rather than "low" and told the reader not to schedule
them without this. This milestone is that prerequisite.

### 1.2 The projection change

Add to `PlayerSummary` (`src/engine/types.ts`), additive and optional:

```ts
/** [Iteration 12] This player's own face-up `InPlayArea` event cards, as ui `CardId`s.
 *  DISPLAY ONLY — like `eventCardsInHand`, this says what art to draw and never what is legal.
 *  Optional so mock fixtures and any pre-iteration-12 seed stay valid. */
eventCardsInPlay?: CardId[]
```

Filled in `projectView.ts` in the **same loop that already builds `players`**, from a
`Map<PlayerId, CardId[]>` accumulated in one pass over `state.eventCards` — no new traversal, the
same "populate the reverse lookup in the same push" discipline `resourceCardIdByUiId` follows.

**The filter is an allowlist and it is the whole safety argument:** `loc['@kind'] === 'InPlayArea'`
and `loc.player === thatPlayer`. Nothing else. This is safe because `InPlayArea` is **public** —
`PlayerView.withoutHiddenEventCards` (`:117-144`) never hides it, for any viewer. It is *not* safe
to relax the `@kind` check by one character: `Revealed(p)` and `DrawnForImmediateExecution(p)` both
carry `player === p` and are hidden from non-owners, and `DrawnUnread(p)` is hidden from
**everyone including its owner**.

> **Test this exactly the way iteration 11's M1 tested the same class of risk**: one fixture seeding
> a card at **all six** `EventCardLocation` variants for **two** seats, asserting that seat 1's view
> of seat 2 contains the `InPlayArea` card and **none** of the other five. A careless filter passes
> a happy-path test and fails this one.

### 1.3 The component

`src/hud/event/OpponentPlayAreaPicker.tsx` — new. Deliberately a sibling of `EventCardTray.tsx`,
not a variant of it: the tray's own header records that trying to share a component across two
surfaces with different selection semantics is how `uiStore.selectedCardId` nearly got reused.

- **Layout**: one centred column of per-player blocks; each block is the player's name as a heading
  with that player's cards in a `flex-wrap` row beneath, at `CARD_W_EVENT_TRAY` — literally *"similar
  as event cards during event card selection"*.
- **Name source**: `PlayerSummary.name`. Note for the implementer: `projectView.ts:536` sets
  `name: pid` because *the `PlayerId` **is** the leader string* — so this renders the leader name
  today. That is correct and honest; do not synthesise a nicer name.
- **Which cards are offered**: **not** "all of that player's in-play cards" — the ones
  `eventCardAcceptsInPlayCard(card)` accepts, i.e. the ones `legal` is actually offering for the
  selected event card. Cards in play that are *not* legal targets still render, dimmed and
  non-clickable with `aria-disabled`, exactly as the tray renders unavailable hand cards while a
  drawn card is pending. **A row that silently omits them teaches the player nothing; a row that
  looks clickable when the engine would refuse is worse.**
- **Click** → the targeting layer's submit. One offered command, by reference.
- **`data-event-card-surface` on its root.** Non-negotiable: this panel exists *because* a card is
  selected, so without the marker the tray's click-away clears the selection on `pointerdown` and
  the card unmounts before `click` — the exact defect just fixed for the options row.
- **Mount**: `HudOverlay.tsx`, unconditionally, self-gating to `null`. Same discipline as
  `SetupStaging`/`EventCardTray`/`EventCardStaging`.
- **Import boundary**: it is `hud/**`, so it may not see a `Command`. It consumes a new core-free
  hook `useOpponentEventCardTargets(): {playerId, name, cards: {id, enabled}[]}[]` from
  `liveReact.ts` — [`02-architecture.md`](./02-architecture.md) §4 states the rule.

### 1.4 Interaction with the tray

The plan for these three designs is `kind:'target', targetKind:'inPlayCard'`, so the tray auto-hides
(§4 of 02) and this picker occupies the freed centre. The button area shows **Cancel**, plus — for
The End Draws Near only — the *"take 1 conquest point"* abstention, which is a genuine no-referent
option and belongs there by the one rule.

---

## 2. R-B — the common play area, top-left

> *"CommonPlayArea (The End Draws Near) — this is not yet implemented — for now just display the
> 'common play area' cards in the top left corner of the map (only when there is actually something
> in the common playarea)."*

### 2.1 The projection change, and the one behaviour change it forces

`InCommonPlayArea` cards are *already* projected — but **merged into
`localPlayer.eventCardsInPlay`** alongside the viewer's own `InPlayArea` cards, with nothing to tell
them apart. Split them:

```ts
/** [Iteration 12] The ownerless common play area (`EventCardLocation.InCommonPlayArea`) — today
 *  only The End Draws Near lands here. Public to everyone; no redaction question. */
eventCardsInCommonPlay: CardId[]
```

…and **remove `InCommonPlayArea` from `eventCardsInPlay`'s allowlist.** That is a deliberate
behaviour change to a shipped surface (`hud/bottom/EventCardsInPlay.tsx`, the bottom-bar strip),
made so that each card has exactly one place it renders. Leaving it in both would draw every common
card twice — the display-side form of the two-surfaces defect this repo has now shipped three times.
**Call it out in the commit message and in `10-known-limitations.md`, don't let it read as an
accident.**

### 2.2 The component

`src/hud/event/CommonPlayArea.tsx` — new, ~30 lines.

- Fixed to the **top-left** of the viewport, below the TopBar: `top: var(--hud-safe-top); left:
  var(--space-2)`. `--hud-safe-top` is the shared token; do not hardcode the TopBar height. Note the
  event-card tray's own toggle is `top: var(--hud-safe-top)` centred horizontally, so the two do not
  collide at any width the row is allowed to reach.
- `return null` when the list is empty — R-B says so explicitly, and it is also the honest gate:
  an always-present empty box states "there is a common play area and it is empty" every round of
  every game, which is noise.
- Read-only. Cards at a small width (add a `CARD_W_COMMON_PLAY` constant beside `CARD_W_INPLAY`
  rather than an inline number, per this repo's own sizing convention), hover-enlarge via `<Card>`.
- Deliberately **not** clickable in this iteration, even though The End Draws Near can target a
  common-area card: those clicks go through R-A's picker, which shows *targets*. Two clickable
  surfaces for one choice is the defect above.

**Honest scope note**: R-B says *"this is not yet implemented — for now just display"*. This
milestone is a display, not a claim that the common play area is modelled. The
`10-known-limitations.md` row should say so.

---

## 3. R-C — the depletion marker on the board

> *"While this is already mostly implemented, we currently do not place the depletion marker on the
> map (`…/depletemarkers.jpg`, `…/DepletedToken.obj`) — keep in mind, one side of that asset is
> partly depleted (yellow), the other side fully depleted (red). Place the marker in the same grid
> as a base (depletion marker placed next to base in area)."*

This one is **independent of the whole event-card story** — it is a board-rendering gap that
Refinery Bombardement/Sabotage/Materials Shortage merely make visible. It can and should land first
and alone ([`04-milestones.md`](./04-milestones.md) wave 0).

### 3.1 What already exists

- The wire carries it: `Planet.depletion: Depletion[]`, indexed by `areaIndex`.
- `projectView.ts:658` **already reads it** — `planetsById.get(areaId.planet)?.depletion[areaIndex]`
  — but only inside the `resourceCards` loop, which is filtered to `rc.owner === wire.player`. So
  today an area's depletion is visible only if the viewer happens to hold that area's resource card,
  and only in the Resources panel, never on the board.
- `ResourceDepletionState = 'NONE' | 'PARTIALLY_DEPLETED' | 'FULLY_DEPLETED'` already exists in
  `src/engine/types.ts:604`. Yellow ↔ `PARTIALLY_DEPLETED`, red ↔ `FULLY_DEPLETED`, no marker at
  `NONE`/absent.

### 3.2 The projection change

Add to `PlanetArea` (`src/engine/types.ts:473`):

```ts
/** [Iteration 12] This area's resource depletion, straight off the wire `Planet.depletion[index]`.
 *  A GLOBAL BOARD FACT — not redacted, not owner-scoped, unlike `LocalPlayerState.resourceCards`
 *  which carries the same value for the viewer's OWN cards only. Optional: mock fixtures don't
 *  seed it, and absent must render as "no marker", never as `'NONE'` guessed into existence. */
depletion?: ResourceDepletionState
```

Filled in `projectView.ts` where `areas` is built, from the same `planetsById` map the resource-card
loop already uses. **No new wire read, no new traversal, no redaction question.**

### 3.3 The assets

Two entries in `scripts/prep-assets.mjs`, both following existing lines verbatim:

| Source | Public destination | Precedent in the same file |
|---|---|---|
| `main/shared/models/DepletedToken.obj` | `/assets/models/DepletedToken.obj` | the `MODEL_FILES` list (`:240`, copied at `:702`; `:254` is `square.obj`) — add one string |
| `main/shared/marker/planetary/resources/depletemarkers.jpg` | `/assets/markers/planetary/resources/depletemarkers.jpg` | `resourcemarkers.jpg` is **already copied to that exact directory** (`:87-88`) |

Verified present on disk: the `.obj` is 24 verts / 60 uv / 44 faces, and the `.jpg` is a 1024×1024
scan holding **two plus-shaped tokens on black, diagonally arranged** — red upper-left, yellow
lower-right. The `.obj`'s authored `vt` range is u ∈ [0.014, 0.984], v ∈ [0.016, 0.991], i.e. it
spans the whole image: **the UVs are authored to map each face onto its own cross.**

### 3.4 The model hook — trust the authored UV

`src/scene/map/tokens/useDepletionMarkerModel.ts` — new, and it is
`useBaseMarkerModel.ts` with two strings changed. Read that file's header before writing this one;
it records the exact mistake to avoid:

> *An earlier version of this hook discarded those authored UVs (extracting only the top face and
> reassigning a full-image (0,0)-(1,1) UV …) — correct for that asset, but wrong here: on a packed
> two-face image it squished BOTH stacked halves onto the one visible face.*

So: `useLoader(OBJLoader)`, take the first mesh geometry, **clone**, center + scale via
`zAxisMarkerTransform(bounds, DEPLETION_MARKER_SIZE)` — a matrix transform, which never touches
`uv` — and return it. Do not extract a face. Do not reassign `uv`. Cache by url like its sibling.

Material: `THREE.FrontSide`, opaque, exactly as `BaseMarker` — **not** `DoubleSide`, which would
render each face from both sides and show that face's own uv mirrored from behind instead of letting
the other, correctly-uv'd face show through.

### 3.5 ⚠ The one thing this plan cannot tell you: which face is which

The OBJ maps its two faces to the two crosses, but **which face gets red and which gets yellow was
not determined** — it is not readable from vertex counts, and guessing it is precisely the class of
error this repo keeps paying for (the `wraith`/`sciencevessel` facing measurement that shipped two
units backwards; the card-outline test that pinned *width* while *orientation* was the thing that
broke).

**Make it a falsifiable step, not an assumption:**

1. Render a `PARTIALLY_DEPLETED` area and a `FULLY_DEPLETED` area side by side and **look at them**.
2. Yellow must be the partial one and red the full one. If reversed, the fix is a single 180°
   rotation about X on the wrapping `<group>` — one line, one constant, in
   `depletionMarkerGeometry.ts`, **not** a UV edit.
3. Pin the result with a test that asserts the *rotation constant per state*, so the two states can
   never silently converge on the same face. A test that only asserts "a marker renders for a
   depleted area" stays green through a fully-inverted asset.

### 3.6 Geometry and placement

`src/scene/map/tokens/depletionMarkerGeometry.ts` — new, pure, `three`-free, tested; the exact shape
of `baseMarkerGeometry.ts`.

```ts
/** THE ONE KNOB for the marker's on-board size. Sized to sit BESIDE a base inside one area wedge,
 *  so a touch smaller than `BASE_MARKER_SIZE` (= PLANET_DISC_RADIUS * 0.26). */
export const DEPLETION_MARKER_SIZE = PLANET_DISC_RADIUS * 0.2

/** The offset from the area centroid that puts this marker NEXT TO the base rather than under it
 *  (R-C: "placed next to base in area"). +x = right of the base. THE ONE KNOB for placement. */
export const DEPLETION_MARKER_OFFSET = { x: PLANET_DISC_RADIUS * 0.18, z: 0 }

export function depletionMarkerPosition(local: {x,z}, tokenY: number): [number, number, number]

/** Which face is up. See §3.5 — VERIFY BEFORE TRUSTING. */
export function depletionMarkerRotationX(state: ResourceDepletionState): number
```

The area centroid comes from the **same** `areaSnappoints(areaCount, PLANET_DISC_RADIUS)` array
`AreaMarkers`/`UnitGroupTokens`/`BaseMarker` already share, looked up in `Planet.tsx` and passed down
as a `local: {x, z}` prop — that is what *"the same grid as a base"* means mechanically, and it is
also why this must **not** invent its own centroid function.

### 3.7 The component and its mount

`src/scene/map/tokens/DepletionMarker.tsx` — new, a `<Planet>` child, structurally `BaseMarker.tsx`
minus the drag handler and minus the faction-colour fallback (there is one shared texture, not six).

`Planet.tsx` renders one per area whose `depletion` is present and not `'NONE'`:

```tsx
{areas.map((a) => {
  const state = planet.areas[a.index]?.depletion
  return state && state !== 'NONE'
    ? <DepletionMarker key={`dep-${a.index}`} state={state} position={a.local} />
    : null
})}
```

Inert: no `onClick`, no `onPointerDown`, **no drop target registration**. It must never intercept a
click meant for the area ring beneath it — which for a mesh with no handlers is automatic, but a
later milestone adding area-click targeting (M4) should verify it in the running app, not assume it.

### 3.8 Why this is worth doing even though the Resources panel already shows depletion

Because they answer different questions. The panel answers *"is my card depleted"*; the board
answers *"which areas on this planet are worth mining"* — which is the question Refinery
Bombardement, Refinery Sabotage and Materials Shortage all ask the player at the moment they pick a
target. Landing R-C **before** M4's area targeting is therefore not just convenient sequencing: it
is what makes the area-click gesture legible at all.
