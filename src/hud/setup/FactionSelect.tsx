/**
 * FactionSelect — the picker's FACTION surface (`CHOOSE_FACTIONS`, `SET-BG-020`): a status header,
 * the six-faction roster, and the detail pane for whichever faction the roster points at. Owns the
 * one piece of state a pure module can't — which faction is pointed at (`pointed`), resolved to a
 * shown faction by `factionPickerFlow.ts`'s `defaultFocusedFaction` so the pane is never empty —
 * and the double-tap guard around the commit. Everything it renders is decided elsewhere:
 * `models` by `factionPickerModel.ts`, the copy by `factionPickerFlow.ts`.
 *
 * `onChoose(faction)` is the commit; the caller (`FactionPicker.tsx`) hands it to
 * `live/liveGestures.ts`'s `handleFactionCardClick`, which submits the legal `ChooseFaction`
 * verbatim. It returns whether it had a candidate — `false` means nothing was sent, so the guard
 * is released at once instead of waiting on a re-seed that will never come.
 */
import { useEffect, useState } from 'react'
import type { Catalog, Faction } from '../../engine/types'
import type { FactionCardModel } from './factionPickerModel'
import { defaultFocusedFaction, factionStatus } from './factionPickerFlow'
import { leadershipPreviewCardWidthPx } from './leadershipCardSizes'
import { useViewportSize } from '../common/useViewportSize'
import { FactionRoster } from './FactionRoster'
import { FactionDetail } from './FactionDetail'
import { PickerHeader } from './PickerHeader'

/** How long a commit stays "in flight" before the button re-arms if no re-seed arrived (a rejected
 *  submit changes no state, so nothing else would ever release it). Exported for the test. */
export const SUBMIT_GUARD_MS = 2500

export interface FactionSelectProps {
  models: readonly FactionCardModel[]
  catalog: Catalog
  broodWar: boolean
  localPlayerId: string
  /** Decision D1's presence-only turn signal — `choosable.size > 0`, computed by the caller. */
  myTurn: boolean
  onChoose: (faction: Faction) => boolean
}

export function FactionSelect({
  models,
  catalog,
  broodWar,
  localPlayerId,
  myTurn,
  onChoose,
}: FactionSelectProps) {
  const [pointed, setPointed] = useState<Faction | null>(null)
  const [submitting, setSubmitting] = useState<Faction | null>(null)
  const focused = defaultFocusedFaction(models, pointed)
  const detail = models.find((m) => m.faction === focused) ?? null

  // Release the guard on ANY roster change (the re-seed after a successful commit turns the tile
  // "taken", which is the ordinary path) or after a bounded wait (a rejection re-seeds nothing).
  useEffect(() => {
    if (submitting === null) return
    const timer = setTimeout(() => setSubmitting(null), SUBMIT_GUARD_MS)
    return () => clearTimeout(timer)
  }, [submitting])
  useEffect(() => {
    setSubmitting(null)
  }, [models])

  const status = factionStatus(myTurn)
  const viewport = useViewportSize()
  const previewCardWidth = leadershipPreviewCardWidthPx(viewport.width, viewport.height)

  return (
    <div className="faction-select">
      <PickerHeader eyebrow="Setup" title="Choose your faction" status={status} />
      <div className="faction-select__body">
        <FactionRoster
          models={models}
          focused={focused}
          localPlayerId={localPlayerId}
          onFocus={setPointed}
        />
        {detail && (
          <FactionDetail
            key={detail.faction}
            model={detail}
            catalog={catalog}
            broodWar={broodWar}
            previewCardWidth={previewCardWidth}
            myTurn={myTurn}
            localPlayerId={localPlayerId}
            submitting={submitting === detail.faction}
            onChoose={() => {
              if (!onChoose(detail.faction)) return
              setSubmitting(detail.faction)
            }}
          />
        )}
      </div>
    </div>
  )
}
