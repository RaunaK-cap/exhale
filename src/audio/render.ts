/**
 * Sounds are rendered to buffers up front. Playing a buffer costs next to
 * nothing, so the 3D scene can't starve the audio and cause gaps.
 */

/** A panner lowers a centred mono sound by 3dB. This puts it back. */
const CENTER_GAIN = Math.SQRT2

const DRONE_NOTES = [110, 164.81, 220.6, 277.18]
/** How far the drone voices wander to each side, from 0 to 1. */
const DRONE_WIDTH = 0.75
/** Every drone frequency fits this length a whole number of times: no seam. */
const DRONE_SECONDS = 64
/** Plenty for a low drone, and it keeps a minute of stereo small. */
const DRONE_RATE = 16_000

const CHIME_NOTES = [554.37, 830.61, 1108.73]
const CHIME_PANS = [-0.8, 0.8, 0]
const SHATTER_SECONDS = 5

const RATE = 44_100

function render(
  channels: number,
  seconds: number,
  rate: number,
  draw: (context: OfflineAudioContext) => void,
): Promise<AudioBuffer> {
  const context = new OfflineAudioContext(channels, seconds * rate, rate)
  draw(context)
  return context.startRendering()
}

const looping = (frequency: number) => Math.round(frequency * DRONE_SECONDS) / DRONE_SECONDS

/** With `wide`, the voices drift around the listener. Otherwise it is mono. */
export async function renderDrone(wide: boolean): Promise<AudioBuffer> {
  const draw = (context: OfflineAudioContext) => {
    DRONE_NOTES.forEach((frequency, i) => {
      const drift = context.createOscillator()
      drift.frequency.value = (i + 2) / DRONE_SECONDS
      drift.start()

      // The two halves of a voice always sit on opposite sides.
      for (const side of [-1, 1]) {
        const osc = context.createOscillator()
        osc.type = 'triangle'
        osc.frequency.value = looping(frequency * 2 ** ((side * 5) / 1200))
        const level = context.createGain()
        level.gain.value = 0.07 / (1 + i * 0.6)
        osc.connect(level)
        osc.start()
        if (!wide) {
          level.connect(context.destination)
          continue
        }
        level.gain.value *= CENTER_GAIN
        const width = context.createGain()
        width.gain.value = side * DRONE_WIDTH
        const panner = context.createStereoPanner()
        drift.connect(width).connect(panner.pan)
        level.connect(panner).connect(context.destination)
      }
    })
  }
  const channels = wide ? 2 : 1
  try {
    return await render(channels, DRONE_SECONDS, DRONE_RATE, draw)
  } catch {
    // Older Safari only renders at the usual rates.
    return render(channels, DRONE_SECONDS, RATE, draw)
  }
}

/** Two unrelated noises, one per channel. */
export function createNoise(context: BaseAudioContext): AudioBuffer {
  const buffer = context.createBuffer(2, RATE * 3, RATE)
  for (let channel = 0; channel < 2; channel++) {
    const samples = buffer.getChannelData(channel)
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  }
  return buffer
}

/** A soft low swell under a rising chime. Wide adds debris flying past. */
export function renderShatter(wide: boolean, soft: boolean): Promise<AudioBuffer> {
  return render(2, SHATTER_SECONDS, RATE, (context) => {
    const boom = context.createOscillator()
    const boomGain = context.createGain()
    boom.frequency.setValueAtTime(96, 0)
    boom.frequency.exponentialRampToValueAtTime(38, 1.6)
    boomGain.gain.setValueAtTime(0, 0)
    boomGain.gain.linearRampToValueAtTime(0.22, 0.08)
    boomGain.gain.exponentialRampToValueAtTime(0.0001, 2.6)
    boom.connect(boomGain).connect(context.destination)
    boom.start()
    boom.stop(2.7)

    CHIME_NOTES.forEach((frequency, i) => {
      const pan = wide ? CHIME_PANS[i] : 0
      addChime(context, frequency, i * 0.22, 0.07 / (i + 1), pan, soft)
    })
    if (wide) addFlyPasts(context, soft)
  })
}

/** A note in the left ear, then the right. */
export const renderPreview = (soft: boolean) =>
  render(2, 4.6, RATE, (context) => {
    addChime(context, CHIME_NOTES[0], 0, 0.05, -1, soft)
    addChime(context, CHIME_NOTES[1], 0.35, 0.05, 1, soft)
  })

function addChime(
  context: OfflineAudioContext,
  frequency: number,
  at: number,
  volume: number,
  pan: number,
  soft: boolean,
) {
  const osc = context.createOscillator()
  const gain = context.createGain()
  const panner = context.createStereoPanner()
  osc.frequency.value = frequency
  panner.pan.value = pan
  gain.gain.setValueAtTime(0, at)
  gain.gain.linearRampToValueAtTime(volume * CENTER_GAIN, at + (soft ? 0.12 : 0.02))
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 4)
  osc.connect(gain).connect(panner).connect(context.destination)
  osc.start(at)
  osc.stop(at + 4.1)
}

/** Short gusts that sweep from one ear to the other, like debris going by. */
function addFlyPasts(context: OfflineAudioContext, soft: boolean) {
  const noise = createNoise(context)
  for (let i = 0; i < 7; i++) {
    const at = 0.05 + i * 0.24 + Math.random() * 0.12
    const length = 0.7 + Math.random() * 0.7
    const from = i % 2 === 0 ? -1 : 1
    const source = context.createBufferSource()
    const mono = context.createGain()
    const filter = context.createBiquadFilter()
    const gain = context.createGain()
    const panner = context.createStereoPanner()
    source.buffer = noise
    mono.channelCount = 1
    mono.channelCountMode = 'explicit'
    mono.gain.value = CENTER_GAIN
    filter.type = 'bandpass'
    filter.Q.value = 1.4
    // Falling pitch, as when something passes and moves away.
    const pitch = 700 + Math.random() * 900
    filter.frequency.setValueAtTime(pitch, at)
    filter.frequency.exponentialRampToValueAtTime(pitch * 0.35, at + length)
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime((soft ? 0.08 : 0.13) * (1 - i * 0.1), at + length * 0.4)
    gain.gain.linearRampToValueAtTime(0, at + length)
    panner.pan.setValueAtTime(from, at)
    panner.pan.linearRampToValueAtTime(-from, at + length)
    source.connect(mono).connect(filter).connect(gain).connect(panner).connect(context.destination)
    source.start(at, Math.random() * 1.5)
    source.stop(at + length)
  }
}
