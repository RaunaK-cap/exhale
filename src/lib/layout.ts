export const MAX_THOUGHT = 160

/** Text box and line height inside the orb, as fractions of its radius. */
export const TEXT_WIDTH = 1.45
export const LINE_HEIGHT = 1.25

const CAMERA_FOV = 45
const CAMERA_DISTANCE = 8

export const camera = { fov: CAMERA_FOV, distance: CAMERA_DISTANCE }

export const halfHeight = CAMERA_DISTANCE * Math.tan((CAMERA_FOV * Math.PI) / 360)

/** Orb radius in world units for a viewport, so it fits phones and desktops. */
export function orbRadius(width: number, height: number): number {
  const halfWidth = halfHeight * (width / height)
  return Math.min(1.5, halfWidth * 0.84)
}

/** The same radius in CSS pixels, for lining the text field up with the orb. */
export const orbRadiusPx = (width: number, height: number) =>
  (orbRadius(width, height) / halfHeight) * (height / 2)

/** Font size as a fraction of the orb radius. Longer thoughts are set smaller. */
export function fontScale(length: number): number {
  if (length <= 24) return 0.24
  if (length <= 60) return 0.18
  if (length <= 110) return 0.14
  return 0.115
}

/** Greedy word wrap. Words wider than the box are split. */
export function wrapText(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const joined = line ? `${line} ${word}` : word
    if (measure(joined) <= maxWidth) {
      line = joined
      continue
    }
    if (line) lines.push(line)
    line = ''
    for (const char of word) {
      if (line && measure(line + char) > maxWidth) {
        lines.push(line)
        line = ''
      }
      line += char
    }
  }
  if (line) lines.push(line)
  return lines
}
