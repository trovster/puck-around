import { AlwaysDepth, BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Group, HalfFloatType, Mesh, MeshBasicMaterial, MultiplyBlending, WebGLRenderTarget } from 'three'
import type { Object3D } from 'three'
import { clamp, smooth } from '../sim/Noise.ts'
import { CORNER, END, HALF } from '../sim/Table.ts'
import { K, MOUTH, RAIL } from './Stage.ts'
import type { Stage } from './Stage.ts'

/** Seconds to whip it away. */
const TIME = 0.6
/** The picture is a grid this fine, and reaches this far from the middle, in table widths. */
const ACROSS = 30, ALONG = 46
const X = HALF + RAIL + 0.02, Y = END + MOUTH + 0.02
/** How far it goes, and how much later the ends and the far side set off than the middle of the side that is pulled. */
const FAR = 28, LATE = { ends: 0.2, side: 0.12 }
/** How wide the shadow under its trailing edge is. */
const SHADE = 0.9

interface Sheet { root: Group; cloth: Mesh; edge: Mesh; picture: WebGLRenderTarget; at: number; wait: number; held: number; calm: boolean }

/** Half the width of the table at y, with its rounded corners. */
const halfAt = (y: number) => { const r = CORNER + RAIL, in_ = Math.max(0, Math.abs(y) - (END - CORNER)); return HALF + RAIL - r + Math.sqrt(Math.max(0, r * r - in_ * in_)) }
const grid = (columns: number, rows: number) => {
  const g = new BufferGeometry(), index: number[] = []
  for (const [name, size] of [['position', 3], ['color', 3], ['uv', 2]] as const) g.setAttribute(name, new BufferAttribute(new Float32Array((columns + 1) * (rows + 1) * size), size).setUsage(DynamicDrawUsage))
  for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) { const a = j * (columns + 1) + i, b = a + columns + 1; index.push(a, a + 1, b, a + 1, b + 1, b) }
  return g.setIndex(index)
}

/**
 * The tablecloth trick. A picture of the old table, rails and all, is whipped out from under the puck and mallets. The new table
 * is already there underneath, so nothing has to jump. It is drawn over the table whatever their heights, and under the pieces.
 */
export class Whip {
  readonly root = new Group()
  private sheets: Sheet[] = []

  /** Call this before changing the table. `pieces` are what isn't part of it. */
  start(stage: Stage, pieces: Object3D[], calm: boolean) {
    const at = [stage.toScreen(-X, -Y), stage.toScreen(X, Y)] as const, left = Math.floor(Math.min(at[0].x, at[1].x)), top = Math.floor(Math.min(at[0].y, at[1].y)), width = Math.ceil(Math.abs(at[0].x - at[1].x)) + 1, height = Math.ceil(Math.abs(at[0].y - at[1].y)) + 1
    const ratio = Math.min(stage.renderer.getPixelRatio(), Math.sqrt(2.5e6 / (width * height)))
    const picture = new WebGLRenderTarget(Math.round(width * ratio), Math.round(height * ratio), { type: HalfFloatType, samples: 4 })
    const show = (seen: boolean) => { for (const p of [...pieces, this.root]) p.visible = seen }
    show(false); stage.picture(picture, { left, top, width, height }); show(true)

    const shape = grid(ACROSS, ALONG), uv = shape.attributes.uv!
    this.each((n, u, v) => { const p = stage.toScreen((u * 2 - 1) * X, v * Y); uv.setXY(n, (p.x - left) / width, 1 - (p.y - top) / height) })
    const over = { depthFunc: AlwaysDepth, vertexColors: true, side: 2 as const }
    const cloth = new Mesh(shape, new MeshBasicMaterial({ ...over, map: picture.texture, alphaTest: 0.5, alphaHash: calm }))
    // The shadow only darkens what is there. It isn't marked as transparent, because those are drawn after the pieces.
    const edge = new Mesh(grid(1, ALONG), new MeshBasicMaterial({ ...over, depthWrite: false, blending: MultiplyBlending, premultipliedAlpha: true, toneMapped: false }))
    cloth.renderOrder = 1; cloth.frustumCulled = edge.frustumCulled = false; edge.visible = !calm
    const root = new Group(); root.add(edge, cloth); this.root.add(root)
    // The new table takes a moment to make. Waiting for two quick frames keeps the start smooth.
    this.sheets.unshift({ root, cloth, edge, picture, at: 0, wait: 2, held: 0, calm })
    // One that is still leaving stays on top of the next.
    this.sheets.forEach((s, i) => { s.root.renderOrder = 1 + i * 0.1 })
    while (this.sheets.length > 3) this.drop(this.sheets.pop()!)
    this.lay(this.sheets[0]!)
  }

  update(dt: number) {
    for (const s of [...this.sheets]) {
      if (s.wait && s.held++ < 9) { s.wait = dt > 0.04 ? 2 : s.wait - 1; continue }
      s.at += Math.min(dt, 1 / 30) / (s.calm ? 0.35 : TIME)
      if (s.at >= 1) { this.sheets.splice(this.sheets.indexOf(s), 1); this.drop(s) } else this.lay(s)
    }
  }

  private each(visit: (n: number, u: number, v: number) => void) { let n = 0; for (let j = 0; j <= ALONG; j++) for (let i = 0; i <= ACROSS; i++) visit(n++, i / ACROSS, j / ALONG * 2 - 1) }

  private lay({ cloth, edge, at, calm }: Sheet) {
    const p = cloth.geometry.attributes.position!, c = cloth.geometry.attributes.color!, t = at * (1 + LATE.ends + LATE.side)
    if (calm) (cloth.material as MeshBasicMaterial).opacity = 1 - at
    /** Where a place on the cloth has got to, and how much light the folds catch there. */
    const go = (x: number, y: number) => {
      const u = x / X / 2 + 0.5, v = y / Y, mine = calm ? 0 : Math.max(0, t - LATE.ends * Math.abs(v) ** 1.7 - LATE.side * (1 - u)), pulled = smooth(0, 0.45, mine)
      const folds = Math.cos(v * 13 + Math.sin(u * 5) * 0.8) * u * 0.2 + Math.cos(u * 9 - at * 16 + v * v * 3) * 0.13
      return { x: x * K + FAR * mine ** 2, y: y * K * (1 - pulled * (0.1 + 0.32 * u * u)), light: 1 + pulled * folds }
    }
    this.each((n, u, v) => { const q = go((u * 2 - 1) * X, v * Y); p.setXYZ(n, q.x, q.y, 0.03); c.setXYZ(n, q.light, q.light, q.light) })
    p.needsUpdate = c.needsUpdate = true
    const ep = edge.geometry.attributes.position!, ec = edge.geometry.attributes.color!
    for (let j = 0; j <= ALONG; j++) {
      const y = clamp(j / ALONG * 2 - 1, -1, 1) * (END + RAIL), q = go(-halfAt(y), y), gone = clamp((q.x + halfAt(y) * K) / 1.5, 0, 1), dark = tint.setScalar(1 - 0.5 * gone)
      ep.setXYZ(j * 2, q.x - SHADE * gone, q.y - 0.1, 0.03); ep.setXYZ(j * 2 + 1, q.x + 0.05, q.y, 0.03)
      ec.setXYZ(j * 2, 1, 1, 1); ec.setXYZ(j * 2 + 1, dark.r, dark.g, dark.b)
    }
    ep.needsUpdate = ec.needsUpdate = true
  }
  private drop({ root, cloth, edge, picture }: Sheet) { root.removeFromParent(); picture.dispose(); cloth.geometry.dispose(); edge.geometry.dispose() }
}
const tint = new Color()
/** Draws these after the cloth, so that they stay on top of it. */
export const above = (...roots: Object3D[]) => { for (const r of roots) r.traverse(o => { if (o instanceof Group) o.renderOrder = 2 }) }
