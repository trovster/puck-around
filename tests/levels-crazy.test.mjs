import assert from 'node:assert/strict'
import { test } from 'node:test'
import { matches } from './bots.mjs'

const win = (you, them) => matches(you, them, true, 200)
test('Crazy mode gives a beginner a chance against Hard, and halves a match', () => {
  const hard = win('casual', 'hard')
  assert.ok(hard.win > 20 && hard.win < 50, `${hard.win}`); assert.ok(hard.minutes < 2.2, `${hard.minutes} minutes`)
})
test('two equal players are even', () => { const { win: w } = win('casual', 'casual'); assert.ok(w >= 40 && w <= 60, `${w}`) })
