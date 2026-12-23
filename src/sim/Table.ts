import { clamp } from './Noise.ts'

/** Everything is measured in table widths and seconds. x runs across (-0.5 to 0.5) and y runs along (-0.9 to 0.9). Side 0 defends y = -0.9. */
export type Side = 0 | 1
export const STEP = 1 / 120
export const HALF = 0.5
export const END = 0.9
export const PUCK = 0.05
export const MALLET = 0.08
/** Half the width of a goal. */
export const GOAL = 0.2
export const CORNER = 0.14
export const RULES = {
  /** How much the air slows the puck, and what a rail and a mallet give back. */
  drag: 0.25, wall: 0.92, hit: 0.75,
  /** Top speed, and in Crazy mode. */
  cap: 3, crazyCap: 4,
  /** Bumpers: how much faster the puck leaves, and the slowest it can leave. Their radius, how far they stick out, and where they are along each side. */
  kick: 1.35, least: 1.5, bump: 0.16, out: 0.03, at: [-0.5, 0, 0.5],
}
export interface Body { x: number; y: number; vx: number; vy: number }
/** Where something was hit, which way it was pushed, and how hard. */
interface Knock { x: number; y: number; nx: number; ny: number; speed: number }
export type Contact = Knock & ({ type: 'hit'; side: Side } | { type: 'rail' } | { type: 'bump'; bumper: number })

export const BUMPERS = [-1, 1].flatMap(side => RULES.at.map(y => ({ x: side * (HALF + RULES.bump - RULES.out), y, side })))

/** Keeps a circle inside the rounded corners. Returns the way out of the table if it was touching one. */
function corner(o: Body, size: number) {
  const ax = Math.abs(o.x) - (HALF - CORNER), ay = Math.abs(o.y) - (END - CORNER), d = Math.hypot(ax, ay), reach = CORNER - size
  if (ax <= 0 || ay <= 0 || d <= reach) return
  const sx = Math.sign(o.x), sy = Math.sign(o.y), nx = sx * ax / d, ny = sy * ay / d
  o.x = sx * (HALF - CORNER) + nx * reach; o.y = sy * (END - CORNER) + ny * reach
  return { nx, ny }
}

/** The puck, two mallets, and what happens when they touch something. */
export class Table {
  readonly puck: Body = { x: 0, y: -0.3, vx: 0, vy: 0 }
  readonly mallets: [Body, Body] = [{ x: 0, y: -0.66, vx: 0, vy: 0 }, { x: 0, y: 0.66, vx: 0, vy: 0 }]
  readonly cap: number
  readonly crazy: boolean
  /** How fast the puck is, as a share of the normal speed. Easy has a slower one. */
  readonly pace: number
  constructor(crazy = false, pace = 1) { this.crazy = crazy; this.pace = pace; this.cap = (crazy ? RULES.crazyCap : RULES.cap) * pace }

  /** Keeps a mallet on its own half. */
  hold(side: Side) {
    const m = this.mallets[side], g = side ? -1 : 1
    m.x = clamp(m.x, -HALF + MALLET, HALF - MALLET); m.y = g * clamp(m.y * g, -END + MALLET, -MALLET)
    corner(m, MALLET)
  }

  /** Moves the puck for one step. The mallets have already moved. Returns the side that scored, if one did. */
  step(contacts: Contact[]): Side | undefined {
    const { puck: p } = this, slow = Math.exp(-RULES.drag * STEP)
    p.vx *= slow; p.vy *= slow; p.x += p.vx * STEP; p.y += p.vy * STEP
    for (const side of [0, 1] as const) {
      const m = this.mallets[side], dx = p.x - m.x, dy = p.y - m.y, d = Math.hypot(dx, dy), reach = PUCK + MALLET
      if (d >= reach || !d) continue
      const nx = dx / d, ny = dy / d, speed = -((p.vx - m.vx * this.pace) * nx + (p.vy - m.vy * this.pace) * ny)
      p.x = m.x + nx * reach; p.y = m.y + ny * reach
      if (speed <= 0) continue
      contacts.push({ type: 'hit', side, x: p.x - nx * PUCK, y: p.y - ny * PUCK, nx, ny, speed })
      p.vx += (1 + RULES.hit) * speed * nx; p.vy += (1 + RULES.hit) * speed * ny
    }
    if (this.crazy) BUMPERS.forEach((b, bumper) => {
      const dx = p.x - b.x, dy = p.y - b.y, d = Math.hypot(dx, dy), reach = RULES.bump + PUCK
      if (d >= reach) return
      const nx = dx / d, ny = dy / d, speed = -(p.vx * nx + p.vy * ny)
      p.x = b.x + nx * reach; p.y = b.y + ny * reach
      if (speed <= 0) return
      contacts.push({ type: 'bump', bumper, x: p.x - nx * PUCK, y: p.y - ny * PUCK, nx, ny, speed })
      p.vx += 2 * speed * nx; p.vy += 2 * speed * ny
      const v = Math.hypot(p.vx, p.vy), to = Math.max(v * RULES.kick, RULES.least * this.pace)
      p.vx *= to / v; p.vy *= to / v
    })
    this.rails(contacts)
    const v = Math.hypot(p.vx, p.vy)
    if (v > this.cap) { p.vx *= this.cap / v; p.vy *= this.cap / v }
    if (Math.abs(p.y) > END) return p.y > 0 ? 0 : 1
    // Squashed between a mallet and a rail, the mallet has to give way.
    for (const side of [0, 1] as const) {
      const m = this.mallets[side], dx = m.x - p.x, dy = m.y - p.y, d = Math.hypot(dx, dy), reach = PUCK + MALLET
      if (d < reach && d) { m.x = p.x + dx / d * reach; m.y = p.y + dy / d * reach; this.hold(side) }
    }
  }

  private rails(contacts: Contact[]) {
    const { puck: p } = this
    const bounce = (nx: number, ny: number) => { // the way out of the table
      const speed = p.vx * nx + p.vy * ny
      if (speed <= 0) return
      contacts.push({ type: 'rail', x: p.x + nx * PUCK, y: p.y + ny * PUCK, nx: -nx, ny: -ny, speed })
      p.vx -= (1 + RULES.wall) * speed * nx; p.vy -= (1 + RULES.wall) * speed * ny
    }
    const round = corner(p, PUCK)
    if (round) bounce(round.nx, round.ny)
    if (Math.abs(p.x) > HALF - PUCK) { const out = Math.sign(p.x); p.x = out * (HALF - PUCK); bounce(out, 0) }
    if (Math.abs(p.y) <= END - PUCK) return
    const out = Math.sign(p.y)
    if (Math.abs(p.x) >= GOAL) { p.y = out * (END - PUCK); bounce(0, out); return }
    // In the mouth of a goal, only its two posts are in the way.
    const px = p.x < 0 ? -GOAL : GOAL, dx = px - p.x, dy = out * END - p.y, d = Math.hypot(dx, dy)
    if (d < PUCK && d) { p.x = px - dx / d * PUCK; p.y = out * END - dy / d * PUCK; bounce(dx / d, dy / d) }
  }
}
