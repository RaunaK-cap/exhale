import type { Breath } from '../lib/breath'
import { createNoise, renderDrone, renderPreview, renderShatter } from './render'

/**
 * Phone speakers barely reproduce anything under about 400Hz, which is where the
 * drone lives. On phones these soft, pure tones sit an octave or two above it.
 */
const PHONE_NOTES = [441.2, 554.37, 659.25]

/** Seconds between control changes. The ramps in between keep it seamless. */
const UPDATE_INTERVAL = 0.08

/**
 * Seconds of sound queued ahead. The browser default is around 0.01, which runs
 * dry whenever the page is busy drawing. Nothing here needs to be that prompt.
 */
const LATENCY = 0.15

/** A centred and a wide version of one sound, for speakers and headphones. */
type Pair<T> = { center: T; wide: T }

/**
 * Generated ambient sound: a drone that opens on the inhale, plus soft air.
 *
 * With headphone mode off everything is centred, which suits speakers. With it
 * on the drone drifts around the listener, the air spreads out with each exhale
 * and the shatter flies past both ears.
 */
export class Soundscape {
  private context: AudioContext
  private master: GainNode
  private filter: BiquadFilterNode
  private air: GainNode
  private airFilter: BiquadFilterNode
  private airLevels: Pair<GainNode>
  private droneLevels: Pair<GainNode>
  private phoneTones: GainNode | null = null
  private shatterSounds: Pair<AudioBuffer> | null = null
  private previewSound: AudioBuffer | null = null
  private lastUpdate = 0
  private playing = false
  private muted = false
  private headphones: boolean
  private phone: boolean

  constructor(headphones: boolean, phone: boolean) {
    this.headphones = headphones
    this.phone = phone

    // Without this, the iPhone silent switch mutes the whole page.
    const { audioSession } = navigator as Navigator & { audioSession?: { type: string } }
    if (audioSession) audioSession.type = 'playback'

    const context = new AudioContext({ latencyHint: LATENCY })
    this.context = context
    this.master = this.gain(0, context.destination)

    this.filter = context.createBiquadFilter()
    this.filter.type = 'lowpass'
    this.filter.frequency.value = 260
    this.filter.connect(this.master)
    this.droneLevels = { center: this.gain(0, this.filter), wide: this.gain(0, this.filter) }

    this.air = this.gain(0, this.master)
    this.airFilter = context.createBiquadFilter()
    this.airFilter.type = 'bandpass'
    this.airFilter.Q.value = 0.7
    this.airFilter.connect(this.air)
    this.airLevels = {
      center: this.gain(headphones ? 0 : 1, this.airFilter),
      wide: this.gain(headphones ? 1 : 0, this.airFilter),
    }
    this.addAir()
    if (phone) this.addPhoneTones()

    this.load().catch((error: unknown) => console.error('Could not prepare the sound', error))
  }

  /** Browsers hold the sound back until the first tap or key press: see wake. */
  start() {
    this.playing = true
    this.wake()
    this.applyVolume(this.phone ? 3.6 : 2.5)
  }

  stop() {
    this.playing = false
    this.applyVolume(this.phone ? 4.5 : 1.5)
  }

  /** Goes quiet with the page, or a phone would keep droning in a pocket. */
  pause() {
    void this.context.suspend()
  }

  /**
   * Starts sound that is being held back. Browsers block it before the first
   * tap, and phones stop it after a lock, a call or an app switch.
   */
  wake() {
    const { state, currentTime } = this.context
    if (state === 'running' || state === 'closed') return
    if (this.playing) {
      // Fade in instead of jumping to full volume.
      this.master.gain.cancelScheduledValues(currentTime)
      this.master.gain.setValueAtTime(0, currentTime)
      this.applyVolume(2.5)
    }
    void this.context.resume()
  }

  setMuted(muted: boolean) {
    this.muted = muted
    this.applyVolume(0.3)
  }

  setHeadphones(headphones: boolean) {
    this.headphones = headphones
    this.applyDroneWidth(0.4)
  }

  previewHeadphones() {
    this.wake()
    this.play(this.previewSound)
  }

  update(breath: Breath, exhaling: boolean) {
    if (!this.playing) return
    const now = this.context.currentTime
    if (now - this.lastUpdate < UPDATE_INTERVAL) return
    this.lastUpdate = now
    this.filter.frequency.setTargetAtTime(260 + breath.charge * 900, now, 0.25)
    this.phoneTones?.gain.setTargetAtTime(0.7 + breath.charge * 0.3, now, 0.35)
    this.air.gain.setTargetAtTime(breath.charge * (exhaling ? 0.09 : 0.035), now, 0.2)
    this.airFilter.frequency.setTargetAtTime(exhaling ? 520 : 900, now, 0.4)

    // Breathing in draws the air to the middle, breathing out spreads it wide.
    // The two noises are unrelated, so this blend keeps the loudness level.
    const width = this.headphones ? 1 - breath.charge * 0.8 : 0
    this.airLevels.wide.gain.setTargetAtTime(width, now, 0.3)
    this.airLevels.center.gain.setTargetAtTime(Math.sqrt(1 - width * width), now, 0.3)
  }

  shatter() {
    if (this.shatterSounds) {
      this.play(this.headphones ? this.shatterSounds.wide : this.shatterSounds.center)
    }
  }

  dispose() {
    void this.context.close()
  }

  private async load() {
    const [center, wide] = await Promise.all([renderDrone(false), renderDrone(true)])
    if (this.context.state === 'closed') return
    // Started together, so switching between them is only a crossfade.
    const at = this.context.currentTime + 0.05
    this.loop(center, this.droneLevels.center, at)
    this.loop(wide, this.droneLevels.wide, at)
    this.applyDroneWidth(0.8)

    const [shatterCenter, shatterWide, preview] = await Promise.all([
      renderShatter(false, this.phone),
      renderShatter(true, this.phone),
      renderPreview(this.phone),
    ])
    this.shatterSounds = { center: shatterCenter, wide: shatterWide }
    this.previewSound = preview
  }

  private play(sound: AudioBuffer | null) {
    if (!sound || this.muted) return
    const source = this.context.createBufferSource()
    source.buffer = sound
    source.connect(this.context.destination)
    source.start()
  }

  private loop(buffer: AudioBuffer, destination: AudioNode, at = 0) {
    const source = this.context.createBufferSource()
    source.buffer = buffer
    source.loop = true
    source.connect(destination)
    source.start(at)
  }

  private gain(value: number, destination: AudioNode) {
    const node = this.context.createGain()
    node.gain.value = value
    node.connect(destination)
    return node
  }

  private applyDroneWidth(seconds: number) {
    const now = this.context.currentTime
    this.droneLevels.center.gain.setTargetAtTime(this.headphones ? 0 : 1, now, seconds)
    this.droneLevels.wide.gain.setTargetAtTime(this.headphones ? 1 : 0, now, seconds)
  }

  private applyVolume(seconds: number) {
    const target = this.playing && !this.muted ? 1 : 0
    this.master.gain.setTargetAtTime(target, this.context.currentTime, seconds / 3)
  }

  private addAir() {
    const stereo = createNoise(this.context)
    const mono = this.context.createBuffer(1, stereo.length, stereo.sampleRate)
    mono.copyToChannel(stereo.getChannelData(0), 0)
    this.loop(mono, this.airLevels.center)
    // Offset, so the centred noise isn't the same as the left ear's.
    const source = this.context.createBufferSource()
    source.buffer = stereo
    source.loop = true
    source.connect(this.airLevels.wide)
    source.start(0, 1.5)
  }

  private addPhoneTones() {
    this.phoneTones = this.gain(0.7, this.master)
    PHONE_NOTES.forEach((frequency, i) => {
      const osc = this.context.createOscillator()
      osc.frequency.value = frequency
      osc.connect(this.gain(0.05 / (1 + i * 0.5), this.phoneTones!))
      osc.start()
    })
  }
}
