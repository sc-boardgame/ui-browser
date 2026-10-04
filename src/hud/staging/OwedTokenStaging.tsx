/**
 * OwedTokenStaging — the one HUD mount for every board token the viewer OWES: an installation token
 * (#100) or Tactical Mastery's conquest-point tokens. Each is self-gated on its own `legal` presence
 * check; this host only makes sure at most ONE panel is on screen at their shared top-centre spot
 * (the engine never owes both at once in practice — each comes from a different Leadership card's
 * reveal — but two stacked panels would hide each other, so the installation goes first).
 */
import { InstallationStaging } from '../installation/InstallationStaging'
import { useInstallationPlacement } from '../../live/liveReact'
import { ConquestPointTokenStaging } from './ConquestPointTokenStaging'

export function OwedTokenStaging() {
  const installation = useInstallationPlacement()
  if (installation) return <InstallationStaging />
  return <ConquestPointTokenStaging />
}
