export const INHALE_SECONDS = 4
export const EXHALE_SECONDS = 6
export const BREATHS = 6

/** How long the shattered orb has the screen to itself before the closing words. */
export const SHATTER_SECONDS = 4.8

/** From pressing start until the thought can be typed, as the orb closes up. */
export const GATHER_SECONDS = 2.8

export type Breath = {
  /** Air held right now, 0 to 1. Fills while holding, drains while letting go. */
  charge: number
  /** How much of the thought is gone, 0 to 1. Only exhaling moves it. */
  progress: number
}

export type Cue = 'ready' | 'in' | 'full' | 'out'

export const EMPTY_BREATH: Breath = { charge: 0, progress: 0 }

export function stepBreath(breath: Breath, dt: number, holding: boolean): Breath {
  if (holding) {
    return { ...breath, charge: Math.min(1, breath.charge + dt / INHALE_SECONDS) }
  }
  const released = Math.min(breath.charge, dt / EXHALE_SECONDS)
  return {
    charge: breath.charge - released,
    progress: Math.min(1, breath.progress + released / BREATHS),
  }
}

export function cueFor(breath: Breath, holding: boolean): Cue {
  if (holding) return breath.charge >= 1 ? 'full' : 'in'
  return breath.charge > 0 ? 'out' : 'ready'
}

/** Whether the guided (watch only) mode should be inhaling on the next frame. */
export function guidedHold(breath: Breath, wasHolding: boolean): boolean {
  if (breath.charge >= 1) return false
  if (breath.charge <= 0) return true
  return wasHolding
}

export const isGone = (breath: Breath) => breath.progress >= 1 - 1e-6

export const breathIndex = (breath: Breath) =>
  Math.min(BREATHS - 1, Math.floor(breath.progress * BREATHS + 1e-6))
