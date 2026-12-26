/**
 * CombatStartOfBattleAbilities — the combat viewport's step-2 card surface.
 *
 * The button area should only be used for Cancel / Confirm (if there are cards to choose / a
 * card is selected).
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Card } from '../common/Card'
import { useStartOfBattleAbilities } from '../../live/liveReact'
import { useStartOfBattleAbilityStore } from '../../live/hud/startOfBattleAbilityStore'
import { startOfBattleCardWidthPx } from './combatAbilityCardLayout'
import type { StartOfBattleAbilityCard } from '../../live/startOfBattleAbilities'
import { namePlayers } from '../../state/playerNames'
import './CombatStartOfBattleAbilities.css'

/**
 * The live viewport size, for `startOfBattleCardWidthPx`. Same shape (and same `window`-not-R3F
 * reasoning) as `CombatViewport.tsx`'s own `useViewportAspect`: this is DOM chrome above the
 * canvas, so R3F's in-canvas hooks are not reachable, and the combat canvas is full-bleed so the
 * two agree by construction anyway.
 */
function useViewportSize(): { vw: number; vh: number } {
  const [size, setSize] = useState(() =>
    typeof window === 'undefined'
      ? { vw: 1280, vh: 720 }
      : { vw: window.innerWidth, vh: window.innerHeight },
  )
  useEffect(() => {
    if (typeof window === 'undefined') return
    function onResize() {
      setSize({ vw: window.innerWidth, vh: window.innerHeight })
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return size
}

/** Separator for the flattened offer-key list an effect below depends on. A newline, because an
 *  offer key is `idKey`-derived (`|`/`=`-joined ids) and can never contain one — so the flattened
 *  string is an injective encoding of the list, which is what makes `includes` on it a correct
 *  membership test rather than an approximate one. */
const OFFER_KEY_SEP = '\n'

export function CombatStartOfBattleAbilities() {
  const offers = useStartOfBattleAbilities()
  const selectedKey = useStartOfBattleAbilityStore((s) => s.selectedKey)
  const hidden = useStartOfBattleAbilityStore((s) => s.hidden)
  const select = useStartOfBattleAbilityStore((s) => s.select)
  const clearSelection = useStartOfBattleAbilityStore((s) => s.clearSelection)
  const setHidden = useStartOfBattleAbilityStore((s) => s.setHidden)
  const retreatDest = useStartOfBattleAbilityStore((s) => s.retreatDest)
  const retreatOrder = useStartOfBattleAbilityStore((s) => s.retreatOrder)
  const setRetreatDest = useStartOfBattleAbilityStore((s) => s.setRetreatDest)
  const setRetreatOrder = useStartOfBattleAbilityStore((s) => s.setRetreatOrder)
  const { vw, vh } = useViewportSize()

  // ⚠ Effect dependencies are PRIMITIVES derived from `offers`, never `offers` itself: the hook
  // returns a freshly-mapped array on every render (it labels each offer through
  // `sc-console/core`, so there is nothing to memoize on the other side), and depending on its
  // identity would run both effects on every render.
  const hasOffers = offers.length > 0
  const offerKeys = offers.map((o) => o.key).join(OFFER_KEY_SEP)

  // The hide's lifetime, `EventCardTray`'s R5/R6 self-heal one surface over: `hidden` resets the
  // instant a fresh set of offers appears, so a hide taken during the ATTACKER's step-2 turn
  // never leaks into the DEFENDER's (they are two separate awaits of the same step —
  // `BattleDecider.java:394-405`), nor into the next battle.
  const wasOfferingRef = useRef(false)
  useEffect(() => {
    if (hasOffers && !wasOfferingRef.current) setHidden(false)
    wasOfferingRef.current = hasOffers
  }, [hasOffers, setHidden])

  useEffect(() => {
    if (selectedKey === null) return
    if (!offerKeys.split(OFFER_KEY_SEP).includes(selectedKey)) clearSelection()
  }, [selectedKey, offerKeys, clearSelection])

  const clickTile = useCallback((key: string) => select(key), [select])

  // The one self-gate (see the header): nothing on offer ⇒ nothing in the DOM. This covers mock
  // mode, every step but 2, the seat that is not awaited, a spectator, and a concluded battle
  // (whose reseed empties `legal`) — all of them, honestly, through the single fact that the server
  // is offering this seat no ability right now.
  if (!hasOffers) return null

  const cardWidth = startOfBattleCardWidthPx(vw, vh)
  const selectedRetreat = offers.find((o) => o.key === selectedKey)?.retreat ?? null

  return (
    <div className="hud-combat-sob">
      {/* Pinned under the header band, independent of the row's height — see the header's first
          copied-mechanism note for the defect that shape avoids. */}
      <button
        type="button"
        className="hud-combat-sob__toggle"
        aria-expanded={!hidden}
        onClick={() => setHidden(!hidden)}
      >
        {hidden ? 'Show' : 'Hide'} the {offers.length === 1 ? 'card' : `${offers.length} cards`} you
        can use
      </button>
      {!hidden && (
        <div
          className={`hud-combat-sob__stack${selectedRetreat ? ' hud-combat-sob__stack--choosing' : ''}`}
          role="group"
          aria-label={`Start-of-battle abilities on offer (${offers.length})`}
        >
          <div className="hud-combat-sob__row">
            {offers.map((offer) => (
              <div
                key={offer.key}
                className={`hud-combat-sob__tile${selectedKey === offer.key ? ' hud-combat-sob__tile--selected' : ''}`}
                role="button"
                tabIndex={0}
                aria-pressed={selectedKey === offer.key}
                data-offer-key={offer.key}
                onClick={() => clickTile(offer.key)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    clickTile(offer.key)
                  }
                }}
              >
                <Card id={offer.cardId} width={cardWidth} enlargeOnHover={false} />
                {/* A caption ONLY where it disambiguates — a card contributing several tiles. The
                    text is the console's own `labelCommand` string, never one written here, so the
                    two surfaces can never describe the same command differently. */}
                {offer.detail !== null && (
                  <div className="hud-combat-sob__detail">{namePlayers(offer.detail)}</div>
                )}
              </div>
            ))}
          </div>
          {selectedRetreat && (
            <RetreatCardChooser
              retreat={selectedRetreat}
              dest={retreatDest}
              order={retreatOrder}
              onDest={setRetreatDest}
              onOrder={setRetreatOrder}
            />
          )}
        </div>
      )}
    </div>
  )
}

type RetreatChoice = NonNullable<StartOfBattleAbilityCard['retreat']>

/**
 * The Retreat card's own choice (ui-browser#97): WHERE the units go, and WHICH survive when the
 * destination has no room for all of them. Nothing is preselected unless the server offers
 * exactly one destination, and Confirm stays disabled (`CombatCommands`) until one is picked.
 */
function RetreatCardChooser({
  retreat,
  dest,
  order,
  onDest,
  onOrder,
}: {
  retreat: RetreatChoice
  dest: number | null
  order: string[] | null
  onDest: (areaIndex: number | null) => void
  onOrder: (order: string[] | null) => void
}) {
  const only = retreat.destinations.length === 1 ? retreat.destinations[0]!.areaIndex : null
  useEffect(() => {
    if (only !== null && dest === null) onDest(only)
  }, [only, dest, onDest])

  const labelByKey = new Map(retreat.units.map((u) => [u.key, u.label]))
  const defaultKeys = retreat.units.map((u) => u.key)
  // A stale order (a reseed changed the units underneath it) falls back to the default.
  const keys =
    order && order.length === defaultKeys.length && order.every((k) => labelByKey.has(k))
      ? order
      : defaultKeys

  const move = (from: number, to: number) => {
    if (to < 0 || to >= keys.length) return
    const next = [...keys]
    const [k] = next.splice(from, 1)
    next.splice(to, 0, k!)
    onOrder(next)
  }

  return (
    <div className="hud-combat-sob__retreat" role="group" aria-label="Retreat card choices">
      <p className="hud-combat-sob__retreat-title">Retreat to which area?</p>
      <div
        className="hud-combat-sob__retreat-dests"
        role="radiogroup"
        aria-label="Retreat destination"
      >
        {retreat.destinations.map((d) => (
          <button
            key={d.areaIndex}
            type="button"
            role="radio"
            aria-checked={dest === d.areaIndex}
            className={`hud-combat-sob__retreat-dest${dest === d.areaIndex ? ' hud-combat-sob__retreat-dest--selected' : ''}`}
            onClick={() => onDest(d.areaIndex)}
          >
            {`Area ${d.areaIndex + 1} ${d.label.replace(/^[^·]*/, '')}`.trim()}
          </button>
        ))}
      </div>
      {keys.length > 1 && (
        <>
          <p className="hud-combat-sob__retreat-title">
            If the area is too small, units are lost from the bottom up
          </p>
          <ol className="hud-combat-sob__retreat-units">
            {keys.map((k, i) => (
              <li key={k} className="hud-combat-sob__retreat-unit">
                <span>{labelByKey.get(k)}</span>
                <button
                  type="button"
                  aria-label={`Move ${labelByKey.get(k)} up`}
                  disabled={i === 0}
                  onClick={() => move(i, i - 1)}
                >
                  ▲
                </button>
                <button
                  type="button"
                  aria-label={`Move ${labelByKey.get(k)} down`}
                  disabled={i === keys.length - 1}
                  onClick={() => move(i, i + 1)}
                >
                  ▼
                </button>
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  )
}
