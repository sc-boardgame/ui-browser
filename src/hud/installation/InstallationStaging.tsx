/**
 * InstallationStaging — the staging tile for a Brood War installation token the viewer owes the
 * board [sc-boardgame/ui-browser#100]: *"there is no ui integration for this yet (should be in
 * staging area, cerebrate asset can be found in assets repo)"*.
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
