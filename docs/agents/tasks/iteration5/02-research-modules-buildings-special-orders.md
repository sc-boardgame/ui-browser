# 02 — Stream 2: M10 in the command layer (Research, modules, buildings, special orders)

Depends on Stream 1. File paths relative to `ui-console/` unless stated.

M10 gave the engine three things the console cannot currently express:

1. **The Research order** — a third order type with its own frame and sub-step cursor
   (`ResearchFrame`: `COMBAT_CARDS` → `TECHNOLOGY` → *(special only)* `SPECIAL_CAPABILITY`).
2. **Special orders** (`SPO-BG-*`) — a gold token variant of any order type, gated on built R&D
   modules, which changes *existing* commands: `PlaceOrder.special`, `useSpecialDiscount` on all
   five construction/purchase commands, +1 unit build limit, +2 Combat cards on attack, +1 attack
   per skirmish.
3. **Modules and building levels** with real legality (`moduleSpaceLimit`, one-level-at-a-time,
   own-race-only) — already reachable via `PurchaseBuildingOrModule`, but now with three new
   rejections the console must explain.

None of this needs a new *mechanism*: every new command is a small enumerable-parameter leaf, and
the one new payment-bearing command (`PurchaseTechnology`) reuses the existing payment editor. That
is the good news, and it is why this stream is much smaller than Stream 3.

## 1. `COMMAND_SPECS` — `src/core/commands/catalogOfCommands.ts`

### 1.1 A new `phase` value

`CommandSpec.phase` is currently
`'setup' | 'planning' | 'execution' | 'build' | 'mobilize' | 'combat' | 'regrouping' | 'destroy'`.
Add **`'research'`**. It drives menu grouping and the `help` output; a Research order's sub-step
commands are no more "build" than a Mobilize order's are.

### 1.2 Four new entries

| `@type` | phase | summary | fields | editable | groupBy |
|---|---|---|---|---|---|
| `DrawResearchCombatCards` | `research` | `draw 3 combat cards` | `order` (`orderId`) | — | `[]` |
| `PassResearchStep` | `research` | `pass this research step` | `order` | — | `[]` |
| `PurchaseTechnology` | `research` | `purchase a technology` | `order`, `techName` (`enum`, `suggestFrom: 'catalog'`), `payment` (`payment`) | `['payment']` | `['techName']` |
| `ChooseSpecialResearchCapability` | `research` | `special order: choose a capability` | `order`, `choice` (`enum`, values `DRAW_EVENT_CARD` / `TECH_CARD_TO_HAND`) | — | `['choice']` |

`techName` is a free `String` on the wire, not an id — it names a *design*, and buying it buys
**every** copy of that design in the player's technology deck (`RCH-BG-050`). There is no
`FieldSpec.kind` that fits exactly; use `'enum'` with `suggestFrom: 'catalog'` and let the
composer's `suggestionsFor` supply the tech names actually in the viewer's `technologyDeck`
(§4 below). Do **not** invent a `techNameId` kind.

### 1.3 Seven changed entries

Field lists must match Stream 1's `commands.ts` exactly, in order — the drift alarm's in-order
check is what pins `toWireJson`'s strict emission.

- `PlaceOrder`: append `special` (`kind: 'bool'`, prompt "special (gold) order token?").
  **Add `special` to `groupBy`** — it is `['type', 'planet']` today (`catalogOfCommands.ts:137`);
  making it `['type', 'special', 'planet']` gives the menu a "normal / special" drill level when both
  are legal, and is skipped silently when only one is (grouping already elides single-value levels).
- `BuildWorkers`, `BuildTransport`, `BuildUnit`, `BuildBase`, `PurchaseBuildingOrModule`: append
  `useSpecialDiscount` (`kind: 'bool'`). **Not** in `groupBy` and **not** `editable`: like
  `BuildUnit.destroys`, the engine pre-fills a canonical value per offered candidate and the
  console carries it verbatim. (If both `true` and `false` variants are offered for the same
  build, they become two sibling leaves whose `labelCommand` differs — see §2.)
- `PlayEventCard`: Stream 3 owns this one.

### 1.4 The count test

`catalogOfCommands.test.ts` pins the roster to "exactly 48". It becomes 65 — with Stream 3's 13.
If Streams 2 and 3 land separately, the intermediate number is 52; make the test assert
`ALL_COMMAND_TYPES.length === COMMAND_SPECS.length` and compare against the manifest rather than a
literal, so it stops being a merge conflict magnet.

## 2. Labels — `src/core/commands/labels.ts`

`labelCommand` names only what the command itself carries. New/changed cases:

- `PurchaseTechnology` → `purchase technology "Siege Tech" (paying 2 mineral 1 gas)` — resolve
  cost from the catalog by tech name; fall back to the bare name on a catalog miss.
- `ChooseSpecialResearchCapability` → `draw an event card` / `take a purchased tech card to hand`
  (spell the enum out; `TECH_CARD_TO_HAND` is not a phrase).
- `DrawResearchCombatCards` / `PassResearchStep` → `draw 3 combat cards` / `pass (research step)`.
- **`PlaceOrder` must now show `special`**: `place a special RESEARCH order on Braken`. Note the
  existing behaviour this does *not* change — `labelOrder` already marks a *revealed* order's
  `special` flag, and a face-down order's type/special is never displayed before reveal
  (commit `b7c4b1a`). Placing your own order is not a reveal; showing `special` there is correct
  and leaks nothing.
- **`useSpecialDiscount: true`** → append ` (−1 resource, special order discount)` to the build
  label, so the two sibling leaves are distinguishable in the menu.

## 3. Payment cost hints — `src/core/commands/paymentEditor.ts`

`buildCostOf(command, catalog, view?)` derives the printed `Cost` for the tally line's "need"
hint. Extend it:

- **`PurchaseTechnology`** → the `Cost` on the `CardDef.TechnologyCard` whose `techName` matches.
  Every copy of a design shares one printed cost and the purchase pays it once, so this is a single
  lookup, not a sum over copies. Return `undefined` (not a false zero) if no catalog entry matches.
- **`UseIndustrialStrategy`** (Stream 3's command, but the cost lives here) → the printed
  `Cost(1, 1)` carried on the card's `OffersConquestPointForResourceCostAtRegroupingOpen` effect.
  Read it from `EventCardDef.effects`, not a hard-coded literal.
- **`useSpecialDiscount === true`** → the *hint* should read one resource lower. The engine accepts
  a payment totalling exactly one mineral **or** one gas less (the player's implicit choice), so
  there is no single correct discounted number. Render the hint as a range/either-or —
  `need 2 mineral 1 gas, or 1 of either less (special discount)` — rather than silently subtracting
  from one side. **The hint is a hint**; `IncorrectResourcePayment` remains the authority
  (`06-formatting-and-screens.md`'s standing rule).

No new editor aspect. `PurchaseTechnology` gets `editable: ['payment']` and everything else falls
out of the existing machinery.

## 4. Composer suggestions — `src/core/commands/composer.ts`

`suggestionsFor` needs two additions so `compose PurchaseTechnology` /
`compose ChooseSpecialResearchCapability` are usable:

- `techName` → the distinct `techName`s of cards currently in the viewer's own
  `Player.technologyDeck` (owner-only in the view, so this works for your own seat and yields
  nothing for others — correct, and no redaction leak).
- `choice` → the two `SpecialResearchCapability` values, with `TECH_CARD_TO_HAND` marked
  "(only after a combat-deck technology purchase this order)".

Free entry stays allowed — the composer exists partly to provoke rejections.

## 5. TUI surface — `src/tui/`

- **`doMenu.ts`'s context banner**: add a `ResearchFrame` case —
  `Research order on Braken — step TECHNOLOGY` plus, at `SPECIAL_CAPABILITY`, a note that the step
  is mandatory (`PassResearchStep` is refused there with `WrongResearchStep`). Add
  `specialDiscountUsed` to the `BuildFrame` banner when true.
- **`playLoop.ts`'s `renderFrame`**: currently shows `buildBattle` for a `BattleFrame`, else
  `buildBoard`. A `ResearchFrame` has no useful board rendering; show the `hand` screen (which is
  where the technology cards you can buy live — doc 04 §3.2) instead. Keep it a one-line switch,
  not a policy engine.
- **`help.ts`**: the command table gains a `research` section.
- **`screens.ts` / `repl.ts`**: only if doc 04 adds screens; see there.

## 6. What M10 does *not* need

Say these explicitly in review so nobody builds them:

- **No new editor.** The four commands' parameter spaces are 1–2 small enumerables.
- **No client-side R&D-module counting.** `SPO-BG-020`'s gate is the engine's; the console offers a
  special `PlaceOrder` iff `legal-commands` contains one, and explains
  `InsufficientResearchModules(owned)` when the user composes one anyway.
- **No client-side module-space accounting.** Same reasoning; `ModuleSpaceExhausted(limit)` and
  `WrongRaceUpgrade(attempted, playerRace)` are the explanations, and the `player` screen showing
  `modules: 2/5` (doc 04 §3.1) is a *display*, not a gate.

## 7. Definition of done

- [ ] `catalogOfCommands.test.ts` + `wireManifest.test.ts` green with the 4 new + 6 changed specs.
- [ ] `serialize.test.ts` grows a golden for `PurchaseTechnology` (payment map + string field) and
      for a `PlaceOrder` with `special: true`.
- [ ] `labels.test.ts` covers the special-order and discount label variants.
- [ ] `paymentEditor.test.ts` covers `buildCostOf(PurchaseTechnology)` and the discount hint's
      either-or wording.
- [ ] A `ResearchFrame` fixture is added to `src/core/format/fixtures.ts` (it is the shared fixture
      for every screen test, and doc 04 needs it too).
- [ ] Live: place a Research order, execute it, draw combat cards, purchase a technology, and — on
      a special order — take the `SPECIAL_CAPABILITY` branch, all from the menu without composing
      anything by hand.
