import { BufferGeometry, CanvasTexture, Color, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, Shape, SphereGeometry, TubeGeometry, CatmullRomCurve3, Vector3 } from 'three'
import type { Material, Object3D } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { clamp } from '../sim/Noise.ts'
import type { Surface } from '../sim/Surfaces.ts'
import { BUMPERS, CORNER, END, GOAL, HALF, RULES } from '../sim/Table.ts'
import { LOOKS, paint, pocket } from './Cloths.ts'
import type { Look } from './Cloths.ts'
import { bumps, fabric, sew } from './Fabric.ts'
import type { Point } from './Fabric.ts'
import { K, MOUTH, RAIL } from './Stage.ts'

/** Pixels in a table width, for the painted surface: as many as this screen can show, whichever way up it is. More would only make changing tables slower. */
const DETAIL = clamp(Math.min(Math.min(screen.width, screen.height) / 2 / (HALF + RAIL), Math.max(screen.width, screen.height) / 2 / (END + MOUTH)) * Math.min(devicePixelRatio, 2), 600, 1100)
const TALL = 0.42

const material = (p: Look['rail'], rest = {}) => p.kind ? fabric(p.kind, p.color, { tile: p.tile ?? 1, ...rest }) : new MeshStandardMaterial({ color: p.color, roughness: 0.32, ...rest })
const arc = (x: number, y: number, r: number, from: number, to: number, steps = 24): Point[] => Array.from({ length: steps + 1 }, (_, i) => { const a = from + (to - from) * i / steps; return { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r } })
const big = (points: Point[]) => points.map(p => ({ x: p.x * K, y: p.y * K }))
const outline = (points: Point[]) => { const s = new Shape(); big(points).forEach((p, i) => i ? s.lineTo(p.x, p.y) : s.moveTo(p.x, p.y)); s.closePath(); return s }
const solid = (points: Point[], tall: number, soft: number) => new ExtrudeGeometry(outline(points), { depth: tall - soft, bevelThickness: soft, bevelSize: soft, bevelOffset: -soft, bevelSegments: 5, curveSegments: 1 })

/** Each number up to seven is one or two lines of thread, in a box one wide and one and a half tall. */
const DIGITS: Point[][][] = [
  [arc(0.5, 0.75, 0.5, Math.PI / 2, Math.PI * 2.5, 30).map(p => ({ x: p.x, y: 0.75 + (p.y - 0.75) * 1.5 }))],
  [[{ x: 0.2, y: 1.15 }, { x: 0.58, y: 1.5 }, { x: 0.58, y: 0 }]],
  [[...arc(0.5, 1.03, 0.47, Math.PI * 0.95, -Math.PI * 0.2, 18), { x: 0.04, y: 0 }, { x: 1, y: 0 }]],
  [[...arc(0.46, 1.11, 0.39, Math.PI * 0.85, -Math.PI * 0.5, 16), ...arc(0.46, 0.36, 0.42, Math.PI * 0.45, -Math.PI * 0.85, 18)]],
  [[{ x: 0.72, y: 0 }, { x: 0.72, y: 1.5 }, { x: 0, y: 0.45 }, { x: 1, y: 0.45 }]],
  [[{ x: 0.9, y: 1.5 }, { x: 0.18, y: 1.5 }, { x: 0.1, y: 0.82 }, ...arc(0.46, 0.47, 0.47, Math.PI * 0.68, -Math.PI * 0.82, 22)]],
  [[{ x: 0.82, y: 1.5 }, { x: 0.4, y: 1.12 }, ...arc(0.5, 0.46, 0.46, Math.PI * 0.86, Math.PI * 2.86, 28)]],
  [[{ x: 0, y: 1.5 }, { x: 1, y: 1.5 }, { x: 0.36, y: 0 }]],
]
const DIGIT = 0.096

/** `out`: how far it has come out of the rail, from 0 to 1. */
interface Cushion { root: Group; hit: number; out: number; material: MeshStandardMaterial }
interface Build { root: Group; surface: Mesh; look: Look; paint: CanvasTexture; score: [Group, Group]; cushions: Cushion[]; /** What to throw away with it. Not the materials: they are tiny, and keeping them keeps their shaders, so the next table is quicker to make. */ things: Set<{ dispose(): void }> }

/** The table you see: its surface, rails, goals and bumpers. */
export class TableView {
  readonly root = new Group()
  private now?: Build
  private crazy = false
  private joined = false
  private numbers: [number, number] | undefined

  show(surface: Surface) {
    const old = this.now
    this.now = this.build(surface); this.root.add(this.now.root); this.score(this.numbers)
    for (const c of this.now.cushions) { c.out = this.crazy ? 1 : 0; c.root.visible = this.crazy }
    if (old) { old.root.removeFromParent(); for (const t of old.things) t.dispose() }
  }

  /** Whether the bumpers are out, and whether you're the red one. */
  set(crazy: boolean, joined: boolean) { this.crazy = crazy; this.joined = joined }
  bump(i: number) { const c = this.now?.cushions[i]; if (c) c.hit = 1 }

  /** The score, sewn or painted on. Nothing on the opening screen. */
  score(numbers?: [number, number]) {
    this.numbers = numbers && [...numbers]
    const { now } = this
    if (!now) return
    now.score.forEach((group, side) => {
      for (const child of [...group.children]) { child.removeFromParent(); const { material: m, geometry: g } = child as Mesh; if (!now.look.thread) { (m as MeshBasicMaterial).map?.dispose(); (m as Material).dispose(); g.dispose() } else (child as InstancedMesh).dispose() }
      if (!numbers) return
      const lines = DIGITS[numbers[side]!]!.map(line => line.map(p => ({ x: (p.x - 0.5) * DIGIT, y: (p.y - 0.75) * DIGIT })))
      group.add(now.look.thread ? sew(lines.map(big), this.thread!, { z: 0.03, length: 0.17, gap: 0.035, thick: 1.5 }) : painted(lines, !!side !== this.joined ? '#dd5a55' : '#4d84cf'))
    })
  }
  private thread?: MeshStandardMaterial
  /** Keeps the numbers upright on the screen. */
  turn(turned: boolean) { for (const g of this.now?.score ?? []) g.rotation.z = turned ? -Math.PI / 2 : 0 }

  update(dt: number, calm: boolean) {
    const to = this.crazy ? 1 : 0
    for (const c of this.now?.cushions ?? []) {
      if (c.hit <= 0 && c.out === to) continue
      c.hit = Math.max(0, c.hit - dt * 2.6); c.out = calm ? to : clamp(c.out + (to ? dt : -dt) * 4, 0, 1)
      const t = 1 - c.hit, squash = Math.sin(t * 22) * c.hit * c.hit * 0.3, u = c.out - 1, spring = 1 + 2.7 * u ** 3 + 1.7 * u * u // a little too far, and back
      c.root.visible = c.out > 0; c.material.emissiveIntensity = c.hit * c.hit * 1.1
      c.root.scale.set(1 + squash - c.hit * c.hit * 0.12, 1 - squash * 0.35, 1 + c.hit * 0.25).multiplyScalar(Math.max(0.01, spring))
    }
  }

  private build(surface: Surface): Build {
    const look = LOOKS[surface.id], root = new Group(), things: Build['things'] = new Set()
    const add = (o: Object3D, cast = true, to: Object3D = root) => { o.traverse(c => { if (c instanceof Mesh) { c.castShadow = cast; c.receiveShadow = true } }); to.add(o); return o }

    // The surface, which is a little bigger than the playing area to run under the rails. Holes are left for the goals.
    const half = HALF + 0.05, end = END + 0.05, canvas = document.createElement('canvas')
    canvas.width = Math.round(half * 2 * DETAIL); canvas.height = Math.round(end * 2 * DETAIL)
    const ctx = canvas.getContext('2d')!
    ctx.setTransform(DETAIL, 0, 0, -DETAIL, canvas.width / 2, canvas.height / 2)
    paint(surface.id, ctx, half, end)
    const map = new CanvasTexture(canvas); map.colorSpace = SRGBColorSpace; map.anisotropy = 4; things.add(map)
    const top = new MeshStandardMaterial({ map, roughness: look.weave ? 1 : 0.34, envMapIntensity: look.weave ? 0.35 : 0.55 })
    if (look.weave) { top.normalMap = bumps(look.weave, look.tile * half * 2, look.tile * end * 2); top.normalScale.setScalar(0.7); things.add(top.normalMap) }
    const hole = (s: number) => [{ x: GOAL, y: s * end }, { x: GOAL, y: s * END }, { x: -GOAL, y: s * END }, { x: -GOAL, y: s * end }]
    const round = CORNER + 0.03, bend = (sx: number, sy: number, from: number) => arc(sx * (half - round), sy * (end - round), round, from, from + Math.PI / 2, 10)
    const flat = outline([...bend(-1, -1, Math.PI), ...hole(-1).reverse(), ...bend(1, -1, -Math.PI / 2), ...bend(1, 1, 0), ...hole(1), ...bend(-1, 1, Math.PI / 2)])
    const sheet = new ExtrudeGeometry(flat, { depth: 0.2, bevelEnabled: false }).translate(0, 0, -0.2), uv = sheet.attributes.uv!, at = sheet.attributes.position!
    for (let i = 0; i < uv.count; i++) uv.setXY(i, at.getX(i) / K / half / 2 + 0.5, at.getY(i) / K / end / 2 + 0.5)
    const plane = new Mesh(sheet, top); add(plane); things.add(sheet)

    // Rails, corners and goals.
    const rail = material(look.rail), metal = look.corner.metal ? new MeshStandardMaterial({ color: look.corner.color, metalness: 1, roughness: 0.34, envMapIntensity: 2.2 }) : material(look.corner)
    const soft = look.weave && look.rail.kind !== 'wood' ? 0.17 : 0.09, straight = END - CORNER, dark = new MeshBasicMaterial({ color: '#07090d' }), rails: BufferGeometry[] = [], corners: BufferGeometry[] = [], pits: BufferGeometry[] = []
    for (const s of [-1, 1]) {
      const box = (x: number, y: number, X: number, Y: number) => [{ x, y }, { x: X, y }, { x: X, y: Y }, { x, y: Y }]
      rails.push(solid(box(s * HALF, -straight, s * (HALF + RAIL), straight), TALL, soft))
      for (const t of [-1, 1]) {
        const x = s * (HALF - CORNER), y = t * straight, from = Math.atan2(t, s) - Math.PI / 4
        corners.push(solid([...arc(x, y, CORNER, from, from + Math.PI / 2, 14), ...arc(x, y, CORNER + RAIL, from + Math.PI / 2, from, 14)], TALL + 0.03, soft))
        rails.push(solid(box(t * GOAL, s * END, t * (HALF - CORNER), s * (END + RAIL)), TALL, soft))
        // The frame round each goal.
        corners.push(solid(box(t * (GOAL - 0.002), s * (END + 0.012), t * (GOAL + 0.03), s * (END + MOUTH)), TALL + 0.06, 0.08))
      }
      corners.push(solid(box(-GOAL - 0.02, s * (END + MOUTH - 0.022), GOAL + 0.02, s * (END + MOUTH)), TALL + 0.06, 0.08))
      pits.push(new PlaneGeometry(GOAL * 2 * K, 0.1 * K).translate(0, s * (END + 0.045) * K, -0.9))
    }
    for (const [shapes, stuff] of [[rails, rail], [corners, metal], [pits, dark]] as const) add(new Mesh(mergeGeometries(shapes)!, stuff))

    const thread = look.thread ? new MeshStandardMaterial({ color: look.thread, roughness: 0.7, envMapIntensity: 0.4 }) : undefined
    this.thread = thread
    if (thread) {
      const crease = (s: number, r: number) => arc(0, s * END, r, s > 0 ? Math.PI : 0, s > 0 ? Math.PI * 2 : Math.PI, 40)
      const lines: Point[][] = [[{ x: -HALF, y: 0 }, { x: HALF, y: 0 }], arc(0, 0, 0.15, 0, Math.PI * 2, 48), [{ x: 0, y: -0.02 }, { x: 0, y: 0.02 }]]
      if (look.double) {
        lines.push([{ x: -HALF, y: 0.024 }, { x: HALF, y: 0.024 }], arc(0, 0, 0.174, 0, Math.PI * 2, 48))
        for (const s of [-1, 1]) { const p = pocket(s), inner = p.map(q => ({ x: q.x * 0.9, y: s * (0.9 - (0.9 - Math.abs(q.y)) * 0.92) })); lines.push(p, inner, arc(0, s * 0.96, 0.24, s > 0 ? Math.PI * 1.24 : Math.PI * 0.24, s > 0 ? Math.PI * 1.76 : Math.PI * 0.76, 24)) }
      } else for (const s of [-1, 1]) lines.push(crease(s, 0.25))
      add(sew(lines.map(big), thread, { z: 0.02 }))
    }
    if (look.piping) {
      const cord = new MeshStandardMaterial({ color: look.piping, roughness: 0.8, envMapIntensity: 0.4 })
      add(new Mesh(mergeGeometries([-1, 1].map(s => {
        const r = CORNER - 0.004, path = [{ x: s * GOAL, y: -END + 0.004 }, ...arc(s * (HALF - CORNER), -straight, r, -Math.PI / 2, s > 0 ? 0 : -Math.PI, 12), ...arc(s * (HALF - CORNER), straight, r, s > 0 ? 0 : Math.PI, Math.PI / 2, 12), { x: s * GOAL, y: END - 0.004 }]
        const curve = new CatmullRomCurve3(big(path).map(p => new Vector3(p.x, p.y, TALL - 0.09)), false, 'catmullrom', 0.02)
        return new TubeGeometry(curve, 90, 0.055, 6)
      }))!, cord), false)
    }
    if (look.pelmet) {
      // A frill along each side, with a gold edge.
      const shape = (grow: number) => { const s = new Shape(); s.moveTo(-0.44 - grow, 0.3); s.lineTo(-0.44 - grow, -0.02); s.absellipse(0, -0.02, 0.44 + grow, 0.3 + grow, Math.PI, Math.PI * 2, false, 0); s.lineTo(0.44 + grow, 0.3); s.closePath(); return new ExtrudeGeometry(s, { depth: 0.03, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1, curveSegments: 7 }) }
      const count = 17, m = new Matrix4()
      for (const [grow, z, stuff] of [[0.05, 0, new MeshStandardMaterial({ color: look.piping!, roughness: 0.6 })], [0, 0.035, fabric('felt', look.pelmet, { tile: 0.6 })]] as const) {
        const frill = new InstancedMesh(shape(grow), stuff, count * 2); frill.frustumCulled = false
        for (let i = 0; i < count * 2; i++) { const s = i < count ? 1 : -1, y = ((i % count) + 0.5) / count * 2 - 1; frill.setMatrixAt(i, m.makeRotationZ(-s * Math.PI / 2).setPosition(s * (HALF + 0.03) * K, y * straight * K, TALL + z)) }
        add(frill, !z)
      }
    }
    if (look.buttons) {
      const stud = new InstancedMesh(new SphereGeometry(0.1, 10, 6).scale(1, 1, 0.55), new MeshStandardMaterial({ color: look.buttons, metalness: 0.6, roughness: 0.35 }), 2 * 9 + 8), m = new Matrix4()
      let n = 0
      for (const s of [-1, 1]) { for (let i = 0; i < 9; i++) stud.setMatrixAt(n++, m.makeTranslation(s * (HALF + RAIL / 2) * K, (i - 4) * 0.18 * K, TALL)); for (const t of [-1, 1]) for (const x of [0.255, 0.33]) stud.setMatrixAt(n++, m.makeTranslation(t * x * K, s * (END + RAIL / 2) * K, TALL)) }
      stud.frustumCulled = false; add(stud, false)
    }

    // Crazy mode: fat round cushions, each with a button.
    const cushions = BUMPERS.map((b, i): Cushion => {
      const group = new Group(), stuff = material(look.cushion, { emissive: new Color(look.cushion.color), emissiveIntensity: 0 }), s = b.side
      add(new Mesh(cushion((Math.abs(b.x) - HALF - RAIL + 0.002) * K, s), stuff), true, group)
      const button = new Mesh(new CylinderGeometry(0.13, 0.15, 0.1, 20).rotateX(Math.PI / 2), new MeshStandardMaterial({ color: look.piping ?? '#fff3dc', roughness: 0.5 }))
      button.position.set(-s * 0.36, 0, 0.74); button.visible = i % 3 !== 1 || s < 0 // the pause button is the one in the middle
      add(button, false, group)
      group.position.set(s * (HALF + RAIL - 0.002) * K, b.y * K, 0); root.add(group)
      return { root: group, hit: 0, out: 0, material: stuff }
    })
    root.traverse(o => { if (o instanceof Mesh && !(o instanceof InstancedMesh && o.geometry.type === 'CapsuleGeometry')) things.add(o.geometry) })
    const score = [0, 1].map(side => { const g = new Group(); g.position.set(0.395 * K, (side ? 1 : -1) * 0.13 * K, 0); root.add(g); return g }) as [Group, Group]
    return { root, surface: plane, look, paint: map, score, cushions, things }
  }
  get look() { return this.now!.look }
}

/**
 * A slice of a fat round cushion, cut straight along the outside of the rail, which is `cut` from its middle. The whole of its
 * outline is just above the rail and overhangs its foot, so the camera sees one clean curve and one straight line.
 */
function cushion(cut: number, side: number) {
  const R = RULES.bump * K, wide = Math.acos(cut / R), wall = TALL + 0.03, dome = 0.3, ROUND = 32, UP = 10, at: number[] = [], uv: number[] = [], index: number[] = []
  /** How high the stuffing comes, this far in from an edge. */
  const puff = (d: number, soft: number) => Math.sqrt(1 - (1 - Math.min(1, d / soft)) ** 2)
  for (let i = 0; i <= ROUND; i++) {
    const a = (i / ROUND * 2 - 1) * wide, near = Math.min(R, cut / Math.cos(a))
    let last: [number, number] | undefined, run = 0 // along the cloth, so that it isn't stretched over the edge
    const add = (r: number, z: number) => { run += last ? Math.hypot(r - last[0], z - last[1]) : r; last = [r, z]; at.push(side * (cut - r * Math.cos(a)), side * r * Math.sin(a), z); uv.push(-run * Math.cos(a), run * Math.sin(a)) }
    for (let j = 0; j <= UP; j++) { const r = near + (R - near) * (1 - (1 - j / UP) ** 2); add(r, wall + dome * puff(R - r, 0.6) * puff(Math.max(0, r * Math.cos(a) - cut), 0.45)) }
    add(R - 0.13, 0)
  }
  const row = UP + 2
  for (let i = 0; i < ROUND; i++) for (let j = 0; j < row - 1; j++) { const a = i * row + j, b = a + row; index.push(a, b, a + 1, b, b + 1, a + 1) }
  const g = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(at, 3)).setAttribute('uv', new Float32BufferAttribute(uv, 2)).setIndex(index)
  g.computeVertexNormals()
  return g
}

/** A number painted on the ice. */
function painted(lines: Point[][], color: string) {
  const size = 256, scale = size / (DIGIT * 2), canvas = document.createElement('canvas'); canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.setTransform(scale, 0, 0, -scale, size / 2, size / 2); ctx.strokeStyle = color; ctx.lineWidth = 0.021; ctx.lineCap = ctx.lineJoin = 'round'
  for (const line of lines) { ctx.beginPath(); for (const p of line) ctx.lineTo(p.x, p.y); ctx.stroke() }
  const map = new CanvasTexture(canvas); map.colorSpace = SRGBColorSpace
  const mesh = new Mesh(new PlaneGeometry(DIGIT * 2 * K, DIGIT * 2 * K), new MeshStandardMaterial({ map, transparent: true, roughness: 0.34, envMapIntensity: 0.55, polygonOffset: true, polygonOffsetFactor: -2 }))
  mesh.position.z = 0.004; mesh.receiveShadow = true
  return mesh
}
