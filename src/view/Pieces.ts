import { CapsuleGeometry, Color, CylinderGeometry, Group, LatheGeometry, Mesh, MeshStandardMaterial, SphereGeometry, TorusGeometry, Vector2 } from 'three'
import type { BufferGeometry, Material } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { clamp } from '../sim/Noise.ts'
import { MALLET, PUCK } from '../sim/Table.ts'
import { K } from './Stage.ts'

export const RED = '#d9302a', BLUE = '#1f63cc'
const CREAM = new MeshStandardMaterial({ color: '#fff1d6', roughness: 0.4 })
const EYE = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.12 })
const PUPIL = new MeshStandardMaterial({ color: '#12141a', roughness: 0.25 })
/** How far down Easy's eyelids are. */
const SLEEPY = 0.42
const turned = (points: [number, number][], steps = 48) => new LatheGeometry(points.map(([x, y]) => new Vector2(x, y)).reverse(), steps).rotateX(Math.PI / 2)
/** Everything of one material that moves together is one mesh. Only the outlines cast shadows, because each one that does is drawn twice. */
const part = (shapes: BufferGeometry[], material: Material, cast = false) => { const m = new Mesh(mergeGeometries(shapes)!, material); m.castShadow = cast; m.receiveShadow = true; return m }

/** Black, with a cream rim, so that one of them shows up on anything. */
export class Puck {
  readonly root = new Group()
  private body = new Group()
  constructor() {
    const r = PUCK * K, black = new MeshStandardMaterial({ color: '#15161b', roughness: 0.4 })
    this.body.add(part([turned([[0, 0.13], [r * 0.34, 0.13], [r * 0.38, 0.1], [r * 0.44, 0.1], [r * 0.48, 0.13], [r * 0.78, 0.13], [r * 0.78, 0]])], black))
    // The spot is off-centre, so that you can see it spin.
    const spot = new CylinderGeometry(r * 0.09, r * 0.09, 0.02, 16).rotateX(Math.PI / 2).translate(r * 0.62, 0, 0.13)
    this.body.add(part([turned([[r * 0.76, 0.02], [r * 0.76, 0.15], [r * 0.8, 0.17], [r * 0.94, 0.17], [r, 0.12], [r, 0.02]]), spot], CREAM, true))
    this.body.position.z = 0.03
    this.root.add(this.body)
  }
  /** `sunk`: how far it has dropped into a goal, from 0 to 1. */
  update(x: number, y: number, dt: number, spin: number, sunk = 0) { this.root.position.set(x * K, y * K, -sunk * 0.75); this.body.rotation.z += spin * dt }
}

export type Mood = 'easy' | 'medium' | 'hard'
interface Eye { x: number; pupil: Mesh; px: number; py: number; vx: number; vy: number }

/** A plastic mallet, with googly eyes on top. */
export class MalletView {
  readonly root = new Group()
  /** Turns to stay upright on the screen. */
  private face = new Group()
  private eyes: Eye[]
  private lids: Mesh
  /** How far down the eyelids are: 0 is right up out of sight, and 1 is shut. */
  private shut = 0
  private brow: Mesh
  private was = { x: 0, y: 0, vx: 0, vy: 0 }
  private wobble = 0
  private time = 0
  private dizzy = 0
  private blink = 2 + Math.random() * 3
  private mood: Mood = 'medium'

  constructor(color: string) {
    const r = MALLET * K, plastic = new MeshStandardMaterial({ color, roughness: 0.3 })
    this.root.add(part([turned([[0, 0.5], [r * 0.3, 0.5], [r * 0.4, 0.44], [r * 0.44, 0.3], [r * 0.5, 0.17], [r * 0.66, 0.15], [r * 0.74, 0.26], [r * 0.8, 0.34]]), turned([[r * 0.92, 0.33], [r * 0.98, 0.27], [r, 0.2], [r, 0.03]])], plastic, true))
    this.root.add(part([turned([[r * 0.78, 0.3], [r * 0.81, 0.36], [r * 0.9, 0.36], [r * 0.93, 0.3]])], CREAM))
    const size = 0.31, dot = new SphereGeometry(size * 0.47, 18, 10).scale(1, 1, 0.35), both = (shape: (x: number) => BufferGeometry) => [-0.3, 0.3].map(shape)
    this.face.add(part(both(x => new SphereGeometry(size, 24, 14).scale(1, 1, 0.62).translate(x, 0, 0.5)), EYE, true), part(both(x => new TorusGeometry(size * 0.97, 0.035, 8, 28).translate(x, 0, 0.52)), plastic))
    // Half a ball over each eye, which turns to open and shut. The flattening is outside the turning, or they'd be the wrong shape.
    const flat = new Group(); flat.position.z = 0.5; flat.scale.z = 0.72; this.face.add(flat)
    this.lids = part(both(x => new SphereGeometry(size * 1.06, 28, 14, 0, Math.PI).translate(x, 0, 0)), new MeshStandardMaterial({ color: new Color(color).multiplyScalar(0.82), roughness: 0.34 })); flat.add(this.lids)
    this.eyes = [-1, 1].map(s => {
      const pupil = part([dot], PUPIL); this.face.add(pupil)
      return { x: s * 0.3, pupil, px: 0, py: 0, vx: 0, vy: 0 }
    })
    // One eyebrow, right across.
    const hair = new MeshStandardMaterial({ color: '#17130f', roughness: 0.9 })
    this.brow = part([-1, 1].map(s => new CapsuleGeometry(0.075, 0.5, 4, 10).rotateZ(Math.PI / 2 + s * 0.42).translate(s * 0.27, 0.27, 0.78)), hair, true)
    this.face.add(this.brow); this.root.add(this.face)
    this.look('medium')
  }
  /** Easy's eyes are half shut, Medium's are wide and Hard's have an eyebrow. */
  look(mood: Mood) { this.mood = mood; this.brow.visible = mood === 'hard' }
  /** The table moved under it, or something hit it. */
  shake(much: number) { this.wobble = Math.max(this.wobble, much) }
  /** Its eyes go round and round. */
  spin(seconds: number) { this.dizzy = seconds }

  /** `at` is where to look, in table widths. */
  update(x: number, y: number, at: { x: number; y: number }, turnedQuarter: boolean, dt: number, calm = false) {
    const { root, face, was } = this
    this.time += dt
    root.position.set(x * K, y * K, 0.03); face.rotation.z = turnedQuarter ? -Math.PI / 2 : 0
    this.wobble *= Math.exp(-dt * 3.2)
    const w = calm ? 0 : this.wobble
    root.rotation.set(Math.sin(this.time * 19) * w * 0.35, Math.cos(this.time * 16) * w * 0.35, 0)
    if (!dt) return
    const vx = (x - was.x) / dt, vy = (y - was.y) / dt, ax = clamp((vx - was.vx) / dt, -60, 60), ay = clamp((vy - was.vy) / dt, -60, 60)
    this.was = { x, y, vx, vy }
    this.dizzy = Math.max(0, this.dizzy - dt)
    this.blink -= dt; if (this.blink < -0.13) this.blink = 1.5 + Math.random() * 4
    const { px: dx, py: dy } = local(at.x * K - x * K, at.y * K - y * K, turnedQuarter), push = local(ax, ay, turnedQuarter), reach = 0.15
    this.eyes.forEach((e, i) => {
      // Each eye looks for itself, so they cross when the puck is close.
      const ex = dx - e.x, d = Math.hypot(ex, dy) || 1, far = reach * Math.min(1, d / 1.1)
      let tx = ex / d * far, ty = dy / d * far
      if (this.dizzy && !calm) { const a = this.time * (i ? 15 : -13) + i * 2; tx = Math.cos(a) * reach; ty = Math.sin(a) * reach }
      // Loose in there: a spring pulls them round, and they are thrown about as the mallet moves.
      e.vx += ((tx - e.px) * 190 - e.vx * 13 - push.px * 0.035) * dt; e.vy += ((ty - e.py) * 190 - e.vy * 13 - push.py * 0.035) * dt
      e.px += e.vx * dt; e.py += e.vy * dt
      const out = Math.hypot(e.px, e.py); if (out > reach) { e.px *= reach / out; e.py *= reach / out; e.vx *= 0.3; e.vy *= 0.3 }
      e.pupil.position.set(e.x + e.px, e.py, 0.5 + 0.192 * Math.sqrt(Math.max(0.2, 1 - (e.px ** 2 + e.py ** 2) / 0.14)))
    })
    const to = this.blink < 0 ? 1 : this.mood === 'easy' && !this.dizzy ? SLEEPY : 0
    this.shut += (to - this.shut) * Math.min(1, dt * 28)
    this.lids.visible = this.shut > 0.04; this.lids.rotation.x = (this.shut - 1) * Math.PI
  }
}
const local = (x: number, y: number, turnedQuarter: boolean) => turnedQuarter ? { px: -y, py: x } : { px: x, py: y }
