type Rgb = [red: number, green: number, blue: number]

/** One end of the colour journey. Channels run from 0 to 1. */
type Palette = {
  /** The dark centre of the orb. Keep it dark: words are read on top of it. */
  deep: Rgb
  /** The main colour of the rim, glow and dust. */
  body: Rgb
  /** The brightest edges. */
  hot: Rgb
  /** Faint clouds in the background. */
  haze: Rgb
}

export type Theme = {
  name: string
  /** Buttons, links and the text cursor. */
  accent: string
  /** How the orb looks while the thought is still heavy. */
  start: Palette
  /** What it turns into as the thought is breathed away. */
  end: Palette
}

export const THEMES: Theme[] = [
  {
    name: 'ember',
    accent: '#ffa36b',
    start: {
      deep: [0.085, 0.035, 0.04],
      body: [0.95, 0.38, 0.16],
      hot: [1, 0.86, 0.62],
      haze: [0.16, 0.085, 0.07],
    },
    end: {
      deep: [0.03, 0.06, 0.12],
      body: [0.36, 0.66, 0.95],
      hot: [0.93, 0.98, 1],
      haze: [0.05, 0.13, 0.19],
    },
  },
  {
    name: 'aurora',
    accent: '#6fe0b4',
    start: {
      deep: [0.015, 0.065, 0.06],
      body: [0.08, 0.76, 0.52],
      hot: [0.8, 1, 0.84],
      haze: [0.04, 0.15, 0.13],
    },
    end: {
      deep: [0.06, 0.04, 0.13],
      body: [0.56, 0.46, 1],
      hot: [0.94, 0.91, 1],
      haze: [0.11, 0.08, 0.2],
    },
  },
  {
    name: 'rose',
    accent: '#ff9cc4',
    start: {
      deep: [0.08, 0.025, 0.065],
      body: [0.93, 0.24, 0.56],
      hot: [1, 0.83, 0.92],
      haze: [0.16, 0.06, 0.13],
    },
    end: {
      deep: [0.08, 0.06, 0.03],
      body: [0.95, 0.68, 0.28],
      hot: [1, 0.96, 0.84],
      haze: [0.15, 0.11, 0.06],
    },
  },
  {
    // Red all the way through: it goes from a dark crimson to a bright, light red.
    name: 'crimson',
    accent: '#ff6f6a',
    start: {
      deep: [0.075, 0.012, 0.018],
      body: [0.8, 0.03, 0.06],
      hot: [1, 0.45, 0.38],
      haze: [0.15, 0.03, 0.04],
    },
    end: {
      deep: [0.11, 0.025, 0.03],
      body: [1, 0.2, 0.2],
      hot: [1, 0.8, 0.77],
      haze: [0.19, 0.04, 0.05],
    },
  },
]

/** Any theme except the previous one, so a refresh always looks different. */
export function pickTheme(previous: string | null, random = Math.random): Theme {
  const options = THEMES.filter((theme) => theme.name !== previous)
  return options[Math.floor(random() * options.length)]
}

const KEY = 'exhale:theme'

/** Picks the theme for this page load and remembers it for the next one. */
export function themeForVisit(): Theme {
  try {
    const theme = pickTheme(localStorage.getItem(KEY))
    localStorage.setItem(KEY, theme.name)
    return theme
  } catch {
    return pickTheme(null)
  }
}
