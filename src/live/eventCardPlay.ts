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
 * `{kind: 'unsupported', reason}` is the contract for every card this UI cannot compose. The card
 * stays visible, stays selectable, says plainly why, and keeps the console reachable. It never
 * offers a wrong or partial answer and it never silently disappears from the row. The `undefined`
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
  resolvedCardsOf,
} from 'sc-console/core'
import type {
  Command,
  EventCardDefJson,
  EventCardId,
  EventCardResolution,
  LabelCtx,
  ResolutionBearingCommand,
} from 'sc-console/core'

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

export type EventCardPlayPlan =
  /** R4a — nothing to choose. One button: the offered command, labelled by `labelCommand`. */
  | { kind: 'confirm'; command: Command; label: string }
  /** R4b — N complete answers. N buttons, each submitting its own offered command verbatim. */
  | { kind: 'pick'; options: readonly EventCardPlayOption[] }
  /** R4c/R4d — hand off to a surface that already exists (M5/M6b/M7). */
  | { kind: 'handoff'; target: HandoffTarget; hint: string }
  /** Honest degradation. Says so plainly; the card stays visible and the console stays reachable. */
  | { kind: 'unsupported'; reason: string }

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
 *  and this inherits its polarity: unknown degrades toward the console, never toward a button. */
export const REASON_UNKNOWN_DESIGN =
  "this card's design isn't in the catalog, so its options can't be shown here — use the console"

/** A genuine cross product of independently-chosen components (R4c/R4d) that no board surface
 *  composes yet. M5/M6b/M7 replace this with a `handoff` for the designs they cover. */
export const REASON_NEEDS_EDITOR =
  "this card's options aren't playable from the board yet — use the console for now"

/** [Iteration 11, M5] The options-row button label for the `overlayTechnology` handoff — the ONE
 *  new affordance this milestone adds. Exported so the row and its test read the SAME text,
 *  mirroring the `REASON_*` constants' own convention. */
export const HINT_OVERLAY_TECHNOLOGY = 'Buy a technology…'

/** [Iteration 11, defect fix over M3×M7] The `grantedUnitStaging` handoff's hint text — NOT a
 *  button label. `EventCardStaging.tsx` opens itself, unconditionally, off a presence check on
 *  `legal` (its own header: *"'Open' is emergent, not an action"* — there is no `openStaging()`
 *  anywhere in this repo). Selecting one of these five designs already made the server offer a
 *  `GainUnitsChoice`, which is the same fact this classifier is reading here — so the staging
 *  tiles are ALREADY on screen by the time this hint would render. A button that "opens" them
 *  would be a second surface for the one thing the tray selection already did, which is the exact
 *  defect this fix removes. So this is a plain line, not a button — see `EventCardOptionsRow.tsx`'s
 *  handoff block, which renders every target other than `overlayTechnology`/`overlayUpgrades` as
 *  text for exactly this reason. */
export const HINT_GRANTED_UNIT_STAGING = 'Drag the granted unit onto the map from the staging area above.'

/** [Iteration 11, M6b] The options-row button label for the `overlayUpgrades` handoff — Base
 *  Construction / Brilliant Engineering. `HINT_OVERLAY_TECHNOLOGY`'s exact sibling. */
export const HINT_OVERLAY_UPGRADES = 'Buy a building or module…'

/** `DepleteAreas` with more than one area, or an optional one. `LegalCommandGenerator
 *  .depleteAreasChoices` builds a DELIBERATELY NON-EXHAUSTIVE sample of the answer space (the
 *  empty set when optional, every single area, and exactly ONE `maxAreas`-sized combination — 14
 *  of the 79 possible ≤2-subsets on a 12-area board), so presenting the offered candidates as
 *  "your options" would be a lie by omission (02-card-taxonomy.md §6.1). */
export const REASON_NON_EXHAUSTIVE_CANDIDATES =
  "this card lets you choose a combination the server doesn't pre-list; use the console for now"

/** The design says it has a resolution, but the offered command carries no candidate for THIS
 *  card. Defensive: it would mean the engine offered a resolution-bearing command with an empty
 *  `resolutions` entry for the card it names. Degrades to the console rather than to a bare
 *  "confirm" that would submit an unresolved command. */
export const REASON_NO_CANDIDATES =
  "the server offered this card but listed no options for it — use the console"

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

/**
 * Bucket B — one button per offered candidate, labelled by the candidate's OWN
 * `describeResolution` and carrying the offered command it came out of, verbatim.
 *
 * Grouped by `cardsGroupKey` because `PlayEventCard.cards` is a BATCH (Versatile Strategy can
 * raise the per-turn execution limit above one, `Command.java:392-394`), so the same card can be
 * offered inside more than one batch and each batch is a separate offer with its own candidate
 * list. `candidateResolutionsFor` is called once per group, always with an explicit `type`.
 */
function pickOptions(
  legal: readonly Command[],
  offers: readonly Command[],
  card: EventCardId,
  type: EventCardPlayCommandType,
  labelCtx: LabelCtx,
): EventCardPlayOption[] {
  const options: EventCardPlayOption[] = []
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
      options.push({ label: describeResolution(candidate, labelCtx), command })
    }
  }
  return options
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
  if (offers.length === 0) return { kind: 'unsupported', reason: REASON_NOT_OFFERED }
  // Fail-safe polarity, inherited from `needsResolutionEditor(undefined) === true` (`:543`). Note
  // `needsResolution(undefined)` answers FALSE, so an unguarded bucket-A path would have turned an
  // unknown design into a `confirm` button — the exact inversion this guard exists to prevent.
  if (!def) return { kind: 'unsupported', reason: REASON_UNKNOWN_DESIGN }

  // ── bucket A (R4a): no resolution-bearing effect at all — the command IS the whole answer.
  if (!needsResolution(def)) {
    const only = offers[0]!
    if (offers.length === 1) return { kind: 'confirm', command: only, label: labelCommand(only, labelCtx) }
    // >1 only via the batch case above: each offered batch is a complete, distinct answer, so
    // they are listed rather than one of them being picked on the player's behalf.
    return { kind: 'pick', options: offers.map((c) => ({ label: labelCommand(c, labelCtx), command: c })) }
  }

  // ── bucket C (R4c/R4d): a form. Hand off (M5/M6b/M7) or say so plainly.
  if (needsResolutionEditor(def)) {
    const handoff = handoffFor(def)
    if (handoff) return { kind: 'handoff', ...handoff }
    return { kind: 'unsupported', reason: formReason(def) }
  }

  // ── bucket B (R4b): every enumerated candidate is already a complete, labelable answer.
  const options = pickOptions(legal, offers, card, type, labelCtx)
  if (options.length === 0) return { kind: 'unsupported', reason: REASON_NO_CANDIDATES }
  return { kind: 'pick', options }
}

/** Whether this plan gives the player something to press. `false` ⇒ the row shows an honest line
 *  instead — never nothing. Exported so the tray and the row agree by construction. */
export function eventCardPlanIsActionable(plan: EventCardPlayPlan): boolean {
  return plan.kind === 'confirm' || (plan.kind === 'pick' && plan.options.length > 0) || plan.kind === 'handoff'
}

/** Every `legal` element a plan would submit — the executable form of the legality rule, used by
 *  `eventCardPlay.test.ts`'s whole-taxonomy `toBe`-identity loop (05-testing.md §2.2). */
export function commandsInPlan(plan: EventCardPlayPlan): Command[] {
  if (plan.kind === 'confirm') return [plan.command]
  if (plan.kind === 'pick') return plan.options.map((o) => o.command)
  return []
}
