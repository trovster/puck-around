import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mulberry32 } from '../src/sim/Noise.ts'
import { RIVALS } from '../src/sim/Rival.ts'
import { BUMPERS, CORNER, END, GOAL, HALF, MALLET, PUCK, RULES, Table } from '../src/sim/Table.ts'

const EPS = 1e-9, speed = p => Math.hypot(p.vx, p.vy)
/** Whether a circle is on the table: inside the rails and the rounded corners, or in the mouth of a goal. */
const inside = (o, size) => {
  const ax = Math.abs(o.x) - (HALF - CORNER), ay = Math.abs(o.y) - (END - CORNER)
  if (ax > 0 && ay > 0 && Math.hypot(ax, ay) > CORNER - size + EPS) return false
  return Math.abs(o.x) <= HALF - size + EPS && (Math.abs(o.y) <= END - size + EPS || Math.abs(o.x) < GOAL)
}

test('nothing passes through a rail, corner, mallet or bumper, and the puck keeps to its limit', () => {
  for (const crazy of [false, true]) {
    const random = mulberry32(crazy ? 2 : 1)
    for (let shot = 0; shot < 1500; shot++) {
      const t = new Table(crazy), a = random() * Math.PI * 2, v = t.cap * (0.3 + random() * 0.7)
      Object.assign(t.puck, { x: (random() - 0.5) * 0.8, y: (random() - 0.5) * 1.4, vx: Math.cos(a) * v, vy: Math.sin(a) * v })
      for (const [i, m] of t.mallets.entries()) { m.x = (random() - 0.5) * 0.8; m.y = (i ? 1 : -1) * (0.1 + random() * 0.7) }
      for (let i = 0; i < 360; i++) {
        if (t.step([]) !== undefined) break
        assert.ok(inside(t.puck, PUCK), `puck out at ${t.puck.x}, ${t.puck.y}`)
        assert.ok(speed(t.puck) <= t.cap + EPS)
        for (const m of t.mallets) assert.ok(inside(m, MALLET), 'mallet out')
        if (crazy) for (const b of BUMPERS) assert.ok(Math.hypot(t.puck.x - b.x, t.puck.y - b.y) > RULES.bump + PUCK - 0.06, 'inside a bumper')
      }
    }
  }
})
test('the puck slows down, and always scores or nearly stops', () => {
  const random = mulberry32(3)
  for (let shot = 0; shot < 200; shot++) {
    const t = new Table(), a = random() * Math.PI * 2
    for (const m of t.mallets) m.x = 0.4
    Object.assign(t.puck, { x: 0, y: 0, vx: Math.cos(a) * 3, vy: Math.sin(a) * 3 })
    let scored = false
    for (let i = 0; i < 120 * 20 && !scored; i++) scored = t.step([]) !== undefined
    assert.ok(scored || speed(t.puck) < 0.1)
  }
})
test('the puck comes out of every corner', () => {
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (let k = 0; k < 40; k++) {
    const t = new Table(); for (const m of t.mallets) m.x = 0
    Object.assign(t.puck, { x: sx * 0.2, y: sy * 0.6, vx: sx * (0.4 + k * 0.05), vy: sy * (2.4 - k * 0.05) })
    let gone = false
    for (let i = 0; i < 240 && !gone; i++) gone = t.step([]) !== undefined || i > 60 && Math.hypot(Math.abs(t.puck.x) - HALF, Math.abs(t.puck.y) - END) > 0.2
    assert.ok(gone, `stuck at ${t.puck.x}, ${t.puck.y}`)
  }
})
test('a bumper always sends the puck away faster, unless it is at the limit', () => {
  const random = mulberry32(4)
  let bumps = 0
  for (let shot = 0; shot < 600; shot++) {
    const t = new Table(true), a = random() * Math.PI * 2, v = 0.2 + random() * 3.8
    for (const m of t.mallets) m.x = 0
    Object.assign(t.puck, { x: 0.2, y: 0.25, vx: Math.cos(a) * v, vy: Math.sin(a) * v })
    for (let i = 0; i < 240; i++) {
      const before = speed(t.puck), contacts = []
      if (t.step(contacts) !== undefined) break
      if (contacts.length === 1 && contacts[0].type === 'bump') { bumps++; assert.ok(speed(t.puck) > before || speed(t.puck) > t.cap - 1e-6); assert.ok(speed(t.puck) >= RULES.least - 1e-6) }
    }
  }
  assert.ok(bumps > 300)
})
test('without Crazy mode there are no bumpers', () => {
  const t = new Table(), contacts = []
  Object.assign(t.puck, { x: 0.3, y: 0, vx: 2, vy: 0 })
  for (let i = 0; i < 60; i++) t.step(contacts)
  assert.deepEqual([...new Set(contacts.map(c => c.type))], ['rail'])
})
test('a goal counts for the side that scored it, and a post keeps the puck out', () => {
  const shoot = (x, vy) => { const t = new Table(); for (const m of t.mallets) m.x = -0.4; Object.assign(t.puck, { x, y: Math.sign(vy) * 0.6, vx: 0, vy }); for (let i = 0; i < 60; i++) { const by = t.step([]); if (by !== undefined) return by } }
  assert.equal(shoot(0, 2), 0); assert.equal(shoot(0, -2), 1); assert.equal(shoot(0.14, 2), 0)
  assert.equal(shoot(GOAL + 0.01, 2), undefined); assert.equal(shoot(0.3, 2), undefined)
})
test('a mallet can pin the puck, but never overlaps it', () => {
  const t = new Table(), [m] = t.mallets
  Object.assign(t.puck, { x: 0.45, y: -0.5, vx: 0, vy: 0 })
  m.x = 0.2; m.y = -0.5
  for (let i = 0; i < 200; i++) { m.vx = 2; m.x += m.vx / 120; t.hold(0); t.step([]); assert.ok(Math.hypot(m.x - t.puck.x, m.y - t.puck.y) > PUCK + MALLET - 1e-6) }
})

test('Easy has the same opponent as Medium, and a slower puck', () => {
  const { name, line, pace, ...easy } = RIVALS.easy, { name: n, line: l, pace: normal, ...medium } = RIVALS.medium
  assert.deepEqual(easy, medium); assert.equal(normal, 1); assert.ok(pace < 0.8)
  const top = pace => { // hit it as hard as you can, up the middle
    const t = new Table(false, pace); Object.assign(t.puck, { x: 0, y: -0.3 }); Object.assign(t.mallets[0], { x: 0, y: -0.44, vy: 9 })
    for (let i = 0; i < 4; i++) { t.mallets[0].y += 9 / 120; t.step([]) }
    return speed(t.puck)
  }
  assert.ok(Math.abs(top(pace) / top(1) - pace) < 0.02, `${top(pace)} and ${top(1)}`)
})
