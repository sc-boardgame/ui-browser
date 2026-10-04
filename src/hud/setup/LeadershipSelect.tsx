/**
 * LeadershipSelect — the picker's LEADERSHIP surface (`LEAD-BW-020`): my own faction's cards for
 * the stage currently being chosen — the real scanned faces, as large as the screen allows,
 * through `LeadershipCard`/`<Card>` — a seat roster showing who has committed (an opponent's
 * committed card face-DOWN, their faction's own back for that stage, since the server redacts
 * everyone else's choice until the reveal; my own face-up), and the Commit button. Owns only the
 * pointed-at card and the double-tap guard; every card's STATE and hint is
 * `leadershipChoiceModel.ts`'s, the copy `factionPickerFlow.ts`'s, the sizes
 * `leadershipCardSizes.ts`'s. During this step a player may look at his OWN deck only
 * (`LEAD-BW-090`), which is why this surface shows one faction and offers no way to browse the
 * others — the browsing happens on the faction surface before the step.
 *
 * **The stage is `roster.stage`, never a constant.** The same surface serves all three choices: the
 * Stage I one at Setup (`SET-BW-075`) and the Stage II/III ones at Regrouping's
 * `CHOOSE_LEADERSHIP_CARDS` step (`REGR-BW-107`). The engine states which is open on the roster it
 * publishes (`live/setupLeadership.ts`), so the deck, the card backs and every line of copy here
 * read that one field — a hard-coded `'I'` showed the Stage I cards during a Stage II choice, with
 * a Commit button that could never match a legal command.
 *
 * `onCommit(card, draft)` → `live/liveGestures.ts`'s `handleLeadershipCardCommit`; `false` means
 * nothing was sent and the guard drops. `draft` is the selected card's resolution, composed in its
 * editor (`LeadershipResolutionEditor.tsx`, shown beside Commit — see `composerFor`): Storage
 * Facilities' mandatory token split, Emperor Arcturus I's optional powers, the Zerg Stage III cards' offered target (`TargetEditor` —
 * Teeming Spawn's build planet among them); `undefined` for every other card.
 */
import { useEffect, useState } from 'react'
import type { CSSProperties } from 'react'
import type { Catalog, Faction } from '../../engine/types'
import type { LeadershipChoiceInfo } from '../../live/setupLeadership'
import type {
  ArcturusOptions,
  LeadershipResolutionDraft,
  OfferedResolutionChoice,
} from '../../live/leadershipResolution'
import { Card } from '../common/Card'
import { CardBack } from '../common/CardBack'
import { useViewportSize } from '../common/useViewportSize'
import type { FactionCardModel } from './factionPickerModel'
import {
  LEADERSHIP_STATUS_CHOOSE,
  LEADERSHIP_STATUS_WAITING,
  leadershipSelectTitle,
  leadershipStatusCommitted,
} from './factionPickerFlow'
import { leadershipDeck } from './leadershipDeckModel'
import {
  EMPTY_ARCTURUS,
  commitDraftFor,
  leadershipChoiceCards,
  seatsStillChoosing,
  type ArcturusEditorState,
} from './leadershipChoiceModel'
import { ArcturusEditor, TargetEditor, TokenSplitEditor } from './LeadershipResolutionEditor'
import { SEAT_CARD_WIDTH, leadershipChoiceCardWidthPx } from './leadershipCardSizes'
import { LeadershipCard } from './LeadershipCard'
import { PickerHeader } from './PickerHeader'
import { SUBMIT_GUARD_MS } from './FactionSelect'

const NO_OFFERED_CHOICES: ReadonlyMap<string, readonly OfferedResolutionChoice[]> = new Map()

function raceLabel(race: string): string {
  return race.charAt(0).toUpperCase() + race.slice(1)
}

export interface LeadershipSelectProps {
  /** Every faction's roster card model — mine (for the deck and accent) and the others' (for
   *  which faction's card back an opponent's committed, face-down card shows). */
  factions: readonly FactionCardModel[]
  /** The viewer's own faction — `null` only in a state the engine never produces (a roster open
   *  before this seat chose a faction); rendered honestly as waiting. */
  localFaction: Faction | null
  catalog: Catalog
  roster: LeadershipChoiceInfo
  choosableKeys: ReadonlySet<string>
  /** What Emperor Arcturus I's editor offers (planets, seats). */
  arcturusOptions: ArcturusOptions
  /** Per card key, the targets the server offers for a card whose commit picks one. */
  offeredChoices?: ReadonlyMap<string, readonly OfferedResolutionChoice[]>
  onCommit: (
    card: { faction: string; stage: string; index: number },
    draft?: LeadershipResolutionDraft,
  ) => boolean
}

export function LeadershipSelect({
  factions,
  localFaction,
  catalog,
  roster,
  choosableKeys,
  arcturusOptions,
  offeredChoices = NO_OFFERED_CHOICES,
  onCommit,
}: LeadershipSelectProps) {
  const [pointed, setPointed] = useState<string | null>(null)
  /** The one card open in the enlarged "read" view, if any (`LeadershipCard`'s `reading`). */
  const [reading, setReading] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  /** The selected card's editor state — reset whenever another card is pointed at. The token
   *  share starts at MAX, clamped to the card's total: all mineral, like the Regrouping row. */
  const [tokenMineral, setTokenMineral] = useState(Number.MAX_SAFE_INTEGER)
  const [arcturus, setArcturus] = useState<ArcturusEditorState>(EMPTY_ARCTURUS)
  const [target, setTarget] = useState<string | null>(null)
  const point = (key: string) => {
    if (key === pointed) return
    setPointed(key)
    setTokenMineral(Number.MAX_SAFE_INTEGER)
    setArcturus(EMPTY_ARCTURUS)
    setTarget(null)
  }
  const viewport = useViewportSize()
  const cardWidth = leadershipChoiceCardWidthPx(viewport.width, viewport.height)

  const stage = roster.stage
  const faction = factions.find((f) => f.faction === localFaction) ?? null
  const deck = faction ? leadershipDeck(catalog, faction.faction, stage) : undefined
  const cards = leadershipChoiceCards(
    deck ?? [],
    choosableKeys,
    roster,
    new Set(offeredChoices.keys()),
  )
  const committed = roster.myCommittedCard !== null
  const selected = cards.find((c) => c.key === pointed && c.state === 'choosable') ?? null
  const myCommitted = cards.find((c) => c.state === 'committed') ?? null
  const targets = selected ? offeredChoices.get(selected.key) : undefined
  // A target no longer offered (the legal set moved on) is no pick at all.
  const pickedTarget = target !== null && targets?.some((t) => t.key === target) ? target : null
  const draft = selected
    ? commitDraftFor(selected, tokenMineral, arcturus, targets !== undefined, pickedTarget)
    : undefined

  /** The selected card's resolution editor, if its commit carries one. It renders in the
   *  non-scrolling actions row beside Commit, never under the card: the card row is sized to the
   *  viewport height and clips its overflow, so on a phone in landscape an editor in the card's
   *  caption sat below the visible area and the choice could not be made (ui-browser #133). */
  const composerFor = (card: (typeof cards)[number] | null) => {
    if (card === null || committed) return undefined
    if (draft?.kind === 'tokens') {
      return (
        <TokenSplitEditor
          total={draft.mineral + draft.gas}
          mineral={draft.mineral}
          onChange={setTokenMineral}
        />
      )
    }
    if (targets !== undefined) {
      return <TargetEditor choices={targets} value={pickedTarget} onChange={setTarget} />
    }
    if (card.extraChoice === 'optional') {
      return <ArcturusEditor options={arcturusOptions} value={arcturus} onChange={setArcturus} />
    }
    return undefined
  }

  const composer = composerFor(selected)

  useEffect(() => {
    if (!submitting) return
    const timer = setTimeout(() => setSubmitting(false), SUBMIT_GUARD_MS)
    return () => clearTimeout(timer)
  }, [submitting])
  useEffect(() => {
    setSubmitting(false)
  }, [roster])
  // A click anywhere but inside the enlarged overlay closes the read view — the card's own Read
  // button stops propagation, so toggling it never races this. Escape closes it too.
  useEffect(() => {
    if (reading === null) return
    const onPointerDown = (e: PointerEvent) => {
      if ((e.target as Element | null)?.closest?.('.hud-card-enlarged')) return
      setReading(null)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setReading(null)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [reading])

  const status = committed
    ? leadershipStatusCommitted(seatsStillChoosing(roster))
    : roster.awaitingMe
      ? LEADERSHIP_STATUS_CHOOSE
      : LEADERSHIP_STATUS_WAITING

  // Stage I is chosen during Setup; Stage II/III are chosen inside a Regrouping phase, rounds
  // later. The eyebrow names where the player actually is, so the surface never claims to be Setup
  // in the middle of a game.
  const where = stage === 'I' ? 'Setup' : 'Regrouping'
  const eyebrow = faction ? `${where} · ${faction.leaderName} · ${raceLabel(faction.race)}` : where
  const accent = faction?.accent ?? 'var(--panel-accent)'

  /** A seat's committed card, as the viewer may see it: mine face-up, anyone else's face-down in
   *  THEIR faction's own back for this stage (`Catalog.leadershipCardBacks`); a seat still
   *  choosing shows an
   *  empty slot. Never a guessed face. */
  const seatCard = (seat: { player: string; committed: boolean }) => {
    if (!seat.committed) return <span className="leadership-select__seat-slot" aria-hidden="true" />
    if (myCommitted && seat.player === roster.viewer) {
      return <Card id={myCommitted.cardId} width={SEAT_CARD_WIDTH} enlargeOnHover={false} />
    }
    const seatFaction = factions.find((f) => f.takenBy === seat.player)?.faction
    const back = seatFaction ? catalog.leadershipCardBacks?.[seatFaction]?.[stage] : undefined
    return <CardBack width={SEAT_CARD_WIDTH} artOverride={back} />
  }

  return (
    <div className="leadership-select">
      <PickerHeader eyebrow={eyebrow} title={leadershipSelectTitle(stage)} status={status} />
      <ul className="leadership-select__seats" aria-label="Players">
        {roster.roster.map((seat) => (
          <li
            key={seat.player}
            className={`leadership-select__seat${seat.committed ? ' leadership-select__seat--committed' : ''}`}
          >
            <span className="leadership-select__seat-card">{seatCard(seat)}</span>
            <span className="leadership-select__seat-text">
              <span className="leadership-select__seat-name">{seat.player}</span>
              <span className="leadership-select__seat-state">
                {seat.committed ? 'committed' : 'choosing…'}
              </span>
            </span>
          </li>
        ))}
      </ul>
      {deck === undefined ? (
        <p className="faction-detail__unavailable">Leadership cards unavailable</p>
      ) : (
        <div
          className="leadership-select__cards"
          role="radiogroup"
          aria-label={`Stage ${stage} Leadership cards`}
        >
          {cards.map((card) => (
            <LeadershipCard
              key={card.key}
              model={card}
              accent={accent}
              width={cardWidth}
              caption="full"
              state={card.state}
              hint={card.hint}
              selected={card.state === 'committed' || card.key === selected?.key}
              onSelect={() => point(card.key)}
              reading={reading === card.key}
              onToggleRead={() => setReading((open) => (open === card.key ? null : card.key))}
            />
          ))}
        </div>
      )}
      <div className="leadership-select__actions">
        {selected && composer && (
          <div
            className="leadership-select__composer"
            style={{ '--lead-card-accent': accent } as CSSProperties}
          >
            {composer}
          </div>
        )}
        {!committed && roster.awaitingMe && (
          <button
            type="button"
            className="faction-picker__action"
            disabled={selected === null || draft === null || submitting}
            onClick={() => {
              if (selected === null || draft === null) return
              if (
                !onCommit(
                  { faction: selected.faction, stage: selected.stage, index: selected.index },
                  draft,
                )
              )
                return
              setSubmitting(true)
            }}
          >
            {submitting
              ? 'Committing…'
              : selected
                ? `Commit “${selected.name}”`
                : 'Select a card to commit'}
          </button>
        )}
      </div>
    </div>
  )
}
