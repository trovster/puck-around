interface Does {
  /** A finger moved this many pixels, or the mouse is now here. */
  drag: (dx: number, dy: number) => void; point: (x: number, y: number) => void
  pause: () => void; mute: () => void; touched: () => void
}
const KEYS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0], ArrowUp: [0, 1], KeyW: [0, 1], ArrowDown: [0, -1], KeyS: [0, -1] }

/** Fingers, the mouse and the keyboard. */
export class Input {
  private held = new Set<string>()
  private finger?: { id: number; x: number; y: number }
  private controller = new AbortController()

  constructor(surface: HTMLElement, on: Does) {
    const { signal } = this.controller
    surface.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') { on.touched(); this.finger = { id: e.pointerId, x: e.clientX, y: e.clientY } } }, { signal })
    addEventListener('pointermove', e => {
      if (e.pointerType === 'mouse') { on.point(e.clientX, e.clientY); return }
      const f = this.finger
      if (f?.id !== e.pointerId) return
      on.drag(e.clientX - f.x, e.clientY - f.y); f.x = e.clientX; f.y = e.clientY
    }, { signal })
    const up = (e: PointerEvent) => { if (this.finger?.id === e.pointerId) this.finger = undefined }
    addEventListener('pointerup', up, { signal }); addEventListener('pointercancel', up, { signal })
    addEventListener('keydown', e => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.code === 'KeyP' || e.code === 'Escape') { if (!e.repeat) on.pause() } else if (e.code === 'KeyM') { if (!e.repeat) on.mute() } else if (KEYS[e.code]) this.held.add(e.code)
    }, { signal })
    addEventListener('keyup', e => this.held.delete(e.code), { signal })
    addEventListener('contextmenu', e => e.preventDefault(), { signal })
  }
  /** Which way the keys push, on the screen. */
  get push() { let x = 0, y = 0; for (const k of this.held) { x += KEYS[k]![0]; y += KEYS[k]![1] } const d = Math.hypot(x, y) || 1; return { x: x / d, y: y / d } }
  clear() { this.held.clear(); this.finger = undefined }
  dispose() { this.controller.abort() }
}
