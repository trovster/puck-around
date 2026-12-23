import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { modules } from './harness.mjs'

const kept = new Map()
globalThis.localStorage = { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)) }
const { server, result: [S, { SURFACES, isOpen, nextLock, unlockedBy }] } = await modules(['Storage', 'sim/Surfaces'])
after(() => server.close())
const open = wins => SURFACES.filter(s => isOpen(s, wins)).length

test('four tables are open, and wins 2, 4 and 6 each unlock one more', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 99].map(open), [4, 4, 5, 5, 6, 6, 7, 7, 7])
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map(w => unlockedBy(w)?.id), [undefined, undefined, 'carpet', undefined, 'curtains', undefined, 'leopard', undefined])
  assert.deepEqual(nextLock(0), { surface: SURFACES[4], togo: 2 }); assert.equal(nextLock(3).togo, 1); assert.equal(nextLock(6), undefined)
})
test('it starts on Ice, on Easy, and remembers what you choose', () => {
  assert.deepEqual([S.readWins(), S.readLevel(), S.readTable(0).id, S.readCrazy(), S.readMuted()], [0, 'easy', 'ice', false, false])
  S.saveWins(3); S.saveLevel('hard'); S.saveTable(SURFACES[4]); S.saveCrazy(true); S.saveMuted(true)
  assert.deepEqual([S.readWins(), S.readLevel(), S.readTable(3).id, S.readCrazy(), S.readMuted()], [3, 'hard', 'carpet', true, true])
})
test('nonsense starts again, and a locked table falls back to Ice', () => {
  for (const bad of ['{', 'null', '-5', 'NaN', 'Infinity', '', '2.5']) {
    for (const key of ['wins', 'level', 'table']) kept.set(`puck-around:${key}`, bad)
    assert.deepEqual([S.readWins(), S.readLevel(), S.readTable(0).id], [0, 'easy', 'ice'], bad)
  }
  S.saveTable(SURFACES[6]); assert.equal(S.readTable(5).id, 'ice'); assert.equal(S.readTable(6).id, 'leopard')
})
