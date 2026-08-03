# 05 — Placed cards, the two hands, and the active-modules strip

Three surfaces, all of them card-shaped, all of them reusing something that already exists. This doc
exists mostly to say *which* existing thing, and to name the one extraction the iteration needs.

---

## 1. The three card surfaces at a glance

| Surface | Band | 2D or 3D | Built from |
|---|---|---|---|
| Placed standard + reinforcement cards, per side per skirmish | 3 (canvas) | **3D** — a flat quad lying on the ground | `<CardMarker>`, extracted (§2) |
| Viewer's hand (right) | 5 (DOM) | 2D | `hud/common/Card.tsx` + a combat-local fan |
| Opponent's hand (left) | 5 (DOM) | 2D | `hud/common/CardBack.tsx` |
| Active modules, per side | 4 (DOM) | 2D | `hud/build/moduleMarkerIcons.ts` `<img>`s |

The ask puts the placed cards explicitly in the 3D scope (*"3d scope: main area, skirmishes, placed
cards"*) and leaves the hands and modules as 2D chrome (*"we may show 2d representations of active
modules"*, and the Figma draws the hands as flat overlapping card images).

---

## 2. The extraction: `<CardMarker>` out of `buildModels.tsx`

`hud/build/buildModels.tsx` already contains exactly the component the placed cards need — a private
`CardMarker` (line ~173):

> a flat, ground-lying quad carrying the whole card face at its own printed aspect […] derived from
> the loaded texture's own aspect (falling back to the printed `CARD_ASPECT`), never […]

It was written for the post-Iteration-6 fix in which a staged technology card rendered upside down
and half-cropped, because it had been going through `PackedMarker` on `square.obj`, whose authored
UVs map each face to one *half* of a packed front/back scan — correct for marker families, wrong for
a full-bleed card image. That is the same requirement here, on a different surface.

**Milestone C.1 moves it, verbatim, to `src/hud/common/CardMarker.tsx`**, and `buildModels.tsx`
imports it back. Conditions:

- **A pure move, in its own commit, with zero behaviour change** — the repo's established discipline
  for this (the Parking Space → Staging rename in Iteration 6 was *"a pure, isolated rename commit,
  zero behaviour change"*). The build overlay's own tests must pass untouched before and after.
- It keeps its texture-aspect derivation and its `fallbackColor` degrade path (`textureUrl={null}`
  renders an untextured faction-coloured quad — never a broken texture). The combat viewport needs
  that path for a card whose art doesn't resolve.
- It gains **one** new prop for combat: `rotationY`. The build overlay always wants a card facing
  "up-screen"; a combat card on the **opponent's** side should read the same way, so both sides use
  the same rotation. The prop exists so a later "cards face their owner" tweak is a prop change, not
  a fork. Default `0` — the build overlay passes nothing and is byte-identical.

`hud/common/` is the right home: it is where `Card.tsx`, `CardBack.tsx`, `cardGeometry.ts` and
`cardFace.ts` already live, and both consumers (`hud/build/**`, `hud/combat/**`) are under `hud/`.

---

## 3. Placed cards in the scene

Two slots per side per skirmish (doc 03 §3): `standardCard` (inner) and `reinforcementCard` (outer).
Each renders one of **three** states, and getting the third right is the honesty requirement doc 01
§5 flagged:

| State | Renders | When |
|---|---|---|
| **Empty** | a dashed ground outline at the slot's footprint | `CardPlacement.standard === null` **and** this is the viewer's own side (so `null` genuinely means *not placed*) |
| **Face-up** | `<CardMarker textureUrl={art} />` with the real face | the card id resolves, and either it is the viewer's own side or `CardPlacement.faceUp` is true |
| **Hidden** | `<CardMarker textureUrl={cardBackArt} />` — a card **back** | this is the opponent's side and `faceUp` is false |

> **The trap.** `engine.view.PlayerView.of`'s `withoutHiddenBattleCards` redacts opposing sides'
> `skirmishes` card ids to `null`. So on the opponent's side, `standard === null` is **ambiguous**
> between *not yet placed* and *placed but hidden* — `ui-console/src/core/format/battle.ts` prints an
> explicit note about exactly this and the viewport cannot. Rendering an *empty outline* for an
> opponent slot would therefore be a lie half the time.
>
> **The rule: on the opponent's side, a card slot always renders a card back, never an empty
> outline.** A back is honest under both readings ("there is, or may be, a card there, and you can't
> see it"); an empty outline is honest under only one. This costs nothing in the prototype (the
> fixture places every card) and is exactly right the moment part two projects a real frame — which
> is why it is decided now, in the prototype, rather than discovered later.

~~`faceUp` is never redacted (face-up-ness is not itself a secret), so the middle row's second
condition is answerable from the wire.~~

> **CORRECTION (Wave-0 skeleton, iteration 8 — `faceUp` is not a wire field at all.)** Re-measured
> against `../ui-console/src/core/model/view.ts:135` on `main`: `CardPlacement` is exactly
> `{ standard, reinforcement, standardFromDeck }`. See doc 01 §2's CORRECTION for the full note and
> for where the face-up concept *does* live (`BattleFrame.mustPlayCardsFirstFaceUp`, a battle-wide
> Event-card constraint — a different thing).
>
> **The three-state table above is unchanged and still correct**, because it is the honest design:
> `faceUp` is carried on `hud/combat/combatTypes.ts`'s `CombatCardPlacement` as a **fixture field**
> (marked there, exactly as `CombatUnit.assist` is), hand-set by `exampleBattle.ts`. What changes is
> only the middle row's *provenance*: that condition is **not** answerable from today's wire, so
> part two must derive it or get a real field added upstream. The honesty rule in the block above —
> *on the opponent's side, always a back, never an empty outline* — is unaffected and is the one
> `combatCardFace.test.ts` must pin.
>
> > **CORRECTION (Iteration 8, defect fix — "attacker combat cards are already placed for some
> > reason").** "Always a back, never an empty outline" held only for a REDACTABLE state — i.e. one
> > that could have arrived over the wire, already stripped of the opponent's ids. It does not hold
> > for this prototype's `CombatState`, which is client-local and complete (nothing is redacted).
> > `combatCardFace()` now takes an explicit `redactable` parameter rather than assuming it from
> > `side`; `CombatCardSlots.tsx` derives it as `!COMBAT_HOTSEAT`, `false` today. So today, an
> > unplaced opponent slot renders the SAME empty outline the viewer side gets — the rule quoted
> > above is exactly right once part two flips `COMBAT_HOTSEAT` to `false` and `redactable` becomes
> > `true`. See `combatCardFace.ts`'s own header for the full argument.
> >
> > > **CORRECTION (this task, maintainer clarification — "always a back, never an empty outline"
> > > for a redactable opponent slot was WRONG from the very first version of this rule above, not
> > > only for the non-redactable prototype case the previous CORRECTION fixed).** The maintainer:
> > > *"Just to clarify — the player IS able to see if the opposite player has placed cards or not —
> > > they just cannot see the card's face."* The "ambiguous, so always render a back" argument two
> > > CORRECTIONs up treated `PlayerView.of`'s nulling of a hidden `CardPlacement` id as the whole
> > > picture. It is not: the engine separately publishes *that* a card was placed, unredacted, on
> > > the event stream — `RedactedEvent.StandardCardPlaced`/`ReinforcementCardPlaced`/
> > > `CombatCardPlacedFromDeck`/`CombatCardUnplaced` (`engine/view/RedactedEvent.java:643-670`) all
> > > keep `player`/`side`/`skirmishIndex`(/`slot`) unredacted for every viewer; only the card's own
> > > identity is conditionally blanked (`engine/view/EventRedactor.java:215-229`). So a viewer always
> > > knows WHETHER a card sits in a slot, from having watched the log; only WHICH card is protected.
> > >
> > > **The corrected rule:** on a redactable frame, a non-own slot with a `null` id renders a card
> > > back **only when the event log confirms a card is genuinely there**; otherwise it renders the
> > > same empty outline the owner's own side gets. `combatCardFace()` takes a fifth parameter,
> > > `placed: boolean`, sourced from the new `live/combatCardPlacementLog.ts` (a sibling of
> > > `live/skirmishRevealLog.ts`, same read-only-event-log shape) and consulted only in this one
> > > branch. See `combatCardFace.ts`'s own header CORRECTION for the full wire evidence and the
> > > corrected three-state table, and `CombatCardSlots.tsx`'s own header CORRECTION for the same
> > > table restated in this file's terms.
> > >
> > > This also explains the maintainer's original bug report ("the left player's cards appear always
> > > placed") completely on its own, with no reference to `CombatBattleStep`: a fresh battle's event
> > > log has recorded no placement anywhere yet, so every opponent slot is honestly empty until an
> > > actual placement event lands — which also correctly handles a PARTIALLY placed step (some slots
> > > placed, others not, mid-`PLACE_COMBAT_CARDS`) that a step-only gate could not have.

**Card art resolution.** Through the ordinary `gameStore.catalog.cards[id].art`, exactly as
`<Card>`/`StagingCanvas` do. Nothing combat-specific: `live/projection/projectCatalog.ts`'s
`combatCardArtById` already populates that field for every real combat card in live mode, and the
mock fixture catalog sets it for ids 0–6. An unresolvable id degrades to `<CardMarker>`'s
`fallbackColor` quad, silently — the same two-step degrade `StagingCanvas`'s technology branch
documents.

**Card backs.** `state/cardBackArt.ts` already resolves a per-leader back
(`public/assets/cards/back/<leader>.{jpg,png}`), with `catalog.cardBackArt`
(`genericcardbg.jpg`) as the shared fallback. The opponent's placed backs use the **opponent's**
leader back, which is a real, already-available identity cue and costs one lookup.

---

## 4. The hands (band 5)

The ask: *"At the bottom of the screen there is the card hand of both players (left side hidden /
only backsides, right side normal card hand)."*

`src/hud/combat/CombatHands.tsx`, two clusters in one band.

### 4.1 Viewer's hand (right)

Real faces via `hud/common/Card.tsx` — which already handles art, the data-driven `[PLACEHOLDER]`
face for an art-less card (`cardFace.ts`), the click-to-enlarge portal (`forceEnlarged` +
`CardEnlargedOverlay.tsx`) and the `enlargeAnchor` prop added post-Iteration-6.

**Reuse `<Card>`. Do not build a second card component** — hookup guide §1.5 is explicit
(*"Reuse the `<Card>` model — don't build a second one"*), and Iteration 7's own live report
(*"it looks like the agents completely recreated a staging area instead of reusing it"*) is what
that rule was strengthened by.

**The fan.** `hud/common/handLayout.ts`'s `computeHandLayout` is reusable **as a function** but not
at its shipped config: `DEFAULT_HAND_CONFIG` is tuned for the bottom bar's ~8vw slot, deliberately
*"not meant to be readable at rest or on hover"*. In the combat viewport the hand is the player's
primary instrument and has a full 15vh band to itself. So: reuse `computeHandLayout`, pass a
**combat-local `COMBAT_HAND_CONFIG`** (wider `cardWidth`, much lower `restOverlap`, larger
`maxFanWidthPx`). One config object, no new layout maths, and `handLayout.ts` is untouched.

Enlarge anchoring: pass `enlargeAnchor` so an enlarged card grows **upward into band 3's free space**
rather than off the bottom of the screen — the exact problem `cardEnlargeAnchor.ts` was added to
solve for the Inventory panel.

Cards are **not draggable this iteration** (README, out of scope). The seam is named in doc 04 §1:
a second `payload.kind` on the same controller.

### 4.2 Opponent's hand (left)

`<CardBack>` × N, same fan geometry, mirrored (negate `translateX` and `rotateDeg`), using the
opponent's leader back art. `<CardBack>` already takes `artOverride` for exactly this.

`N` comes from the fixture. In live mode later it comes from the opposing player's public hand
**count** — which the wire does carry — and the viewport must never try to render opposing card
identities, which it cannot see. Rendering N backs is the only honest option and happens to be
exactly what the ask asks for.

### 4.3 What is *not* in band 5

No draw pile, no discard pile, no deck count. `hud/bottom/DrawDiscardPiles.tsx` exists and would be
easy to drop in — but `BTL-BG-080`'s "play a card directly from the top of your deck" is the only
thing that would make a deck *interactive*, and that is step 6 command work (out of scope). Adding a
decorative pile now invites the reviewer to ask why clicking it does nothing.

---

## 5. Active modules (band 4)

The ask: *"Above the player hands but below the skirmishes we may show 2d representations of active
modules and similar."* — a **may**, and the Figma shows one small module icon per side under a
tiny "Active Modules" label.

`src/hud/combat/CombatModulesStrip.tsx`. A left-aligned label + a horizontal row of small `<img>`
icons on each side.

**Icons come from `hud/build/moduleMarkerIcons.ts`**, which already resolves a `(race, ModuleType)`
pair to its marker file via `moduleMarkerFile(race, moduleType)`, under
`public/assets/markers/modules/<leader>/`. No new asset, no new manifest.

Three details that module already settled, and which this strip must not re-litigate:

- The wire's `ModuleType` members are **`SUPPLY`**, **`AIR_SUPPORT`** and
  **`RESEARCH_AND_DEVELOPMENT`** (`MODULE_TYPES`). The on-disk filenames do *not* match them
  one-to-one — R&D's file is `goldmodule.*`. Always go through `moduleMarkerFile`; never build a
  path from a type name.
- `moduleMarkerFile` returns **`''`** for `(zerg, SUPPLY)` — `MOD-BG-020`: Zerg print no Supply
  module, so no marker was ever made. Its own doc comment says the caller falls back to a text
  label; this strip does the same rather than rendering a broken `<img>`.
- The `*-front.png` files are the already-cropped front faces (the raw `.jpg`s are two-sided
  scans — see that module's measured note). Use the front-face crop, as the build overlay does.

**Which modules?** In the prototype, whatever the fixture lists — a hand-authored one or two per
side. Deliberately *not* derived from `gameStore`: the real answer is "the modules on the transports
and bases participating in this battle", which needs `MOD-BG-040`/`050` scoping the engine hasn't
been asked for from a client's point of view, and guessing it here would be a client-side rulebook
(hookup guide §3.1).

**Honest absence.** A side with no modules renders the label and *nothing else* — not a placeholder
tile, not "None". Band 4 keeps its height either way so bands 3 and 5 don't shift.

`"and similar"` in the ask is not built. Band 4 is a horizontal flex row; a second row of chips
(technologies in play, whole-battle bonuses from `BattleFrame.battleWideBonus`) appends to it later
without a layout change. That is the extension point; no speculative slot is reserved.

---

## 6. Files this doc creates

```
src/hud/common/
  CardMarker.tsx              — MOVED, verbatim + one `rotationY` prop, from hud/build/buildModels.tsx
  CardMarker.test.tsx         — new: the three-state table (§3) and the null-texture degrade

src/hud/combat/
  CombatCardSlots.tsx         — the placed-card renderer (mounted by CombatSkirmishRows)
  combatCardFace.ts           — PURE: the §3 three-state decision (side, faceUp, cardId) -> face
  combatCardFace.test.ts      — every row of §3's table, both sides, faceUp both ways
  CombatHands.tsx             — bands 5, both clusters
  combatHandConfig.ts         — COMBAT_HAND_CONFIG (a HandLayoutConfig value, not new maths)
  CombatModulesStrip.tsx      — band 4
  CombatHands.css / CombatModulesStrip.css
```

`combatCardFace.ts` is a deliberate sibling of `hud/common/cardFace.ts` and follows its example
exactly: a **pure decision seam** so the "art vs. placeholder vs. back" choice is unit-tested
directly and the renderer stays a thin switch over it. It is combat-local rather than folded into
`cardFace.ts` because its inputs (a `CombatSide`, a `faceUp` flag, a redaction-ambiguous id) are
battle concepts that mean nothing to a hand card.
