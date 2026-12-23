import assert from 'node:assert/strict'
import { after, beforeEach, describe, mock, test } from 'node:test'
import { modules } from './harness.mjs'

const { server, result: [{ Haptics }] } = await modules(['Haptics'])
after(() => server.close())
let now
mock.method(performance, 'now', () => now)
const length = p => p.reduce((a, b) => a + b), BURN = [25, 25], NUDGE = [15, 65], CRASH = [300, 50, 140]

describe('a phone with navigator.vibrate', () => {
  let sent, haptics
  beforeEach(() => { now = 1000; sent = []; navigator.vibrate = p => sent.push(p); haptics = new Haptics() })
  test('a loop is sent once, again when it runs out, and stops when let go', () => {
    haptics.loop(BURN); haptics.loop(BURN)
    assert.equal(sent.length, 1)
    now += length(sent[0]); haptics.loop(BURN); haptics.loop(NUDGE)
    assert.equal(sent.length, 3)
    haptics.loop(); haptics.loop()
    assert.deepEqual(sent.slice(3), [0])
  })
  test('a button is felt when it is pressed', () => {
    const button = new EventTarget(); haptics.button(button); button.dispatchEvent(new Event('click'))
    assert.equal(sent.length, 1)
  })
  test('a loop waits for a single pattern to finish', () => {
    haptics.loop(BURN); haptics.play(CRASH); haptics.loop(BURN); haptics.loop()
    assert.deepEqual(sent.slice(1), [CRASH])
    now += length(CRASH); haptics.loop()
    assert.equal(sent.length, 2)
    haptics.loop(BURN)
    assert.equal(sent.length, 3)
  })
})

describe('an iPhone', () => {
  // A stand-in for WebKit's switch: once held, it ticks when a moving finger is on the other side of its middle. But not if the finger landed
  // beyond its right end, going by where the switch is after 200 ms.
  const X = 200, WIDTH = 100
  let area, ticks, enabled
  class Switch extends EventTarget {
    style = {}; disabled = false; right = false; landed = 0
    setAttribute() {} remove() { area.splice(area.indexOf(this), 1) }
    send(type, fingers = [{ clientX: X }], clientX = X) { this.dispatchEvent(Object.assign(new Event(type), { changedTouches: [{ clientX }], targetTouches: fingers })) }
    at(x) { return x - parseFloat(this.style.left) }
    start() { this.send('touchstart'); setTimeout(() => { this.landed = this.at(X) }, 200) }
    move(x = X) { this.send('touchmove', [{ clientX: x }]); const right = this.at(x) > WIDTH / 2; if (right !== this.right && this.landed < 80) { this.right = right; ticks++ } }
  }
  const wait = ms => { now += ms; mock.timers.tick(ms) }
  let haptics
  beforeEach(t => {
    now = 1000; ticks = 0; enabled = true; navigator.vibrate = undefined
    Object.defineProperty(navigator, 'maxTouchPoints', { value: 5, configurable: true })
    globalThis.HTMLInputElement = class { get switch() { return true } }
    globalThis.document = { createElement: () => new Switch(), elementFromPoint: x => x === X }
    area = Object.assign([], { append: s => area.push(s), contains: on => on, matches: () => enabled, getBoundingClientRect: () => ({ left: 0 }), clientLeft: 0 })
    mock.timers.reset(); mock.timers.enable({ apis: ['setTimeout'] })
    haptics = new Haptics(area)
  })
  /** Holds a finger for a second, moving at 60 Hz. */
  const hold = pattern => { const s = area.at(-1); s.send('touchstart'); wait(250); ticks = 0; for (let i = 0; i < 60; i++) { wait(1000 / 60); haptics.loop(pattern); s.move() } return s }

  test('a held finger feels each pattern, stronger with more time on, and nothing without one', () => {
    const [burn, nudge, both] = [BURN, NUDGE, [40, 15]].map(p => { hold(p); return ticks })
    assert.ok(nudge > 8 && nudge < burn && burn < both, `${nudge}, ${burn}, ${both}`)
    haptics.stop(); hold()
    assert.equal(ticks, 0)
  })
  test('a finger that sets off at once is felt, whichever way it goes', () => {
    for (const way of [-1, 1]) {
      const s = area.at(-1); s.start(); haptics.play([10]); ticks = 0
      for (let i = 1; i <= 25; i++) { wait(10); s.move(X + way * i * 8) }
      assert.equal(ticks, 1, `${way}`)
    }
  })
  test('a tick that nobody could feel in time is dropped', () => {
    const s = area.at(-1); s.send('touchstart'); wait(250)
    haptics.play([20]); wait(500); s.move()
    assert.equal(ticks, 0)
  })
  test('every finger gets its own switch, and it goes when the finger does', () => {
    const [first] = area; first.send('touchstart'); area[1].send('touchstart')
    assert.equal(area.length, 3)
    first.send('touchend', []); wait(1)
    assert.equal(area.length, 2); assert.ok(!area.includes(first))
  })
  test('letting go ticks if there was something to feel, and it was too quick or too still to feel it', () => {
    const press = (ms, pattern, move, last) => { const s = area.at(-1); s.send('touchstart'); wait(ms); haptics.loop(pattern); if (move) s.move(); if (last) haptics.play(last); s.send('touchend', []); wait(1); return !s.disabled }
    assert.equal(press(80, NUDGE), true, 'quick'); assert.equal(press(400, BURN), true, 'still')
    assert.equal(press(400, BURN, true), false, 'already felt'); assert.equal(press(400, BURN, true, CRASH), true, 'something new')
    haptics.stop(); assert.equal(press(80), false, 'nothing to feel')
  })
  test('a button is clicked with a tick, unless the finger slides off or iOS takes over', () => {
    area.length = 0; haptics.button(area)
    const press = (type, x) => { const s = area.at(-1); s.send('touchstart'); wait(400); haptics.play(CRASH); s.move(); s.send(type, [], x); wait(1); return !s.disabled }
    enabled = false; assert.equal(press('touchend', X), false, 'disabled'); enabled = true
    assert.equal(press('touchend', X), true); assert.equal(press('touchend', X + 500), false); assert.equal(press('touchcancel', X), false)
    assert.equal(ticks, 0, 'moving on a button never flips the switch, which would lose the click')
  })
})
