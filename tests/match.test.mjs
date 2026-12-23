import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Match, STALL, TO_WIN } from '../src/sim/Match.ts'
import { mulberry32 } from '../src/sim/Noise.ts'
import { RIVALS } from '../src/sim/Rival.ts'
import { STEP } from '../src/sim/Table.ts'
import { PLAYERS, match } from './bots.mjs'

/** A match that nobody plays, so that a test can move the puck itself. */
const alone = options => { const m = new Match([undefined, { ...RIVALS.easy, speed: 0, strike: 0 }], mulberry32(1), options); m.target.x = 0.4; m.table.mallets[1].x = 0.4; for (let i = 0; i < 60; i++) m.step(); return m }
const run = (m, seconds, until) => { const all = []; for (let t = 0; t < seconds; t += STEP) { const events = m.step(); all.push(...events); if (until && events.some(e => e.type === until)) break } return all }

test('the first to seven wins, and whoever let one in gets the puck', () => {
  const m = alone(); let goals = 0
  while (m.phase !== 'over') {
    Object.assign(m.table.puck, { x: 0, y: 0.5, vx: 0, vy: 2.5 })
    const goal = run(m, 2, 'goal').find(e => e.type === 'goal'); assert.equal(goal.by, 0); goals++
    if (m.phase === 'goal') { assert.equal(run(m, 3, 'serve').at(-1).to, 1); assert.ok(m.table.puck.y > 0) }
  }
  assert.equal(goals, TO_WIN); assert.deepEqual(m.score, [7, 0])
  assert.equal(run(m, 3).length, 0, 'nothing happens afterwards')
})
test('seven seconds in one half, then it is theirs', () => {
  const m = alone(), t = m.time, events = run(m, STALL + 1, 'handover')
  assert.ok(events.some(e => e.type === 'nag')); assert.equal(events.find(e => e.type === 'handover').to, 1)
  assert.ok(m.time - t < STALL); assert.ok(m.table.puck.y > 0)
})
test('an own goal is one that was not already coming at you', () => {
  // Pushed backwards into your own goal, from standing still.
  const own = alone(); Object.assign(own.table.puck, { x: 0, y: -0.6, vx: 0, vy: 0 }); Object.assign(own.table.mallets[0], { x: 0, y: -0.4 }); own.target.x = 0; own.target.y = -0.8
  assert.equal(run(own, 2, 'goal').at(-1).own, true)
  // A shot that goes in off your mallet, however many touches it takes.
  const save = alone(); Object.assign(save.table.mallets[0], { x: 0.12, y: -0.7 }); Object.assign(save.target, { x: 0.12, y: -0.7 }); Object.assign(save.table.puck, { x: 0, y: -0.2, vx: 0, vy: -2.6 })
  const events = run(save, 2, 'goal')
  assert.ok(events.some(e => e.type === 'hit')); assert.equal(events.at(-1).own, false)
  const clean = alone(); Object.assign(clean.table.puck, { x: 0, y: -0.2, vx: 0, vy: -2.6 }); assert.equal(run(clean, 2, 'goal').at(-1).own, false)
})
test('a goal knows how many bumpers it came off', () => {
  let most = 0
  for (let seed = 0; seed < 8; seed++) match('medium', 'medium', seed, true, (_, events) => { for (const e of events) if (e.type === 'goal') most = Math.max(most, e.bumps) })
  assert.ok(most >= 3)
})
test('your mallet follows your finger, and stays on your half', () => {
  const m = alone(); Object.assign(m.target, { x: -0.3, y: -0.3 }); run(m, 0.12)
  const [you] = m.table.mallets
  assert.ok(Math.hypot(you.x + 0.3, you.y + 0.3) < 0.03, 'there in an eighth of a second')
  Object.assign(m.target, { x: 0, y: 0.8 }); run(m, 0.5); assert.ok(you.y <= -0.08 + 1e-9)
  assert.ok(Math.abs(you.vy) < 1e-6, 'and pushing against the edge has no speed')
})
test('200 matches between random players all finish, with no invalid numbers', () => {
  const random = mulberry32(9), names = Object.keys(PLAYERS)
  for (let i = 0; i < 200; i++) {
    const pick = () => names[Math.floor(random() * names.length)]
    const r = match(pick(), pick(), i, random() < 0.5, m => { const { x, y, vx, vy } = m.table.puck; if (!Number.isFinite(x + y + vx + vy)) assert.fail('not a number') })
    assert.ok(r.finished, `match ${i}`); assert.equal(Math.max(...r.score), TO_WIN)
  }
})
