/**
 * A resource field's value drawn the way the printed cards draw theirs: a wide, squared-off
 * numeral in the resource's colour (blue for minerals, green for gas), a thick white outline and a
 * darker inner edge along its top-left. Used where the field art has no number printed on it — the
 * Leadership-granted permanent fields, which sit on the number-free default field art.
 *
 * Drawn as SVG strokes rather than text, so it looks the same on every device whatever fonts are
 * installed: each digit is one centre-line path (on a 14×15 cell, as wide as the printed ones), stroked three times — white
 * outline, dark inner edge, then the colour body shifted slightly down-right so the dark edge shows
 * along the top-left.
 */
import type { ResourceType } from '../../engine/types'

const DIGIT_PATHS: Record<string, string> = {
  '0': 'M3 3 H11 V12 H3 Z',
  '1': 'M5 4.5 L8 3 V12',
  '2': 'M3 3 H11 V7.5 H3 V12 H11',
  '3': 'M3 3 H11 V12 H3 M5 7.5 H11',
  '4': 'M9 12 V3 L3 9.5 H11.5',
  '5': 'M11 3 H3 V7.5 H11 V12 H3',
  '6': 'M11 3 H3 V12 H11 V7.5 H3',
  '7': 'M3 3 H11 L6 12',
  '8': 'M3 3 H11 V12 H3 Z M3 7.5 H11',
  '9': 'M3 12 H11 V3 H3 V7.5 H11',
}

const COLOURS: Record<ResourceType, { body: string; edge: string }> = {
  crystal: { body: '#3d9be6', edge: '#18467f' },
  gas: { body: '#76c02d', edge: '#2c5f10' },
}

const CELL_W = 14
const CELL_H = 15

export function ResourceValueNumber(props: { value: number; type: ResourceType; heightPx: number; className?: string }) {
  const { value, type, heightPx, className } = props
  const digits = String(Math.max(0, Math.trunc(value))).split('')
  const { body, edge } = COLOURS[type]
  const width = (heightPx * CELL_W * digits.length) / CELL_H
  return (
    <svg
      className={className}
      width={width}
      height={heightPx}
      viewBox={`0 0 ${CELL_W * digits.length} ${CELL_H}`}
      aria-hidden="true"
    >
      {digits.map((d, i) => {
        const path = DIGIT_PATHS[d]
        if (!path) return null
        return (
          <g key={i} transform={`translate(${i * CELL_W} 0)`} fill="none" strokeLinejoin="round" strokeLinecap="round">
            <path d={path} stroke="#fff" strokeWidth={3.4} />
            <path d={path} stroke={edge} strokeWidth={2.15} />
            <path d={path} stroke={body} strokeWidth={1.65} transform="translate(0.25 0.25)" />
          </g>
        )
      })}
    </svg>
  )
}
