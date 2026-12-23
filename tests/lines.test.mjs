import assert from 'node:assert/strict'
import test from 'node:test'
import { LINES, aboutGoal, punchline, remark } from '../src/lines.ts'

test('it never makes the same remark twice running', () => {
  for (const when of Object.keys(LINES).filter(w => LINES[w].length > 1)) {
    let last
    for (let i = 0; i < 200; i++) { const line = remark(when); assert.notEqual(line, last, when); last = line }
  }
})
test('it remarks on the oddest thing about a goal', () => {
  const goal = (by, score, { own = false, bumps = 0 } = {}) => aboutGoal({ by, own, bumps }, score)
  assert.equal(goal(0, [1, 0]), 'score'); assert.equal(goal(1, [0, 1]), 'concede')
  assert.equal(goal(1, [0, 1], { own: true }), 'own'); assert.equal(goal(0, [1, 0], { own: true }), 'theirOwn')
  assert.equal(goal(0, [2, 1], { bumps: 3 }), 'bumpers'); assert.equal(goal(1, [2, 3], { bumps: 4 }), 'theirBumpers')
  assert.equal(goal(0, [6, 2]), 'point'); assert.equal(goal(1, [2, 6]), 'theirPoint')
  assert.equal(goal(0, [5, 1]), 'ahead'); assert.equal(goal(1, [0, 4]), 'behind')
  assert.equal(goal(1, [6, 6], { own: true }), 'sixAll')
})
test('the result is the punchline', () => {
  assert.equal(punchline([7, 3]), 'They found out.'); assert.equal(punchline([3, 7]), 'You found out.')
  assert.equal(punchline([7, 0]), 'They found out quickly.'); assert.equal(punchline([0, 7]), 'You found out quickly.')
})
