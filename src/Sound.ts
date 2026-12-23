import { clamp, lerp, mulberry32 } from './sim/Noise.ts'

const LOUD = 0.9

/** Every sound is synthesised, so there are no recordings to download. */
export class Sound {
  readonly ctx: BaseAudioContext
  private master: GainNode
  private shots: GainNode
  private pink: AudioBuffer
  private air: GainNode
  private lastRail = -1

  /** Create this inside the first press: iOS only lets sound start from a touch. */
  constructor(muted = false, ctx: BaseAudioContext = new AudioContext()) {
    this.ctx = ctx
    this.master = ctx.createGain(); this.master.gain.value = muted ? 0 : LOUD
    const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -12; limit.ratio.value = 7
    this.master.connect(limit).connect(ctx.destination)
    this.shots = ctx.createGain(); this.shots.gain.value = 2.2; this.shots.connect(this.master)
    this.pink = this.noise()
    // The fan under the table: air through hundreds of little holes, over a motor.
    this.air = ctx.createGain(); this.air.gain.value = 0; this.air.connect(this.master)
    const wind = ctx.createBufferSource(), filter = ctx.createBiquadFilter()
    wind.buffer = this.pink; wind.loop = true; filter.type = 'bandpass'; filter.frequency.value = 900; filter.Q.value = 0.5
    wind.connect(filter).connect(this.air); wind.start()
    for (const [f, loud] of [[98, 0.05], [147.5, 0.022], [196.6, 0.014]] as const) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = f; g.gain.value = loud; o.connect(g).connect(this.air); o.start() }
  }
  /** Paul Kellet's pink noise filter, with the end blended into the start so the loop has no click. */
  private noise() {
    const { ctx } = this, buffer = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate), data = buffer.getChannelData(0), random = mulberry32(5)
    let a = 0, b = 0, c = 0
    for (let i = 0; i < data.length; i++) { const w = random() * 2 - 1; a = 0.99765 * a + w * 0.099046; b = 0.963 * b + w * 0.2965164; c = 0.57 * c + w * 1.0526913; data[i] = (a + b + c + w * 0.1848) * 0.16 }
    const fade = Math.floor(ctx.sampleRate / 5)
    for (let i = 0; i < fade; i++) data[data.length - fade + i] = lerp(data[data.length - fade + i]!, data[i]!, i / fade)
    return buffer
  }
  setMuted(muted: boolean) { this.master.gain.setTargetAtTime(muted ? 0 : LOUD, this.ctx.currentTime, 0.04) }
  setActive(active: boolean) { if (this.ctx instanceof AudioContext) void (active ? this.ctx.resume() : this.ctx.suspend()).catch(() => {}) }
  /** Turns the table's fan on and off. */
  hum(on: boolean) { this.air.gain.setTargetAtTime(on ? 0.16 : 0, this.ctx.currentTime, on ? 0.5 : 0.25) }

  /** One note that slides. */
  private hit(from: number, length: number, loud: number, type: OscillatorType = 'sine', to = from, wait = 0) {
    const { ctx } = this, t = ctx.currentTime + wait, o = ctx.createOscillator(), g = ctx.createGain()
    o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + length)
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + length)
    o.connect(g).connect(this.shots); o.start(t); o.stop(t + length + 0.02)
  }
  /** A burst of filtered noise that slides. */
  private swish(from: number, to: number, length: number, loud: number, q = 1, wait = 0, type: BiquadFilterType = 'bandpass', soft = 0.02) {
    const { ctx } = this, t = ctx.currentTime + wait, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain()
    s.buffer = this.pink; f.type = type; f.Q.value = q
    f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + length)
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + Math.min(soft, length / 4)); g.gain.exponentialRampToValueAtTime(0.0001, t + length)
    s.connect(f).connect(g).connect(this.shots); s.start(t, Math.random() * 3); s.stop(t + length + 0.02)
  }
  /** A spring let go: one note, wobbling less and less. */
  private boing(from: number, length: number, loud: number, wag = 13, wait = 0) {
    const { ctx } = this, t = ctx.currentTime + wait, o = ctx.createOscillator(), g = ctx.createGain(), l = ctx.createOscillator(), depth = ctx.createGain()
    o.type = 'triangle'; o.frequency.setValueAtTime(from * 0.75, t); o.frequency.exponentialRampToValueAtTime(from * 1.25, t + length * 0.3); o.frequency.exponentialRampToValueAtTime(from, t + length)
    l.frequency.value = wag; depth.gain.setValueAtTime(from * 0.16, t); depth.gain.exponentialRampToValueAtTime(1, t + length); l.connect(depth).connect(o.frequency)
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + length)
    o.connect(g).connect(this.shots); for (const n of [o, l]) { n.start(t); n.stop(t + length + 0.02) }
  }

  /** Plastic on plastic. It gets sharper as it gets faster. `speed` is in table widths a second. */
  clack(speed: number) {
    const s = clamp(speed / 4, 0.06, 1), f = 1500 + s * 1500
    this.hit(f, 0.045 + s * 0.02, 0.13 + s * 0.42, 'triangle', f * 0.62); this.hit(f * 2.63, 0.018, 0.06 + s * 0.2, 'square', f * 2); this.hit(330 + s * 80, 0.07, 0.13 + s * 0.32, 'sine', 190)
    this.swish(3200 + s * 3000, 1800, 0.03, 0.2 + s * 0.7, 0.8, 0, 'bandpass', 0.001)
  }
  /** A thud off a rail: hard on Ice, and soft on cloth. */
  rail(speed: number, soft: boolean) {
    const now = this.ctx.currentTime, s = clamp(speed / 3, 0.04, 1)
    if (now - this.lastRail < 0.03) return
    this.lastRail = now
    this.hit(soft ? 170 : 250, soft ? 0.12 : 0.08, 0.1 + s * 0.4, 'sine', soft ? 70 : 120); this.swish(soft ? 600 : 1900, soft ? 220 : 700, soft ? 0.09 : 0.05, 0.12 + s * 0.6, 0.8, 0, 'bandpass', 0.002)
  }
  /** Each bumper has its own note. */
  bumper(i: number, speed: number) { const f = [196, 233, 262, 294, 349, 392][i]!; this.boing(f, 0.42, 0.22 + clamp(speed / 4, 0, 1) * 0.16, 15); this.hit(140, 0.1, 0.35, 'sine', 60); this.hit(f * 4, 0.12, 0.05, 'triangle', f * 4.1) }
  /** Down the slot, and along the tray. */
  drop() {
    this.hit(210, 0.12, 0.6, 'sine', 65); this.swish(900, 300, 0.12, 0.8, 0.8)
    for (const [wait, loud] of [[0.13, 1], [0.21, 0.7], [0.27, 0.5], [0.315, 0.35], [0.35, 0.25], [0.38, 0.15]] as const) { this.hit(1250 - wait * 900, 0.04, 0.2 * loud, 'triangle', 800, wait); this.hit(300, 0.05, 0.22 * loud, 'sine', 180, wait) }
    this.swish(420, 260, 0.6, 0.4, 1.4, 0.4)
  }
  serve() { this.hit(700, 0.05, 0.12, 'triangle', 480); this.hit(240, 0.08, 0.2, 'sine', 120) }

  /** One person making a noise like "oh": a buzz through two bandpass filters, for the shape of the mouth. */
  private voice(pitch: number, to: number, length: number, loud: number, wait: number, shape: [number, number]) {
    const { ctx } = this, t = ctx.currentTime + wait, o = ctx.createOscillator(), g = ctx.createGain()
    o.type = 'sawtooth'; o.frequency.setValueAtTime(pitch, t); o.frequency.linearRampToValueAtTime(pitch * 1.05, t + length * 0.2); o.frequency.exponentialRampToValueAtTime(to, t + length)
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + length * 0.25); g.gain.linearRampToValueAtTime(loud * 0.7, t + length * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + length)
    for (const f of shape) { const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = 7; o.connect(b).connect(g) }
    g.connect(this.shots); o.start(t); o.stop(t + length + 0.05)
  }
  private clap(wait: number, loud: number) { this.swish(1100 + Math.random() * 700, 900, 0.05, loud, 1.6, wait, 'bandpass', 0.001) }
  /** Three people are watching. They are not easily pleased. */
  crowd(mood: 'pleased' | 'sorry' | 'won' | 'lost') {
    const at = 0.45
    if (mood === 'sorry' || mood === 'lost') { for (const [p, w] of [[131, 0], [165, 0.07], [110, 0.12]] as const) this.voice(p * 1.12, p * 0.8, mood === 'lost' ? 1.3 : 0.75, 0.3, at + w, [520, 900]) }
    if (mood === 'pleased') { this.voice(147, 175, 0.4, 0.4, at, [420, 800]); for (let i = 0; i < 5; i++) this.clap(at + 0.25 + i * 0.27 + Math.random() * 0.03, 0.55) }
    if (mood === 'won') {
      for (const [p, w] of [[196, 0], [247, 0.06], [165, 0.1]] as const) this.voice(p, p * 1.25, 0.8, 0.4, at + w, [640, 1150])
      for (let i = 0; i < 26; i++) this.clap(at + 0.2 + i * 0.075 + Math.random() * 0.07, 0.4 * (1 - i / 34))
    }
    if (mood === 'lost') { this.swish(700, 500, 0.12, 1.1, 1.8, 2); this.swish(620, 420, 0.14, 1, 1.8, 2.2) } // somebody coughs
  }
  win() { [392, 494, 587, 784].forEach((f, i) => { this.hit(f, 0.4, 0.16, 'triangle', f, i * 0.1); this.hit(f * 2, 0.25, 0.05, 'sine', f * 2, i * 0.1) }) }
  lose() { [392, 370, 349, 294].forEach((f, i) => this.hit(f, i === 3 ? 0.7 : 0.24, 0.16, 'triangle', i === 3 ? f * 0.9 : f, i * 0.22)) }
  /** The tablecloth trick. */
  whip() { this.swish(380, 3600, 0.3, 1.3, 0.9, 0, 'bandpass', 0.12); this.swish(5200, 1600, 0.09, 1, 0.8, 0.27, 'bandpass', 0.002); for (let i = 0; i < 4; i++) this.hit(1900 - i * 170, 0.03, 0.09, 'triangle', 1300, 0.33 + i * 0.05 + Math.random() * 0.02) }
  /** A lock that won't open, and one that will. */
  locked() { this.hit(210, 0.05, 0.25, 'square', 150); this.hit(180, 0.06, 0.25, 'square', 120, 0.09) }
  unlock() { [523, 659, 784, 1047].forEach((f, i) => this.hit(f, 0.45, 0.13, 'triangle', f, i * 0.08)) }
  tap() { this.hit(620, 0.04, 0.16, 'triangle', 420) }
  toggle(on: boolean) { this.boing(on ? 300 : 210, 0.3, 0.22, 16) }
}
