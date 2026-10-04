/**
 * eventCardPlay — the PURE "what can I do with the event card I just selected?" classifier
 * (iteration 11, M3; doc `.../iteration11/01-architecture.md` §5, `02-card-taxonomy.md` §3).
 *
 * One function, one plan, two consumers: `hud/event/EventCardTray.tsx` (which card the row lets
 * you act on) and `live/hud/EventCardOptionsRow.tsx` (which buttons the Commands bar shows). They
 * read the SAME plan, so the row can never enable a card the options row then has nothing to show
 * for — the property `unitDropCandidates` already guarantees for the hover highlight vs. the drop
 * (hookup guide §5.2: *"one function, so the highlight can never promise a destination the drop
 * then refuses"*). Sharing the function is not the same as testing the property, so
 * `eventCardPlay.test.ts` asserts it directly (05-testing.md §2.3).
 *
 * ── The spine: `needsResolutionEditor`, NOT `needsResolution` ────────────────────────────────
 * `sc-console/core` already divides every resolution-bearing design into exactly the two classes
 * the maintainer's R4 asks for, and this module CALLS that predicate rather than re-deriving it:
 *
 *   needsResolution(def) === false          → bucket A → R4a  one confirmation button
 *   needsResolutionEditor(def) === false     → bucket B → R4b  one button per offered candidate
 *   needsResolutionEditor(def) === true      → bucket C → R4c/R4d  hand off, or degrade honestly
 *
 * Both predicates are needed and neither is redundant: a design with NO resolution-bearing effect
 * also answers `false` to `needsResolutionEditor` (its `:572` fall-through), so `needsResolution`
 * is what separates "nothing to choose" (A) from "one component to choose" (B).
 *
 * Gating on the broader `needsResolution` where `needsResolutionEditor` belongs is a REAL SHIPPED
 * DEFECT, recorded verbatim in `resolutionEditor.ts:511-541`: **Refinery Bombardement**
 * (`DepleteAreas(maxAreas: 1, optional: false)`) needs a resolution, so a `needsResolution` gate
 * calls it a form and opens a redundant editor — but its eight enumerated candidates each ARE a
 * complete answer. It is pinned here by a named regression test with a negative control that
 * computes the same classification off `needsResolution` and asserts the two DISAGREE.
 *
 * ── The legality rule ───────────────────────────────────────────────────────────────────────
 * Every `command` reachable from a returned plan is **an element of the input `legal`, carried by
 * reference**. Nothing here constructs a command, substitutes a field, or invents an option: an
 * option exists iff the server is offering it right now. The tests assert this with `toBe`, never
 * `toEqual` — the one assertion that distinguishes "selected" from "constructed and coincidentally
 * right" (hookup guide §3.1).
 *
 * ── Honest degradation is a TYPE, not a convention ──────────────────────────────────────────
 * `{kind: 'unsupported', reason, options}` is the contract for every card this UI cannot compose.
 * The card stays visible, stays selectable, says plainly why, and lists whatever complete answers
 * the server offered as plain buttons (`options`, possibly empty). It never offers a wrong or
 * partial answer and it never silently disappears from the row. The `undefined`
 * def case inherits `needsResolutionEditor`'s own fail-safe polarity (`:543` answers `true`):
 * unknown ⇒ `unsupported`, NEVER `confirm`.
 *
 * ── Both `@type`s, one classifier (M4) ──────────────────────────────────────────────────────
 * `PlayEventCard` and `ResolveDrawnEventCard` are the same decision one command apart, so `type`
 * is an input rather than a second function. Two rules make that safe and both are load-bearing:
 *  - the card list is read ONLY through `resolvedCardsOf` (`resolutionEditor.ts:394-398`), which
 *    unifies `PlayEventCard.cards` (`groupBy: ['cards']`) with `ResolveDrawnEventCard.card`
 *    (`groupBy: ['card']` — SINGULAR). A hand-rolled `cmd.cards ?? [cmd.card]` is exactly how the
 *    two drift apart, so there is not one anywhere in this file;
 *  - `candidateResolutionsFor` is called with an EXPLICIT `type` argument, never its default.
 *    After rulesEngine `cf028d6` the same card can be on offer under BOTH `@type`s at once and
 *    those are two different offers that must not merge (`resolutionEditor.ts:400-419`).
 *
 * ── [Iteration 12, M1] The targeting layer (doc `.../iteration12/02-architecture.md` §1) ────────
 * The maintainer's report on the shipped iteration-11 build: *"buttonarea is used too often for
 * options… there is an event card that destroys all transports on a route — I don't want to select
 * the route in the buttonarea, I want to click the route on the map!!"* The matrix that answers it
 * found the complaint generalises: **all six bucket-B designs name something that is, or could be,
 * on screen.** So this classifier grows two more shapes, `branch` and `target`, and one rule
 * governs which surface an option gets:
 *
 *   *The button area is for actions with no board referent. Anything that names a thing on the
 *   board is chosen by pointing at that thing.*
 *
 * It stays ONE entry point (`eventCardPlayPlan`), which is non-negotiable: the tray and the options
 * row read the SAME plan, and that is what guarantees the tray can never enable a card the options
 * row has nothing to show for. And it stays a function of the offered resolution's wire `@kind`
 * alone — `eventCardTargets.ts` does that projection with no card name in it.
 *
 * **`WIRED_TARGET_KINDS` is the sequencing device** and it is empty in M1, so this milestone is a
 * pure no-op on screen and every pre-existing case in `eventCardPlay.test.ts` passes UNMODIFIED.
 * Read that constant's own header before adding to it.
 *
 * No React, no store, no `await`, no I/O — see the colocated `eventCardPlay.test.ts`.
 */
import {
  candidateResolutionsFor,
  cardsGroupKey,
  describeResolution,
  idKey,
  labelCommand,
  needsResolution,
  needsResolutionEditor,
  resolutionModelsFor,
  resolvedCardsOf,
  // [Iteration 12, M4] the compose → submit path (07-implementation-seams.md §3 steps 3–4). Added
  // to this SAME top-level import rather than a second `from 'sc-console/core'` statement, for the
  // same reason M1's own block above avoids one: one import site per module is this file's own
  // house style, even where it isn't lint-enforced.
  toResolution,
  withResolution,
} from 'sc-console/core'
import type {
  AreaResourceCardId,
  Command,
  EventCardDefJson,
  EventCardId,
  EventCardResolution,
  LabelCtx,
  LeadershipCardId,
  PlanetId,
  PlayEventCard,
  ResolutionBearingCommand,
  ResolutionCtx,
  ResolutionModel,
  ResolutionSelection,
  ResolveDrawnEventCard,
  UnitId,
} from 'sc-console/core'
// ── Iteration 12, M1 — the targeting layer's own import. APPEND-ONLY: the projection is pure and
//    has no dependency of its own, so this line adds no transitive weight to the classifier.
import { WIRED_TARGET_KINDS, projectResolutionTarget } from './eventCardTargets'
import type { EventCardBoardTargetKind, EventCardTarget } from './eventCardTargets'
// ── Iteration 12, M8 — the branch derivation's own import (07-implementation-seams.md §4). APPEND-
//    ONLY, same convention as M1's block above: `branchLabel` is pure, has no dependency of its
//    own, and this file is the ONLY caller — see `branchPlanFor` at the bottom of this file.
import { branchLabel } from './eventCardBranchLabels'

/** The two resolution-bearing commands this iteration classifies (`DeclineEventCards`, the third
 *  in-scope type, is NOT here on purpose: it names no card, has no board target, and already has
 *  its one surface in the Commands bar — README D2). */
export type EventCardPlayCommandType = 'PlayEventCard' | 'ResolveDrawnEventCard'

/**
 * Where a bucket-C ("form") card's resolution is composed instead — a surface that already exists.
 * **M3 landed no branch that returns one.** M5 (landed) adds `'overlayTechnology'`, keyed off
 * `GrantsTechnology`, via `handoffFor`'s table. **[Defect fix, over M3×M7]** `'grantedUnitStaging'`
 * (keyed off `GainUnits`/`GainUnitsOrTransports`) is added here too, in the same fix that flips the
 * five designs' tests below — M7 shipped the staging surface itself but never this row, so those
 * five cards told the player "use the console for now" while the staging tiles it opened sat right
 * there (README D1/D2's exact failure class). M6b adds `'overlayUpgrades'`, keyed off
 * `GrantsBuildingOrModule` (Base Construction/Brilliant Engineering) — `handoffFor`'s exact
 * `GrantsTechnology` row, one command over, opening the SAME Build overlay at its Upgrades page.
 */
export type HandoffTarget = 'overlayTechnology' | 'overlayUpgrades' | 'grantedUnitStaging'

/** One button in the options row. `command` is an element of the input `legal`, by reference. */
export interface EventCardPlayOption {
  label: string
  command: Command
}

/**
 * [Iteration 12, M1] One R-D branch row — the choice between two *kinds* of action, which has no
 * board referent and therefore belongs in the button area (README's "the one rule", exception 3).
 *
 * ⚠ **`model` is load-bearing, not informational.** It is the `ResolutionModel` this branch's
 * bounds were read off, carried through to the eventual `toResolution(model, selection)` call,
 * which **throws at runtime** on a kind mismatch with no type error to warn you (hazard H10,
 * `07-implementation-seams.md` §3 step 4). A split-effect card returns TWO models; re-deriving
 * "the model" at submit time is how the wrong one gets picked.
 */
export interface EventCardBranchOption {
  /** The target kind pressing this row enters. */
  kind: EventCardBoardTargetKind
  /** From `branchLabel(model, ctx)` — never a hand-written string (`07` §4). */
  label: string
  /** ⚠ See this interface's header. */
  model: ResolutionModel
}

/** [Iteration 12, M1] One pointable option: the board thing, and the offered command behind it. */
export interface EventCardTargetOption {
  target: EventCardTarget
  /** An element of the input `legal`, by reference — the legality rule is unchanged. */
  command: Command
}

/**
 * [Iteration 12, M4] A `target` plan's multi-step marker, filled in over M1's `{min,max}` stub
 * (that interface's own header names M4 as the one that gives it real bounds). `min`/`max` are
 * read straight off the `ResolutionModel` (07 §3 step 2, hazard H6) — never off `candidates.length`.
 *
 * `model` and `confirm` exist for exactly one reason, hazard H10 (`07-implementation-seams.md` §3
 * step 4): `toResolution(model, selection)` **throws at runtime** on a kind mismatch, with no type
 * error to warn you, so the model used to read the bounds must be the SAME model `confirm` closes
 * over — never re-derived at submit time. Building this object is the ONE place that happens; every
 * later caller (`EventCardOptionsRow.tsx`, `eventCardComposeStore` consumers) only ever calls
 * `confirm`, never `toResolution`/`withResolution` directly.
 */
export interface EventCardComposeSession {
  /** `0` when the model is `optional` (a composition of nothing is itself a valid answer), else `1`. */
  min: number
  /** Read off `model.max` / `model.count` — never off how many candidates happened to be listed. */
  max: number
  /** ⚠ See this interface's header — carried through to `confirm`, never re-derived. */
  model: ResolutionModel
  /**
   * Builds the command the accumulated `picked` targets submit, or `null` when they are out of
   * `[min, max]`, name a target kind this session cannot compose, or match no real offered
   * candidate. Pure — reference-matches every picked target against the REAL offered candidates
   * (`07` §2.1: an id like `AreaResourceCardId` is matched, never constructed) and returns
   * `withResolution(carrier, card, toResolution(model, selection))` over the SAME carrier and model
   * this session was built from.
   */
  confirm: (picked: readonly EventCardTarget[]) => Command | null
}

export type EventCardPlayPlan =
  /** R4a — nothing to choose. One button: the offered command, labelled by `labelCommand`. */
  | { kind: 'confirm'; command: Command; label: string }
  /** R4b — N complete answers. N buttons, each submitting its own offered command verbatim.
   *
   *  **[Iteration 12, M1] `pick` NARROWS.** Once a target kind is in `WIRED_TARGET_KINDS`, the
   *  designs whose candidates project to it return `target` instead. `pick` survives for plans
   *  that are entirely abstentions, for the batch case in bucket A, and — while a kind is still
   *  unwired — as the pre-iteration-12 fall-through. It is kept rather than deleted because
   *  removing a fail-open shape to prove a point is how the next engine card breaks the UI. */
  | { kind: 'pick'; options: readonly EventCardPlayOption[] }
  /** R4c/R4d — hand off to a surface that already exists (M5/M6b/M7). */
  | { kind: 'handoff'; target: HandoffTarget; hint: string }
  /**
   * [Iteration 12, M1 shape / M8 derivation] R-D's branch step. Offered when one card's candidates
   * project to MORE THAN ONE board target kind (ignoring abstentions). **Pressing a row submits
   * nothing** — it records the branch and its model in `eventCardComposeStore` and hands the board
   * the input.
   */
  | { kind: 'branch'; options: readonly EventCardBranchOption[] }
  /**
   * [Iteration 12, M1] The board is now the input surface (`02-architecture.md` §1.2).
   *
   * `targets` are the pointable options, each carrying the offered command by reference;
   * `abstentions` are the genuine no-referent options that stay in the button area (Rich Vein's
   * *"don't un-deplete anything"*, The End Draws Near's *"take 1 conquest point"*).
   *
   * `compose` is the multi-step marker: `null` means one click submits the carried command
   * verbatim. Non-null means the player accumulates between `min` and `max` targets and a Confirm
   * row submits one composed command (M4/M8/M9/M10). Its bounds come from the `ResolutionModel`
   * (`model.max` / `model.optional` / `model.count`) and **never** from `candidates.length` —
   * `depleteAreasChoices` offers a deliberately non-exhaustive sample (14 of 79 possible ≤2-subsets),
   * so counting candidates would silently cap the player at what the server happened to list
   * (hazard H6, corrected by `07-implementation-seams.md` §3 step 2).
   *
   * **[Iteration 12, M4]** filled in {@link EventCardComposeSession}'s full shape over this stub —
   * see that interface for why `model` and `confirm` are there and not just `{min, max}`.
   */
  | {
      kind: 'target'
      targetKind: EventCardBoardTargetKind
      targets: readonly EventCardTargetOption[]
      abstentions: readonly EventCardPlayOption[]
      compose: EventCardComposeSession | null
    }
  /**
   * A form composed in the button area itself, for designs whose answer names more than one thing
   * and has no board surface: Surprise Assault, Inspiring Leadership. See {@link EventCardForm}.
   */
  | { kind: 'form'; form: EventCardForm }
  /** Honest degradation: the reason, plus every offered complete answer as a plain button (capped
   *  at {@link UNSUPPORTED_OPTION_CAP}; the reason says so when it is). */
  | { kind: 'unsupported'; reason: string; options: readonly EventCardPlayOption[] }

export interface EventCardPlayInput {
  /** The live legal set, verbatim. Every command in the returned plan comes out of THIS array. */
  legal: readonly Command[]
  /** The engine `EventCardId` of the selected card (ui `CardId`s are converted by the caller). */
  card: EventCardId
  /** Which command is being composed — see this file's header on why it is an input. */
  type: EventCardPlayCommandType
  /** The design, from `CatalogIndex.eventCardDef`. `undefined` ⇒ `unsupported` (fail-safe). */
  def: EventCardDefJson | undefined
  /** The one label source the whole app uses (`liveLabelCtx()`), never a hand-written string. */
  labelCtx: LabelCtx
}

// ── the reason strings, exported so the row and its tests read the SAME text ─────────────────

/** The server is not offering this card right now — e.g. a pending recursive resolution has
 *  precedence (`Rejection.RecursiveEventCardResolutionMustBeResolvedFirst`), or the per-turn
 *  execution limit is already spent. Stated as an OBSERVATION of `legal`, never as a client-side
 *  rule: this module computes no limit and pre-empts no rejection. */
export const REASON_NOT_OFFERED =
  'this card is not on offer right now — the server is not listing it as playable'

/** The catalog does not know this design, so we cannot tell a 4-entry pick from a 3,000-entry
 *  cross product. `needsResolutionEditor(undefined)` answers `true` for the same reason (`:543`)
 *  and this inherits its polarity: unknown never becomes a single confirm button — the offered
 *  answers are listed as they are, one button each. */
export const REASON_UNKNOWN_DESIGN =
  "this card's design isn't in the catalog — choose one of the offered resolutions below"

/** A genuine cross product of independently-chosen components (R4c/R4d) that no surface composes.
 *  Every design shipped today has a handoff, branch, compose or form plan, so this is the
 *  fall-through for an unknown future effect (or a composer refusing a malformed offer). */
export const REASON_NEEDS_EDITOR =
  "this card's choices can't be composed here — choose one of the offered resolutions below"

/** [Iteration 11, M5] The `overlayTechnology` handoff's hint text.
 *
 *  **[Iteration 12, M12 — CORRECTION over the M5 doc above] No longer a button label.** This used
 *  to be the text of a button the player had to press to open the Build overlay — a redundant
 *  second step, since selecting Technological Advance/Breakthrough in the tray is already an
 *  unambiguous statement of intent (`01-event-card-action-matrix.md` §4.5). The overlay now opens
 *  ITSELF the moment this plan exists (`EventCardOptionsRow.tsx`'s own M12 section), the same
 *  emergent-open idiom {@link HINT_GRANTED_UNIT_STAGING} already used one milestone earlier — so
 *  this is now plain hint text, not an affordance, and reads that way. Exported so the row and its
 *  test read the SAME text, mirroring the `REASON_*` constants' own convention. */
export const HINT_OVERLAY_TECHNOLOGY = 'Choose a technology in the Build overlay.'

/** [Iteration 11, defect fix over M3×M7] The `grantedUnitStaging` handoff's hint text — NOT a
 *  button label. `EventCardStaging.tsx` opens itself, unconditionally, off a presence check on
 *  `legal` (its own header: *"'Open' is emergent, not an action"* — there is no `openStaging()`
 *  anywhere in this repo). Selecting one of these five designs already made the server offer a
 *  `GainUnitsChoice`, which is the same fact this classifier is reading here — so the staging
 *  tiles are ALREADY on screen by the time this hint would render. A button that "opens" them
 *  would be a second surface for the one thing the tray selection already did, which is the exact
 *  defect this fix removes. So this is a plain line, not a button — see `EventCardOptionsRow.tsx`'s
 *  handoff block, which — **as of Iteration 12, M12** — renders every handoff target as text for
 *  exactly this reason (`overlayTechnology`/`overlayUpgrades` included, no longer just this one). */
export const HINT_GRANTED_UNIT_STAGING = 'Drag the granted unit onto the map from the staging area above.'

/** [Iteration 11, M6b] The `overlayUpgrades` handoff's hint text — Base Construction / Brilliant
 *  Engineering. `HINT_OVERLAY_TECHNOLOGY`'s exact sibling, including its Iteration 12 M12
 *  correction (no longer a button label — see that constant's own header). */
export const HINT_OVERLAY_UPGRADES = 'Choose a building or module in the Build overlay.'

/**
 * [Iteration 12, M1] The one line the button area shows while the BOARD is the input surface —
 * per target kind, so the sentence names the actual gesture. Not command text (which always comes
 * from `labelCommand`/`describeResolution`) but UI chrome, the same class of string as
 * {@link HINT_GRANTED_UNIT_STAGING}, and exported for the same reason: the row and its tests read
 * the SAME text.
 *
 * A `Record` keyed by the target kind rather than a `switch`, so adding a target kind to
 * `EventCardTarget` fails to compile until this table has a row for it — the sentence can never
 * silently go missing for a newly-wired kind.
 */
export const HINT_TARGET_BY_KIND: Readonly<Record<EventCardBoardTargetKind, string>> = {
  area: 'Pick one of the highlighted areas on the map.',
  route: 'Pick one of the highlighted routes on the map.',
  routeEnd: 'Pick one of the highlighted route ends on the map.',
  inPlayCard: 'Pick one of the event cards shown above.',
  unitsToArea: 'Drag the highlighted units onto a destination area.',
  transportMoves: 'Drag a transport onto one of the highlighted routes.',
}

/**
 * [Iteration 12, M1] The way back out of a targeting plan, and it is **mandatory**, not a courtesy:
 * `eventCardTrayToggleVisible` answers `false` once a card is selected, so with the tray auto-hidden
 * there is no other affordance that can restore it (`02-architecture.md` §4.1). Pressing it clears
 * the tray selection, which un-hides the tray and clears the composition through the effects
 * `EventCardTray.tsx` already owns.
 */
export const LABEL_CANCEL_TARGETING = 'Cancel — choose a different event card'

/**
 * [Iteration 12, M4] The Confirm row's label for a `target` plan whose `compose` is non-null — UI
 * chrome, the same class of hand-written string as {@link LABEL_CANCEL_TARGETING}, never a command
 * description (those always come from `labelCommand`/`describeResolution`). Exported so the row and
 * its tests read the SAME text.
 */
export const LABEL_CONFIRM_COMPOSE = 'Confirm selection'

/** `DepleteAreas` with more than one area, or an optional one. `LegalCommandGenerator
 *  .depleteAreasChoices` builds a DELIBERATELY NON-EXHAUSTIVE sample of the answer space (the
 *  empty set when optional, every single area, and exactly ONE `maxAreas`-sized combination — 14
 *  of the 79 possible ≤2-subsets on a 12-area board), so presenting the offered candidates as
 *  "your options" would be a lie by omission (02-card-taxonomy.md §6.1). */
export const REASON_NON_EXHAUSTIVE_CANDIDATES =
  'this card allows more combinations than the server pre-lists — choose one of the offered ones below'

/** The design says it has a resolution, but the offered command carries no candidate for THIS
 *  card. Defensive: it would mean the engine offered a resolution-bearing command with an empty
 *  `resolutions` entry for the card it names. Degrades to a plain line rather than to a bare
 *  "confirm" that would submit an unresolved command. */
export const REASON_NO_CANDIDATES =
  'the server offered this card but listed no options for it, so it cannot be played right now'

/** How many offered answers an `unsupported` plan lists before it stops (a form's cross product
 *  can run to thousands). The reason line names the total when the list is cut. */
export const UNSUPPORTED_OPTION_CAP = 30

/** `{kind:'unsupported'}` over `offers`, each listed verbatim with its `labelCommand` label. */
function unsupportedWithOffers(
  reason: string,
  offers: readonly Command[],
  labelCtx: LabelCtx,
): EventCardPlayPlan {
  const shown = offers.slice(0, UNSUPPORTED_OPTION_CAP)
  const suffix =
    offers.length > shown.length ? ` (showing ${shown.length} of ${offers.length})` : ''
  return {
    kind: 'unsupported',
    reason: reason + suffix,
    options: shown.map((c) => ({ label: labelCommand(c, labelCtx), command: c })),
  }
}

// ── the classifier ───────────────────────────────────────────────────────────────────────────

/**
 * The offered commands of `type` whose own card list names `card`.
 *
 * `resolvedCardsOf` is the ONLY place either command's card list is read in this module (see the
 * header). The cast happens AFTER the `@type` check, never before it — exactly as
 * `candidateResolutionsFor` does it, and for the same reason: sibling command variants print an
 * unrelated `card` field of a different id type.
 */
function offeredCommandsFor(
  legal: readonly Command[],
  card: EventCardId,
  type: EventCardPlayCommandType,
): Command[] {
  return legal.filter(
    (c) => c['@type'] === type && resolvedCardsOf(c as unknown as ResolutionBearingCommand).includes(card),
  )
}

/** This command's own card group, as `candidateResolutionsFor`'s `cards` argument wants it. */
function cardGroupOf(cmd: Command): readonly EventCardId[] {
  return resolvedCardsOf(cmd as unknown as ResolutionBearingCommand)
}

/** Whether `cmd` files exactly `resolution` under `card`. Identity is by `idKey`, the same
 *  structural key `candidateResolutionsFor` de-duplicates with, so the two can never disagree
 *  about which offered command a listed candidate came from. */
function carriesResolution(cmd: Command, card: EventCardId, resolution: EventCardResolution): boolean {
  const wanted = idKey(resolution)
  for (const entry of (cmd as unknown as ResolutionBearingCommand).resolutions ?? []) {
    if (entry.key !== card) continue
    if (idKey(entry.value) === wanted) return true
  }
  return false
}

/** One offered candidate, paired with the `legal` element that carries it (by reference). */
interface OfferedCandidate {
  candidate: EventCardResolution
  command: Command
}

/**
 * Every candidate the offered commands list for `card`, each paired with its carrier.
 *
 * Grouped by `cardsGroupKey` because `PlayEventCard.cards` is a BATCH (Versatile Strategy can
 * raise the per-turn execution limit above one, `Command.java:392-394`), so the same card can be
 * offered inside more than one batch and each batch is a separate offer with its own candidate
 * list. `candidateResolutionsFor` is called once per group, always with an explicit `type`.
 *
 * **[Iteration 12, M1] Extracted verbatim out of `pickOptions`** so the button list and the board
 * targeting read the SAME enumeration in the same order. That is the hookup guide §5.2 property
 * one level up from the map: the two surfaces cannot disagree about which candidates exist,
 * because there is one function that says so. Nothing about the loop changed — which is why every
 * pre-existing `eventCardPlay.test.ts` case passes unmodified.
 */
function offeredCandidates(
  legal: readonly Command[],
  offers: readonly Command[],
  card: EventCardId,
  type: EventCardPlayCommandType,
): OfferedCandidate[] {
  const out: OfferedCandidate[] = []
  const seenGroups = new Set<string>()
  for (const offer of offers) {
    const group = cardGroupOf(offer)
    const groupKey = cardsGroupKey(group)
    if (seenGroups.has(groupKey)) continue
    seenGroups.add(groupKey)
    const inGroup = offers.filter((c) => cardsGroupKey(cardGroupOf(c)) === groupKey)
    // Explicit `type` — never the `'PlayEventCard'` default (see this file's header, cf028d6).
    for (const candidate of candidateResolutionsFor(legal, group, card, type)) {
      const command = inGroup.find((c) => carriesResolution(c, card, candidate))
      // Unreachable: the candidate came out of this very group's commands. Skipped rather than
      // asserted so a plan can never contain an option with no `legal` element behind it.
      if (!command) continue
      out.push({ candidate, command })
    }
  }
  return out
}

/**
 * Bucket B — one button per offered candidate, labelled by the candidate's OWN
 * `describeResolution` and carrying the offered command it came out of, verbatim.
 */
function pickOptions(candidates: readonly OfferedCandidate[], labelCtx: LabelCtx): EventCardPlayOption[] {
  return candidates.map(({ candidate, command }) => ({
    label: describeResolution(candidate, labelCtx),
    command,
  }))
}

/**
 * [Iteration 12, M1] The board plan for a set of offered candidates — or `null`, meaning
 * *"not from the board; fall through to the pre-iteration-12 behaviour"*.
 *
 * There are four distinct reasons this answers `null`, and each is a deliberate fail-safe rather
 * than an oversight:
 *
 *  1. **an unrecognised wire `@kind`** — `projectResolutionTarget` returned `null`, i.e. this build
 *     does not know what the candidate names. Degrades to `unsupported` (offers listed verbatim), never to a
 *     confirm button (the polarity `needsResolution(undefined) === false` inverted once already);
 *  2. **`{kind:'overlay'}`** — the two purchase variants compose in the Build overlay, a surface
 *     that is already shipped and already has its `handoff`. Giving them a second one would be
 *     hazard H2 (two surfaces for one `legal` fact), the exact defect iteration 11 shipped;
 *  3. **zero or more than one board target kind** — zero means the plan is entirely abstentions,
 *     which is a button list and stays `pick`; more than one is R-D's branch step, whose derivation
 *     is **M8's** (this milestone lands the shape only, and `branchLabel` beside it);
 *  4. **the kind is not in `WIRED_TARGET_KINDS`** — its map wiring has not landed yet. This is the
 *     whole sequencing device: M1 ships that set EMPTY, so this function always answers `null`
 *     today and M1 is a pure no-op on screen.
 *
 * `compose` is `null` here on purpose: this milestone routes only bucket B (`needsResolutionEditor`
 * === `false`), where each candidate is already a complete answer, so one click submits the
 * carried command verbatim. **The bucket-C/compose path is M4's** — a bucket-C card routed through
 * here with `compose: null` would let one click submit a partial answer, so bucket C keeps its
 * shipped `handoff`/`unsupported` behaviour until M4 derives real bounds off the `ResolutionModel`.
 */
function targetPlan(
  candidates: readonly OfferedCandidate[],
  labelCtx: LabelCtx,
): EventCardPlayPlan | null {
  const targets: EventCardTargetOption[] = []
  const abstentions: EventCardPlayOption[] = []
  const kinds = new Set<EventCardBoardTargetKind>()
  for (const { candidate, command } of candidates) {
    const projected = projectResolutionTarget(candidate)
    if (projected === null) return null // (1) unknown `@kind`
    for (const target of projected) {
      if (target.kind === 'overlay') return null // (2) the Build overlay already owns this
      if (target.kind === 'none') {
        abstentions.push({ label: describeResolution(candidate, labelCtx), command })
        continue
      }
      kinds.add(target.kind)
      targets.push({ target, command })
    }
  }
  if (kinds.size !== 1) return null // (3) all-abstentions ⇒ `pick`; >1 ⇒ M8's branch step
  const targetKind = [...kinds][0]!
  if (!WIRED_TARGET_KINDS.has(targetKind)) return null // (4) the sequencing device
  return { kind: 'target', targetKind, targets, abstentions, compose: null }
}

/**
 * WORDING ONLY, for a card `needsResolutionEditor` has ALREADY classified as a form. The branch
 * decision is that predicate's and nothing here re-derives it — this picks which honest sentence
 * to print, by effect KIND alone (no `maxAreas`/`optional` read: a `DepleteAreas` design that
 * reaches this function is necessarily the multi-or-optional shape, because that is the only way
 * `needsResolutionEditor`'s own `DepleteAreas` arm returns `true`).
 */
function formReason(def: EventCardDefJson): string {
  for (const effect of def.effects ?? []) {
    if (effect.kind === 'DepleteAreas') return REASON_NON_EXHAUSTIVE_CANDIDATES
  }
  return REASON_NEEDS_EDITOR
}

/**
 * Which existing surface a form-classified design's resolution is composed on, keyed off the
 * design's OWN effect KIND — never off a flag inside that effect. This is a TABLE meant to take
 * one more row per milestone that adds a handoff:
 *
 *   M5             — `GrantsTechnology`        → `'overlayTechnology'`
 *   defect fix     — `GainUnits`/`GainUnitsOrTransports` → `'grantedUnitStaging'` (this fix;
 *                     M7 shipped the surface but never this row — see `HandoffTarget`'s header)
 *   M6b            — `GrantsBuildingOrModule`  → `'overlayUpgrades'`
 *
 * A design whose effect kind has no row here falls through to `undefined`, and the caller degrades
 * it honestly via {@link formReason} — this table is purely additive, never a fallback of its own.
 *
 * **`free` is not read.** `GrantsTechnology(false)` (Technological Advance) and
 * `GrantsTechnology(true)` (Technological Breakthrough) hand off to the exact same page: the
 * server already expresses the discount as the offered resolution's own payment
 * (`13-build-modal.md` §13.19), so this classifier has nothing to branch on. A `free`-flag read
 * here would be a bug (`.../iteration11/03-resolution-kinds/10-purchaseTechnology.md`). The SAME
 * claim holds for `GrantsBuildingOrModule(free)` (Base Construction/Brilliant Engineering, doc
 * `09-purchaseBuildingOrModule.md`) — the row below reads none of it either.
 */
function handoffFor(def: EventCardDefJson): { target: HandoffTarget; hint: string } | undefined {
  for (const effect of def.effects ?? []) {
    if (effect.kind === 'GrantsTechnology') {
      return { target: 'overlayTechnology', hint: HINT_OVERLAY_TECHNOLOGY }
    }
    if (effect.kind === 'GrantsBuildingOrModule') {
      return { target: 'overlayUpgrades', hint: HINT_OVERLAY_UPGRADES }
    }
    if (effect.kind === 'GainUnits' || effect.kind === 'GainUnitsOrTransports') {
      return { target: 'grantedUnitStaging', hint: HINT_GRANTED_UNIT_STAGING }
    }
  }
  return undefined
}

/**
 * The plan for one selected event card. Total: always returns one of the four shapes, never
 * throws, never returns an empty `pick` — the tray offers the card, so the row always has either
 * a button or a stated reason (05-testing.md §2.3).
 */
export function eventCardPlayPlan(input: EventCardPlayInput): EventCardPlayPlan {
  const { legal, card, type, def, labelCtx } = input
  const offers = offeredCommandsFor(legal, card, type)
  // `legal` first, deliberately: "the server isn't offering this" is both the more informative
  // answer and the one that keeps the projection from ever answering a legality question.
  if (offers.length === 0) return { kind: 'unsupported', reason: REASON_NOT_OFFERED, options: [] }
  // Fail-safe polarity, inherited from `needsResolutionEditor(undefined) === true` (`:543`). Note
  // `needsResolution(undefined)` answers FALSE, so an unguarded bucket-A path would have turned an
  // unknown design into a `confirm` button — the exact inversion this guard exists to prevent.
  if (!def) return unsupportedWithOffers(REASON_UNKNOWN_DESIGN, offers, labelCtx)

  // ── bucket A (R4a): no resolution-bearing effect at all — the command IS the whole answer.
  if (!needsResolution(def)) {
    const only = offers[0]!
    if (offers.length === 1) return { kind: 'confirm', command: only, label: labelCommand(only, labelCtx) }
    // >1 only via the batch case above: each offered batch is a complete, distinct answer, so
    // they are listed rather than one of them being picked on the player's behalf.
    return { kind: 'pick', options: offers.map((c) => ({ label: labelCommand(c, labelCtx), command: c })) }
  }

  // ── bucket C (R4c/R4d): a form. Hand off (M5/M6b/M7), branch (M8), compose (M4), or say so plainly.
  if (needsResolutionEditor(def)) {
    const handoff = handoffFor(def)
    if (handoff) return { kind: 'handoff', ...handoff }
    // [Iteration 12, M8] …and if the form is actually TWO different kinds of action bundled under
    // one card (Emergency Rerouting), the button area asks which kind first (R-D) and the board
    // takes over from there. `null` ⇒ not a branch; fall through to the existing honest reason —
    // see `branchPlanFor`'s own header for the full four-case story.
    const branch = branchPlanFor(legal, offers, card, type, def, labelCtx)
    if (branch) return branch
    // [Iteration 12, M4] …and if the form names a SINGLE thing on an already-wired board surface —
    // Refinery Sabotage / Materials Shortage's `DepleteAreas(maxAreas>1 or optional)` — the board
    // takes the picks and a Confirm row submits one composed command. `null` ⇒ not composable (yet);
    // see `composePlanFor`'s own header.
    const composed = composePlanFor(legal, offers, card, type, def, labelCtx)
    if (composed) return composed
    // [Iteration 12, M11] …and Navigation Error's `SwapsZAxisRouteEndpoints` is the same story one
    // model kind over — the board takes TWO z-axis route-end picks and a Confirm row submits one
    // composed command. Its own headed section at the bottom of this file says why it is a sibling
    // of `composePlanFor` rather than a widening of it. `null` ⇒ not this design; fall through.
    const swapped = composeSwapZAxisPlanFor(legal, offers, card, type, def, labelCtx)
    if (swapped) return swapped
    // …and Surprise Assault / Inspiring Leadership compose in the button area itself — see the
    // "button-area forms" section at the bottom of this file. `null` ⇒ not one of those designs.
    const form = formPlanFor(legal, offers, card, type, def, labelCtx)
    if (form) return form
    return unsupportedWithOffers(formReason(def), offers, labelCtx)
  }

  // ── bucket B (R4b): every enumerated candidate is already a complete, labelable answer.
  const candidates = offeredCandidates(legal, offers, card, type)
  // [Iteration 12, M1] …and if the thing those answers NAME is on the board, and its wiring has
  // shipped, the board is the surface instead of a button list. `null` ⇒ the pre-iteration-12
  // behaviour below, byte for byte. `WIRED_TARGET_KINDS` is empty in M1, so it is always `null`.
  const board = targetPlan(candidates, labelCtx)
  if (board) return board
  const options = pickOptions(candidates, labelCtx)
  if (options.length === 0) return { kind: 'unsupported', reason: REASON_NO_CANDIDATES, options: [] }
  return { kind: 'pick', options }
}

/** Whether this plan gives the player something to press OR to point at. `false` ⇒ the row shows
 *  an honest line instead — never nothing. Exported so the tray and the row agree by construction.
 *  A `form` is actionable (its rows are buttons), and so is an `unsupported` plan that lists offers.
 *
 *  [Iteration 12, M1] A `target` plan is actionable even when its `abstentions` are empty: the
 *  affordance is the board, not the button area. A `branch` plan is actionable because its rows
 *  ARE buttons (they just submit nothing — they enter a targeting mode). */
export function eventCardPlanIsActionable(plan: EventCardPlayPlan): boolean {
  return (
    plan.kind === 'confirm' ||
    (plan.kind === 'pick' && plan.options.length > 0) ||
    plan.kind === 'handoff' ||
    plan.kind === 'target' ||
    (plan.kind === 'branch' && plan.options.length > 0) ||
    plan.kind === 'form' ||
    (plan.kind === 'unsupported' && plan.options.length > 0)
  )
}

/** Whether this plan puts the BOARD in play — the one bit `EventCardTray` needs in order to get
 *  the cards out of the way (R2's contextual hide, `02-architecture.md` §4). Deliberately a
 *  predicate over the plan rather than a field on it: the plan stays a description of the offer,
 *  and the hide stays a policy the tray applies. */
export function eventCardPlanWantsTheBoard(plan: EventCardPlayPlan): boolean {
  return plan.kind === 'target' || plan.kind === 'branch'
}

/**
 * [Defect fix, live play] Whether acting on this plan happens on SOME OTHER SURFACE than the tray —
 * the board (`target`/`branch`) or a panel that opens itself (`handoff`: the Build overlay's
 * Technology/Upgrades pages, or the granted-unit staging area).
 *
 * *"when clicking an event card to execute it, depending on the event card, either a staging area
 * opens, or the inventory opens, or something similar, prompting me to do something - however the
 * event card stays enlarged in the center of the screen, blocking me from doing the action."*
 *
 * A strict superset of {@link eventCardPlanWantsTheBoard}, and deliberately a SECOND predicate
 * rather than a widening of that one: they answer different questions and have different consumers.
 * `wantsTheBoard` decides whether the tray ROW gets out of the way, and a `handoff` must not be
 * added to it — hiding the row while a card is selected leaves no toggle and no Cancel
 * (`eventCardTrayVisibility`), so the player would be stranded behind the Build overlay with no way
 * to deselect. This predicate decides only whether the selected card is drawn ENLARGED, which has
 * no such lifecycle: the small tray card stays, still clickable to deselect (`select` toggles), and
 * only the full-size portal over the middle of the screen goes away.
 *
 * `confirm` and `pick` are excluded on purpose. Their affordance is the Commands bar — a couple of
 * buttons along the bottom — and seeing the card you are deciding about is useful there, which is
 * what the enlarge was for in the first place.
 */
export function eventCardPlanUsesAnotherSurface(plan: EventCardPlayPlan): boolean {
  return (
    eventCardPlanWantsTheBoard(plan) ||
    plan.kind === 'handoff' ||
    // Surprise Assault's units are dragged on the map, so the enlarged card must not cover it.
    (plan.kind === 'form' && plan.form.kind === 'relocateUnits')
  )
}

/** Every `legal` element a plan would submit — the executable form of the legality rule, used by
 *  `eventCardPlay.test.ts`'s whole-taxonomy `toBe`-identity loop (05-testing.md §2.2).
 *
 *  [Iteration 12, M1] A `target` plan's commands are its targets' carriers plus its abstentions',
 *  all still `legal` elements by reference. A `branch` plan contributes NONE — pressing a branch
 *  row submits nothing at all, which is a property worth stating here rather than only in a test. */
export function commandsInPlan(plan: EventCardPlayPlan): Command[] {
  if (plan.kind === 'confirm') return [plan.command]
  if (plan.kind === 'pick' || plan.kind === 'unsupported') return plan.options.map((o) => o.command)
  if (plan.kind === 'form') return [...plan.form.offered]
  if (plan.kind === 'target') {
    return [...plan.targets.map((t) => t.command), ...plan.abstentions.map((o) => o.command)]
  }
  return []
}

// ═══════════════════════════════════════════════════════════════════════════════════════════════
// [Iteration 12, M8] R-D's branch derivation — this milestone's OWN headed section. Nothing above
// this line belongs to M8 (it is M1's classifier, touched only by the one `branchPlanFor(...)` call
// inside `eventCardPlayPlan`'s bucket-C arm, commented at its call site); nothing below is read by
// M1 or by M4's compose derivation. Doc `.../iteration12/07-implementation-seams.md` §3 step 1 and
// §4 are this section's spec, quoted rather than paraphrased where it matters.
// ═══════════════════════════════════════════════════════════════════════════════════════════════

/**
 * The board target kind one `ResolutionModel` kind names — the middle→right columns of
 * `07-implementation-seams.md` §1's table, restated as code because a branch ROW needs exactly this
 * mapping and nothing upstream already exposes it (`eventCardTargets.ts` maps the WIRE `@kind`, one
 * vocabulary to the left; see that file's header on why the three vocabularies never collapse into
 * one switch).
 *
 * `null` for the two purchase kinds (`purchaseBuildingOrModule`, `purchaseTechnology`, which name
 * the already-shipped Build overlay, `'overlay'` in `eventCardTargets.ts`'s own vocabulary) and for
 * `'none'` (the 13th `ResolutionModel` member, `07-implementation-seams.md` §1's CLARIFICATION —
 * carries no board referent and is never reachable here anyway, since `resolutionModelsFor` only
 * ever returns `[{kind:'none'}]` alone). Both degrade the WHOLE branch plan to `null` in the caller,
 * never to a branch row with nothing to point at — the same fail-safe polarity `projectResolutionTarget`
 * and `targetPlan` already use for an unrecognised or non-board kind.
 */
function branchModelKind(kind: ResolutionModel['kind']): EventCardBoardTargetKind | null {
  switch (kind) {
    case 'gainUnits':
    case 'depleteAreas':
    case 'undepleteArea':
      return 'area'
    case 'gainTransports':
    case 'chooseRoute':
      return 'route'
    case 'relocateTransports':
      return 'transportMoves'
    case 'relocateUnits':
      return 'unitsToArea'
    case 'swapZAxis':
      return 'routeEnd'
    case 'chooseOpponentsEventCard':
    case 'endDrawsNear':
      return 'inPlayCard'
    case 'purchaseBuildingOrModule':
    case 'purchaseTechnology':
    case 'none':
      return null
    // The three BW11 kinds (ui-console 8b26927). None is ever one branch of a split-effect design
    // (each is its card's ONLY model, so `models.length > 1` never holds for it), and none has a
    // live-HUD board target yet: `projectResolutionTarget` maps none of their wire `@kind`s, so
    // their cards are handled elsewhere (a pick, or a button-area form). Pointing a
    // branch row at a target the board cannot draw would be the opposite of that fail-safe.
    // `defendOrder` names an area, but placing it opens a `DefendFrame` this HUD has no surface for.
    case 'tokensAndTechnology':
    case 'defendOrder':
    case 'executeLeadershipCard':
      return null
  }
}

/**
 * The branch plan for one bucket-C ("form") design, or `null` meaning *"not a branch; fall through
 * to the caller's existing handoff/unsupported behaviour, byte for byte."*
 *
 * **The whole derivation is one fact:** `resolutionModelsFor` (`07-implementation-seams.md` §3 step
 * 1) returns one `ResolutionModel` per branch a design's effect actually HAS — a single element for
 * every ordinary form, but TWO for a split-effect design (Emergency Rerouting's
 * `RelocatesOrGrantsTransports`: "move my transports" OR "gain a new one"; Invasion Preparation's
 * `GainUnitsOrTransports` names the same shape, though `handoffFor` — which runs first, in the
 * caller — already claims it for the granted-unit staging area and this function is never reached
 * for it, see below). **`models.length > 1` IS R-D's branch decision, and nothing else is** — no
 * card name, no effect kind read here, exactly the polarity `eventCardBranchLabels.ts`'s own header
 * states as its "only reached when a card has MORE THAN ONE model" exit condition.
 *
 * Three reasons this answers `null` rather than a `branch`, each a deliberate fail-safe:
 *
 *  1. **`models.length <= 1`** — the overwhelmingly common case. A "branch" of one option is not a
 *     choice, so every ordinary bucket-C design (Navigation Error, Surprise Assault, Refinery
 *     Sabotage/Materials Shortage, …) falls through to its existing `unsupported` reason,
 *     unmodified.
 *  2. **a model names something with no board target** (`branchModelKind` → `null`) — unreached by
 *     any shipped design today (no split-effect card grants a purchase), but a branch row with
 *     nothing to point at would be worse than the honest reason line it would have replaced.
 *  3. **`handoffFor` already claimed this design** — checked by the CALLER, before this function
 *     runs at all. Invasion Preparation's `GainUnitsOrTransports` is `handoffFor`'s exact case
 *     (`'grantedUnitStaging'`): the granted-unit staging area already opens itself off the same
 *     `legal` fact this function would otherwise read (M9 generalises that surface to add a
 *     transport tile beside the unit tiles), and giving it a second, competing surface here would
 *     be hazard H2 — one `legal` fact, two surfaces — the exact defect iteration 11 shipped. So
 *     `RelocatesOrGrantsTransports` (Emergency Rerouting) is the only design this function actually
 *     turns into a `branch` plan today.
 *
 * `ctx` is a `ResolutionCtx`, not the `LabelCtx` this whole classifier otherwise speaks — `07`'s own
 * §3 step 1 table is explicit that `resolutionModelsFor` wants `{view, catalog, player}`. `player`
 * is not one of `EventCardPlayInput`'s fields (it matters for exactly one thing, pricing a
 * card-funded technology against that seat's own deck, per `ResolutionCtx.player`'s doc comment —
 * and no split-effect design's models price a technology), so it is left `undefined` here rather
 * than widening `EventCardPlayInput` — and therefore the call sites in `liveReact.ts` and
 * `eventCardTargeting.ts` — for a field this milestone's own designs never read.
 *
 * **One guard runs before any of the above:** see {@link SPLIT_EFFECT_KINDS} just below — this
 * function never even calls `resolutionModelsFor` for a design whose effect cannot possibly return
 * more than one model.
 */
function branchPlanFor(
  legal: readonly Command[],
  offers: readonly Command[],
  card: EventCardId,
  type: EventCardPlayCommandType,
  def: EventCardDefJson,
  labelCtx: LabelCtx,
): EventCardPlayPlan | null {
  if (!(def.effects ?? []).some((e) => SPLIT_EFFECT_KINDS.has(e.kind))) return null
  const candidates = offeredCandidates(legal, offers, card, type).map((c) => c.candidate)
  const ctx: ResolutionCtx = { view: labelCtx.view, catalog: labelCtx.catalog }
  const models = resolutionModelsFor(card, def, candidates, ctx)
  if (models.length <= 1) return null // (1) not a split effect — the overwhelming common case
  const options: EventCardBranchOption[] = []
  for (const model of models) {
    const kind = branchModelKind(model.kind)
    if (kind === null) return null // (2) a model names something with no board referent
    // `branchLabel`, never a hand-written string — `07-implementation-seams.md` §4's whole point.
    options.push({ kind, label: branchLabel(model, labelCtx), model })
  }
  return { kind: 'branch', options }
}

/**
 * The `EventCardEffect` kinds `resolutionModelsFor` is documented to return MORE THAN ONE model
 * for (`resolutionEditor.ts`'s own comment on the function: *"two designs print an OR between two
 * DIFFERENTLY-SHAPED branches"*) — today exactly `GainUnitsOrTransports` (Invasion Preparation) and
 * `RelocatesOrGrantsTransports` (Emergency Rerouting). Checked BEFORE calling `resolutionModelsFor`
 * at all, and for a real reason, not just as an optimisation: every other bucket-C effect kind
 * builds its `OptionList` rows off `ctx.view`/`ctx.catalog` fields this classifier's callers do not
 * uniformly populate (`DepleteAreas`'s `resourceAreaLabel` reads `ctx.view.state.planets`, which a
 * bucket-C degrade-honestly test never had a reason to seed). Those designs only ever return ONE
 * model regardless, so this classifier has no need to build their `OptionList`s just to measure
 * `models.length` — asking the question a card-name-free way, by the same `effect.kind` vocabulary
 * `handoffFor`/`formReason` already switch on, one row per milestone that adds a split effect.
 */
const SPLIT_EFFECT_KINDS: ReadonlySet<string> = new Set(['GainUnitsOrTransports', 'RelocatesOrGrantsTransports'])

// ═══════════════════════════════════════════════════════════════════════════════════════════════
// [Iteration 12, M4] The multi-area composer's derivation — this milestone's OWN headed section.
// Nothing above this line belongs to M4 (it is touched only by the one `composePlanFor(...)` call
// inside `eventCardPlayPlan`'s bucket-C arm, commented at its call site, and by
// `EventCardComposeSession` filling in M1's `compose` stub near the top of this file). Nothing
// below is read by M1 or M8. Doc `.../iteration12/07-implementation-seams.md` §2.1 and §3 are this
// section's spec, quoted rather than paraphrased where it matters.
// ═══════════════════════════════════════════════════════════════════════════════════════════════

/**
 * The `EventCardEffect` kinds this milestone composes. Checked BEFORE calling `resolutionModelsFor`
 * at all, the same guard `branchPlanFor`'s own `SPLIT_EFFECT_KINDS` uses and for the same reason:
 * this classifier has no need to build another effect kind's `OptionList`s just to find out its
 * model isn't `depleteAreas`. Today exactly `DepleteAreas` (Refinery Sabotage, Materials Shortage —
 * `maxAreas > 1` or `optional`, the shape `needsResolutionEditor` calls a form). `GainUnits` /
 * `GainUnitsOrTransports` also print a `depleteAreas`-*adjacent* board kind (`'area'`, via
 * `branchModelKind`) but never reach this function: `handoffFor` claims them first, in the caller,
 * for the granted-unit staging area (hazard H2 — one `legal` fact, one surface).
 */
const COMPOSABLE_EFFECT_KINDS: ReadonlySet<string> = new Set(['DepleteAreas'])

/**
 * Matches every picked `area` target against the REAL `AreaResourceCardId`s the offered candidates
 * carry, and returns the `ResolutionSelection` `toResolution({kind:'depleteAreas'}, …)` wants — or
 * `null` when a pick names no such candidate.
 *
 * **Matched, never constructed** (`07-implementation-seams.md` §2.1): `picked`'s `{planet,
 * areaIndex}` are wire values a real candidate already printed (a click only ever adds a target
 * `projectResolutionTarget` produced from one), but the WIRE `AreaResourceCardId` itself — the
 * `{'@kind', planet, areaIndex}` object `DepleteAreasChoice.areas` wants — is never rebuilt from
 * those scalars. It is found by reference in the candidate pool instead, so the object the server
 * eventually receives is the SAME object some candidate already printed, byte for byte.
 */
function matchDepleteAreasSelection(
  candidates: readonly EventCardResolution[],
  picked: readonly EventCardTarget[],
): ResolutionSelection | null {
  const pool: AreaResourceCardId[] = []
  for (const c of candidates) {
    if (c['@kind'] !== 'DepleteAreasChoice') continue
    pool.push(...c.areas)
  }
  const areas: AreaResourceCardId[] = []
  for (const target of picked) {
    if (target.kind !== 'area') return null
    const found = pool.find((a) => a.planet === target.planet && a.areaIndex === target.areaIndex)
    if (!found) return null // a pick that names no real candidate — refuse rather than invent one
    areas.push(found)
  }
  return { kind: 'depleteAreas', areas }
}

/**
 * The compose plan for one bucket-C ("form") design whose model is a SINGLE `depleteAreas` — or
 * `null` meaning *"not composable (here, yet); fall through to the caller's existing unsupported
 * behaviour, byte for byte."* Three reasons this answers `null`, each a deliberate fail-safe:
 *
 *  1. **the design's effects don't include `DepleteAreas`** (`COMPOSABLE_EFFECT_KINDS`) — every
 *     other bucket-C design, unaffected;
 *  2. **`resolutionModelsFor` returns anything other than exactly one `depleteAreas` model** —
 *     `models.length > 1` is M8's branch step (unreached here: no shipped design bundles
 *     `DepleteAreas` with another effect), and `models.length === 0` is defensive;
 *  3. **`'area'` is not (yet) in `WIRED_TARGET_KINDS`** — the same sequencing device `targetPlan`
 *     uses, restated here so this function degrades exactly like M1's bucket-B path would.
 *
 * Bounds and `model` come from `07` §3 step 2 (hazard H6): `min` is `0` for an `optional` design,
 * `1` otherwise; `max` is `model.max`. **Never `candidates.length`** — `depleteAreasChoices` offers
 * a deliberately non-exhaustive sample (14 of 79 possible ≤2-subsets on a 12-area board), so
 * counting candidates would silently cap the player at what the server happened to list.
 *
 * `targets`/`abstentions` are `targetPlan`'s OWN output, reused verbatim rather than re-derived: the
 * two surfaces (a single-click bucket-B target and this multi-click bucket-C one) must never
 * disagree about which candidates project to which board things, and sharing the function is how
 * that stays true by construction rather than by two switches staying in sync by hand.
 */
function composePlanFor(
  legal: readonly Command[],
  offers: readonly Command[],
  card: EventCardId,
  type: EventCardPlayCommandType,
  def: EventCardDefJson,
  labelCtx: LabelCtx,
): EventCardPlayPlan | null {
  if (!(def.effects ?? []).some((e) => COMPOSABLE_EFFECT_KINDS.has(e.kind))) return null
  const offeredCands = offeredCandidates(legal, offers, card, type)
  const candidates = offeredCands.map((c) => c.candidate)
  const ctx: ResolutionCtx = { view: labelCtx.view, catalog: labelCtx.catalog }
  let models: ResolutionModel[]
  try {
    // `resolutionModelsFor`'s `DepleteAreas` case labels each area through `resourceAreaLabel`,
    // which reads `ctx.view.state.planets` once `ctx.view` itself is non-`undefined` (unlike a bare
    // `undefined` `labelCtx.view`, that inner read is NOT optional-chained past `.state`). Every
    // caller of this classifier is expected to supply a real, fully-populated `PlayerView` when one
    // exists at all, but this function's own contract (`eventCardPlayPlan`'s header: "never throws")
    // outranks trusting that — a partially-seeded `view` degrades honestly to the pre-M4 reason
    // rather than crashing the board.
    models = resolutionModelsFor(card, def, candidates, ctx)
  } catch {
    return null
  }
  if (models.length !== 1) return null // (2) not a single depleteAreas model
  const model = models[0]!
  if (model.kind !== 'depleteAreas') return null // (2), defensive: this effect kind names nothing else
  const targetKind = branchModelKind(model.kind) // 'area', always, for this model kind
  if (targetKind === null || !WIRED_TARGET_KINDS.has(targetKind)) return null // (3)
  const board = targetPlan(offeredCands, labelCtx)
  if (board === null || board.kind !== 'target') return null

  // The carrier for `withResolution` — any offered element for THIS card is equally valid (every
  // field but `resolutions` is identical across them for an unbatched form), so the first target's
  // (or, if every candidate was an abstention, the first abstention's) is used without further
  // choice-making. `07-implementation-seams.md` §3 step 5.
  const carrier = board.targets[0]?.command ?? board.abstentions[0]?.command
  if (!carrier) return null

  const min = model.optional ? 0 : 1
  const max = model.max
  const confirm = (picked: readonly EventCardTarget[]): Command | null => {
    if (picked.length < min || picked.length > max) return null
    const selection = matchDepleteAreasSelection(candidates, picked)
    if (!selection) return null
    // ⚠ H10: `model` here is the SAME reference the bounds above were read off — never re-derived.
    const resolution = toResolution(model, selection)
    return withResolution(carrier as unknown as PlayEventCard | ResolveDrawnEventCard, card, resolution) as unknown as Command
  }
  return { ...board, compose: { min, max, model, confirm } }
}

// ═══════════════════════════════════════════════════════════════════════════════════════════════
// [Iteration 12, M11] **Navigation Error** — the z-axis endpoint swap's derivation, this
// milestone's OWN headed section, appended below M4's. Nothing above this line belongs to M11 (it
// is touched only by the one `composeSwapZAxisPlanFor(...)` call inside `eventCardPlayPlan`'s
// bucket-C arm, commented at its call site, and by `'routeEnd'` joining `WIRED_TARGET_KINDS` in
// `eventCardTargets.ts` in this same commit); nothing below is read by M1, M4 or M8. No import
// line is added — every binding this section needs (`resolutionModelsFor`, `toResolution`,
// `withResolution`, `ResolutionCtx`/`ResolutionModel`/`ResolutionSelection`,
// `EventCardResolution`, `PlayEventCard`/`ResolveDrawnEventCard`, `WIRED_TARGET_KINDS`) is already
// in this file's single top-level import block, and was GREPPED for before this section was
// written rather than re-imported (the duplicate-import merge trap this iteration already hit
// once, fixed in `2fdd16a`).
//
// ── Why Navigation Error needs its own derivation rather than M4's ────────────────────────────
// `composePlanFor` above is gated on `COMPOSABLE_EFFECT_KINDS` (`DepleteAreas`) and on the model
// being `depleteAreas`, and it reads its bounds off `model.max`/`model.optional`. The `swapZAxis`
// model (`resolutionEditor.ts`: `{kind:'swapZAxis', ends: OptionList<RouteEndChoice>}`) carries
// NEITHER field, because its arity is not a design parameter at all — the wire variant has exactly
// two route/end slots (`routeA`/`routeAMajorEnd`/`routeB`/`routeBMajorEnd`), always. So this
// milestone's `min`/`max` are both {@link SWAP_Z_AXIS_END_COUNT}, and hazard H6 ("never
// `candidates.length`") is satisfied the strongest way available: the bound comes from the WIRE
// TYPE's own arity, not from counting anything. Widening M4's function to express that would have
// meant three optional-shaped branches inside one composer; a sibling is smaller and keeps M4's
// own tests reading as M4's.
// ═══════════════════════════════════════════════════════════════════════════════════════════════

/**
 * A `SwapZAxisRouteEndpointsChoice` names exactly TWO route ends — not "up to two", and not a
 * number any design prints. See this section's header for why this is a constant rather than a
 * read off the `ResolutionModel`.
 */
const SWAP_Z_AXIS_END_COUNT = 2

/**
 * The `EventCardEffect` kinds this milestone composes — today exactly `SwapsZAxisRouteEndpoints`
 * (Navigation Error, 2 copies). Checked BEFORE calling `resolutionModelsFor` at all, the same
 * guard `branchPlanFor`'s `SPLIT_EFFECT_KINDS` and `composePlanFor`'s `COMPOSABLE_EFFECT_KINDS`
 * both use, and for the same reason.
 */
const SWAP_Z_AXIS_EFFECT_KINDS: ReadonlySet<string> = new Set(['SwapsZAxisRouteEndpoints'])

/**
 * Matches the player's two picked `routeEnd` targets against the REAL offered
 * `SwapZAxisRouteEndpointsChoice` candidates and returns the `ResolutionSelection`
 * `toResolution({kind:'swapZAxis'}, …)` wants — or `null` when the picks name no offered
 * candidate.
 *
 * ── The pick is an UNORDERED pair, and this function is where that is stated executably ───────
 * The four wire fields are read back off the matched CANDIDATE, in that candidate's own slot
 * order — never assembled from the click order. So clicking `(E1, E2)` and clicking `(E2, E1)`
 * produce the identical selection, which is correct: the engine's own
 * `LegalCommandGenerator.swapZAxisRouteEndpointsChoices` enumerates both `(i, j)` and `(j, i)`,
 * `EventCardDecider.resolveSwapsZAxisRouteEndpoints` is symmetric in the two slots, and
 * `RegroupingApplier.applyNavigationRouteEndpointsSwapped` applies the result as two independent
 * route writes. `eventCardTargets.ts`'s own `SwapZAxisRouteEndpointsChoice` case carries the full
 * citation. What IS load-bearing is each end's `majorEnd` flag and that the two ends name
 * DIFFERENT routes — and neither is re-derived here either: a pair the server did not offer simply
 * matches nothing and this answers `null`.
 *
 * **Matched, never constructed** (`07-implementation-seams.md` §2.1), exactly as
 * {@link matchDepleteAreasSelection} one section up: the `RouteId`s and booleans the server
 * receives are the ones some candidate already printed.
 */
function matchSwapZAxisSelection(
  candidates: readonly EventCardResolution[],
  picked: readonly EventCardTarget[],
): ResolutionSelection | null {
  if (picked.length !== SWAP_Z_AXIS_END_COUNT) return null
  const [p, q] = picked
  if (p === undefined || q === undefined) return null
  if (p.kind !== 'routeEnd' || q.kind !== 'routeEnd') return null
  for (const c of candidates) {
    if (c['@kind'] !== 'SwapZAxisRouteEndpointsChoice') continue
    const aIsP = c.routeA === p.route && c.routeAMajorEnd === p.majorEnd
    const bIsQ = c.routeB === q.route && c.routeBMajorEnd === q.majorEnd
    const aIsQ = c.routeA === q.route && c.routeAMajorEnd === q.majorEnd
    const bIsP = c.routeB === p.route && c.routeBMajorEnd === p.majorEnd
    if (!((aIsP && bIsQ) || (aIsQ && bIsP))) continue
    return {
      kind: 'swapZAxis',
      routeA: c.routeA,
      routeAMajorEnd: c.routeAMajorEnd,
      routeB: c.routeB,
      routeBMajorEnd: c.routeBMajorEnd,
    }
  }
  return null
}

/**
 * The compose plan for Navigation Error — or `null` meaning *"not this design; fall through to the
 * caller's existing `unsupported` behaviour, byte for byte."* {@link composePlanFor}'s sibling, one
 * model kind over, and deliberately its exact shape so the two read as one pattern:
 *
 *  1. **the design's effects don't include `SwapsZAxisRouteEndpoints`** — every other bucket-C
 *     design, unaffected (and `composePlanFor` runs FIRST in the caller, so `DepleteAreas` never
 *     reaches here);
 *  2. **`resolutionModelsFor` returns anything other than exactly one `swapZAxis` model** —
 *     `> 1` would be M8's branch step (unreached: no shipped design bundles this effect with
 *     another), `0` is defensive, and the `try`/`catch` keeps `eventCardPlayPlan`'s "never throws"
 *     contract against a partially-seeded `ctx.view` exactly as M4's own arm does;
 *  3. **`'routeEnd'` is not in `WIRED_TARGET_KINDS`** — the same sequencing device `targetPlan` and
 *     `composePlanFor` use. Unlike M7's/M10's entries this gate is LIVE: remove `'routeEnd'` from
 *     that set and this function answers `null`, putting the card back on its pre-iteration-12
 *     `unsupported` path with nothing else to change.
 *
 * `targets`/`abstentions` are `targetPlan`'s OWN output, reused verbatim rather than re-derived —
 * M4's reason, unchanged: the single-click and multi-click surfaces must never disagree about which
 * candidates project to which board things. Every offered `SwapZAxisRouteEndpointsChoice`
 * contributes BOTH of its ends (`projectResolutionTarget`), so `board.targets` is the full,
 * uncapped highlight pool — hazard H11's requirement, satisfied by construction rather than by
 * reading `model.ends.items` (which is capped at `RESOLUTION_LIST_CAP`; this function never reads
 * it at all).
 */
function composeSwapZAxisPlanFor(
  legal: readonly Command[],
  offers: readonly Command[],
  card: EventCardId,
  type: EventCardPlayCommandType,
  def: EventCardDefJson,
  labelCtx: LabelCtx,
): EventCardPlayPlan | null {
  if (!(def.effects ?? []).some((e) => SWAP_Z_AXIS_EFFECT_KINDS.has(e.kind))) return null // (1)
  const offeredCands = offeredCandidates(legal, offers, card, type)
  const candidates = offeredCands.map((c) => c.candidate)
  const ctx: ResolutionCtx = { view: labelCtx.view, catalog: labelCtx.catalog }
  let models: ResolutionModel[]
  try {
    models = resolutionModelsFor(card, def, candidates, ctx)
  } catch {
    return null // (2), defensively — see `composePlanFor`'s own identical guard for the full reason
  }
  if (models.length !== 1) return null // (2)
  const model = models[0]!
  if (model.kind !== 'swapZAxis') return null // (2), defensive: this effect kind names nothing else
  const targetKind = branchModelKind(model.kind) // 'routeEnd', always, for this model kind
  if (targetKind === null || !WIRED_TARGET_KINDS.has(targetKind)) return null // (3)
  const board = targetPlan(offeredCands, labelCtx)
  if (board === null || board.kind !== 'target') return null
  // (2), and the guard that makes this composer H10-coherent rather than merely H10-careful: the
  // MODEL comes from the design's own effect while the TARGETS come from whatever candidates
  // `legal` actually offered, and nothing upstream forces the two to agree. A `legal` that offers
  // this card a candidate of some OTHER wire `@kind` (which the classifier must tolerate — it never
  // pre-empts the server) would otherwise produce a plan whose `targetKind` is, say, `'area'` while
  // its `compose.model` is `swapZAxis`: a board that collects area clicks for a Confirm that can
  // only ever refuse them. Degrade to the honest `unsupported` reason instead.
  if (board.targetKind !== targetKind) return null

  // The carrier for `withResolution` — any offered element for THIS card is equally valid (every
  // field but `resolutions` is identical across them for an unbatched form), so the first target's
  // is used without further choice-making. `07-implementation-seams.md` §3 step 5, and the reason
  // this milestone's own submit test asserts "every field but `resolutions` is `toBe`-identical".
  const carrier = board.targets[0]?.command ?? board.abstentions[0]?.command
  if (!carrier) return null

  const confirm = (picked: readonly EventCardTarget[]): Command | null => {
    const selection = matchSwapZAxisSelection(candidates, picked)
    if (!selection) return null // covers the out-of-bounds case too — see `matchSwapZAxisSelection`
    // ⚠ H10: `model` here is the SAME reference this session was built from — never re-derived.
    const resolution = toResolution(model, selection)
    return withResolution(carrier as unknown as PlayEventCard | ResolveDrawnEventCard, card, resolution) as unknown as Command
  }
  return {
    ...board,
    compose: { min: SWAP_Z_AXIS_END_COUNT, max: SWAP_Z_AXIS_END_COUNT, model, confirm },
  }
}

// ═══════════════════════════════════════════════════════════════════════════════════════════════
// Button-area forms — Surprise Assault (`RelocatesUpToNUnitsToAnyPlanet`) and Inspiring Leadership
// (`ExecutesUnusedStageIILeadershipCard`). Both answers name several independent things (units +
// destination; card + placement areas + destroy target), and neither has a board composer, so the
// Commands bar composes them. Surprise Assault's map drag (`matchRelocateUnitsDrop`) stays the
// other way in; the form's hint says so.
//
// The engine enumerates both answer spaces EXHAUSTIVELY (`LegalCommandGenerator
// .relocateUnitsChoices`: every ≤maxUnits subset of one area's units × every friendly-or-empty
// area, plus "move none"; `.unusedLeadershipCardChoices`: every card × every placement set). So a
// complete selection is MATCHED against the offered candidates and the matching `legal` element is
// returned by reference — the legality rule holds, nothing is constructed, and an unoffered
// combination simply cannot be confirmed. The `ResolutionModel` is read for labels only.
// ═══════════════════════════════════════════════════════════════════════════════════════════════

/** An area a form row names. */
export interface EventCardFormArea {
  planet: PlanetId
  areaIndex: number
  label: string
}

/** A unit a form row names. */
export interface EventCardFormUnit {
  id: UnitId
  label: string
}

/** Surprise Assault: up to `max` units from ONE area, then a destination. */
export interface RelocateUnitsForm {
  kind: 'relocateUnits'
  /** The printed `maxUnits` (display only — what is pickable is decided by {@link canAdd}). */
  max: number
  /** Every unit any offered candidate moves, in offer order. */
  units: readonly EventCardFormUnit[]
  /** The offered "move none" answer, when the server lists one. */
  none: EventCardPlayOption | null
  /** Whether `unit` can join `picked` — some offered candidate moves all of them together. */
  canAdd: (picked: readonly UnitId[], unit: UnitId) => boolean
  /** The destinations offered for exactly the `picked` set (empty when it is not offered). */
  destinationsFor: (picked: readonly UnitId[]) => readonly EventCardFormArea[]
  /** The offered command moving exactly `picked` to `destination`, or `null`. */
  confirm: (picked: readonly UnitId[], destination: { planet: PlanetId; areaIndex: number }) => Command | null
  /** Every `legal` element this form can submit. */
  offered: readonly Command[]
}

/** One unused Stage II Leadership card Inspiring Leadership may execute. */
export interface LeadershipFormCard {
  card: LeadershipCardId
  label: string
  /** How many areas its effect places into (0 ⇒ the card alone is the answer). */
  placementCount: number
  /** What the placements are ("hero", "installation", "conquest point token", …). */
  placementNoun: string
  areas: readonly EventCardFormArea[]
  /** Own figures a hero placement may destroy (`HERO-BW-050`); non-empty ⇒ one must be chosen. */
  figures: readonly EventCardFormUnit[]
}

export interface LeadershipFormSelection {
  card: LeadershipCardId
  areas: readonly { planet: PlanetId; areaIndex: number }[]
  figure: UnitId | null
}

/** Inspiring Leadership: which card, then its placement areas (and a destroy target, for a hero). */
export interface ExecuteLeadershipCardForm {
  kind: 'executeLeadershipCard'
  cards: readonly LeadershipFormCard[]
  /** The offered command for exactly this selection (areas as a SET), or `null`. */
  confirm: (selection: LeadershipFormSelection) => Command | null
  offered: readonly Command[]
}

export type EventCardForm = RelocateUnitsForm | ExecuteLeadershipCardForm

/** Hint line for Surprise Assault's form — UI chrome, exported so the row and its tests agree. */
export function hintRelocateUnits(max: number): string {
  return `Drag up to ${max} of your units from one area onto any area on the map, or choose them below.`
}

/** Hint line for Inspiring Leadership's form. */
export const HINT_EXECUTE_LEADERSHIP_CARD = 'Choose an unused Stage II Leadership card to execute.'

const FORM_EFFECT_KINDS: ReadonlySet<string> = new Set([
  'RelocatesUpToNUnitsToAnyPlanet',
  'ExecutesUnusedStageIILeadershipCard',
])

const areaKey = (planet: PlanetId, areaIndex: number): string => `${planet}#${areaIndex}`
const unitSetKey = (units: readonly UnitId[]): string => units.map((u) => idKey(u)).sort().join('|')

/** A label that never throws — `labelUnit` would call a catalog the caller may only half-seed. */
function fallbackUnitLabel(id: UnitId): string {
  return `${id.type} #${id.index}`
}

/**
 * Prefers candidates carried by a single-card offer: a Versatile Strategy batch also lists this
 * card's candidates, and the plain form must never submit a two-card batch on the player's behalf.
 */
function singleCardCandidates(candidates: readonly OfferedCandidate[]): OfferedCandidate[] {
  const single = candidates.filter((c) => cardGroupOf(c.command).length === 1)
  return single.length > 0 ? single : [...candidates]
}

/** The design's `ResolutionModel`, for labels only — `undefined` when it can't be built. */
function labelModel(
  card: EventCardId,
  def: EventCardDefJson,
  candidates: readonly EventCardResolution[],
  labelCtx: LabelCtx,
): ResolutionModel | undefined {
  try {
    return resolutionModelsFor(card, def, candidates, { view: labelCtx.view, catalog: labelCtx.catalog })[0]
  } catch {
    return undefined
  }
}

/** The form plan for Surprise Assault / Inspiring Leadership, or `null` for every other design
 *  (or when no candidate of the right wire `@kind` was offered). */
function formPlanFor(
  legal: readonly Command[],
  offers: readonly Command[],
  card: EventCardId,
  type: EventCardPlayCommandType,
  def: EventCardDefJson,
  labelCtx: LabelCtx,
): EventCardPlayPlan | null {
  const effect = (def.effects ?? []).find((e) => FORM_EFFECT_KINDS.has(e.kind))
  if (!effect) return null
  const offered = singleCardCandidates(offeredCandidates(legal, offers, card, type))
  const model = labelModel(
    card,
    def,
    offered.map((c) => c.candidate),
    labelCtx,
  )
  const form =
    effect.kind === 'RelocatesUpToNUnitsToAnyPlanet'
      ? relocateUnitsForm(offered, effect, model, labelCtx)
      : executeLeadershipCardForm(offered, model)
  return form ? { kind: 'form', form } : null
}

function relocateUnitsForm(
  offered: readonly OfferedCandidate[],
  effect: NonNullable<EventCardDefJson['effects']>[number],
  model: ResolutionModel | undefined,
  labelCtx: LabelCtx,
): RelocateUnitsForm | null {
  const unitLabels = new Map<string, string>()
  const areaLabels = new Map<string, string>()
  let max = Number((effect as { maxUnits?: unknown }).maxUnits)
  if (model?.kind === 'relocateUnits') {
    for (const u of model.units.items) unitLabels.set(idKey(u.id), u.label)
    for (const d of model.destinations.items) areaLabels.set(areaKey(d.planet, d.areaIndex), d.label)
    max = model.max
  }

  let none: EventCardPlayOption | null = null
  const units: EventCardFormUnit[] = []
  const seenUnits = new Set<string>()
  const bySet = new Map<string, { area: EventCardFormArea; command: Command }[]>()
  const sets: Set<string>[] = []
  const commands: Command[] = []
  for (const { candidate, command } of offered) {
    if (candidate['@kind'] !== 'RelocateUnitsChoice') continue
    commands.push(command)
    if (candidate.units.length === 0) {
      none ??= { label: describeResolution(candidate, labelCtx), command }
      continue
    }
    for (const id of candidate.units) {
      const k = idKey(id)
      if (seenUnits.has(k)) continue
      seenUnits.add(k)
      units.push({ id, label: unitLabels.get(k) ?? fallbackUnitLabel(id) })
    }
    const setKey = unitSetKey(candidate.units)
    let entries = bySet.get(setKey)
    if (!entries) {
      entries = []
      bySet.set(setKey, entries)
      sets.push(new Set(candidate.units.map((u) => idKey(u))))
    }
    const aKey = areaKey(candidate.planet, candidate.areaIndex)
    entries.push({
      area: {
        planet: candidate.planet,
        areaIndex: candidate.areaIndex,
        label: areaLabels.get(aKey) ?? `${candidate.planet} area ${candidate.areaIndex}`,
      },
      command,
    })
  }
  if (commands.length === 0) return null
  if (!Number.isFinite(max) || max < 1) max = Math.max(1, ...sets.map((s) => s.size))

  const entriesFor = (picked: readonly UnitId[]) =>
    picked.length === 0 ? [] : (bySet.get(unitSetKey(picked)) ?? [])
  return {
    kind: 'relocateUnits',
    max,
    units,
    none,
    canAdd: (picked, unit) => {
      const want = [...picked, unit].map((u) => idKey(u))
      return sets.some((s) => want.every((k) => s.has(k)))
    },
    destinationsFor: (picked) => {
      const seen = new Set<string>()
      const out: EventCardFormArea[] = []
      for (const { area } of entriesFor(picked)) {
        const k = areaKey(area.planet, area.areaIndex)
        if (seen.has(k)) continue
        seen.add(k)
        out.push(area)
      }
      return out
    },
    confirm: (picked, destination) =>
      entriesFor(picked).find(
        (e) => e.area.planet === destination.planet && e.area.areaIndex === destination.areaIndex,
      )?.command ?? null,
    offered: commands,
  }
}

function executeLeadershipCardForm(
  offered: readonly OfferedCandidate[],
  model: ResolutionModel | undefined,
): ExecuteLeadershipCardForm | null {
  const modelCards = new Map<string, { label: string; noun: string | undefined; areas: Map<string, string>; figures: Map<string, string> }>()
  if (model?.kind === 'executeLeadershipCard') {
    for (const c of model.cards.items) {
      modelCards.set(idKey(c.card), {
        label: c.label,
        noun: c.placementNoun,
        areas: new Map(c.areas.items.map((a) => [areaKey(a.planet, a.areaIndex), a.label])),
        figures: new Map(c.figures.items.map((f) => [idKey(f.id), f.label])),
      })
    }
  }

  interface Row {
    card: LeadershipFormCard & { areas: EventCardFormArea[]; figures: EventCardFormUnit[] }
    seenAreas: Set<string>
    seenFigures: Set<string>
    entries: { areas: string; figure: string; command: Command }[]
  }
  const rows = new Map<string, Row>()
  const commands: Command[] = []
  for (const { candidate, command } of offered) {
    if (candidate['@kind'] !== 'ExecuteLeadershipCardChoice') continue
    commands.push(command)
    const cardKey = idKey(candidate.card)
    const labels = modelCards.get(cardKey)
    let row = rows.get(cardKey)
    if (!row) {
      const { faction, stage, index } = candidate.card
      row = {
        card: {
          card: candidate.card,
          label: labels?.label ?? `Leadership card ${faction} ${stage}/${index}`,
          placementCount: 0,
          placementNoun: labels?.noun ?? 'placement',
          areas: [],
          figures: [],
        },
        seenAreas: new Set(),
        seenFigures: new Set(),
        entries: [],
      }
      rows.set(cardKey, row)
    }
    row.card.placementCount = Math.max(row.card.placementCount, candidate.placements.length)
    let figure = ''
    for (const p of candidate.placements) {
      const aKey = areaKey(p.planet, p.areaIndex)
      if (!row.seenAreas.has(aKey)) {
        row.seenAreas.add(aKey)
        row.card.areas.push({
          planet: p.planet,
          areaIndex: p.areaIndex,
          label: labels?.areas.get(aKey) ?? `${p.planet} area ${p.areaIndex}`,
        })
      }
      if (p.destroyedForFigure) {
        const fKey = idKey(p.destroyedForFigure)
        figure = fKey
        if (!row.seenFigures.has(fKey)) {
          row.seenFigures.add(fKey)
          row.card.figures.push({
            id: p.destroyedForFigure,
            label: labels?.figures.get(fKey) ?? fallbackUnitLabel(p.destroyedForFigure),
          })
        }
      }
    }
    const areas = candidate.placements.map((p) => areaKey(p.planet, p.areaIndex)).sort().join('|')
    row.entries.push({ areas, figure, command })
  }
  if (commands.length === 0) return null

  return {
    kind: 'executeLeadershipCard',
    cards: [...rows.values()].map((r) => r.card),
    confirm: ({ card, areas, figure }) => {
      const row = rows.get(idKey(card))
      if (!row) return null
      const wantAreas = areas.map((a) => areaKey(a.planet, a.areaIndex)).sort().join('|')
      const wantFigure = figure ? idKey(figure) : ''
      return (
        row.entries.find((e) => e.areas === wantAreas && e.figure === wantFigure)?.command ?? null
      )
    },
    offered: commands,
  }
}
