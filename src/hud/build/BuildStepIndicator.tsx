/**
 * BuildStepIndicator — where the local player's Build order stands (maintainer: *"During a build
 * command, show the build step we're in somewhere clearly visible at the top"*).
 *
 * The three printed steps (`BLD-BG-020`) as a row of chips joined by small chevrons (left to
 * right is the order the steps run in), the current one lit in the faction accent and the
 * finished ones dimmed.
 */
import { Fragment } from 'react'
import type { OverlayPage } from '../../live/buildStepFlow'
import { BUILD_STEPS, buildStepProgress } from './buildStepItems'
import type { BuildStep } from './buildStepItems'
import './BuildStepIndicator.css'

/** Chip text — shorter than `BUILD_STEP_LABEL`, which the accessible name still carries in full,
 *  because three chips have to fit the Staging panel's header on a phone. */
const CHIP_LABEL: Readonly<Record<BuildStep, string>> = {
  UNITS: 'Units',
  UPGRADES: 'Upgrades',
  BASE: 'Base',
}

export function BuildStepIndicator({ page }: { page: OverlayPage | null }) {
  const progress = buildStepProgress(page)
  if (!progress) return null
  return (
    <div
      className="build-step-indicator"
      role="status"
      aria-label={`Build step ${progress.number} of ${progress.total}: ${progress.label}`}
    >
      <div className="build-step-indicator__steps" aria-hidden="true">
        {BUILD_STEPS.map((step, i) => (
          <Fragment key={step}>
            {i > 0 && (
              <svg className="build-step-indicator__arrow" viewBox="0 0 6 10" aria-hidden="true">
                <path d="M1 1l4 4-4 4" />
              </svg>
            )}
            <span
              className={`build-step-indicator__step${
                i + 1 === progress.number
                  ? ' build-step-indicator__step--current'
                  : i + 1 < progress.number
                    ? ' build-step-indicator__step--done'
                    : ''
              }`}
            >
              {CHIP_LABEL[step]}
            </span>
          </Fragment>
        ))}
      </div>
    </div>
  )
}
