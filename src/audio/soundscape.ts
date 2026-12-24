import type { Breath } from '../lib/breath'

const DRONE_NOTES = [110, 164.81, 220.6, 277.18]
/**
 * Phone speakers barely reproduce anything under about 400Hz, which is where the
 * drone lives. On phones these soft, pure tones sit an octave or two above it.
 */
const PHONE_NOTES = [441.2, 554.37, 659.25]

/** Seconds between control changes. The ramps in between keep it seamless. */
const UPDATE_INTERVAL = 0.08

const CHIME_NOTES = [554.37, 830.61, 1108.73]
const CHIME_PANS = [-0.8, 0.8, 0]

/** A panner lowers a centred mono sound by 3dB. This puts it back. */
const CENTER_GAIN = Math.SQRT2

/** How far the drone voices wander to each side, from 0 to 1. */
const DRONE_WIDTH = 0.75

const NOISE_RATE = 44_100

function createNoise() {
  const samples = new Float32Array(NOISE_RATE * 3)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  return samples
}

/**
 * Generated ambient sound: a drone that opens on the inhale, plus soft air.
 *
 * With headphone mode off everything is centred, which suits speakers. With it on the
 * drone drifts around the listener, the air spreads out with each exhale and
 * the shatter flies past both ears.
 */
export class Soundscape {
  private context: AudioContext | null = null
  private master!: GainNode
  private filter!: BiquadFilterNode
  private phoneTones: GainNode | null = null
  private lastUpdate = 0
  private air!: GainNode
  private airFilter!: BiquadFilterNode
  /** Depth of the slow left-right drift. Zero keeps the drone centred. */
  private droneWidths: { side: number; node: GainNode }[] = []
  private airLeft!: StereoPannerNode
  private airRight!: StereoPannerNode
  private airLeftLevel!: GainNode
  private airRightLevel!: GainNode
  private noiseSamples: Float32Array<ArrayBuffer>[]
  private noise!: AudioBuffer
  private headphones: boolean
  private playing = false
  private muted = false
  private phone: boolean

  constructor(headphones: boolean, phone: boolean) {
    this.headphones = headphones
    this.phone = phone
    this.noiseSamples = [createNoise(), createNoise()]
  }

  /** Builds everything ahead of the first tap landing, so starting has no hitch. */
  prepare() {
    if (!this.context) this.build()
  }

  /** Must be called from a user gesture, or browsers keep the audio silent. */
  start() {
    this.playing = true
    if (!this.context) this.build()
    void this.context!.resume()
    this.applyVolume(this.phone ? 3.6 : 2.5)
  }

  stop() {
    this.playing = false
    this.applyVolume(this.phone ? 4.5 : 1.5)
  }

  /** Goes quiet with the page, or a phone would keep droning in a pocket. */
  pause() {
    void this.context?.suspend()
  }

  /** Phones stop audio after a lock, a call or an app switch. This restarts it. */
  wake() {
    if (!this.context || this.context.state === 'running') return
    if (this.playing) {
      // Fade back in instead of jumping to full volume.
      this.master.gain.cancelScheduledValues(this.context.currentTime)
      this.master.gain.setValueAtTime(0, this.context.currentTime)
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
    this.applyHeadphones(0.4)
  }

  /** A note in the left ear, then the right. Needs a user gesture, like start. */
  previewHeadphones() {
    if (this.muted) return
    if (!this.context) this.build()
    void this.context!.resume()
    this.chimeNote(CHIME_NOTES[0], 0.05, 0.05, -1)
    this.chimeNote(CHIME_NOTES[1], 0.4, 0.05, 1)
  }

  update(breath: Breath, exhaling: boolean) {
    if (!this.context || !this.playing) return
    const now = this.context.currentTime
    if (now - this.lastUpdate < UPDATE_INTERVAL) return
    this.lastUpdate = now
    this.filter.frequency.setTargetAtTime(260 + breath.charge * 900, now, 0.25)
    this.phoneTones?.gain.setTargetAtTime(0.7 + breath.charge * 0.3, now, 0.35)
    this.air.gain.setTargetAtTime(breath.charge * (exhaling ? 0.09 : 0.035), now, 0.2)
    this.airFilter.frequency.setTargetAtTime(exhaling ? 520 : 900, now, 0.4)

    // Breathing in draws the air to the middle, breathing out spreads it wide.
    const width = this.headphones ? 1 - breath.charge * 0.8 : 0
    this.airLeft.pan.setTargetAtTime(-width, now, 0.3)
    this.airRight.pan.setTargetAtTime(width, now, 0.3)
  }

  /** A soft low swell under a rising chime. */
  shatter() {
    if (!this.context || this.muted) return
    const context = this.context
    const { currentTime } = context
    const boom = context.createOscillator()
    const boomGain = context.createGain()
    boom.frequency.setValueAtTime(96, currentTime)
    boom.frequency.exponentialRampToValueAtTime(38, currentTime + 1.6)
    boomGain.gain.setValueAtTime(0, currentTime)
    boomGain.gain.linearRampToValueAtTime(0.22, currentTime + 0.08)
    boomGain.gain.exponentialRampToValueAtTime(0.0001, currentTime + 2.6)
    boom.connect(boomGain).connect(context.destination)
    boom.start(currentTime)
    boom.stop(currentTime + 2.7)

    CHIME_NOTES.forEach((frequency, i) => {
      const pan = this.headphones ? CHIME_PANS[i] : 0
      this.chimeNote(frequency, i * 0.22, 0.07 / (i + 1), pan)
    })
    if (this.headphones) this.flyPasts()
  }

  dispose() {
    void this.context?.close()
    this.context = null
  }

  private chimeNote(frequency: number, delay: number, volume: number, pan: number) {
    const context = this.context!
    const at = context.currentTime + delay
    const osc = context.createOscillator()
    const gain = context.createGain()
    const panner = context.createStereoPanner()
    osc.frequency.value = frequency
    panner.pan.value = pan
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(volume * CENTER_GAIN, at + (this.phone ? 0.12 : 0.02))
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 4)
    osc.connect(gain).connect(panner).connect(context.destination)
    osc.start(at)
    osc.stop(at + 4.1)
  }

  /** Short gusts that sweep from one ear to the other, like debris going by. */
  private flyPasts() {
    const context = this.context!
    for (let i = 0; i < 7; i++) {
      const at = context.currentTime + 0.05 + i * 0.24 + Math.random() * 0.12
      const length = 0.7 + Math.random() * 0.7
      const from = i % 2 === 0 ? -1 : 1
      const source = context.createBufferSource()
      const filter = context.createBiquadFilter()
      const gain = context.createGain()
      const panner = context.createStereoPanner()
      source.buffer = this.noise
      filter.type = 'bandpass'
      filter.Q.value = 1.4
      // Falling pitch, as when something passes and moves away.
      const pitch = 700 + Math.random() * 900
      filter.frequency.setValueAtTime(pitch, at)
      filter.frequency.exponentialRampToValueAtTime(pitch * 0.35, at + length)
      gain.gain.setValueAtTime(0, at)
      gain.gain.linearRampToValueAtTime((this.phone ? 0.08 : 0.13) * (1 - i * 0.1), at + length * 0.4)
      gain.gain.linearRampToValueAtTime(0, at + length)
      panner.pan.setValueAtTime(from, at)
      panner.pan.linearRampToValueAtTime(-from, at + length)
      source.connect(filter).connect(gain).connect(panner).connect(context.destination)
      source.start(at, Math.random() * 1.5)
      source.stop(at + length)
    }
  }

  private applyHeadphones(seconds: number) {
    if (!this.context) return
    const now = this.context.currentTime
    const on = this.headphones
    for (const { side, node } of this.droneWidths) {
      node.gain.setTargetAtTime(on ? side * DRONE_WIDTH : 0, now, seconds)
    }
    // Two unrelated noises at unit level are as loud as one at CENTER_GAIN.
    this.airLeftLevel.gain.setTargetAtTime(on ? 1 : CENTER_GAIN, now, seconds)
    this.airRightLevel.gain.setTargetAtTime(on ? 1 : 0, now, seconds)
  }

  private applyVolume(seconds: number) {
    if (!this.context) return
    const target = this.playing && !this.muted ? 1 : 0
    this.master.gain.setTargetAtTime(target, this.context.currentTime, seconds / 3)
  }

  private build() {
    // Without this, the iPhone silent switch mutes the whole page.
    const { audioSession } = navigator as Navigator & { audioSession?: { type: string } }
    if (audioSession) audioSession.type = 'playback'

    // The default buffer is tiny, and phones drop out while drawing the scene.
    const context = new AudioContext({ latencyHint: this.phone ? 'balanced' : 'interactive' })
    this.context = context

    this.master = context.createGain()
    this.master.gain.value = 0
    this.master.connect(context.destination)

    this.filter = context.createBiquadFilter()
    this.filter.type = 'lowpass'
    this.filter.frequency.value = 260
    this.filter.connect(this.master)

    this.droneWidths = []
    DRONE_NOTES.forEach((frequency, i) => {
      this.addVoice(context, frequency, 0.07 / (1 + i * 0.6), 0.035 + i * 0.013, this.filter)
    })
    if (this.phone) this.addPhoneTones(context)

    this.airFilter = context.createBiquadFilter()
    this.airFilter.type = 'bandpass'
    this.airFilter.Q.value = 0.7
    this.air = context.createGain()
    this.air.gain.value = 0
    this.airFilter.connect(this.air).connect(this.master)

    this.noise = this.noiseBuffer(context, this.noiseSamples[0])
    ;[this.airLeftLevel, this.airLeft] = this.createAir(context, this.noise)
    ;[this.airRightLevel, this.airRight] = this.createAir(
      context,
      this.noiseBuffer(context, this.noiseSamples[1]),
    )
    this.airLeftLevel.gain.value = CENTER_GAIN
    this.airRightLevel.gain.value = 0
    this.applyHeadphones(0.01)
  }

  private addPhoneTones(context: AudioContext) {
    const tones = context.createGain()
    tones.gain.value = 0.7
    tones.connect(this.master)
    this.phoneTones = tones
    PHONE_NOTES.forEach((frequency, i) => {
      const osc = context.createOscillator()
      const level = context.createGain()
      osc.frequency.value = frequency
      level.gain.value = 0.05 / (1 + i * 0.5)
      osc.connect(level).connect(tones)
      osc.start()
    })
  }

  private addVoice(
    context: AudioContext,
    frequency: number,
    volume: number,
    driftRate: number,
    destination: AudioNode,
  ) {
    // Each voice drifts at its own pace, so the drone never settles in place.
    const drift = context.createOscillator()
    drift.frequency.value = driftRate
    drift.start()

    // The two halves of a voice always sit on opposite sides.
    for (const side of [-1, 1]) {
      const osc = context.createOscillator()
      osc.type = 'triangle'
      osc.frequency.value = frequency
      osc.detune.value = side * 5
      const level = context.createGain()
      level.gain.value = volume * CENTER_GAIN
      const panner = context.createStereoPanner()
      const width = context.createGain()
      width.gain.value = 0
      this.droneWidths.push({ side, node: width })
      drift.connect(width).connect(panner.pan)
      osc.connect(level).connect(panner).connect(destination)
      osc.start()
    }
  }

  private noiseBuffer(context: AudioContext, samples: Float32Array<ArrayBuffer>) {
    const buffer = context.createBuffer(1, samples.length, NOISE_RATE)
    buffer.copyToChannel(samples, 0)
    return buffer
  }

  private createAir(context: AudioContext, noise: AudioBuffer): [GainNode, StereoPannerNode] {
    const source = context.createBufferSource()
    source.buffer = noise
    source.loop = true
    const level = context.createGain()
    const panner = context.createStereoPanner()
    source.connect(level).connect(panner).connect(this.airFilter)
    source.start()
    return [level, panner]
  }
}
