/**
 * ConquestPointTokenStaging — the staging tile for Tactical Mastery's special conquest-point tokens
 * (Mengsk Stage II, BW10.12). Revealing the card leaves the holder owing two tokens (capped by how
 * many areas could still take one); the engine then offers one `PlaceConquestPointToken{player,
 * planet, areaIndex}` per area that provides no conquest points yet. Mandatory, no decline.
 *
 * Self-gated exactly like `InstallationStaging`: renders while `useConquestPointTokenPlacement()`
 * (a presence check over the viewer's own `legal`) says a token is owed, `null` otherwise. The
 * panel shows one tile per token still owed — each the shared red "1" coin
 * (`scene/map/tokens/boardTokenAssets.ts`) — since each token goes to its own area; each drag — or
 * each tap on a lit area — places one, and the panel stays until the last one lands (the engine
 * stops offering the command).
 */
import { useCallback } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { CoinModelView } from '../build/buildModels'
import { flatPieceCamera } from '../common/staging/stagingTileCamera'
import { useConquestPointTokenPlacement } from '../../live/liveReact'
import { CONQUEST_POINT_TOKEN_ART } from '../../scene/map/tokens/boardTokenAssets'
import {
  CONQUEST_POINT_TOKEN_DIAMETER,
  CONQUEST_POINT_TOKEN_SCALE,
} from '../../scene/map/tokens/boardTokenGeometry'
import { OwedTokenPanel } from './OwedTokenPanel'
import { beginOwedTokenDrag } from './owedTokenDrag'
import { conquestPointTokenStagingHint } from './owedTokenStagingCopy'

const LABEL = 'Conquest point'
const CAMERA = flatPieceCamera(CONQUEST_POINT_TOKEN_DIAMETER * 1.45)

export function ConquestPointTokenStaging() {
  const placement = useConquestPointTokenPlacement()
  const onPress = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => beginOwedTokenDrag({ kind: 'conquestPointToken', label: LABEL }, e),
    [],
  )
  if (!placement) return null
  return (
    <OwedTokenPanel
      ariaLabel="Conquest-point token — staging"
      title="Tactical Mastery"
      hint={conquestPointTokenStagingHint(placement.owed)}
      label={LABEL}
      tileAriaLabel="Drag a special conquest-point token onto an area on the map"
      camera={CAMERA}
      onPress={onPress}
      count={placement.owed}
      model={<CoinModelView artUrl={CONQUEST_POINT_TOKEN_ART.url} scale={CONQUEST_POINT_TOKEN_SCALE} />}
    />
  )
}
