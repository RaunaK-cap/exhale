import type { Breath } from '../lib/breath'

const DRONE_NOTES = [110, 164.81, 220.6, 277.18]
/**
 * Phone speakers barely reproduce anything under about 400Hz, which is where the
 * drone lives. On phones these voices double it an octave or two higher.
 */
const PHONE_NOTES = [441.2, 554.37, 659.25, 882.4]
const PHONE_GAIN = 1.7

const CHIME_NOTES = [554.37, 830.61, 1108.73]
const CHIME_PANS = [-0.8, 0.8, 0]

/** A panner lowers a centred mono sound by 3dB. This puts it back. */
const CENTER_GAIN = Math.SQRT2

/** How far the drone voices wander to each side, from 0 to 1. */
const DRONE_WIDTH = 0.75

/**
 * Generated ambient sound: a drone that opens on the inhale, plus soft air.
 *
 * With headphone mode off everything is centred, which suits speakers. With it on the
 * drone drifts around the listener, the air spreads out with each exhale and
 * the shatter flies past both ears.
 */
export class Soundscape {
  private context: AudioContext | null = null
  /** Everything ends up here on its way to the speakers. */
  private output!: AudioNode
  private master!: GainNode
  private filter!: BiquadFilterNode
  private upperFilter: BiquadFilterNode | null = null
  private air!: GainNode
  private airFilter!: BiquadFilterNode
  /** Depth of the slow left-right drift. Zero keeps the drone centred. */
  private droneWidths: { side: number; node: GainNode }[] = []
  private airLeft!: StereoPannerNode
  private airRight!: StereoPannerNode
  private airLeftLevel!: GainNode
  private airRightLevel!: GainNode
  private noise!: AudioBuffer
  private headphones: boolean
  private playing = false
  private muted = false
  private phone: boolean

  constructor(headphones: boolean, phone: boolean) {
    this.headphones = headphones
    this.phone = phone
  }

  /** Must be called from a user gesture, or browsers keep the audio silent. */
  start() {
    this.playing = true
    if (!this.context) this.build()
    void this.context!.resume()
    this.applyVolume(2.5)
  }

  stop() {
    this.playing = false
    this.applyVolume(1.5)
  }

  /** Goes quiet with the page, or a phone would keep droning in a pocket. */
  pause() {
    void this.context?.suspend()
  }

  /** Phones stop audio after a lock, a call or an app switch. This restarts it. */
  wake() {
    if (this.context && this.context.state !== 'running') void this.context.resume()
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
    this.filter.frequency.setTargetAtTime(260 + breath.charge * 900, now, 0.25)
    this.upperFilter?.frequency.setTargetAtTime(900 + breath.charge * 1700, now, 0.25)
    const air = breath.charge * (exhaling ? 0.09 : 0.035) * (this.phone ? 1.6 : 1)
    this.air.gain.setTargetAtTime(air, now, 0.2)
    this.airFilter.frequency.setTargetAtTime(exhaling ? 520 : 900, now, 0.4)

    // Breathing in draws the air to the middle, breathing out spreads it wide.
    const width = this.headphones ? 1 - breath.charge * 0.8 : 0
    this.airLeft.pan.setTargetAtTime(-width, now, 0.3)
    this.airRight.pan.setTargetAtTime(width, now, 0.3)
  }

  /** A soft low swell under a rising chime. */
  shatter() {
    if (!this.context || this.muted) return
    const { currentTime } = this.context
    const boom = this.context.createOscillator()
    const boomGain = this.context.createGain()
    // Pitched up on phones, where the real one would be silent.
    const pitch = this.phone ? 4 : 1
    boom.frequency.setValueAtTime(96 * pitch, currentTime)
    boom.frequency.exponentialRampToValueAtTime(38 * pitch, currentTime + 1.6)
    boomGain.gain.setValueAtTime(0, currentTime)
    boomGain.gain.linearRampToValueAtTime(0.22, currentTime + 0.08)
    boomGain.gain.exponentialRampToValueAtTime(0.0001, currentTime + 2.6)
    boom.connect(boomGain).connect(this.output)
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
    gain.gain.linearRampToValueAtTime(volume * CENTER_GAIN, at + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 4)
    osc.connect(gain).connect(panner).connect(this.output)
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
      gain.gain.linearRampToValueAtTime(0.13 * (1 - i * 0.1), at + length * 0.4)
      gain.gain.linearRampToValueAtTime(0, at + length)
      panner.pan.setValueAtTime(from, at)
      panner.pan.linearRampToValueAtTime(-from, at + length)
      source.connect(filter).connect(gain).connect(panner).connect(this.output)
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

    const context = new AudioContext()
    this.context = context
    this.output = this.phone ? this.createPhoneOutput(context) : context.destination

    this.master = context.createGain()
    this.master.gain.value = 0
    this.master.connect(this.output)

    this.filter = context.createBiquadFilter()
    this.filter.type = 'lowpass'
    this.filter.frequency.value = 260
    this.filter.connect(this.master)

    this.droneWidths = []
    DRONE_NOTES.forEach((frequency, i) => {
      this.addVoice(context, frequency, 0.07 / (1 + i * 0.6), 0.035 + i * 0.013, this.filter)
    })
    if (this.phone) {
      this.upperFilter = context.createBiquadFilter()
      this.upperFilter.type = 'lowpass'
      this.upperFilter.frequency.value = 900
      this.upperFilter.connect(this.master)
      PHONE_NOTES.forEach((frequency, i) => {
        this.addVoice(context, frequency, 0.045 / (1 + i * 0.5), 0.05 + i * 0.017, this.upperFilter!)
      })
    }

    this.airFilter = context.createBiquadFilter()
    this.airFilter.type = 'bandpass'
    this.airFilter.Q.value = 0.7
    this.air = context.createGain()
    this.air.gain.value = 0
    this.airFilter.connect(this.air).connect(this.master)

    this.noise = this.createNoise(context)
    ;[this.airLeftLevel, this.airLeft] = this.createAir(context, this.noise)
    ;[this.airRightLevel, this.airRight] = this.createAir(context, this.createNoise(context))
    this.airLeftLevel.gain.value = CENTER_GAIN
    this.airRightLevel.gain.value = 0
    this.applyHeadphones(0.01)
  }

  /** Louder, with a limiter so the peaks don't crackle on a small speaker. */
  private createPhoneOutput(context: AudioContext) {
    const boost = context.createGain()
    boost.gain.value = PHONE_GAIN
    const limiter = context.createDynamicsCompressor()
    limiter.threshold.value = -9
    limiter.ratio.value = 12
    limiter.attack.value = 0.004
    limiter.release.value = 0.2
    boost.connect(limiter).connect(context.destination)
    return boost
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

  private createNoise(context: AudioContext) {
    const noise = context.createBuffer(1, context.sampleRate * 3, context.sampleRate)
    const samples = noise.getChannelData(0)
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
    return noise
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
