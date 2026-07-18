/**
 * [PLACEHOLDER] resource-card chips with numbers (docs .../05-component-specs.md §2.4).
 * This segment plus the ones before it stretch the left cluster to roughly mid-screen.
 */
import { useGameStore } from '../../state/gameStore'
import { TokenChip } from '../common/TokenChip'
import './ResourceCards.css'

export function ResourceCards() {
  const resources = useGameStore((s) => s.localPlayer.resourceCards)

  return (
    <div className="hud-resource-cards" aria-label="Resource cards">
      {resources.map((resource) => (
        <TokenChip key={resource.id} color="var(--panel-accent)" label={resource.value} size="lg" />
      ))}
    </div>
  )
}
