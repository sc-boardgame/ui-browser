/**
 * InstallationStaging — the staging tile for a Brood War installation token the viewer owes the
 * board [sc-boardgame/ui-browser#100]: *"there is no ui integration for this yet (should be in
 * staging area, cerebrate asset can be found in assets repo)"*.
 *
 * ## When it shows
 *
 * Three Leadership cards place an installation token: Cerebrate Doggath (Zerg Stage II, revealed at
 * Regrouping), and The Overmind / Warp Gate (Stage I, right after their holder's starting units land
 * at Setup). Each leaves a `pendingInstallationDecision` on its frame, and the engine then offers
 * the owing player one `PlaceInstallation{player, planet, areaIndex}` per legal area — friendly, no
 * base or installation, not a flying area. The placement is mandatory: there is no decline.
 *
 * Mounted UNCONDITIONALLY by `HudOverlay.tsx` and self-gated, exactly like `EventCardStaging`: it
 * renders whenever `live/liveReact.ts`'s `useInstallationPlacement()` says a `PlaceInstallation` is
 * in the viewer's own legal set — a presence check over `legal`, never a phase test — and `null`
 * otherwise (every base-game state, every other seat, mock mode). "Open" is emergent: revealing the
 * card opens the staging area as a consequence, with nothing told to open.
 *
 * At Setup this panel takes the place of `SetupStaging`, which steps aside while the placement is
 * owed (see that component's own gate) — both sit at the same top-centre spot, the starting-forces
 * tiles are spent by then, and the old "use the console panel" veil sentence this replaces was the
 * only thing it could have said.
 *
 * ## Two ways to place it, one submit
 *
 *  - **Drag** the tile onto a highlighted area. `pointerdown` writes an `'installation'`
 *    `PlacementDrag` (`state/placementStore.ts`) and the first ground sample, and opens a pointer
 *    session (`hud/common/dnd/pointerSession.ts` — touch and mouse alike, with capture and a cancel
 *    path); `pointermove` refreshes the ground ref the in-flight ghost reads
 *    (`scene/map/BuildPlacementLayer.tsx` draws the real token there); `pointerup` hands the release
 *    to the shared `releasePlacementDrag`, which resolves it against the registered `AreaMarkers`
 *    drop targets and lets the winning area's own `onDrop` submit. The held-units tile in
 *    `hud/inplay/PlayerInPlayPanel.tsx` is the same gesture, one command over.
 *  - **Tap** a highlighted area. The legal areas are lit for as long as the placement is owed, not
 *    only mid-drag (`useInstallationDropHighlight`), and `AreaMarkers`' click path submits on an
 *    offered area — the "area click, exactly like PlaceBase" `commandsArea.ts` always said this
 *    command would get, and the easy path on a phone.
 *
 * Both end in `live/liveGestures.ts`'s `submitInstallationDrop`: the one legal `PlaceInstallation`
 * into that area, submitted directly, with a rejection reported through the usual toast. The tile
 * is a `legal`-derived READ, so a miss or a rejection has nothing to roll back — it keeps rendering
 * because `legal` still offers it, and disappears on the re-seed after an accepted placement.
 *
 * No `×`: closing would strand a mandatory placement with no way back (the reason `SetupStaging`'s
 * close is inert too), so the Modal draws none.
 *
 * The panel shell and the press are shared with Tactical Mastery's conquest-point tokens — `hud/staging/OwedTokenPanel.tsx` and
 * `hud/staging/owedTokenDrag.ts`, extracted from this file when that arrived.
 */
import { useCallback } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { InstallationModelView } from '../build/buildModels'
import { useSetupPieceVisuals } from '../setup/setupPieceVisuals'
import { setupTileCamera } from '../setup/setupTileFraming'
import { useInstallationPlacement } from '../../live/liveReact'
import { installationMarkerArt } from '../../scene/map/tokens/installationMarkerAssets'
import { OwedTokenPanel } from '../staging/OwedTokenPanel'
import { beginOwedTokenDrag } from '../staging/owedTokenDrag'
import { INSTALLATION_STAGING_HINT } from './installationStagingCopy'

export function InstallationStaging() {
  const placement = useInstallationPlacement()
  const visuals = useSetupPieceVisuals()

  const type = placement?.installation ?? ''
  const name = placement?.name ?? ''

  const onPress = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) =>
      beginOwedTokenDrag({ kind: 'installation', installation: type, label: name }, e),
    [type, name],
  )

  if (!placement) return null

  return (
    <OwedTokenPanel
      ariaLabel="Installation — staging"
      title={`Place your ${name}`}
      hint={INSTALLATION_STAGING_HINT}
      label={name}
      tileAriaLabel={`Drag the ${name} token onto an area on the map`}
      camera={setupTileCamera('base')}
      onPress={onPress}
      model={
        <InstallationModelView
          textureUrl={type ? installationMarkerArt(type, visuals.leaderSlug) : null}
          color={visuals.color}
        />
      }
    />
  )
}
