# 04 — Command menu, editors & send (Stream D)

The interactive core of the console: turning `GET /api/legal-commands` into a drill-down menu,
letting the user pick a leaf, showing the exact wire JSON, editing the client-filled degrees of
freedom, and POSTing it — with rule rejections rendered inline. This is the terminal client's
`doMenu.ts` + `composeFlow.ts` + `editors.ts`, re-expressed in React over the **same pure `core`
modules**. There is **no client-side rulebook** — every legality decision stays server-side (design
principle: fetch → menu → pick → POST verbatim).

## The `core` pieces this stream drives (all pure, all tested)

- `buildMenuTree(commands, ctx): MenuNode[]` (`core/commands/grouping.ts`) — the lazy drill-down.
  `MenuNode` is either `{kind:'leaf', command, label, collapsedCount?}` or `{kind:'group', label,
  count, children: () => MenuNode[]}`. `children()` is a thunk (huge legal spaces never materialize
  unvisited branches — keep it lazy in React too).
- `LabelCtx = { catalog, routes? }`; `labelCommand(cmd, ctx)`, `labelFieldValue(kind, value, ctx)`
  (`core/commands/labels.ts`) — menu/leaf row text. Build `ctx` as `{ catalog: session.catalog,
  routes: view.state.routes.map(r => r.value) }` (the terminal's `labelCtx`).
- `toWireJson(cmd)` (`core/commands/serialize.ts`) — the exact JSON the server's strict decoder
  accepts (emits exactly `['@type','player',...spec.fields]`). Show it on the confirm screen and POST
  it verbatim.
- `session.submit(cmd)` → `{ok:true, events} | {ok:false, rejection}` (§02). Accepted → events
  already narrate via the feed (never print twice); rejected → render the rejection.
- `formatRejection(rejection, fmtCtx): string[]` (`core/format/rejection.ts`) — the three-line block
  (headline / bespoke explanation / `rule: <RuleId>`). `fmtCtx = { viewer: session.activeSeat,
  catalog: session.catalog }`.
- The editors (all pure — see §4.3).

## 4.1 The drill-down menu (`src/console/DoMenu.tsx`)

A "do ▸ open command menu" button (visible when it's actionable) opens the menu region in the panel.

- On open: `const commands = await session.legalCommands()`. Empty ⇒ show
  `Nothing to do — waiting for <player> (round R, PHASE)` (mirror the terminal), close affordance
  only. Otherwise build `buildMenuTree(commands, labelCtx)` and also derive a **context banner** from
  the view's top frame (the terminal shows e.g. `Build order on Braken — step UNITS (built 1/3) ·
  pass advances to BASE`, or the battle step + awaited side). The banner is presentation only.
- **Navigation state** is UI-local (a `menuPath: MenuNode[]` stack in `consoleStore` or component
  state). Render the current level's nodes as a clickable list:
  - `group` → a row `label (count)`; clicking pushes onto the path and renders `node.children()`
    (call the thunk lazily on expand — do not pre-walk the tree).
  - `leaf` → a row `label`; clicking goes to the confirm screen (§4.2). A leaf with `collapsedCount`
    set (the combinatorial-collapse case — `PlaceStartingForces`, `Retreat`, `DiscardCombatCards`)
    **opens the matching editor first** (the editor is the selection step), then confirm. Backing out
    of the editor backs out of the leaf.
  - Always render a `.. back` control (pop the path) and, at the root, `[refresh]` and `[manual
    compose]` (§4.4). The root's back is `[close menu]`.

- **Auto-refresh on events (important — from live two-console play).** A menu built from
  `legal-commands` goes stale the instant another seat acts. Track the `session.lastSeq` at build
  time; whenever `consoleStore.lastSeq` advances past it, **rebuild** the legal list + banner + tree
  (re-fetch `legalCommands()`), so stale options (e.g. a faction someone already claimed) vanish
  instead of harvesting rejections. Preserve the user's menu path where the same nodes still exist;
  otherwise reset to root with a notice. This is the React equivalent of the terminal's
  "menus auto-refresh on events."

## 4.2 Confirm & send (`src/console/ConfirmSend.tsx`)

The leaf's confirmation screen (terminal parity):

- Show `labelCommand(command, labelCtx)` and the pretty-printed `toWireJson(command)` JSON.
- Buttons: **Send** always; **Edit** only when the command's spec declares editable aspects (payment
  / cardSet / unitList / areaList — read from the same `COMMAND_SPECS` the menu uses, or expose a
  small `editableAspects(cmd)` helper from `core`); **Back** to the menu.
- **Send** → `session.submit(finalCommand)`:
  - `{ok:true}` → a ✓ line; the resulting events already stream into the `EventFeed` (single print
    path — do not also print them here). Return to the menu (which will auto-refresh from the new
    events) or close.
  - `{ok:false, rejection}` → render `formatRejection(rejection, fmtCtx)` (the 3-line block). Then,
    mirroring the terminal: if the command has **editable** aspects, loop back to the editor/confirm
    (the whole point of the editors is to fix a rejected payment/set); if **not** editable, return to
    the menu with the rejection as a one-shot sticky notice above the next render.
- Transport-level errors (not 422) still throw from `submit` — catch and surface as a notice via the
  typed-error mapping (§02.4); `ApiVersionError` is the one fatal case (show a blocking banner).

## 4.3 The editors (React drivers over pure `core` state)

`legal-commands` offers **one canonical** payment/card-set/retreat-list/starting-forces arrangement
per candidate; the editors let the user deviate while legality stays server-side. All editor logic is
already pure in `core` — Stream D writes **thin React drivers** (the terminal's `editors.ts`
equivalent), holding the pure state in `useState`/`useReducer` and re-rendering rows.

- **Payment** (`core/commands/paymentEditor.ts`): `buildPaymentOptions(view, player, catalog)` →
  `createPaymentState(canonicalPayment, options)`; render one row per `PaymentOption` with `−`/`+`
  (`dec`/`inc`, clamp-at-0, no upper clamp — server validates), plus `reset`/`clearAll`. Show each
  row via `optionLine(option, paying)` (e.g. `Halcyon/a2 (MINERAL) · 1/3 free · 1 already worked ·
  paying 1`) and a live `tallyLine(state, cost?)` hint (`paying 2 mineral (need 2) · …`). The hint is
  **advisory only** — `IncorrectResourcePayment`/`InsufficientWorkers`/`IllegalResourcePayment`
  rejections are the authority. `toWire(state)` (drops zeros) → `withPayment(cmd, wire)` produces the
  edited command.
- **Card set** (`DiscardCombatCards`): `cardSetChoices(view, preselected, catalog): CardChoice[]` →
  a checkbox list; `withCards(cmd, selectedIds)`.
- **Retreat units**: `retreatUnitChoices(view, preselected, catalog): UnitChoice[]` → checkboxes;
  `withRetreatUnits(cmd, units)`.
- **Starting forces** (`PlaceStartingForces`): `startingForcesRows(cmd, view, catalog):
  StartingForcesRow[]` → one row per roster unit with an area picker; `withAreaAssignment(cmd,
  rowIndex, areaIndex)` (immutable updater) accumulates the edited command. This is the collapsed-leaf
  editor the menu opens directly (§4.1).

Each editor ends with **Confirm** (→ back to §4.2's confirm screen with the edited command) and
**Cancel** (→ back out of the leaf).

## 4.4 Manual compose & raw send (stretch — include if time allows)

The terminal's power features; valuable for provoking rejections and for coverage of commands the
menu can't reach yet. All backed by pure `core`:

- **`compose <Type>`** (`core/commands/composer.ts`): `suggestionsFor(field, {view, catalog, seat})`
  gives per-field candidates, `parseScalar` handles free text, `subFieldsOf` describes object-shaped
  fields — build any command field-by-field. Free entry is allowed (including deliberately-illegal
  commands, e.g. overriding `player` to provoke the server's `403` impersonation guard).
- **Raw send**: a JSON textarea → `session.submit(parsedJson)` (submit accepts a raw
  `Record<string, unknown>`). Same result/rejection handling as §4.2.

Mark these clearly as advanced/debug affordances. If Phase 2 time is tight, defer both — the menu +
editors are the acceptance-critical path.

## Deliverables (Stream D)

1. `DoMenu.tsx` — recursive menu over `buildMenuTree` (lazy `children()`), context banner, back-nav,
   root `[refresh]`/`[manual compose]`/`[close menu]`, event-driven auto-refresh + path preservation.
2. `ConfirmSend.tsx` — `labelCommand` + `toWireJson` + Send/Edit/Back, `submit` result/rejection loop
   with the editable-vs-non-editable branch.
3. Editor components: `PaymentEditor.tsx`, `CardSetEditor.tsx`, `RetreatEditor.tsx`,
   `StartingForcesEditor.tsx` — thin React drivers over the pure `core` editor modules.
4. (Stretch) `Compose.tsx` + `RawSend.tsx`.
5. Tests: a menu-navigation reducer test (push/pop path, leaf detection, collapsed-leaf → editor,
   stale-rebuild-preserves-path-where-possible) using a fixture `Command[]` (reuse the shapes in
   `ui-console/src/core/commands/serialize.test.ts` / `grouping.test.ts`), and a
   submit-result-handling test with a fake session returning `{ok:false, rejection}`.

## Acceptance (Stream D)

- Opening the menu on your turn shows the same drill-down the terminal shows for the same
  `legal-commands`; drilling to a leaf shows the exact `toWireJson`, and **Send** advances the real
  game (events appear in the feed and on the terminal client watching the same seat).
- Editing a payment/card-set/starting-forces before sending changes the POSTed JSON accordingly.
- A rejected command renders the 3-line `formatRejection` block; an editable one loops back to edit,
  a non-editable one returns to the menu with the rejection sticky.
- Another seat acting (or the same seat's hotseat partner) rebuilds the menu so dead options drop out.
</content>
