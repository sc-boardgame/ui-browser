/**
 * DefendOrderStaging — the Brood War Defend order's staging tile (BW6, `DEF-BW-010`…`040`), in the
 * owed-token family's one panel shape (`OwedTokenPanel`). Two states, each self-gated on `legal`:
 *
 *  1. **The Defend token** — once a planet click's chooser picked "Defend order" for a planet
 *     (`liveGestures.handlePlanetClick`, `live/defendPlanetStore`) and while the server still
 *     offers it there. The tile is the viewer's leader's printed Defend token; that planet's
 *     offered areas are lit, and dragging the token onto one (or tapping it) submits that area's
 *     `UseDefendOrder`. Cancel goes back to choosing an order.
 *  2. **Moving units in** — while the viewer's Defend order is open (`DefendFrame`, from the
 *     Planning path or Fortified Position's). The defended area stays lit; units dragged into it are
 *     the order's `MoveUnitForDefend`/`TransportUnitForDefend`. The guard token always goes on the
 *     defended area, so it is shown, not dragged: "Done" submits `PassDefendMoveUnits`, which places
 *     it and ends the order, and once no unit can move in that happens by itself
 *     (`liveGestures.autoFinishDefendOrder`).
 */
import { useCallback, useEffect } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { CoinModelView } from '../build/buildModels'
import { flatPieceCamera } from '../common/staging/stagingTileCamera'
import { useSetupPieceVisuals } from '../setup/setupPieceVisuals'
import { useDefendInProgress, useDefendOrderPlanet } from '../../live/liveReact'
import {
  autoFinishDefendOrder,
  cancelDefendOrderPick,
  liveDefendOrderPlanetName,
  submitPassDefendMoveUnits,
} from '../../live/liveGestures'
import { defendOrderArt } from '../../scene/map/tokens/boardTokenAssets'
import { DEFEND_ORDER_COIN_DIAMETER, DEFEND_ORDER_COIN_SCALE, GUARD_TOKEN_SIZE } from '../../scene/map/tokens/boardTokenGeometry'
import { GuardTokenMarker } from '../../scene/map/tokens/GuardTokenMarker'
import { OwedTokenPanel } from './OwedTokenPanel'
import { beginOwedTokenDrag } from './owedTokenDrag'
import { DEFEND_MOVE_UNITS_HINT, DEFEND_ORDER_HINT, defendOrderTitle } from './owedTokenStagingCopy'

const DEFEND_LABEL = 'Defend order'
const GUARD_LABEL = 'Guard token'
const DEFEND_CAMERA = flatPieceCamera(DEFEND_ORDER_COIN_DIAMETER * 1.15)
const GUARD_CAMERA = flatPieceCamera(GUARD_TOKEN_SIZE * 1.45)

export function DefendOrderStaging() {
  const progress = useDefendInProgress()
  const finished = !!progress && !progress.canMoveMore
  useEffect(() => {
    if (finished) autoFinishDefendOrder()
  }, [finished, progress])
  if (finished) return null
  if (progress) return <DefendMoveUnitsTile planetName={progress.planetName} />
  return <DefendCoinTile />
}
function DefendCoinTile() {
  const planet = useDefendOrderPlanet()
  const { leaderSlug } = useSetupPieceVisuals()
  const artUrl = defendOrderArt(leaderSlug)
  const onPress = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => beginOwedTokenDrag({ kind: 'defendOrder', label: DEFEND_LABEL, artUrl }, e),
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

function DefendMoveUnitsTile({ planetName }: { planetName: string }) {
  return (
    <OwedTokenPanel
      ariaLabel="Defend order — staging"
      title={defendOrderTitle(planetName)}
      hint={DEFEND_MOVE_UNITS_HINT}
      label={GUARD_LABEL}
      tileAriaLabel="The guard token, placed on your defended area when you press Done"
      camera={GUARD_CAMERA}
      onPress={null}
      model={<GuardTokenMarker position={[0, 0, 0]} />}
      decline={{ label: 'Done', onDecline: () => void submitPassDefendMoveUnits() }}
    />
  )
}
