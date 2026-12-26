import { HOME, Rival } from './Rival.ts'
import type { Player } from './Rival.ts'
import { END, HALF, MALLET, STEP, Table } from './Table.ts'
import type { Body, Contact, Side } from './Table.ts'
import { clamp } from './Noise.ts'

export const TO_WIN = 7
/** Seconds between a goal and the next serve, how long the puck can stay in one half, and when somebody should say so. */
export const PAUSE = 1.5
export const STALL = 7
const NAG = 5
/** Your mallet follows your finger: how quickly it closes the gap (a second), and its top speed. */
const FOLLOW = 60
const DASH = 9
const LOOK_BACK = 120
const FUMBLE = 0.8
const PHASES = ['play', 'goal', 'over'] as const
/** How many numbers there are in a `report`. */
const REPORT = 21

export type Event = Contact
  | { type: 'serve'; to: Side; first: boolean } | { type: 'nag'; side: Side } | { type: 'handover'; to: Side }
  /** own: the other side put it in themselves. bumps: how many bumpers it came off on the way. */
  | { type: 'goal'; by: Side; own: boolean; bumps: number } | { type: 'over'; winner: Side }

/** Serve, play, goal, and first to seven. A side without a player is moved by `target`, or `theirs` at the far end. */
export class Match {
  readonly table: Table
  readonly score: [number, number]
  phase: (typeof PHASES)[number] = 'play'
  time = 0
  /** Where you want your mallet. */
  readonly target = { x: 0, y: HOME }
  /** Where another person wants theirs. */
  readonly theirs = { x: 0, y: -HOME }
  private rivals: [Rival | undefined, Rival | undefined]
  private trail: Body[] = []
  private wait = 0
  private next: Side = 0
  /** Which half the puck is in, and for how long. */
  private half: Side = 0
  private still = 0
  private touched?: { side: Side; saving: boolean; at: number }
  private bumps = 0
  private news: Event[] = []

  constructor(players: [Player | undefined, Player | undefined], random: () => number, { crazy = false, pace = 1, score = [0, 0] as [number, number] } = {}) {
    this.table = new Table(crazy, pace); this.score = [...score]
    this.rivals = [players[0] && new Rival(players[0], random), players[1] && new Rival(players[1], random)]
    this.serve(0, true)
  }

  /** One fixed step. Returns what happened in it. */
  step(): Event[] {
    const { table } = this, { puck } = table
    this.time += STEP
    this.trail.push({ ...puck }); if (this.trail.length > LOOK_BACK) this.trail.shift()
    this.move(0); this.move(1)
    if (this.phase === 'goal' && (this.wait -= STEP) <= 0) { this.phase = 'play'; this.serve(this.next) }
    if (this.phase === 'play') {
      const before = { ...puck }, contacts: Contact[] = [], by = table.step(contacts)
      for (const c of contacts) {
        if (c.type === 'hit') this.touch(c.side, before); else if (c.type === 'bump') this.bumps++
        this.news.push(c)
      }
      if (by !== undefined) this.goal(by); else this.watch()
    }
    const { news } = this
    this.news = []
    return news
  }

  /** Everything that decides what happens next, as numbers, from the other end of the table: turned half way round, with the sides swapped. */
  get report(): number[] {
    const { table: { puck, mallets: [you, them] }, score, target } = this
    return [PHASES.indexOf(this.phase), this.wait, this.still, 1 - this.next, 1 - this.half, score[1], score[0], ...[puck, them, you].flatMap(b => [-b.x, -b.y, -b.vx, -b.vy]), -target.x, -target.y]
  }
  /** Carries on from a report. They come from another device, so one that makes no sense is ignored. */
  protected follow(r: number[]) {
    if (r.length !== REPORT || !r.every(Number.isFinite)) return false
    const { table: { puck, mallets }, score, theirs } = this, goals = (n: number) => clamp(Math.floor(n), 0, TO_WIN)
    this.phase = PHASES[r[0]] ?? 'play'; this.wait = r[1]; this.still = r[2]; this.next = r[3] ? 1 : 0; this.half = r[4] ? 1 : 0; score[0] = goals(r[5]); score[1] = goals(r[6])
    ;[puck, ...mallets].forEach((b, i) => { [b.x, b.y, b.vx, b.vy] = r.slice(7 + i * 4) as [number, number, number, number] })
    theirs.x = r[19]; theirs.y = r[20]
    return true
  }

  private move(side: Side) {
    const { table } = this, m = table.mallets[side], rival = this.rivals[side], x = m.x, y = m.y
    if (rival) {
      const g = side ? -1 : 1, old = this.phase === 'play' ? this.trail[Math.max(0, this.trail.length - 1 - Math.round(rival.player.late / STEP))]! : { x: 0, y: g * 0.6, vx: 0, vy: 0 }
      const want = rival.think({ x: m.x * g, y: m.y * g }, { x: old.x * g, y: old.y * g, vx: old.vx * g, vy: old.vy * g })
      const dx = clamp(want.x, -HALF + MALLET, HALF - MALLET) * g - x, dy = clamp(want.y, -END + MALLET, -MALLET) * g - y, d = Math.hypot(dx, dy), v = Math.min(want.v, d / STEP), k = Math.min(1, STEP * 25)
      m.vx += ((d && dx / d * v) - m.vx) * k; m.vy += ((d && dy / d * v) - m.vy) * k
    } else {
      const to = side ? this.theirs : this.target, dx = (to.x - x) * FOLLOW, dy = (to.y - y) * FOLLOW, v = Math.hypot(dx, dy), k = v > DASH ? DASH / v : 1
      m.vx = dx * k; m.vy = dy * k
    }
    m.x += m.vx * STEP; m.y += m.vy * STEP
    table.hold(side)
    if (!rival) { m.vx = (m.x - x) / STEP; m.vy = (m.y - y) / STEP } // pushing against the edge has no speed
  }

  /** A fumbled save is several touches, so those that follow quickly count as the first one. */
  private touch(side: Side, before: Body) {
    const { touched: t, time } = this, same = t?.side === side && time - t.at < FUMBLE
    this.touched = { side, at: time, saving: same ? t.saving : coming(before, side) }; this.bumps = 0
  }
  private serve(to: Side, first = false) {
    Object.assign(this.table.puck, { x: 0, y: to ? 0.3 : -0.3, vx: 0, vy: 0 })
    this.trail = [{ ...this.table.puck }]; this.half = to; this.still = 0; this.touched = undefined; this.bumps = 0
    this.news.push({ type: 'serve', to, first })
  }
  private goal(by: Side) {
    const { touched } = this
    this.score[by]++
    this.news.push({ type: 'goal', by, own: !!touched && touched.side !== by && !touched.saving, bumps: this.bumps })
    if (this.score[by] >= TO_WIN) { this.phase = 'over'; this.news.push({ type: 'over', winner: by }) }
    else { this.phase = 'goal'; this.wait = PAUSE; this.next = by ? 0 : 1 }
  }
  /** The puck can't stay in one half for more than seven seconds. */
  private watch() {
    const { y } = this.table.puck, half: Side = y ? (y > 0 ? 1 : 0) : this.half, was = this.still
    this.still = half === this.half ? was + STEP : 0; this.half = half
    if (was < NAG && this.still >= NAG) this.news.push({ type: 'nag', side: half })
    if (this.still <= STALL) return
    const to = half ? 0 : 1
    this.news.push({ type: 'handover', to }); this.serve(to)
  }
}

/** Whether the puck was already coming at this side. If it was, touching it was a save that went wrong, not an own goal. */
export const coming = (p: Body, side: Side) => p.vy * (side ? -1 : 1) < -0.15
