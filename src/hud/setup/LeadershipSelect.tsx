/**
 * LeadershipSelect — the picker's LEADERSHIP surface (`CHOOSE_STAGE_I_LEADERSHIP_CARDS`,
 * `SET-BW-075`/`LEAD-BW-020`): my own faction's three Stage I cards at full size, a seat roster
 * showing who has committed, and the Commit button. Owns only the pointed-at card and the
 * double-tap guard; every card's STATE and hint is `leadershipChoiceModel.ts`'s, the copy is
 * `factionPickerFlow.ts`'s. During this step a player may look at his OWN deck only
 * (`LEAD-BW-090`), which is why this surface shows one faction and offers no way to browse the
 * others — the browsing happens on the faction surface before the step.
 *
 * `onCommit(card)` → `live/liveGestures.ts`'s `handleLeadershipCardCommit`, the legal
 * `ChooseLeadershipCard` submitted verbatim; `false` means nothing was sent and the guard drops.
 */
import { useEffect, useState } from 'react'
import type { Catalog } from '../../engine/types'
import type { LeadershipChoiceInfo } from '../../live/setupLeadership'
import type { FactionCardModel } from './factionPickerModel'
import {
  LEADERSHIP_STATUS_CHOOSE,
  LEADERSHIP_STATUS_WAITING,
  leadershipStatusCommitted,
} from './factionPickerFlow'
import { leadershipDeck } from './leadershipDeckModel'
import { leadershipChoiceCards, seatsStillChoosing } from './leadershipChoiceModel'
import { LeadershipCard } from './LeadershipCard'
import { PickerHeader } from './PickerHeader'
import { SUBMIT_GUARD_MS } from './FactionSelect'

function raceLabel(race: string): string {
  return race.charAt(0).toUpperCase() + race.slice(1)
}

export interface LeadershipSelectProps {
  /** The viewer's own faction card model (name, accent) — `null` only in a state the engine never
   *  produces (a roster open before this seat chose a faction); rendered honestly as waiting. */
  faction: FactionCardModel | null
  catalog: Catalog
  roster: LeadershipChoiceInfo
  choosableKeys: ReadonlySet<string>
  onCommit: (card: { faction: string; stage: string; index: number }) => boolean
}

export function LeadershipSelect({
  faction,
  catalog,
  roster,
  choosableKeys,
  onCommit,
}: LeadershipSelectProps) {
  const [pointed, setPointed] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const deck = faction ? leadershipDeck(catalog, faction.faction, 'I') : undefined
  const cards = leadershipChoiceCards(deck ?? [], choosableKeys, roster)
  const committed = roster.myCommittedCard !== null
  const selected = cards.find((c) => c.key === pointed && c.state === 'choosable') ?? null

  useEffect(() => {
    if (!submitting) return
    const timer = setTimeout(() => setSubmitting(false), SUBMIT_GUARD_MS)
    return () => clearTimeout(timer)
  }, [submitting])
  useEffect(() => {
    setSubmitting(false)
  }, [roster])

  const status = committed
    ? leadershipStatusCommitted(seatsStillChoosing(roster))
    : roster.awaitingMe
      ? LEADERSHIP_STATUS_CHOOSE
      : LEADERSHIP_STATUS_WAITING

  const eyebrow = faction ? `Setup · ${faction.leaderName} · ${raceLabel(faction.race)}` : 'Setup'
  const accent = faction?.accent ?? 'var(--panel-accent)'

  return (
    <div className="leadership-select">
      <PickerHeader eyebrow={eyebrow} title="Choose your Stage I Leadership card" status={status} />
      <ul className="leadership-select__seats" aria-label="Players">
        {roster.roster.map((seat) => (
          <li
            key={seat.player}
            className={`leadership-select__seat${seat.committed ? ' leadership-select__seat--committed' : ''}`}
          >
            <span className="leadership-select__seat-mark" aria-hidden="true">
              {seat.committed ? '✓' : '…'}
            </span>
            {seat.player}
            <span className="leadership-select__seat-state">
              {seat.committed ? 'committed' : 'choosing'}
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
          aria-label="Stage I Leadership cards"
        >
          {cards.map((card) => (
            <LeadershipCard
              key={card.key}
              model={card}
              accent={accent}
              size="full"
              state={card.state}
              hint={card.hint}
              selected={card.state === 'committed' || card.key === selected?.key}
              onSelect={() => setPointed(card.key)}
            />
          ))}
        </div>
      )}
      <div className="leadership-select__actions">
        {!committed && roster.awaitingMe && (
          <button
            type="button"
            className="faction-picker__action"
            disabled={selected === null || submitting}
            onClick={() => {
              if (selected === null) return
              if (
                !onCommit({
                  faction: selected.faction,
                  stage: selected.stage,
                  index: selected.index,
                })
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
