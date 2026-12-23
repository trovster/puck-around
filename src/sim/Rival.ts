import { clamp } from './Noise.ts'
import { END, HALF, PUCK, STEP } from './Table.ts'
import type { Body } from './Table.ts'

/** late: how old its picture of the puck is. speed and strike: how fast it moves and hits. miss: aiming error. bank: how often it reads bounces, and half as often plays them. */
export interface Player { late: number; speed: number; strike: number; miss: number; bank: number }
export const LEVELS = ['easy', 'medium', 'hard'] as const
export type Level = (typeof LEVELS)[number]
/** Easy and Medium play equally well. What makes Easy easier is `pace`: a slower puck, as a share of the normal speed. */
const BEGINNER: Player = { late: 0.34, speed: 0.9, strike: 0.8, miss: 0.13, bank: 0 }
export const RIVALS: Record<Level, Player & { name: string; line: string; pace: number }> = {
  easy: { name: 'Easy', line: 'Here for the snacks.', ...BEGINNER, pace: 0.65 },
  medium: { name: 'Medium', line: 'Owns a wristband.', ...BEGINNER, pace: 1 },
  hard: { name: 'Hard', line: 'Called in sick for this.', pace: 1, late: 0.195, speed: 2.45, strike: 1.8, miss: 0.052, bank: 0.7 },
}
/** How much worse everyone reads a fast shot. */
const BLUR = 0.6
/** How far in front of its goal a mallet waits. */
export const HOME = -END + 0.24
const SPAN = HALF - PUCK

/** Where a puck ends up across the table, after bouncing off the sides. */
export function folded(x: number) { const u = ((x + SPAN) % (4 * SPAN) + 4 * SPAN) % (4 * SPAN); return u < 2 * SPAN ? u - SPAN : 3 * SPAN - u }

/** A computer player. It thinks as if its own goal is always at the bottom. */
export class Rival {
  readonly player: Player
  private random: () => number
  private until = 0
  private error = 0
  private reads = false
  private banks = false
  private side = 1
  constructor(player: Player, random: () => number) { this.player = player; this.random = random }

  /** Where to move, and how fast, from where its mallet is and a late look at the puck. */
  think(m: { x: number; y: number }, seen: Body): { x: number; y: number; v: number } {
    const p = this.player, { random } = this, fast = Math.hypot(seen.vx, seen.vy)
    if ((this.until -= STEP) <= 0) {
      this.until = 0.35 + random() * 0.2; this.error = (random() + random() + random() - 1.5) * 2 * p.miss
      this.reads = random() < p.bank; this.banks = random() < p.bank * 0.45; this.side = random() < 0.5 ? -1 : 1
    }
    const x = clamp(seen.x + seen.vx * p.late, -SPAN, SPAN), y = seen.y + seen.vy * p.late
    if (seen.vy < -0.55 && y > HOME - 0.05) { // coming this way: get in front of it
      const at = seen.x + seen.vx * (Math.max(0, (y - HOME) / -seen.vy) + p.late)
      return { x: clamp((this.reads ? folded(at) : clamp(at, -SPAN, SPAN)) + this.error * (0.4 + fast * BLUR), -0.3, 0.3), y: HOME, v: p.speed }
    }
    if (y < 0.05 && fast < 1.6) { // there to be hit, straight or off a side
      const dx = (this.banks ? this.side * 2 * SPAN : 0) - x + this.error * 3, dy = END - y, d = Math.hypot(dx, dy), ax = dx / d, ay = dy / d
      const bx = x - m.x, by = y - m.y
      if (bx * ax + by * ay > 0.8 * (Math.hypot(bx, by) || 1)) return { x: x + ax * 0.12, y: y + ay * 0.12, v: p.strike }
      if (by < 0.02) return { x: x + (x > 0 ? -0.2 : 0.2), y: y - 0.2, v: p.speed } // in front of the puck: go round it, not through it
      return { x: x - ax * 0.19, y: y - ay * 0.19, v: p.speed }
    }
    return { x: clamp(x * 0.45, -0.2, 0.2), y: HOME, v: p.speed * 0.7 }
  }
}
