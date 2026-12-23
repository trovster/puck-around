/** Milliseconds on, off, on… like `navigator.vibrate`. A motor has no volume, so more time on feels stronger. */
export type Pattern = readonly number[]

/** iPhones only give short ticks. This many milliseconds apart, they run together into a buzz. */
const TICK = 26
/** A tick that waits longer than this for the finger to move is dropped. */
const LATE = 300
/** Pressing a button. */
const TAP = [20]
/** iOS lets a finger slide a switch once it has been down for 200 ms. */
const HOLD = 220
/** The size of the switch under a finger, in pixels. */
const SIZE = { width: 100, height: 20 }
const length = (pattern: Pattern) => pattern.reduce((a, b) => a + b, 0)

/**
 * Vibration for any game. Nothing in here is about this one, so copy the file as it is.
 *
 * Android has `navigator.vibrate`. iPhones don't, but they tick each time a finger slides over the middle of a switch
 * (`<input type="checkbox" switch>`, iOS 18). So each finger on a touch area gets an unseen switch, which jumps from one side of the
 * finger to the other whenever a tick is due. iOS only looks when the finger moves, however slightly, or lifts within 0.7 seconds
 * from about where it landed. A script can't flip the switch instead: from iOS 26.5 that's silent. So a perfectly still hold, the end of a
 * drag, or no finger at all, feels nothing.
 */
export class Haptics {
  private looping?: Pattern
  /** When the last pattern runs out. */
  private ends = 0
  /** When each tick is due, on an iPhone. */
  private ticks: number[] = []

  /**
   * `areas` are the elements that players hold. Each needs a `position`, and has to get its presses from pointer events: they bubble up
   * from the switch, which sits on top of whatever is in there.
   */
  constructor(...areas: HTMLElement[]) {
    for (const area of areas) if (this.switches) this.cover(area)
  }
  private get switches() { return !navigator.vibrate && navigator.maxTouchPoints > 0 && 'switch' in HTMLInputElement.prototype }

  /**
   * Makes a button tick when it's pressed. It needs a `position` too, and a `click` listener, which works as before. Submit buttons don't,
   * and nor does scrolling that starts on the button. If its words change, put them in a `<span>`, or the switch goes with the old ones.
   */
  button(button: HTMLElement) { if (this.switches) this.cover(button, true); else button.addEventListener('click', () => this.play(TAP)) }

  /** Plays once, over anything else. */
  play(pattern: Pattern) { this.looping = undefined; this.send(pattern) }
  /** Plays until it changes. Call it every frame, with nothing for silence. It lets `play` finish first. The pattern has to end with an off. */
  loop(pattern?: Pattern) {
    const running = performance.now() < this.ends
    if (running && (!this.looping || this.looping === pattern)) return
    if (pattern) { this.looping = pattern; this.send(Array<Pattern>(Math.ceil(1000 / length(pattern))).fill(pattern).flat()) }
    else if (running) this.stop()
  }
  stop() { this.ends = 0; this.ticks = []; navigator.vibrate?.(0) }

  private send(pattern: Pattern) {
    let at = performance.now()
    this.ends = at + length(pattern); this.ticks = []
    if (navigator.vibrate) { navigator.vibrate([...pattern]); return }
    pattern.forEach((ms, i) => { if (i % 2 === 0) for (let on = 0; on < ms; on += TICK) this.ticks.push(at + on); at += ms })
  }
  /** Whether it's time for a tick. */
  private due() {
    const now = performance.now()
    let due = false
    while (this.ticks[0]! <= now) due = now - this.ticks.shift()! < LATE || due
    return due
  }

  /** Covers an area or a button with a switch, for the next finger. */
  private cover(area: HTMLElement, button = false) {
    const input = document.createElement('input'), { style } = input
    input.type = 'checkbox'; input.tabIndex = -1; input.setAttribute('switch', ''); input.setAttribute('aria-hidden', 'true')
    style.cssText = 'position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; touch-action: none; -webkit-tap-highlight-color: transparent'
    let far = false, held = false, felt = false, start = 0
    const follow = (x: number) => {
      // If the finger was past the right end of the switch when the hold began, iOS never ticks for it. So a quick swipe left can't take it far.
      if (!held) x = Math.max(x, start - SIZE.width / 2)
      style.left = `${x - area.getBoundingClientRect().left - area.clientLeft - SIZE.width * (far ? 0.9 : 0.1)}px`
      void input.offsetWidth // iOS looks at where the switch is straight after this event, so it has to have moved.
    }
    input.addEventListener('touchstart', e => {
      this.cover(area, button)
      style.right = style.bottom = 'auto'; style.width = `${SIZE.width}px`; style.height = `${SIZE.height}px`; style.pointerEvents = 'none'
      follow(start = e.changedTouches[0]!.clientX)
      setTimeout(() => { held = true }, HOLD)
    }, { once: true })
    input.addEventListener('touchmove', e => {
      if (held && !button && this.due()) { far = !far; felt = true }
      follow(e.targetTouches[0]!.clientX)
    })
    const end = (e: TouchEvent) => {
      if (e.targetTouches.length) return
      const { clientX, clientY } = e.changedTouches[0]!
      // iOS makes this a click on the switch, with a tick. A button needs that, unless the finger slid off it. Elsewhere it's for something
      // that has only just happened, or a finger that was too quick or too still to feel the loop. Turning the switch off stops both.
      const click = e.type === 'touchend' && (button ? area.matches(':enabled') && area.contains(document.elementFromPoint(clientX, clientY)) : !(felt && this.looping) && this.due())
      if (!click) input.disabled = true
      else if (felt) input.checked = !input.checked // or iOS counts the ticks so far, and leaves this one out
      setTimeout(() => input.remove(), 0)
    }
    input.addEventListener('touchend', end); input.addEventListener('touchcancel', end)
    if (!button) input.addEventListener('click', e => e.stopPropagation())
    area.append(input)
  }
}
