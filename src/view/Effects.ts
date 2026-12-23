import { BoxGeometry, BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Quaternion, Vector3 } from 'three'
import type { Material } from 'three'
import { PUCK } from '../sim/Table.ts'
import { K } from './Stage.ts'

const m = new Matrix4(), q = new Quaternion(), p = new Vector3(), s = new Vector3(), axis = new Vector3(), tint = new Color()
interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; turn: number; spin: number; life: number; age: number; size: number; grow: number; fall: number; ax: number }

/** A pool of small things that fly about and shrink away. */
class Bits {
  readonly mesh: InstancedMesh
  private bits: (Bit | undefined)[]
  private next = 0
  constructor(shape: BufferGeometry, material: Material, count: number) {
    this.mesh = new InstancedMesh(shape, material, count)
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    this.mesh.frustumCulled = false; this.mesh.visible = false
    this.bits = Array.from({ length: count })
    m.makeScale(0, 0, 0)
    for (let i = 0; i < count; i++) { this.mesh.setMatrixAt(i, m); this.mesh.setColorAt(i, tint.set('#fff')) }
  }
  add(color: string, bit: Partial<Bit>) {
    const i = this.next; this.next = (this.next + 1) % this.bits.length
    this.bits[i] = { x: 0, y: 0, z: 0.3, vx: 0, vy: 0, vz: 0, turn: Math.random() * 6, spin: (Math.random() - 0.5) * 18, life: 0.4, age: 0, size: 1, grow: 0, fall: 0, ax: Math.random() * 6, ...bit }
    this.mesh.setColorAt(i, tint.set(color)); this.mesh.instanceColor!.needsUpdate = true
  }
  update(dt: number) {
    this.mesh.visible = this.bits.some(Boolean)
    if (this.mesh.visible) this.bits.forEach((b, i) => {
      if (!b) return
      b.age += dt
      const drag = Math.exp(-dt * 4)
      b.vx *= drag; b.vy *= drag; b.vz -= b.fall * dt
      b.x += b.vx * dt; b.y += b.vy * dt; b.z = Math.max(0.08, b.z + b.vz * dt); b.turn += b.spin * dt
      const t = b.age / b.life, k = t >= 1 ? 0 : b.size * (1 + b.grow * t) * Math.min(1, (1 - t) * 2)
      this.mesh.setMatrixAt(i, m.compose(p.set(b.x, b.y, b.z), q.setFromAxisAngle(b.spin ? axis.set(Math.sin(b.ax), Math.cos(b.ax), 0.6).normalize() : axis.set(0, 0, 1), b.turn), s.setScalar(k)))
      if (t >= 1) this.bits[i] = undefined
    })
    this.mesh.instanceMatrix.needsUpdate = true
  }
  clear() { m.makeScale(0, 0, 0); this.bits.fill(undefined); for (let i = 0; i < this.bits.length; i++) this.mesh.setMatrixAt(i, m); this.mesh.instanceMatrix.needsUpdate = true }
}

const any = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)]!
const PARTY = ['#f2b53a', '#d9302a', '#1f63cc', '#fff3dc', '#35a88f']

/** The streak behind the puck, and what flies off when something is hit. */
export class Effects {
  readonly root = new Group()
  private sparks = new Bits(new BoxGeometry(0.34, 0.05, 0.05), new MeshBasicMaterial(), 60)
  private fluff: Bits
  private paper = new Bits(new BoxGeometry(0.3, 0.2, 0.02), new MeshStandardMaterial({ roughness: 0.8 }), 70)
  private trail: Mesh
  private path: { x: number; y: number }[] = []

  constructor() {
    const ball = new IcosahedronGeometry(0.11, 1), at = ball.attributes.position!
    for (let i = 0; i < at.count; i++) { const k = 0.75 + (Math.sin(at.getX(i) * 91) * Math.cos(at.getY(i) * 77 + at.getZ(i) * 53) + 1) * 0.28; at.setXYZ(i, at.getX(i) * k, at.getY(i) * k, at.getZ(i) * k) }
    ball.computeVertexNormals()
    this.fluff = new Bits(ball, new MeshStandardMaterial({ roughness: 1 }), 90)
    this.fluff.mesh.castShadow = this.paper.mesh.castShadow = true
    const strip = new BufferGeometry(), points = LENGTH * 2, index: number[] = []
    strip.setAttribute('position', new BufferAttribute(new Float32Array(points * 3), 3).setUsage(DynamicDrawUsage)); strip.setAttribute('color', new BufferAttribute(new Float32Array(points * 4), 4).setUsage(DynamicDrawUsage))
    for (let i = 0; i < LENGTH - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    strip.setIndex(index)
    this.trail = new Mesh(strip, new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: 2 })); this.trail.frustumCulled = false; this.trail.renderOrder = 2
    this.root.add(this.trail, this.sparks.mesh, this.fluff.mesh, this.paper.mesh)
  }
  clear() { for (const b of [this.sparks, this.fluff, this.paper]) b.clear(); this.cut() }
  update(dt: number) { for (const b of [this.sparks, this.fluff, this.paper]) b.update(dt) }

  /** The puck has been picked up, so the streak starts again. */
  cut() { this.path = []; this.trail.visible = false }
  /** Call it every frame that the puck moves. A quarter of a second of it shows. */
  streak(x: number, y: number, speed: number, color: string, calm: boolean) {
    const { path, trail } = this, long = calm ? LENGTH / 2 : LENGTH
    path.unshift({ x: x * K, y: y * K }); while (path.length > long) path.pop()
    trail.visible = path.length > 2 && speed > 0.25
    if (!trail.visible) return
    const at = trail.geometry.attributes.position!, col = trail.geometry.attributes.color!, strong = Math.min(1, speed / 2.2) * 0.42
    tint.set(color)
    for (let i = 0; i < LENGTH; i++) {
      const c = path[Math.min(i, path.length - 1)]!, a = path[Math.min(Math.max(0, i - 1), path.length - 1)]!, b = path[Math.min(i + 1, path.length - 1)]!, dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy) || 1
      const t = Math.min(1, i / (path.length - 1)), wide = PUCK * K * 0.86 * (1 - t) ** 0.7
      at.setXYZ(i * 2, c.x - dy / d * wide, c.y + dx / d * wide, 0.05); at.setXYZ(i * 2 + 1, c.x + dy / d * wide, c.y - dx / d * wide, 0.05)
      const alpha = strong * (1 - t) ** 1.6
      col.setXYZW(i * 2, tint.r, tint.g, tint.b, alpha); col.setXYZW(i * 2 + 1, tint.r, tint.g, tint.b, alpha)
    }
    at.needsUpdate = col.needsUpdate = true
  }

  /** Something was hit: sparks off a hard table, and fluff off a cloth one. (nx, ny) is the way that it was pushed. */
  hit(x: number, y: number, nx: number, ny: number, strength: number, colors: readonly string[], soft: boolean) {
    const count = Math.round(2 + strength * 8), facing = Math.atan2(ny, nx)
    for (let i = 0; i < count; i++) {
      const a = facing + (Math.random() - 0.5) * 2.7, v = (2 + Math.random() * 7) * (0.4 + strength)
      if (soft) this.fluff.add(any(colors), { x: x * K, y: y * K, vx: Math.cos(a) * v * 0.7, vy: Math.sin(a) * v * 0.7, vz: 1 + Math.random() * 2, fall: 7, life: 0.25 + Math.random() * 0.22, size: 0.5 + Math.random() * 0.8, grow: 0.4 })
      else this.sparks.add(any(colors), { x: x * K, y: y * K, vx: Math.cos(a) * v * 1.4, vy: Math.sin(a) * v * 1.4, vz: 1, life: 0.16 + Math.random() * 0.2, size: 0.6 + Math.random() * 0.7, spin: 0, turn: a })
    }
  }
  party(x: number, y: number, up: number) { for (let i = 0; i < 46; i++) { const a = Math.random() * Math.PI * 2, v = 3 + Math.random() * 14; this.paper.add(any(PARTY), { x: x * K, y: y * K, z: 1, vx: Math.cos(a) * v, vy: Math.sin(a) * v + up * 7, vz: 5 + Math.random() * 6, fall: 7, life: 1 + Math.random() * 0.9, size: 0.7 + Math.random() * 0.8 }) } }
}
const LENGTH = 16
