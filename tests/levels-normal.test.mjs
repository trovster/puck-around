import assert from 'node:assert/strict'
import { test } from 'node:test'
import { matches } from './bots.mjs'

const win = (you, them) => matches(you, them, false, 200)
test('beginners win on Easy and Medium, and Hard is hard', () => {
  const [easy, medium, hard] = ['easy', 'medium', 'hard'].map(level => win('casual', level))
  assert.ok(easy.win >= 90, `Easy ${easy.win}`); assert.ok(medium.win >= 90, `Medium ${medium.win}`); assert.ok(hard.win < 25, `Hard ${hard.win}`)
  for (const { minutes } of [easy, medium, hard]) assert.ok(minutes > 1.5 && minutes < 5, `${minutes} minutes`)
})
test('two equal players are even', () => { const { win: w } = win('casual', 'casual'); assert.ok(w >= 40 && w <= 60, `${w}`) })
