import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Guest, Host, tell } from '../src/sim/Duel.ts'
import { TO_WIN } from '../src/sim/Match.ts'
import { mulberry32 } from '../src/sim/Noise.ts'
import { Rival } from '../src/sim/Rival.ts'
import { STEP } from '../src/sim/Table.ts'
import { PLAYERS } from './bots.mjs'

/** Somebody moving a finger: they see their own screen, and move their target as fast as a person can. */
function person(match, random) {
  const brain = new Rival(PLAYERS.good, random)
  return () => {
    const { table: { mallets: [me], puck }, target } = match, want = brain.think(me, puck), dx = want.x - target.x, dy = want.y - target.y, d = Math.hypot(dx, dy), k = d ? Math.min(1, want.v * STEP / d) : 0
    target.x += dx * k; target.y += dy * k
  }
}
/** Two devices, with a network between them that is late, uneven and loses things. Times are in steps. */
function duel({ seed = 1, crazy = false, late = 3, uneven = 3, lost = 0.03, frames = [2, 2] }) {
  const random = mulberry32(seed), host = new Host(crazy), guest = new Guest(crazy), play = [person(host, mulberry32(seed + 1)), person(guest, mulberry32(seed + 2))]
  let post = [], sure = 0, now = 0
  const send = (act, safe) => {
    let at = now + late + random() * uneven
    if (safe) sure = at = Math.max(at, sure); else if (random() < lost) return
    post.push({ at, act })
  }
  const log = { hosts: [], guests: [], jumps: [], own: [], longest: 0 }
  for (; now < 120 * 900 && !log.guests.some(e => e.type === 'over'); now++) {
    const due = post.filter(p => p.at <= now).sort((a, b) => a.at - b.at); post = post.filter(p => p.at > now); for (const p of due) p.act()
    if (now % frames[0] === 0) {
      const news = []
      for (let i = 0; i < frames[0]; i++) { play[0](); const events = host.step(); news.push(...tell(events)); log.hosts.push(...events) }
      const { latest } = host
      send(() => {
        const { puck, mallets: [me] } = guest.table, was = { ...puck }, mine = { ...me }, { phase } = guest
        if (guest.hear(latest) && phase === 'play' && guest.phase === 'play' && !news.some(e => e.type === 'serve')) { log.jumps.push(Math.hypot(puck.x - was.x, puck.y - was.y)); log.own.push(Math.hypot(me.x - mine.x, me.y - mine.y)) }
        log.guests.push(...news)
      }, news.length)
    }
    if (now % frames[1] === 0) {
      for (let i = 0; i < frames[1]; i++) { play[1](); guest.step() }
      const { wishes } = guest; log.longest = Math.max(log.longest, wishes.length)
      send(() => host.hear(wishes))
    }
  }
  return { host, guest, ...log }
}
const average = a => a.reduce((x, y) => x + y, 0) / a.length, share = (a, over) => a.filter(v => v > over).length / a.length

test('both devices agree on every goal and on who won, from their own ends', () => {
  let wins = 0
  for (let seed = 1; seed <= 24; seed++) {
    const d = duel({ seed, crazy: seed % 2 === 0, frames: [[2, 2], [1, 2], [2, 4]][seed % 3] }), goals = whose => d[whose].filter(e => e.type === 'goal').map(e => e.by)
    assert.equal(d.host.phase, 'over', `seed ${seed}`); assert.equal(Math.max(...d.host.score), TO_WIN)
    assert.deepEqual([...d.guest.score].reverse(), d.host.score); assert.deepEqual(goals('guests').map(by => 1 - by), goals('hosts'))
    assert.equal(d.guest.phase, 'over'); if (d.host.score[0] === TO_WIN) wins++
  }
  assert.ok(wins > 3 && wins < 21, `neither end is much better: the host won ${wins} of 24`)
})
test('the guest’s mallet never lags, and the puck is hardly ever put right', () => {
  const { jumps, own, longest } = duel({ seed: 5 })
  assert.ok(average(own) < 0.002, `mallet: ${average(own)}`); assert.ok(average(jumps) < 0.01, `puck: ${average(jumps)}`); assert.ok(share(jumps, 0.1) < 0.02, `jumps: ${share(jumps, 0.1)}`)
  assert.ok(longest < 60, 'and only what the host might not have is sent again')
})
test('a bad connection is still a fair match', () => {
  const d = duel({ seed: 3, late: 12, uneven: 14, lost: 0.2 })
  assert.equal(d.host.phase, 'over'); assert.deepEqual([...d.guest.score].reverse(), d.host.score)
  assert.ok(average(d.own) < 0.01, `mallet: ${average(d.own)}`)
})
test('a guest waits for a host that has gone quiet, and carries on when it is back', () => {
  const host = new Host(false), guest = new Guest(false)
  for (let i = 0; i < 1000; i++) guest.step()
  assert.ok(guest.time < 1); assert.equal(guest.wishes.length, 1 + 60 * 2)
  host.hear(guest.wishes); for (let i = 0; i < 80; i++) host.step()
  assert.ok(guest.hear(host.latest)); const t = guest.time; guest.step(); assert.ok(guest.time > t)
})
test('messages that make no sense, or are old, change nothing', () => {
  const host = new Host(false), guest = new Guest(false)
  host.step(); const old = host.latest; host.step(); assert.ok(guest.hear(host.latest))
  const before = JSON.stringify(guest.report)
  for (const bad of [[], [1], old, [9, 0, ...Array(20).fill(0)], [9, 0, ...Array(21).fill(NaN)], [NaN, 0, ...Array(21).fill(0)], [9, 0.5, ...Array(21).fill(0)]]) assert.equal(guest.hear(bad), false, JSON.stringify(bad))
  assert.equal(JSON.stringify(guest.report), before)
  for (const bad of [[], [1], [NaN, 0, 0], [1, NaN, 0], [1, 0]]) host.hear(bad)
  host.step(); assert.ok(host.report.every(Number.isFinite)); assert.deepEqual(host.theirs, { x: 0, y: 0.66 })
  // Numbers that are far too big can't break the score.
  guest.hear([9, 0, ...Array(21).fill(1e9)]); assert.deepEqual(guest.score, [TO_WIN, TO_WIN])
})
