/**
 * EventCardFormRows — the button-area composers for the two Event-card designs whose answer names
 * several independent things and has no board composer: Surprise Assault (units + destination) and
 * Inspiring Leadership (Stage II card + placement areas + destroy target). Rendered by
 * `EventCardOptionsRow` for a `{kind:'form'}` plan, inside `.live-commands`, so it inherits
 * `data-event-card-surface` like every other row there.
 *
 * Local React state only holds the partial selection; every submit goes through the plan's own
 * `confirm`, which matches the selection against the offered candidates and hands back a `legal`
 * element by reference (`eventCardPlay.ts`'s "button-area forms" section). The parent keys this
 * component by the selected card, so switching cards starts a fresh selection.
 */
import { useState } from 'react'
import { idKey } from 'sc-console/core'
import type { PlanetId, UnitId } from 'sc-console/core'
import { submitEventCardOption } from '../liveGestures'
import {
  HINT_EXECUTE_LEADERSHIP_CARD,
  LABEL_CONFIRM_COMPOSE,
  hintRelocateUnits,
} from '../eventCardPlay'
import type {
  EventCardFormArea,
  ExecuteLeadershipCardForm,
  LeadershipFormCard,
  RelocateUnitsForm,
} from '../eventCardPlay'
import { namePlayers } from '../../state/playerNames'

interface AreaRef {
  planet: PlanetId
  areaIndex: number
}

const sameArea = (a: AreaRef, b: AreaRef): boolean =>
  a.planet === b.planet && a.areaIndex === b.areaIndex

function Chip({
  label,
  selected,
  disabled,
  onClick,
}: {
  label: string
  selected: boolean
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className={`event-card-form__chip${selected ? ' event-card-form__chip--selected' : ''}`}
      aria-pressed={selected}
      disabled={disabled}
      onClick={onClick}
    >
      {namePlayers(label)}
    </button>
  )
}

function AreaChips({
  areas,
  isSelected,
  onToggle,
}: {
  areas: readonly EventCardFormArea[]
  isSelected: (a: EventCardFormArea) => boolean
  onToggle: (a: EventCardFormArea) => void
}) {
  return (
    <div className="event-card-form__chips">
      {areas.map((a) => (
        <Chip
          key={`${a.planet}#${a.areaIndex}`}
          label={a.label}
          selected={isSelected(a)}
          onClick={() => onToggle(a)}
        />
      ))}
    </div>
  )
}

function ConfirmRow({
  command,
  label,
}: {
  command: ReturnType<RelocateUnitsForm['confirm']>
  label: string
}) {
  return (
    <button
      type="button"
      className="live-commands__row live-commands__row--primary event-card-options__confirm"
      disabled={command === null}
      onClick={() => {
        if (command) void submitEventCardOption(command)
      }}
    >
      {namePlayers(label)}
    </button>
  )
}

/** Surprise Assault: toggle up to `max` units (one area — `canAdd` enforces it), pick a
 *  destination offered for exactly that set, Confirm. "Move none" submits the offered empty move. */
export function RelocateUnitsFormRows({ form }: { form: RelocateUnitsForm }) {
  const [picked, setPicked] = useState<readonly UnitId[]>([])
  const [destination, setDestination] = useState<AreaRef | null>(null)
  const pickedKeys = new Set(picked.map((u) => idKey(u)))
  const destinations = form.destinationsFor(picked)
  const dest =
    destination && destinations.some((d) => sameArea(d, destination)) ? destination : null
  const command = dest ? form.confirm(picked, dest) : null

  const toggleUnit = (unit: UnitId) => {
    const key = idKey(unit)
    setPicked((prev) =>
      prev.some((u) => idKey(u) === key) ? prev.filter((u) => idKey(u) !== key) : [...prev, unit],
    )
  }

  return (
    <>
      <div className="event-card-options__hint">{hintRelocateUnits(form.max)}</div>
      {form.none && (
        <button
          type="button"
          className="live-commands__row"
          onClick={() => void submitEventCardOption(form.none!.command)}
        >
          {form.none.label}
        </button>
      )}
      <div className="event-card-form__label">
        Units, {picked.length} of {form.max}
      </div>
      <div className="event-card-form__chips">
        {form.units.map((u) => {
          const selected = pickedKeys.has(idKey(u.id))
          return (
            <Chip
              key={idKey(u.id)}
              label={u.label}
              selected={selected}
              disabled={!selected && !form.canAdd(picked, u.id)}
              onClick={() => toggleUnit(u.id)}
            />
          )
        })}
      </div>
      {picked.length > 0 && (
        <>
          <div className="event-card-form__label">Destination</div>
          <AreaChips
            areas={destinations}
            isSelected={(a) => dest !== null && sameArea(a, dest)}
            onToggle={(a) => setDestination(dest !== null && sameArea(a, dest) ? null : a)}
          />
        </>
      )}
      <ConfirmRow command={command} label={LABEL_CONFIRM_COMPOSE} />
    </>
  )
}

/** Inspiring Leadership: pick the card, then exactly `placementCount` areas (and, for a hero with
 *  no unbuilt figure left, the own figure to destroy), Confirm. */
export function ExecuteLeadershipCardFormRows({ form }: { form: ExecuteLeadershipCardForm }) {
  const [cardKey, setCardKey] = useState<string | null>(
    form.cards.length === 1 ? idKey(form.cards[0]!.card) : null,
  )
  const [areas, setAreas] = useState<readonly AreaRef[]>([])
  const [figure, setFigure] = useState<UnitId | null>(null)
  const chosen: LeadershipFormCard | undefined = form.cards.find((c) => idKey(c.card) === cardKey)
  const command = chosen ? form.confirm({ card: chosen.card, areas, figure }) : null

  const chooseCard = (c: LeadershipFormCard) => {
    setCardKey(idKey(c.card))
    setAreas([])
    setFigure(null)
  }
  const toggleArea = (a: EventCardFormArea) => {
    if (!chosen) return
    setAreas((prev) => {
      if (prev.some((p) => sameArea(p, a))) return prev.filter((p) => !sameArea(p, a))
      if (chosen.placementCount === 1) return [a]
      return prev.length < chosen.placementCount ? [...prev, a] : prev
    })
  }

  return (
    <>
      <div className="event-card-options__hint">{HINT_EXECUTE_LEADERSHIP_CARD}</div>
      <div className="event-card-form__chips">
        {form.cards.map((c) => (
          <Chip
            key={idKey(c.card)}
            label={c.label}
            selected={idKey(c.card) === cardKey}
            onClick={() => chooseCard(c)}
          />
        ))}
      </div>
      {chosen && chosen.placementCount > 0 && (
        <>
          <div className="event-card-form__label">
            {chosen.placementCount > 1
              ? `Areas for the ${chosen.placementNoun}s, ${areas.length} of ${chosen.placementCount}`
              : `Area for the ${chosen.placementNoun}`}
          </div>
          <AreaChips
            areas={chosen.areas}
            isSelected={(a) => areas.some((p) => sameArea(p, a))}
            onToggle={toggleArea}
          />
        </>
      )}
      {chosen && chosen.figures.length > 0 && (
        <>
          <div className="event-card-form__label">
            You have no figure left. Which of yours do you destroy?
          </div>
          <div className="event-card-form__chips">
            {chosen.figures.map((f) => {
              const selected = figure !== null && idKey(figure) === idKey(f.id)
              return (
                <Chip
                  key={idKey(f.id)}
                  label={namePlayers(f.label)}
                  selected={selected}
                  onClick={() => setFigure(selected ? null : f.id)}
                />
              )
            })}
          </div>
        </>
      )}
      <ConfirmRow command={command} label={LABEL_CONFIRM_COMPOSE} />
    </>
  )
}
