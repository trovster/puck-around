import { generate } from 'lean-qr'
import { LoadingManager } from 'three'
import { Haptics } from '../Haptics.ts'
import { Input } from '../Input.ts'
import { Link } from '../Link.ts'
import { Sound } from '../Sound.ts'
import { readCrazy, readLevel, readMuted, readTable, readWins, saveCrazy, saveLevel, saveMuted, saveTable, saveWins } from '../Storage.ts'
import { MEETING, aboutGoal, punchline, remark } from '../lines.ts'
import type { When } from '../lines.ts'
import { Guest, Host, tell } from '../sim/Duel.ts'
import { Match, TO_WIN } from '../sim/Match.ts'
import type { Event } from '../sim/Match.ts'
import { clamp, lerp, mulberry32, smooth } from '../sim/Noise.ts'
import { HOME, LEVELS, RIVALS } from '../sim/Rival.ts'
import type { Level } from '../sim/Rival.ts'
import { SURFACES, isOpen, nextLock, unlockedBy } from '../sim/Surfaces.ts'
import type { Surface } from '../sim/Surfaces.ts'
import { END, HALF, MALLET, STEP } from '../sim/Table.ts'
import type { Side } from '../sim/Table.ts'
import { paint } from './Cloths.ts'
import { Effects } from './Effects.ts'
import { loadFabrics } from './Fabric.ts'
import { BLUE, MalletView, Puck, RED } from './Pieces.ts'
import { MOUTH, RAIL, Stage } from './Stage.ts'
import { TableView } from './TableView.ts'
import { Whip, above } from './Whip.ts'

type State = 'title' | 'meeting' | 'playing' | 'paused' | 'results'
/** What two devices say to each other, one at a time. `start` numbers the match, so that nothing is mistaken for the next one. */
type Message = Partial<{ start: number; table: string; crazy: boolean; events: Event[]; latest: number[]; pause: boolean; again: true }>
const IDS = ['levels', 'level-line', 'tables', 'table-line', 'crazy', 'go', 'pause', 'remark', 'hint', 'status', 'end', 'verdict', 'yours', 'theirs', 'news', 'again', 'use', 'home', 'resume', 'leave', 'mute', 'hud', 'multiplayer', 'meeting-title', 'meeting-line', 'meeting-leave', 'code'] as const
/** Vibration: milliseconds on, off, on… */
const FEEL = { goal: [60, 60, 30], against: [160, 40, 60], bump: [25] }
/** How fast the arrow keys move your mallet, in table widths a second, and how long they take to get there. */
const KEYS = { speed: 2.5, rise: 0.22 }
/** Seconds from the last goal to the results. */
const SINK = 1.35
const plural = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`

export class Game {
  static async create(app: HTMLElement, progress: (part: number) => void, ready: () => void) {
    const manager = new LoadingManager()
    const loaded = new Promise<void>((done, fail) => {
      manager.onProgress = (_, now, all) => progress(now / all * 0.9)
      manager.onLoad = done; manager.onError = url => fail(new Error(`Couldn't load ${url}`))
    })
    loadFabrics(manager)
    await Promise.all([loaded, document.fonts.load('900 36px "Fraunces Variable"')])
    const game = new Game(app)
    await game.stage.renderer.compileAsync(game.stage.scene, game.stage.camera)
    progress(1); game.start(ready)
    return game
  }

  readonly stage: Stage
  readonly input: Input
  match!: Match
  table = new TableView()
  private app: HTMLElement
  private effects = new Effects()
  private whip = new Whip()
  private puck = new Puck()
  private blue = new MalletView(BLUE)
  private red = new MalletView(RED)
  /** Yours, then theirs. Whoever joins somebody else's match is red, so that each colour is the same person on both screens. */
  private mallets = [this.blue, this.red]
  private sound?: Sound
  private haptics: Haptics
  private options = new URLSearchParams(location.search)
  private calm = matchMedia('(prefers-reduced-motion: reduce)')
  private state: State = 'title'
  private wins = readWins()
  private level = readLevel()
  private surface = readTable(this.wins)
  private crazy = readCrazy()
  private muted = readMuted()

  /** The other person's device, and which match with them this is. */
  private link?: Link
  private round = 0
  private telling: Event[] = []
  /** How far things are drawn from where they are, after news from the host has moved them. It soon wears off. */
  private drift = [0, 0, 0, 0, 0, 0]

  /** Where everything was a step ago, to draw between steps. */
  private was = [0, 0, 0, 0, 0, 0]
  private owed = 0
  private time = 0
  private last = 0
  private aim = { x: 0, y: HOME, fromX: 0, fromY: HOME }
  private keyed = 0
  /** 0 on the opening screen to 1 in play. */
  private pull = 0
  private jolt = 0
  /** The puck falling into a goal, and being dropped back on the table. */
  private sinking?: { x: number; y: number; vx: number; vy: number; at: number }
  private dropped = 9
  private over = 0
  private arrival = 0
  private won?: Surface
  private said = { until: 0, side: 0 as Side }
  private moved = 0
  private pen = document.createElement('canvas').getContext('2d')!
  private press = { x: 0, y: 0, dragged: false }
  private controller = new AbortController()
  private watch: ResizeObserver
  private frame = 0
  private stats?: HTMLElement
  private pace = { time: 0, frames: 0 }
  private ui: Record<(typeof IDS)[number], HTMLElement>

  private constructor(app: HTMLElement) {
    this.app = app
    this.ui = Object.fromEntries(IDS.map(id => [id, document.getElementById(id)!])) as typeof this.ui
    const canvas = app.querySelector('canvas')!, { options, ui } = this
    this.stage = new Stage(canvas)
    this.stage.scene.add(this.table.root, this.whip.root, this.effects.root, this.puck.root, ...this.mallets.map(m => m.root))
    above(this.effects.root, this.puck.root, ...this.mallets.map(m => m.root))
    this.input = new Input(ui.hud, {
      drag: (dx, dy) => { const d = this.stage.world(dx / this.stage.scale, -dy / this.stage.scale); this.steer(this.aim.x + d.x, this.aim.y + d.y) },
      point: (x, y) => { const p = this.stage.toTable(x, y); this.steer(p.x, p.y) },
      pause: () => (this.state === 'paused' ? this.resume() : this.pause()), mute: () => this.mute(), touched: () => app.classList.add('touch'),
    })
    this.haptics = new Haptics(ui.hud)
    if (matchMedia('(pointer: coarse)').matches || options.has('touch')) app.classList.add('touch')

    // Dev options, for looking at things.
    const wins = Number(options.get('wins')), level = LEVELS.find(l => l === options.get('level')), named = SURFACES.find(s => s.id === options.get('table'))
    if (options.has('wins') && wins >= 0) this.wins = Math.floor(wins)
    if (level) this.level = level
    if (named) this.surface = named
    if (options.has('crazy')) this.crazy = true
    if (options.has('stats')) { this.stats = document.createElement('div'); this.stats.className = 'stats'; app.append(this.stats) }

    this.choices()
    const { signal } = this.controller, on = (el: HTMLElement, act: () => void) => { el.addEventListener('click', () => { this.wake(); act() }, { signal }); this.haptics.button(el) }
    on(ui.go, () => this.begin()); on(ui.again, () => { if (!this.link) this.begin(); else if (this.link.hosting) this.deal(); else this.link.sure({ again: true } satisfies Message) }); on(ui.use, () => { if (this.won) this.begin(this.won) }); on(ui.home, () => this.home()); on(ui.leave, () => this.home()); on(ui.resume, () => this.resume()); on(ui.mute, () => this.mute())
    on(ui.multiplayer, () => this.meet()); on(ui['meeting-leave'], () => this.home())
    // A drag can start on the pause button. Only a tap that stays there counts.
    ui.pause.addEventListener('pointerdown', e => { this.press = { x: e.clientX, y: e.clientY, dragged: false } }, { signal })
    ui.pause.addEventListener('pointermove', e => { if (Math.hypot(e.clientX - this.press.x, e.clientY - this.press.y) > 10) this.press.dragged = true }, { signal })
    ui.pause.addEventListener('click', e => { if (!this.press.dragged || !e.detail) this.pause(); this.press.dragged = false }, { signal })
    for (const type of ['keydown', 'pointerup', 'click'] as const) addEventListener(type, () => this.wake(), { signal })
    addEventListener('blur', () => { if (this.link) this.input.clear(); else this.pause() }, { signal }) // two windows can't both be in front
    addEventListener('pagehide', () => { if (this.link) this.home() }, { signal })
    addEventListener('hashchange', () => this.arrive(), { signal })
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.pause(); this.sound?.setActive(false) } else this.sound?.setActive(this.state !== 'paused') }, { signal })
    this.watch = new ResizeObserver(() => this.resized()); this.watch.observe(canvas)
    ui.mute.setAttribute('aria-pressed', String(this.muted))

    this.shown = this.surface; this.table.show(this.surface); this.home()
    this.fit()
    if (options.has('score')) this.begin(this.surface, options.get('score')!)
    if (options.has('end')) { const [a = 7, b = 3] = (options.get('end') || '7-3').split('-').map(Number); this.begin(this.surface); this.match.score[0] = a; this.match.score[1] = b; this.table.score(this.match.score); this.table.turn(this.stage.turned); this.finish() }
    this.arrive()
  }

  private start(ready: () => void) {
    this.last = performance.now()
    let first = true
    const loop = (now: number) => {
      this.frame = requestAnimationFrame(loop)
      const ms = now - this.last; this.last = now
      this.tick(clamp(ms / 1000, 0, 0.1))
      if (first) { first = false; ready() } else this.stage.pace(ms)
      if (this.stats) this.count(ms)
    }
    this.frame = requestAnimationFrame(loop)
  }
  private count(ms: number) {
    const p = this.pace, { info } = this.stage.renderer
    p.time += ms; p.frames++
    if (p.time > 500) { this.stats!.textContent = `${Math.round(p.frames / p.time * 1000)} fps  ${info.render.calls} calls  ${Math.round(info.render.triangles / 1000)}k triangles`; p.time = p.frames = 0 }
  }

  // The size of things

  private resized() {
    const was = this.stage.turned
    this.fit()
    if (this.stage.turned !== was) this.pause()
  }
  private fit() {
    const { stage, ui } = this, { clientWidth: w, clientHeight: h } = stage.renderer.domElement
    if (!w || !h) return
    const css = getComputedStyle(ui.hud), edge = (side: string) => parseFloat(css.getPropertyValue(`padding-${side}`)) || 0, k = 1 - smooth(0, 1, this.pull)
    // The rail can go under the bar at the bottom of an iPhone, so only some of that is kept clear.
    const inset = { top: edge('top'), right: edge('right'), bottom: Math.max(0, edge('bottom') - 16), left: edge('left') }
    const shake = this.calm.matches ? 0 : this.jolt ** 2 * 7
    // On the opening screen the choices cover the bottom, or the right in landscape. The table moves out of their way.
    const wide = w > h, zoom = 1 - k * (wide ? 0.16 : 0.1), long = Math.min(w / (END + MOUTH), h / (HALF + RAIL)) * (END + MOUTH) * zoom
    const shift = wide ? { x: Math.min(0, long / 2 - w * 0.48) * k, y: 0 } : { x: 0, y: -h * 0.12 * k }
    stage.fit(w, h, inset, zoom, { x: shift.x + Math.sin(this.time * 71) * shake, y: shift.y + Math.cos(this.time * 83) * shake })
    this.table.turn(stage.turned)
    const button = stage.toScreen(HALF + RAIL / 2, 0), { style } = ui.pause
    style.left = `${button.x}px`; style.top = `${button.y}px`; style.setProperty('--rail', `${RAIL * stage.scale}px`)
    ui.pause.classList.toggle('turned', stage.turned)
    this.place()
  }
  /** Puts a remark in the half where the puck isn't. */
  private place() {
    const { stage, ui, said } = this, at = stage.toScreen(stage.turned ? -0.29 : 0, (said.side ? 1 : -1) * 0.45), wide = (stage.turned ? 0.74 : 0.86) * stage.scale
    ui.remark.style.left = `${at.x}px`; ui.remark.style.top = `${at.y}px`; ui.remark.style.maxWidth = `${wide}px`; ui.remark.style.fontSize = `${clamp(stage.scale * 0.064, 19, 40)}px`
  }

  // The opening screen

  private choices() {
    const { ui } = this, radio = (group: string, value: string, checked: boolean) => { const label = document.createElement('label'), input = document.createElement('input'); input.type = 'radio'; input.name = group; input.value = value; input.checked = checked; label.append(input); return { label, input } }
    for (const level of LEVELS) {
      const { label, input } = radio('level', level, level === this.level)
      label.append(RIVALS[level].name); label.className = level; ui.levels.append(label)
      input.addEventListener('change', () => { this.pickLevel(level); this.sound?.tap() })
    }
    SURFACES.forEach(surface => {
      const { label, input } = radio('table', surface.id, surface === this.surface), swatch = document.createElement('i'), name = document.createElement('span')
      const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')!; canvas.width = 104; canvas.height = 132
      ctx.setTransform(230, 0, 0, -230, 52, 66); paint(surface.id, ctx, HALF, END); swatch.append(canvas)
      name.className = 'unseen'; name.textContent = surface.name; label.append(swatch, name); ui.tables.append(label)
      input.addEventListener('change', () => this.pickTable(surface))
    })
    const crazy = ui.crazy as HTMLInputElement
    crazy.checked = this.crazy
    crazy.addEventListener('change', () => { this.crazy = crazy.checked; if (!this.options.has('crazy')) saveCrazy(this.crazy); this.wake(); this.sound?.toggle(this.crazy); this.demo() })
    this.pickLevel(this.level); this.locks(); this.describe(this.surface)
  }
  private pickLevel(level: Level) { this.level = level; if (!this.options.has('level')) saveLevel(level); this.ui['level-line'].textContent = RIVALS[level].line; if (this.match) this.demo() }
  private pickTable(surface: Surface) {
    this.wake(); this.describe(surface)
    if (!isOpen(surface, this.wins)) { this.sound?.locked(); this.check(); return }
    if (surface === this.surface) return
    this.surface = surface; if (!this.options.has('table')) saveTable(surface)
    this.trick(surface)
  }
  /** Ticks the table that is on. */
  private check() { for (const i of this.ui.tables.querySelectorAll('input')) i.checked = i.value === this.surface.id }
  private describe(s: Surface) { const togo = s.wins - this.wins, line = this.ui['table-line'], name = document.createElement('b'); name.textContent = s.name; line.replaceChildren(name, ` ${togo > 0 ? `${plural(togo, 'win')} to go.` : s.line}`) }
  private locks() {
    SURFACES.forEach((s, i) => {
      const label = this.ui.tables.querySelectorAll('label')[i]!, locked = !isOpen(s, this.wins)
      label.classList.toggle('locked', locked); label.querySelector('input')!.setAttribute('aria-disabled', String(locked)); label.querySelector('span')!.textContent = locked ? `${s.name}, locked` : s.name
      label.querySelector('svg')?.remove()
      if (locked) label.insertAdjacentHTML('beforeend', '<svg aria-hidden="true"><use href="#i-lock"/></svg>')
    })
  }
  /** The tablecloth trick: the old one goes, and everything on it stays where it was. */
  private trick(surface: Surface) {
    if (surface === this.shown) return
    this.whip.start(this.stage, [this.effects.root, this.puck.root, ...this.mallets.map(m => m.root)], this.calm.matches)
    this.shown = surface; this.table.show(surface); this.table.turn(this.stage.turned); this.sound?.whip(); for (const m of this.mallets) m.shake(1); this.effects.cut()
  }

  /** Two computer players, behind the choices. The red one plays as well as it's going to. */
  private demo() { this.play(new Match([RIVALS.medium, RIVALS[this.level]], mulberry32(Math.random() * 1e9), { crazy: this.crazy, pace: RIVALS[this.level].pace })); this.table.score() }
  private play(match: Match) {
    const joined = match instanceof Guest
    this.mallets = joined ? [this.red, this.blue] : [this.blue, this.red]; this.app.classList.toggle('joined', joined)
    this.match = match; this.owed = 0; this.over = 0; this.sinking = undefined; this.dropped = 9; this.effects.clear(); this.table.set(match.table.crazy, joined); this.mallets[0].look('medium'); this.mallets[1].look(this.link ? 'medium' : this.level); this.remember(); this.drift.fill(0); this.telling = []
    Object.assign(this.aim, { x: 0, y: HOME, fromX: 0, fromY: HOME })
  }
  private show(state: State) { this.state = state; this.app.dataset.state = state; this.sound?.hum(state === 'playing') }
  private home() { this.link?.close(); this.link = undefined; this.won = undefined; this.arrival = 0; this.show('title'); this.trick(this.surface); this.hush(); this.demo(); this.locks(); this.check(); this.describe(this.surface); this.sound?.setActive(true); this.input.clear() }
  /** The table that is out, which might not be the one that was chosen. */
  private shown = this.surface

  // Playing

  private begin(surface = this.surface, score = '') {
    if (surface !== this.surface) { this.surface = surface; if (!this.options.has('table')) saveTable(surface); this.check() }
    const from = score.split('-').map(n => clamp(Math.floor(Number(n)) || 0, 0, TO_WIN - 1)) as [number, number]
    this.kickOff(new Match([undefined, RIVALS[this.level]], mulberry32(Math.random() * 1e9), { crazy: this.crazy, pace: RIVALS[this.level].pace, score: from.length === 2 ? from : [0, 0] }), surface)
  }
  private kickOff(match: Match, surface: Surface) {
    const { score } = match
    this.trick(surface); this.won = undefined; this.arrival = 0; this.play(match)
    this.table.score(this.match.score); this.table.turn(this.stage.turned)
    this.moved = 0; this.input.clear(); this.show('playing'); this.sound?.setActive(true); this.say(score[0] === 6 && score[1] === 6 ? 'sixAll' : 'first', 1)
    ;(document.activeElement as HTMLElement | null)?.blur()
  }
  /** With two people, whatever one does happens to both, so each tells the other unless that's who said so. */
  private pause(tell = true) {
    this.input.clear()
    if (this.state !== 'playing' || this.over) return
    if (tell) this.link?.sure({ pause: true } satisfies Message)
    this.haptics.stop(); this.show('paused'); this.sound?.setActive(false); this.ui.resume.focus({ preventScroll: true })
  }
  private resume(tell = true) {
    if (this.state !== 'paused') return
    if (tell) this.link?.sure({ pause: false } satisfies Message)
    this.show('playing'); this.input.clear(); this.sound?.setActive(true); (document.activeElement as HTMLElement | null)?.blur()
    if (!this.link) return
    this.table.score(this.match.score); this.table.turn(this.stage.turned) // the host might have scored just before they heard
    if (this.match.phase === 'over') this.over = 0.001 // or finished
    else if (document.hidden) this.pause() // nobody is looking at this one
  }

  // Playing somebody else

  /** Shows a code to scan, or calls whoever is showing one. */
  private meet(host?: string) {
    this.link?.close(); this.card(host ? 'joining' : 'waiting')
    const link = this.link = new Link(host, {
      ready: () => generate(`${location.origin}${location.pathname}#join=${link.id}`).toCanvas(this.ui.code as HTMLCanvasElement, { off: [255, 255, 255] }),
      open: () => { if (link.hosting) this.deal() },
      gone: why => { this.home(); this.card(why) },
      fast: ([round, ...numbers]) => { if (round !== this.round) return; if (this.match instanceof Host) this.match.hear(numbers); else this.catchUp(numbers) },
      sure: message => this.obey(message as Message),
    })
  }
  /** Opened from somebody's code. It only works once, so it doesn't stay in the address. */
  private arrive() {
    const host = /^#join=([0-9a-f]{24})$/.exec(location.hash)?.[1]
    if (!host) return
    history.replaceState(null, '', location.pathname + location.search); this.home(); this.meet(host)
  }
  private card(which: keyof typeof MEETING) {
    const { ui } = this, code = ui.code as HTMLCanvasElement, [title, line, button] = MEETING[which]
    ui['meeting-title'].textContent = title; ui['meeting-line'].textContent = line; ui['meeting-leave'].firstElementChild!.textContent = button
    code.hidden = which !== 'waiting'; code.width = code.width // blank, until there is a new one
    this.show('meeting'); ui['meeting-leave'].focus({ preventScroll: true })
  }
  /** The host starts every match, on their table. */
  private deal() {
    this.round++; this.link?.sure({ start: this.round, table: this.surface.id, crazy: this.crazy } satisfies Message)
    this.kickOff(new Host(this.crazy), this.surface)
  }
  private obey(m: Message) {
    if (m.pause !== undefined) { if (m.pause) this.pause(false); else this.resume(false) }
    if (this.link?.hosting) { if (m.again && this.match.phase === 'over') this.deal(); return }
    if (m.start) { this.round = m.start; this.kickOff(new Guest(!!m.crazy), SURFACES.find(s => s.id === m.table) ?? SURFACES[0]) }
    if (!m.events || !m.latest) return
    this.catchUp(m.latest)
    if (this.match.phase === 'over') this.resume(false) // it was too late to pause
    for (const e of m.events) this.hear(e)
  }
  /** Puts the guest right, and hides the difference for a moment. */
  private catchUp(latest: number[]) {
    const { match, was, drift } = this
    if (!(match instanceof Guest)) return
    const before = this.places()
    if (match.hear(latest)) this.places().forEach((v, i) => { const moved = v - before[i]; was[i] += moved; drift[i] -= moved })
  }
  private keepInTouch() {
    const { match, link, telling } = this
    if (match instanceof Guest) link?.fast([this.round, ...match.wishes])
    else if (!(match instanceof Host)) return
    else if (telling.length) { link?.sure({ events: telling, latest: match.latest } satisfies Message); this.telling = [] }
    else link?.fast([this.round, ...match.latest])
  }
  /** Sound can only start inside a press. */
  private wake() {
    try { this.sound ??= new Sound(this.muted) } catch { return }
    if (this.state !== 'paused') this.sound.setActive(true)
    this.sound.hum(this.state === 'playing')
  }
  private mute() { this.muted = !this.muted; saveMuted(this.muted); this.wake(); this.sound?.setMuted(this.muted); this.ui.mute.setAttribute('aria-pressed', String(this.muted)) }

  private steer(x: number, y: number) {
    if (this.state !== 'playing') return
    const { aim } = this, nx = clamp(x, -HALF + MALLET, HALF - MALLET), ny = clamp(y, -END + MALLET, -MALLET)
    this.moved += Math.hypot(nx - aim.x, ny - aim.y); aim.x = nx; aim.y = ny
  }

  private say(when: When, side: Side) {
    const { ui, said, match } = this, text = remark(when)
    ui.remark.textContent = this.wrap(text); said.side = side; said.until = this.time + 2.1; this.place(); ui.remark.toggleAttribute('data-show', true)
    ui.status.textContent = `${match.score[0]}–${match.score[1]}. ${text}`
  }
  /** Breaks a remark that is too long for one line where the two halves are closest in length. */
  private wrap(text: string) {
    const { stage, pen } = this, size = clamp(stage.scale * 0.064, 19, 40), room = (stage.turned ? 0.74 : 0.86) * stage.scale - size * 1.9
    pen.font = `800 ${size}px "Fraunces Variable"`
    if (pen.measureText(text).width <= room) return text
    const words = text.split(' '), halves = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')] as const), wide = (h: readonly string[]) => Math.max(...h.map(t => pen.measureText(t).width))
    return halves.reduce((a, b) => wide(b) < wide(a) ? b : a).join('\n')
  }
  private hush() { this.ui.remark.removeAttribute('data-show'); this.said.until = 0 }

  private hear(e: Event) {
    const { effects, match, haptics, table } = this, playing = this.state === 'playing', sound = playing ? this.sound : undefined, { look } = table, calm = this.calm.matches
    if (e.type === 'hit' || e.type === 'rail' || e.type === 'bump') {
      const strength = clamp(e.speed / 3.5, 0, 1)
      if (e.speed > 0.35 && !calm) effects.hit(e.x, e.y, e.nx, e.ny, strength * (e.type === 'rail' ? 0.7 : 1), look.bits, !!look.weave)
      if (e.type === 'hit') { sound?.clack(e.speed); if (playing && e.side === 0 && e.speed > 0.3) haptics.play([Math.round(8 + strength * 26)]) }
      else if (e.type === 'rail') { if (e.speed > 0.08) sound?.rail(e.speed, !!look.weave) }
      else { sound?.bumper(e.bumper, e.speed); table.bump(e.bumper); if (playing) { this.jolt = Math.max(this.jolt, 0.35); haptics.play(FEEL.bump) } }
    } else if (e.type === 'serve') { this.dropped = 0; this.sinking = undefined; effects.cut(); this.remember(); this.drift.fill(0); if (!e.first) sound?.serve() }
    else if (e.type === 'goal') {
      const p = match.table.puck
      this.sinking = { x: p.x, y: p.y, vx: p.vx, vy: p.vy, at: 0 }; effects.cut(); this.mallets[e.by ? 0 : 1].spin(1.5)
      if (!playing) return
      this.jolt = 1; table.score(match.score); table.turn(this.stage.turned); sound?.drop(); haptics.play(e.by ? FEEL.against : FEEL.goal)
      if (!calm && !e.by) effects.party(0, END * 0.92, -1)
      if (match.phase !== 'over') { sound?.crowd(e.by ? 'sorry' : 'pleased'); this.say(aboutGoal(e, match.score), e.by) }
    } else if (e.type === 'over') { if (playing) { this.over = 0.001; this.hush(); sound?.crowd(e.winner ? 'lost' : 'won') } }
    else if (playing) {
      if (e.type === 'nag') this.say(e.side ? 'theirNag' : 'nag', e.side ? 0 : 1)
      else this.say(e.to ? 'handover' : 'theirHandover', e.to ? 0 : 1)
    }
  }

  private finish() {
    const { ui, match: { score } } = this, won = score[0] > score[1], alone = !this.link, counts = !this.options.has('wins') && !this.options.has('score') && !this.options.has('end')
    if (won && alone) { this.wins++; if (counts) saveWins(this.wins) }
    this.won = won && alone ? unlockedBy(this.wins) : undefined
    ui.end.textContent = punchline(score); ui.verdict.textContent = remark(won ? 'won' : score[0] === TO_WIN - 1 ? 'close' : 'lost')
    ui.yours.textContent = String(score[0]); ui.theirs.textContent = String(score[1])
    const next = nextLock(this.wins)
    ui.news.textContent = this.won ? `You’ve unlocked ${this.won.name}!` : next && alone ? `${plural(next.togo, 'more win')} for ${next.surface.name}.` : ''
    ui.news.classList.toggle('fresh', !!this.won)
    ui.use.hidden = !this.won; ui.use.firstElementChild!.textContent = this.won ? `Play on ${this.won.name}` : ''
    ui.again.className = this.won ? 'small' : 'big'; ui.again.firstElementChild!.textContent = this.won ? `Rematch on ${this.surface.name}` : 'Rematch'
    ui.home.firstElementChild!.textContent = alone ? 'Change things' : 'Leave'
    this.show('results'); this.arrival = this.won ? 0.9 : 0
    if (won) this.sound?.win(); else this.sound?.lose()
    ;(this.won ? ui.use : ui.again).focus({ preventScroll: true })
  }

  // Every frame

  private places() { const { puck: p, mallets: [a, b] } = this.match.table; return [p.x, p.y, a.x, a.y, b.x, b.y] }
  private remember() { this.was = this.places() }
  private advance(dt: number) {
    const { match, input, stage, aim } = this, playing = this.state === 'playing'
    if (playing) {
      const push = input.push, held = push.x || push.y
      this.keyed = held ? Math.min(1, this.keyed + dt / KEYS.rise) : 0
      if (held) { const d = stage.world(push.x, push.y), v = KEYS.speed * (0.35 + 0.65 * this.keyed) * dt; this.steer(aim.x + d.x * v, aim.y + d.y * v) }
    }
    this.owed += dt
    const steps = Math.floor(this.owed / STEP)
    for (let i = 1; i <= steps; i++) {
      this.owed -= STEP; this.remember()
      match.target.x = lerp(aim.fromX, aim.x, i / steps); match.target.y = lerp(aim.fromY, aim.y, i / steps) // spread over the steps, so that your swing is smooth
      const events = match.step()
      for (const e of events) this.hear(e)
      if (match instanceof Host) this.telling.push(...tell(events))
    }
    if (playing) this.keepInTouch()
    if (steps) { aim.fromX = aim.x; aim.fromY = aim.y }
  }
  private tick(dt: number) {
    const { stage, state, mallets, puck, effects, table, ui } = this, calm = this.calm.matches
    if (state === 'paused') dt = 0 // still drawn, because the device might be turned
    this.time += dt
    const waiting = state === 'title' || state === 'meeting'
    if (waiting && this.match.phase === 'over') this.demo()
    if (waiting || state === 'playing') this.advance(dt)

    const { match, drift } = this, { table: t } = match, k = clamp(this.owed / STEP, 0, 1), fade = Math.exp(-dt * 18)
    let [x, y, ax, ay, bx, by] = this.places().map((v, i) => lerp(this.was[i], v, k) + (drift[i] *= fade)), sunk = 0
    this.dropped += dt
    const s = this.sinking
    if (s) {
      s.at += dt
      const far = Math.min(s.at, 0.3), edge = END + MOUTH / 2 - 0.003
      x = clamp(s.x + s.vx * far * 0.4, -0.15, 0.15); y = Math.sign(s.y) * Math.min(edge, Math.abs(s.y) + Math.abs(s.vy) * far); sunk = smooth(0, 0.22, s.at - 0.02)
    } else if (this.dropped < 0.22 && !calm) sunk = -((1 - this.dropped / 0.22) ** 2) * 4
    puck.root.visible = !s || s.at < 0.5
    const speed = Math.hypot(t.puck.vx, t.puck.vy)
    puck.update(x, y, dt, s ? 0 : t.puck.vx * 3 + 0.6, sunk)
    if (!s && dt) effects.streak(x, y, speed, table.look.trail, calm)
    mallets[0].update(ax, ay, { x, y }, stage.turned, dt, calm)
    mallets[1].update(bx, by, { x, y }, stage.turned, dt, calm)
    effects.update(dt); table.update(dt, calm); this.whip.update(dt)

    if (this.over && (this.over += dt) > SINK) { this.over = 0; this.finish() }
    if (this.arrival && (this.arrival -= dt) <= 0) { this.arrival = 0; if (this.won) { this.trick(this.won); this.sound?.unlock() } }
    // A remark goes when it's been read, or when the puck comes near it.
    if (this.said.until && (this.time > this.said.until || match.phase === 'play' && this.dropped > 0.4 && Math.abs(y - (this.said.side ? 0.45 : -0.45)) < (stage.turned ? 0.45 : 0.22) && (!stage.turned || x < 0))) this.hush()
    const hint = state === 'playing' && this.moved < 0.25 && match.time > 1.2 ? (this.app.classList.contains('touch') ? 'Drag anywhere to move your mallet' : 'Move the mouse, or use the arrow keys') : ''
    ui.hint.toggleAttribute('data-show', !!hint); if (hint && ui.hint.textContent !== hint) ui.hint.textContent = hint

    const to = state === 'title' ? 0 : 1, was = this.pull, shook = this.jolt
    this.pull = calm ? to : to > was ? Math.min(to, was + dt * 1.8) : Math.max(to, was - dt * 1.8); this.jolt = Math.max(0, shook - dt * 3.2)
    if (this.pull !== was || shook) this.fit()
    stage.render()
  }

  dispose() { this.link?.close(); cancelAnimationFrame(this.frame); this.controller.abort(); this.input.dispose(); this.watch.disconnect(); this.stats?.remove(); this.ui.levels.querySelectorAll('label').forEach(l => l.remove()); this.ui.tables.querySelectorAll('label').forEach(l => l.remove()); this.stage.dispose(); this.sound?.setActive(false) }
}
