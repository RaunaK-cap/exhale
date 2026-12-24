import { BufferAttribute, BufferGeometry } from 'three'
import { fontScale, LINE_HEIGHT, TEXT_WIDTH, wrapText } from '../lib/layout'

const CANVAS_SIZE = 1024
const SAMPLE_STEP = 3

export const FONT_FAMILY = '"Newsreader Variable", Georgia, serif'

/** Distance between neighbouring grains, as a fraction of the orb radius. */
export const GRAIN_SPACING = (SAMPLE_STEP * 2) / CANVAS_SIZE

/** Draws the thought off screen and turns every inked spot into one grain. */
export function createTextDust(thought: string, radius: number): BufferGeometry {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = CANVAS_SIZE
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('2D canvas is unavailable')

  const half = CANVAS_SIZE / 2
  const fontSize = fontScale(thought.length) * half
  context.font = `400 ${fontSize}px ${FONT_FAMILY}`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillStyle = '#fff'
  const lines = wrapText(thought, TEXT_WIDTH * half, (s) => context.measureText(s).width)
  const lineHeight = fontSize * LINE_HEIGHT
  lines.forEach((line, i) => {
    context.fillText(line, half, half + (i - (lines.length - 1) / 2) * lineHeight)
  })

  const { data } = context.getImageData(0, 0, CANVAS_SIZE, CANVAS_SIZE)
  const positions: number[] = []
  const releases: number[] = []
  const drifts: number[] = []
  const top = half - (lines.length * lineHeight) / 2

  for (let y = 0; y < CANVAS_SIZE; y += SAMPLE_STEP) {
    for (let x = 0; x < CANVAS_SIZE; x += SAMPLE_STEP) {
      if (data[(y * CANVAS_SIZE + x) * 4 + 3] < 110) continue
      const px = x / half - 1
      const py = 1 - y / half
      positions.push(px * radius, py * radius, 0)

      // Reading order with some scatter, so the words crumble from the start.
      const line = Math.min(lines.length - 1, Math.max(0, Math.floor((y - top) / lineHeight)))
      const order = (line + x / CANVAS_SIZE) / lines.length
      releases.push((order * 0.7 + Math.random() * 0.3) * 0.84)

      const angle = Math.atan2(py, px) + (Math.random() - 0.5) * 1.8
      const distance = 1.2 + Math.random() * 2.6
      drifts.push(
        Math.cos(angle) * distance,
        Math.sin(angle) * distance + 0.7,
        (Math.random() - 0.3) * 2,
      )
    }
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setAttribute('aRelease', new BufferAttribute(new Float32Array(releases), 1))
  geometry.setAttribute('aDrift', new BufferAttribute(new Float32Array(drifts), 3))
  return geometry
}
