// Two stand-ins for people, and whole matches between any two players.
// `node tests/bots.mjs [matches]` prints how every level plays: use it after changing a number in src/sim.
import { execFile } from 'node:child_process'
import { availableParallelism } from 'node:os'
import { Match } from '../src/sim/Match.ts'
import { mulberry32 } from '../src/sim/Noise.ts'
import { RIVALS } from '../src/sim/Rival.ts'
import { STEP } from '../src/sim/Table.ts'

export const PLAYERS = {
  ...RIVALS,
  /** Ordinary reactions. */
  casual: { late: 0.26, speed: 2.4, strike: 1.5, miss: 0.075, bank: 0.3 },
  /** Quicker, with a steadier aim. */
  good: { late: 0.2, speed: 3, strike: 2, miss: 0.045, bank: 0.7 },
}

/** Plays one match to the end. `each` sees every step. */
export function match(you, them, seed, crazy = false, each) {
  const m = new Match([PLAYERS[you], PLAYERS[them]], mulberry32(seed), { crazy, pace: PLAYERS[them].pace }), count = { hit: 0, rail: 0, bump: 0, goal: 0, own: 0, handover: 0, nag: 0, serve: 0, over: 0 }
  while (m.phase !== 'over' && m.time < 1800) { const events = m.step(); for (const e of events) { count[e.type]++; if (e.own) count.own++ } each?.(m, events) }
  return { won: m.score[0] > m.score[1], score: m.score, time: m.time, finished: m.phase === 'over', ...count }
}
export function matches(you, them, crazy, n, from = 0) {
  const t = { you, them, crazy, win: 0, minutes: 0, longest: 0, own: 0, hits: 0, bumps: 0, handovers: 0, unfinished: 0 }
  let goals = 0
  for (let i = from; i < from + n; i++) {
    const r = match(you, them, i * 7919 + 1, crazy)
    goals += r.goal; t.win += r.won / n * 100; t.minutes += r.time / 60 / n; t.longest = Math.max(t.longest, r.time / 60); t.own += r.own; t.hits += r.hit; t.bumps += r.bump; t.handovers += r.handover / n; t.unfinished += !r.finished
  }
  for (const k of ['own', 'hits', 'bumps']) t[k] /= goals
  return t
}

if (process.argv[1]?.endsWith('bots.mjs')) {
  const [n = '300', job] = process.argv.slice(2)
  if (job) console.log(JSON.stringify(matches(...JSON.parse(job), +n)))
  else {
    const jobs = [false, true].flatMap(crazy => [...['casual', 'good'].flatMap(you => ['easy', 'medium', 'hard'].map(them => [you, them, crazy])), ['casual', 'casual', crazy]]), rows = []
    const work = async () => { for (let i; (i = jobs.findIndex(Boolean)) >= 0;) { const j = jobs[i]; jobs[i] = null; rows[i] = JSON.parse(await new Promise((ok, no) => execFile(process.execPath, [process.argv[1], n, JSON.stringify(j)], (e, out) => e ? no(e) : ok(out)))) } }
    await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 2) }, work))
    console.table(rows.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(k === 'win' ? 0 : 2) : v]))))
  }
}
