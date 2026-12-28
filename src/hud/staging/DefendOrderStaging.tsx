/**
 * DefendOrderStaging — the Brood War Defend order's staging tile (BW6, `DEF-BW-010`…`040`), in
 * the owed-token family's one panel shape (`OwedTokenPanel`): the Defend token, once a planet
 * click's chooser picked "Defend order" for a planet (`liveGestures.handlePlanetClick`,
 * `live/defendPlanetStore`) and while the server still offers it there.
 *
 * Moving units in has no panel: it would cover the defended planet on a phone. The phase strip asks
 * for it, as it does for a Mobilize order (`live/commandsArea.ts`). Only the automatic finish, once
 * no unit can move in, is started here.
 */
import { useCallback, useEffect, useRef } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { CoinModelView } from '../build/buildModels'
import { flatPieceCamera } from '../common/staging/stagingTileCamera'
import { useSetupPieceVisuals } from '../setup/setupPieceVisuals'
import { useDefendInProgress, useDefendOrderPlanet } from '../../live/liveReact'
import {
  autoFinishDefendOrder,
  cancelDefendOrderPick,
  liveDefendOrderPlanetName,
} from '../../live/liveGestures'
import { defendOrderArt } from '../../scene/map/tokens/boardTokenAssets'
import {
  DEFEND_ORDER_COIN_DIAMETER,
  DEFEND_ORDER_COIN_SCALE,
} from '../../scene/map/tokens/boardTokenGeometry'
import { OwedTokenPanel } from './OwedTokenPanel'
import { beginOwedTokenDrag } from './owedTokenDrag'
import { DEFEND_ORDER_HINT, defendOrderTitle } from './owedTokenStagingCopy'

const DEFEND_LABEL = 'Defend order'
const DEFEND_CAMERA = flatPieceCamera(DEFEND_ORDER_COIN_DIAMETER * 1.15)

export function DefendOrderStaging() {
  const progress = useDefendInProgress()
  const finished = !!progress && !progress.canMoveMore
  const movesOffered = useRef(false)
  useEffect(() => {
    if (finished) autoFinishDefendOrder(movesOffered.current)
    else movesOffered.current = !!progress
  }, [finished, progress])
  if (progress) return null
  return <DefendCoinTile />
}

function DefendCoinTile() {
  const planet = useDefendOrderPlanet()
  const { leaderSlug } = useSetupPieceVisuals()
  const artUrl = defendOrderArt(leaderSlug)
  const onPress = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) =>
      beginOwedTokenDrag({ kind: 'defendOrder', label: DEFEND_LABEL, artUrl }, e),
    [artUrl],
  )
  if (planet === null) return null
  return (
    <OwedTokenPanel
      ariaLabel="Defend order — staging"
      title={defendOrderTitle(liveDefendOrderPlanetName(planet))}
      hint={DEFEND_ORDER_HINT}
      label={DEFEND_LABEL}
      tileAriaLabel="Drag your Defend order token onto a highlighted area on the map"
      camera={DEFEND_CAMERA}
      onPress={onPress}
      model={<CoinModelView artUrl={artUrl} scale={DEFEND_ORDER_COIN_SCALE} />}
      decline={{ label: 'Cancel', onDecline: cancelDefendOrderPick }}
    />
  )
}
