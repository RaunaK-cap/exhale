/** A let-go thought. Holds a position only: the words are never stored. */
export type SkyStar = {
  /** Fraction of the half-width / half-height of the view, -1 to 1. */
  x: number
  y: number
}

const KEY = 'exhale:sky'
const MAX_STARS = 400

const isStar = (value: unknown): value is SkyStar =>
  typeof value === 'object' &&
  value !== null &&
  Number.isFinite((value as SkyStar).x) &&
  Number.isFinite((value as SkyStar).y)

export function loadSky(): SkyStar[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter(isStar) : []
  } catch {
    return []
  }
}

/** Storage can be full or blocked. The sky then just lasts for this visit. */
export function saveSky(stars: SkyStar[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(stars))
  } catch {
    // Nothing useful to do.
  }
}

export const addStar = (stars: SkyStar[], star: SkyStar) => [...stars, star].slice(-MAX_STARS)

/** Picks a spot around the edges so stars never sit behind the orb. */
export function placeStar(random = Math.random): SkyStar {
  for (let attempt = 0; attempt < 40; attempt++) {
    const x = (random() * 2 - 1) * 0.92
    const y = (random() * 2 - 1) * 0.9
    if ((x / 0.55) ** 2 + (y / 0.7) ** 2 > 1) return { x, y }
  }
  return { x: 0.7, y: 0.7 }
}
