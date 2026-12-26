/**
 * OwedTokenStaging — the one HUD mount for every board token the viewer OWES: an installation token
 * (#100) or Tactical Mastery's conquest-point tokens. Each is self-gated on its own `legal` presence
 * check; this host only makes sure at most ONE panel is on screen at their shared top-centre spot
 * (the engine never owes both at once in practice — each comes from a different Leadership card's
 * reveal — but two stacked panels would hide each other, so the installation goes first). The
 * Defend order's tile (`DefendOrderStaging.tsx`) shares the spot and yields to both.
 */
import { InstallationStaging } from '../installation/InstallationStaging'
import { useInstallationPlacement } from '../../live/liveReact'
import { useConquestPointTokenPlacement } from '../../live/liveReact'
import { useEventCardTrayOpen } from '../../live/hud/useEventCardTrayOpen'
import { ConquestPointTokenStaging } from './ConquestPointTokenStaging'
import { DefendOrderStaging } from './DefendOrderStaging'

export function OwedTokenStaging() {
  const installation = useInstallationPlacement()
  const conquestPointToken = useConquestPointTokenPlacement()
  const trayOpen = useEventCardTrayOpen()

  if (trayOpen) return null
  if (installation) return <InstallationStaging />
  if (conquestPointToken) return <ConquestPointTokenStaging />
  // The Defend order (BW6): its Defend token once a planet click picked the Defend order, then the
  // guard token while his Defend order is open. Last, because both owed placements above are mandatory.
  return <DefendOrderStaging />
}
