/** Puts the HUD's move arrow at the edge of the visible map while the move itself is out of view. */
import { useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { moveArrow, useFxStore } from '../../live/fx/fxStore'
import { spotOf } from '../../live/fx/motions'
import { arrowPlace } from './arrowPlace'

const CHECK_EVERY_MS = 80
const point = new THREE.Vector3()

export function MoveArrowTracker() {
  const checked = useRef(0)
  useFrame(({ camera, gl }) => {
    const { el } = moveArrow
    const { acting } = useFxStore.getState()
    if (!el || !acting) return
    const at = performance.now()
    if (at - checked.current < CHECK_EVERY_MS) return
    checked.current = at
    const spot = 'token' in acting.at ? spotOf(acting.at.token) : acting.at
    if (!spot) return
    point.set(spot.x, 0, spot.z).project(camera)
    const map = gl.domElement
    const box = map.getBoundingClientRect()
    const place = arrowPlace(
      {
        x: box.left + ((point.x + 1) / 2) * box.width,
        y: box.top + ((1 - point.y) / 2) * box.height,
      },
      box,
      (x, y) => document.elementFromPoint(x, y) === map,
    )
    if (place === null || point.z > 1) {
      delete el.dataset.shown
      return
    }
    el.dataset.shown = ''
    el.style.transform = `translate(${place.x}px, ${place.y}px)`
    el.style.setProperty('--move-arrow-angle', `${place.angle}rad`)
  })
  return null
}
