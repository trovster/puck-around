import { mulberry32 } from '../sim/Noise.ts'
import type { SurfaceId } from '../sim/Surfaces.ts'
import { GOAL } from '../sim/Table.ts'
import { weave } from './Fabric.ts'
import type { Kind } from './Fabric.ts'

type Ctx = CanvasRenderingContext2D
interface Part { kind?: Kind; color: string; tile?: number }
/** What a table is made of. No `kind` is hard and shiny. */
export interface Look {
  weave?: Kind
  /** How many times the weave repeats across the table. */
  tile: number
  rail: Part
  corner: Part & { metal?: boolean }
  /** Thread for the markings, the score and the piping. None on Ice, which is painted. */
  thread?: string
  double?: boolean
  piping?: string
  buttons?: string
  pelmet?: string
  /** The cushions of Crazy mode, and what flies off when something is hit. */
  cushion: Part
  bits: string[]
  trail: string
}
export const LOOKS: Record<SurfaceId, Look> = {
  ice: { tile: 1, rail: { color: '#1d57b8' }, corner: { color: '#c3c9d2', metal: true }, cushion: { color: '#e23d34' }, bits: ['#ffd35a', '#fff6d8', '#ff9d3c'], trail: '#5f86bd' },
  baize: { weave: 'felt', tile: 4, rail: { kind: 'wood', color: '#a5603a', tile: 0.1 }, corner: { kind: 'felt', color: '#1c6a45', tile: 0.5 }, thread: '#fff0cf', piping: '#f1d9a4', cushion: { kind: 'felt', color: '#2c9a63', tile: 0.5 }, bits: ['#2f9d66', '#57b886', '#fff0cf'], trail: '#e8ffe9' },
  picnic: { weave: 'hessian', tile: 5, rail: { kind: 'hessian', color: '#d9a869', tile: 0.45 }, corner: { kind: 'hessian', color: '#c08a4c', tile: 0.45 }, thread: '#a3201d', piping: '#fffaf0', cushion: { kind: 'felt', color: '#e2574f', tile: 0.5 }, bits: ['#ffffff', '#e8574f', '#f7c9c4'], trail: '#8d5a5a' },
  denim: { weave: 'cord', tile: 9, rail: { kind: 'hessian', color: '#34507f', tile: 0.5 }, corner: { kind: 'hessian', color: '#2a4169', tile: 0.5 }, thread: '#f0a24a', double: true, piping: '#f0a24a', buttons: '#c98a4e', cushion: { kind: 'hessian', color: '#5b7fb8', tile: 0.5 }, bits: ['#7f9ccc', '#f0a24a', '#4d6ea6'], trail: '#c9dcff' },
  carpet: { weave: 'felt', tile: 6, rail: { kind: 'cord', color: '#7c2434', tile: 0.35 }, corner: { kind: 'cord', color: '#651b2a', tile: 0.35 }, thread: '#f3d795', piping: '#d3a24a', buttons: '#d3a24a', cushion: { kind: 'cord', color: '#cf4c60', tile: 0.35 }, bits: ['#d3a24a', '#8c2f3f', '#3d6d66'], trail: '#ffe7bd' },
  curtains: { weave: 'hessian', tile: 6, rail: { kind: 'felt', color: '#b98088', tile: 0.4 }, corner: { kind: 'felt', color: '#a56b75', tile: 0.4 }, thread: '#7a5a3c', piping: '#d9b565', pelmet: '#d8a2a6', cushion: { kind: 'felt', color: '#d98f98', tile: 0.5 }, bits: ['#e2a3a8', '#fff3e2', '#9fb08a'], trail: '#8a6f62' },
  leopard: { weave: 'felt', tile: 4, rail: { kind: 'felt', color: '#2b2420', tile: 0.4 }, corner: { kind: 'felt', color: '#1f1a17', tile: 0.4 }, thread: '#fff1b8', piping: '#e9b93c', buttons: '#e9b93c', cushion: { kind: 'felt', color: '#e0486f', tile: 0.5 }, bits: ['#e0ad63', '#5b3a22', '#ffd766'], trail: '#fff0cc' },
}

/** Paints a table's surface. The pen is measured in table widths from the middle, with y going up. `half` and `end` are how far it has to reach. */
export function paint(id: SurfaceId, ctx: Ctx, half: number, end: number) {
  PAINT[id](ctx, half, end, mulberry32(id.length * 77 + 5))
  const { weave: kind, tile } = LOOKS[id]
  if (!kind) return
  // The fabric itself, darkening what was painted on it.
  const pattern = ctx.createPattern(weave(kind), 'repeat')!, size = (weave(kind) as HTMLImageElement).width || 512
  pattern.setTransform(new DOMMatrix().scale(1 / tile / size))
  ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = 0.6; ctx.fillStyle = pattern; ctx.fillRect(-half, -end, half * 2, end * 2); ctx.restore()
}

const all = (ctx: Ctx, fill: string | CanvasGradient, half: number, end: number) => { ctx.fillStyle = fill; ctx.fillRect(-half, -end, half * 2, end * 2) }
const disc = (ctx: Ctx, x: number, y: number, r: number, fill?: string) => { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); if (fill) { ctx.fillStyle = fill; ctx.fill() } }
/** Lighter in the middle, and darker towards the edges, like something well used. */
function worn(ctx: Ctx, half: number, end: number, light: string, dark: string) {
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, end * 1.05)
  g.addColorStop(0, light); g.addColorStop(1, dark); all(ctx, g, half, end)
}

const PAINT: Record<SurfaceId, (ctx: Ctx, half: number, end: number, random: () => number) => void> = {
  ice(ctx, half, end, random) {
    all(ctx, '#fbfdff', half, end)
    for (let i = 0; i < 26; i++) { const x = (random() - 0.5) * 1.2, y = (random() - 0.5) * 2, r = 0.12 + random() * 0.25, g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, i % 2 ? 'rgb(255 255 255 / 0.8)' : 'rgb(196 214 236 / 0.28)'); g.addColorStop(1, 'rgb(230 240 250 / 0)'); ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2) }
    // Scuffs from years of pucks.
    ctx.strokeStyle = 'rgb(150 170 196 / 0.22)'
    for (let i = 0; i < 70; i++) { const x = (random() - 0.5) * half * 2, y = (random() - 0.5) * end * 2, a = random() * 7, l = 0.03 + random() * 0.16; ctx.lineWidth = 0.0008 + random() * 0.0012; ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + Math.cos(a) * l, y + Math.sin(a) * l, x + Math.cos(a + 0.3) * l * 2, y + Math.sin(a + 0.3) * l * 2); ctx.stroke() }
    // Slightly faded, as if they were under the ice.
    const RED = '#dd5a55', BLUE = '#4d84cf'
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.arc(0, s * 0.9, 0.25, 0, Math.PI * 2); ctx.fillStyle = '#cfe3f6'; ctx.fill(); ctx.strokeStyle = RED; ctx.lineWidth = 0.011; ctx.stroke()
      ctx.fillStyle = BLUE; ctx.fillRect(-half, s * 0.3 - 0.011, half * 2, 0.022)
      for (const t of [-1, 1]) { disc(ctx, t * 0.26, s * 0.5, 0.11); ctx.lineWidth = 0.009; ctx.stroke(); disc(ctx, t * 0.26, s * 0.5, 0.016, RED) }
    }
    ctx.fillStyle = RED; ctx.fillRect(-half, -0.009, half * 2, 0.018)
    disc(ctx, 0, 0, 0.15); ctx.strokeStyle = BLUE; ctx.lineWidth = 0.011; ctx.stroke(); disc(ctx, 0, 0, 0.02, BLUE)
    for (let y = -17; y <= 17; y++) for (let x = -9; x <= 9; x++) { disc(ctx, x * 0.052, y * 0.052, 0.0042, 'rgb(70 86 112 / 0.5)') }
  },
  baize(ctx, half, end) { worn(ctx, half, end, '#2b9560', '#1d7449') },
  picnic(ctx, half, end, random) {
    all(ctx, '#fffaf3', half, end)
    const size = 0.1
    ctx.fillStyle = 'rgb(226 84 74 / 0.33)'
    for (let x = -11; x < 11; x += 2) ctx.fillRect((x + 0.5) * size, -end, size, end * 2)
    for (let y = -19; y < 19; y += 2) ctx.fillRect(-half, (y + 0.5) * size, half * 2, size)
    // Jam.
    ctx.fillStyle = 'rgb(150 20 45 / 0.3)'
    for (const [x, y, r] of [[-0.27, 0.42, 0.045], [-0.235, 0.455, 0.022], [-0.3, 0.375, 0.012]] as const) { ctx.beginPath(); for (let a = 0; a <= 40; a++) { const t = a / 40 * Math.PI * 2, d = r * (1 + Math.sin(t * 3 + x * 9) * 0.12 + Math.sin(t * 5) * 0.07); ctx.lineTo(x + Math.cos(t) * d, y + Math.sin(t) * d) } ctx.fill() }
    ctx.fillStyle = 'rgb(176 120 60 / 0.55)'
    for (let i = 0; i < 26; i++) disc(ctx, 0.2 + (random() - 0.5) * 0.3, -0.45 + (random() - 0.5) * 0.4, 0.002 + random() * 0.004, 'rgb(176 120 60 / 0.6)')
  },
  denim(ctx, half, end, random) {
    worn(ctx, half, end, '#6284b8', '#38568c')
    ctx.lineWidth = 0.0022
    for (let i = -340; i < 340; i++) { ctx.strokeStyle = `rgb(${i % 2 ? '225 235 255' : '18 34 72'} / ${0.1 + random() * 0.14})`; ctx.beginPath(); ctx.moveTo(-half, i * 0.0075 - half); ctx.lineTo(half, i * 0.0075 + half); ctx.stroke() }
    // A back pocket for each goal.
    for (const s of [-1, 1]) { pocket(s).forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : (ctx.beginPath(), ctx.moveTo(p.x, p.y))); ctx.closePath(); ctx.fillStyle = 'rgb(24 44 88 / 0.38)'; ctx.fill() }
  },
  carpet(ctx, half, end) {
    worn(ctx, half, end, '#7d2b3a', '#5c1b29')
    const scroll = (x: number, y: number, r: number, turn: number, color: string, wide: number) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(turn); ctx.strokeStyle = ctx.fillStyle = color; ctx.lineWidth = wide; ctx.lineCap = 'round'; ctx.beginPath()
      for (let t = 0; t <= 1; t += 0.03) { const a = t * Math.PI * 3.2, d = r * (1 - t * 0.86); ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d) }
      ctx.stroke()
      for (let i = 0; i < 5; i++) { const a = -0.3 - i * 0.42; ctx.beginPath(); ctx.ellipse(Math.cos(a) * r * 1.3, Math.sin(a) * r * 1.3, r * 0.34, r * 0.12, a + 0.5, 0, Math.PI * 2); ctx.fill() }
      ctx.restore()
    }
    const step = 0.25
    for (let j = -5; j <= 5; j++) for (let i = -3; i <= 3; i++) {
      const x = (i + (j % 2 ? 0.5 : 0)) * step, y = j * step * 0.86, k = Math.abs(i + j) % 2 ? 1 : -1
      ctx.save(); ctx.translate(x, y); ctx.scale(k, 1)
      scroll(0, 0, 0.072, 0.4, 'rgb(205 152 66 / 0.72)', 0.014); scroll(0.115, 0.055, 0.042, 2.6, 'rgb(84 138 126 / 0.7)', 0.011); scroll(-0.07, -0.105, 0.03, 4.2, 'rgb(222 170 150 / 0.5)', 0.009)
      ctx.restore()
      disc(ctx, x + 0.125, y + 0.02, 0.009, 'rgb(233 194 116 / 0.75)')
    }
  },
  curtains(ctx, half, end, random) {
    all(ctx, '#efe6d2', half, end)
    ctx.fillStyle = 'rgb(168 190 176 / 0.28)'
    for (let x = -6; x <= 6; x++) ctx.fillRect(x * 0.1 - 0.022, -end, 0.044, end * 2)
    const petal = (r: number, a: number, d: number, fill: string) => { ctx.beginPath(); ctx.ellipse(Math.cos(a) * d, Math.sin(a) * d, r, r * 0.72, a + Math.PI / 2, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill() }
    const rose = (x: number, y: number, r: number, turn: number) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(turn); ctx.globalAlpha = 0.72
      for (const a of [0.4, 2.5, 4.4]) for (const b of [-0.25, 0.25]) { ctx.save(); ctx.rotate(a + b); ctx.beginPath(); ctx.moveTo(r * 0.7, 0); ctx.quadraticCurveTo(r * 1.15, r * 0.34, r * 1.6, 0); ctx.quadraticCurveTo(r * 1.15, -r * 0.34, r * 0.7, 0); ctx.fillStyle = b < 0 ? '#9db08c' : '#86a07c'; ctx.fill(); ctx.restore() }
      for (const [n, d, s, dark, light] of [[7, 0.62, 0.46, '#d9959b', '#e4aab0'], [6, 0.42, 0.38, '#cf828b', '#dc9aa1'], [5, 0.24, 0.29, '#c26e79', '#d18790'], [3, 0.1, 0.2, '#ab5865', '#bd6c78']] as const) for (let i = 0; i < n; i++) petal(r * s, i / n * Math.PI * 2 + d * 5, r * d, i % 2 ? dark : light)
      ctx.restore()
    }
    for (let j = -4; j <= 4; j++) for (let i = -1; i <= 1; i++) { const odd = Math.abs(j) % 2; rose((i + (odd ? 0.5 : 0)) * 0.46 + (random() - 0.5) * 0.04, j * 0.235 + (random() - 0.5) * 0.03, (i + j) % 2 ? 0.082 : 0.066, random() * 6) }
  },
  leopard(ctx, half, end, random) {
    worn(ctx, half, end, '#dca862', '#bd7f3a')
    const spots: [number, number][] = [], apart = 0.076
    for (let i = 0; i < 5200; i++) { const x = (random() - 0.5) * (half * 2 + 0.1), y = (random() - 0.5) * (end * 2 + 0.1); if (spots.every(([a, b]) => Math.hypot(a - x, b - y) > apart)) spots.push([x, y]) }
    for (const [x, y] of spots) {
      const r = 0.02 + random() * 0.008, turn = random() * 6, pieces = random() < 0.25 ? 2 : 3
      disc(ctx, x, y, r, 'rgb(176 108 46 / 0.5)')
      ctx.strokeStyle = 'rgb(84 50 28 / 0.72)'; ctx.lineCap = 'round'
      for (let i = 0; i < pieces; i++) { const a = turn + i / pieces * Math.PI * 2, wide = (Math.PI * 2 / pieces) * (0.45 + random() * 0.25); ctx.lineWidth = 0.009 + random() * 0.005; ctx.beginPath(); ctx.ellipse(x, y, r * 1.1, r * (0.85 + random() * 0.2), 0, a, a + wide); ctx.stroke() }
    }
  },
}

/** The outline of the back pocket at one end of the denim table. */
export const pocket = (side: number) => [[-GOAL - 0.05, 0.9], [-GOAL - 0.04, 0.7], [0, 0.6], [GOAL + 0.04, 0.7], [GOAL + 0.05, 0.9]].map(([x, y]) => ({ x: x!, y: y! * side }))
