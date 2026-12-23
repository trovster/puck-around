import { BackSide, BoxGeometry, Color, HemisphereLight, Mesh, MeshBasicMaterial, NeutralToneMapping, PCFShadowMap, PMREMGenerator, PerspectiveCamera, PlaneGeometry, Scene, SpotLight, WebGLRenderer } from 'three'
import type { WebGLRenderTarget } from 'three'
import { END, HALF } from '../sim/Table.ts'
import { fabric } from './Fabric.ts'

/** Everything in the scene is ten times the size of the rules' table widths, so that the puck is one unit across. */
export const K = 10
/** How wide the rails are, and how much room the goals need behind them, in table widths. */
export const RAIL = 0.06
export const MOUTH = 0.085
const SLOPE = Math.tan(12 * Math.PI / 180)

/** The renderer, one lamp over the table, and a camera that looks straight down. */
export class Stage {
  readonly renderer: WebGLRenderer
  readonly scene = new Scene()
  readonly camera = new PerspectiveCamera(24, 1, 5, 200)
  readonly lamp = new SpotLight('#fff9f0', 3.1, 0, 0.72, 1, 0)
  width = 1
  height = 1
  /** Pixels in a table width, and where the middle of the table is on the screen. */
  scale = 1
  middle = { x: 0, y: 0 }
  /** In landscape the table is turned a quarter, with your end on the right. */
  turned = false
  private ratio = Math.min(devicePixelRatio, 2)
  private slow = { time: 0, frames: 0 }
  private floor: Mesh

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    const r = this.renderer, { lamp, scene } = this
    r.toneMapping = NeutralToneMapping; r.toneMappingExposure = 1
    r.shadowMap.enabled = true; r.shadowMap.type = PCFShadowMap
    lamp.castShadow = true; lamp.shadow.mapSize.set(2048, 2048); lamp.shadow.radius = 4; lamp.shadow.bias = -0.0008; lamp.shadow.normalBias = 0.03
    lamp.shadow.camera.near = 12; lamp.shadow.camera.far = 50
    scene.background = new Color('#0d121c')
    scene.add(lamp, lamp.target, new HemisphereLight('#e6eeff', '#8a8580', 1.15))
    // What shiny things reflect: a dark room, a bright shade over the table and two windows.
    const room = new Scene(), box = (w: number, h: number, d: number, x: number, y: number, z: number, light: number) => { const m = new Mesh(new BoxGeometry(w, h, d), new MeshBasicMaterial()); (m.material as MeshBasicMaterial).color.set('#fff6e6').multiplyScalar(light); m.position.set(x, y, z); room.add(m) }
    room.add(new Mesh(new BoxGeometry(40, 40, 40), new MeshBasicMaterial({ color: '#39404f', side: BackSide })))
    box(9, 3, 0.5, -6, 8, 15, 7); box(3, 9, 0.5, 9, -3, 14, 3); box(14, 14, 0.5, 0, 0, 19, 0.9)
    const generator = new PMREMGenerator(r)
    scene.environment = generator.fromScene(room, 0.02).texture; scene.environmentIntensity = 0.5
    generator.dispose()
    // A dark carpet, a long way down.
    this.floor = new Mesh(new PlaneGeometry(120, 120), fabric('felt', '#1f2a40', { tile: 14, envMapIntensity: 0 }))
    this.floor.position.z = -5; this.floor.receiveShadow = true; scene.add(this.floor)
  }

  /** `inset`: what to keep clear of, in pixels. `zoom` and `shift` (in pixels) move the table out of the way of the menus. */
  fit(width: number, height: number, inset: { top: number; right: number; bottom: number; left: number }, zoom = 1, shift = { x: 0, y: 0 }) {
    if (width !== this.width || height !== this.height) { this.width = width; this.height = height; this.renderer.setPixelRatio(this.ratio); this.renderer.setSize(width, height, false) }
    const turned = width > height, long = 2 * (END + MOUTH), short = 2 * (HALF + RAIL), w = width - inset.left - inset.right, h = height - inset.top - inset.bottom
    this.turned = turned
    this.scale = Math.min(w / (turned ? long : short), h / (turned ? short : long)) * zoom
    this.middle = { x: inset.left + w / 2 + shift.x, y: inset.top + h / 2 + shift.y }
    const { camera, lamp } = this, tall = height / this.scale * K
    camera.position.set(0, 0, tall / 2 / SLOPE); camera.up.set(turned ? 1 : 0, turned ? 0 : 1, 0); camera.lookAt(0, 0, 0)
    camera.aspect = width / height
    camera.setViewOffset(width, height, width / 2 - this.middle.x, height / 2 - this.middle.y, width, height)
    // The lamp hangs towards the top left of the screen.
    const from = this.world(-7, 6)
    lamp.position.set(from.x, from.y, 25)
  }
  /** Turns a direction on the screen (y is up) into one on the table. */
  world(x: number, y: number) { return this.turned ? { x: y, y: -x } : { x, y } }
  /** Where a place on the screen is on the table, in table widths. */
  toTable(x: number, y: number) { return this.world((x - this.middle.x) / this.scale, (this.middle.y - y) / this.scale) }
  toScreen(x: number, y: number) { const { middle: m, scale: s } = this; return this.turned ? { x: m.x - y * s, y: m.y - x * s } : { x: m.x + x * s, y: m.y - y * s } }

  render() { this.renderer.render(this.scene, this.camera) }
  /** Takes a picture of part of the screen (in pixels, even off its edges), with nothing behind the table. */
  picture(target: WebGLRenderTarget, { left, top, width, height }: { left: number; top: number; width: number; height: number }) {
    const { renderer: r, scene, camera, floor } = this, { view } = camera, shot = camera.clone(), { background } = scene
    shot.setViewOffset(view!.fullWidth, view!.fullHeight, view!.offsetX + left, view!.offsetY + top, width, height)
    floor.visible = false; scene.background = null; r.setClearColor(0, 0); r.setRenderTarget(target)
    r.render(scene, shot)
    floor.visible = true; scene.background = background; r.setRenderTarget(null)
  }

  /** Draws fewer pixels if this device can't keep up. */
  pace(ms: number) {
    if (ms > 200) return
    this.slow.time += ms; this.slow.frames++
    if (this.slow.time < 2500) return
    const average = this.slow.time / this.slow.frames, { lamp } = this
    this.slow = { time: 0, frames: 0 }
    if (average > 21 && this.ratio > 1) { this.ratio = Math.max(1, this.ratio - 0.35); this.renderer.setPixelRatio(this.ratio); this.renderer.setSize(this.width, this.height, false) }
    else if (average > 26 && lamp.shadow.mapSize.x > 1024) { lamp.shadow.mapSize.set(1024, 1024); lamp.shadow.map?.dispose(); lamp.shadow.map = null }
  }
  dispose() { this.renderer.dispose() }
}
