import type { Breath } from '../lib/breath'

const DRONE_NOTES = [110, 164.81, 220.6, 277.18]
const CHIME_NOTES = [554.37, 830.61, 1108.73]

/** Generated ambient sound: a drone that opens on the inhale, plus soft air. */
export class Soundscape {
  private context: AudioContext | null = null
  private master!: GainNode
  private filter!: BiquadFilterNode
  private air!: GainNode
  private airFilter!: BiquadFilterNode
  private playing = false
  private muted: boolean

  constructor(muted: boolean) {
    this.muted = muted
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

  setMuted(muted: boolean) {
    this.muted = muted
    this.applyVolume(0.3)
  }

  update(breath: Breath, exhaling: boolean) {
    if (!this.context || !this.playing) return
    const now = this.context.currentTime
    this.filter.frequency.setTargetAtTime(260 + breath.charge * 900, now, 0.25)
    this.air.gain.setTargetAtTime(breath.charge * (exhaling ? 0.09 : 0.035), now, 0.2)
    this.airFilter.frequency.setTargetAtTime(exhaling ? 520 : 900, now, 0.4)
  }

  /** A soft low swell under a rising chime. */
  shatter() {
    if (!this.context || this.muted) return
    const { currentTime, destination } = this.context
    const boom = this.context.createOscillator()
    const boomGain = this.context.createGain()
    boom.frequency.setValueAtTime(96, currentTime)
    boom.frequency.exponentialRampToValueAtTime(38, currentTime + 1.6)
    boomGain.gain.setValueAtTime(0, currentTime)
    boomGain.gain.linearRampToValueAtTime(0.22, currentTime + 0.08)
    boomGain.gain.exponentialRampToValueAtTime(0.0001, currentTime + 2.6)
    boom.connect(boomGain).connect(destination)
    boom.start(currentTime)
    boom.stop(currentTime + 2.7)

    CHIME_NOTES.forEach((frequency, i) => {
      const at = currentTime + i * 0.22
      const osc = this.context!.createOscillator()
      const gain = this.context!.createGain()
      osc.frequency.value = frequency
      gain.gain.setValueAtTime(0, at)
      gain.gain.linearRampToValueAtTime(0.07 / (i + 1), at + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 4)
      osc.connect(gain).connect(destination)
      osc.start(at)
      osc.stop(at + 4.1)
    })
  }

  dispose() {
    void this.context?.close()
    this.context = null
  }

  private applyVolume(seconds: number) {
    if (!this.context) return
    const target = this.playing && !this.muted ? 1 : 0
    this.master.gain.setTargetAtTime(target, this.context.currentTime, seconds / 3)
  }

  private build() {
    const context = new AudioContext()
    this.context = context

    this.master = context.createGain()
    this.master.gain.value = 0
    this.master.connect(context.destination)

    this.filter = context.createBiquadFilter()
    this.filter.type = 'lowpass'
    this.filter.frequency.value = 260
    this.filter.connect(this.master)

    DRONE_NOTES.forEach((frequency, i) => {
      const gain = context.createGain()
      gain.gain.value = 0.07 / (1 + i * 0.6)
      gain.connect(this.filter)
      for (const detune of [-5, 5]) {
        const osc = context.createOscillator()
        osc.type = 'triangle'
        osc.frequency.value = frequency
        osc.detune.value = detune
        osc.connect(gain)
        osc.start()
      }
    })

    const noise = context.createBuffer(1, context.sampleRate * 3, context.sampleRate)
    const samples = noise.getChannelData(0)
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
    const source = context.createBufferSource()
    source.buffer = noise
    source.loop = true
    this.airFilter = context.createBiquadFilter()
    this.airFilter.type = 'bandpass'
    this.airFilter.Q.value = 0.7
    this.air = context.createGain()
    this.air.gain.value = 0
    source.connect(this.airFilter).connect(this.air).connect(this.master)
    source.start()
  }
}
