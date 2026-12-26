import { Match } from './Match.ts'
import type { Event } from './Match.ts'
import type { Side } from './Table.ts'

/** Steps of the guest's mallet that can wait to be played before the host hurries through them, and that the guest plays on alone. */
const LATE = 8
const ALONE = 60
const still = () => 0

/**
 * Two people on two devices. Each has a match with themselves at the bottom. The host's is the real one: the guest sends where
 * they want their mallet at every step, and the host reports back what came of it.
 */
export class Host extends Match {
  private queue: { n: number; x: number; y: number }[] = []
  private heard = 0
  private used = 0
  private steps = 0
  constructor(crazy: boolean) { super([undefined, undefined], still, { crazy }) }

  step() {
    this.steps++
    do {
      const next = this.queue.shift()
      if (next) { this.used = next.n; this.theirs.x = next.x; this.theirs.y = next.y }
    } while (this.queue.length > LATE)
    return super.step()
  }
  /** What the guest wished for: the number of the first step, then x and y for each. They repeat themselves, in case some of it was lost. */
  hear([first, ...at]: number[]) {
    if (!Number.isSafeInteger(first) || !at.every(Number.isFinite)) return
    for (let i = 0; i + 1 < at.length; i += 2) { const n = first + i / 2; if (n > this.heard) { this.heard = n; this.queue.push({ n, x: at[i], y: at[i + 1] }) } }
  }
  /** For the guest: how many steps this is, the last of theirs that it used, and how things stand. */
  get latest() { return [this.steps, this.used, ...this.report] }
}

/**
 * The guest's copy. It moves their mallet at once and guesses the rest, so that nothing feels late. When the host's news comes,
 * which is a little old by then, it starts again from there and replays what the host hasn't seen yet.
 */
export class Guest extends Match {
  private wished: { x: number; y: number }[] = []
  private first = 1
  private seen = 0
  constructor(crazy: boolean) { super([undefined, undefined], still, { crazy }) }

  /** Only the host knows about goals, serves and their own hits. The rest shouldn't wait. */
  step(): Event[] {
    if (this.wished.length >= ALONE) return [] // the host has gone quiet
    this.wished.push({ ...this.target })
    return super.step().filter(guessed)
  }
  /** Returns whether anything changed. News can arrive in the wrong order, and only the latest matters. */
  hear([steps, used, ...report]: number[]) {
    if (!(steps > this.seen) || !Number.isSafeInteger(used) || !this.follow(report)) return false
    const { target, wished } = this, now = { ...target }
    this.seen = steps
    wished.splice(0, used - this.first + 1); this.first = Math.max(this.first, used + 1)
    for (const wish of wished) { Object.assign(target, wish); super.step() }
    Object.assign(target, now)
    return true
  }
  /** For the host: every step that it hasn't used yet. */
  get wishes() { return [this.first, ...this.wished.flatMap(({ x, y }) => [-x, -y])] }
}

/** What the guest works out for themselves: rails, bumpers and their own hits. */
const guessed = (e: Event) => e.type === 'rail' || e.type === 'bump' || e.type === 'hit' && !e.side
const other = (side: Side): Side => side ? 0 : 1
/** What the host has to tell the guest about, from the guest's end. */
export const tell = (events: Event[]) => events.flatMap((e): Event[] => {
  switch (e.type) {
    case 'hit': return e.side ? [] : [{ ...e, side: 1, x: -e.x, y: -e.y, nx: -e.nx, ny: -e.ny }]
    case 'goal': return [{ ...e, by: other(e.by) }]
    case 'over': return [{ ...e, winner: other(e.winner) }]
    case 'nag': return [{ ...e, side: other(e.side) }]
    case 'serve': case 'handover': return [{ ...e, to: other(e.to) }]
    default: return []
  }
})
