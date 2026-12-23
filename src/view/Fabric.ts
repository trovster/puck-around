import { CapsuleGeometry, Color, InstancedMesh, Matrix4, MeshStandardMaterial, NoColorSpace, Quaternion, RepeatWrapping, SRGBColorSpace, TextureLoader, Vector3 } from 'three'
import type { LoadingManager, MeshStandardMaterialParameters, Texture } from 'three'

export type Kind = 'felt' | 'cord' | 'hessian' | 'wood'
const KINDS: Kind[] = ['felt', 'cord', 'hessian', 'wood']
const BUMP: Record<Kind, number> = { felt: 0.9, cord: 1.2, hessian: 1.2, wood: 0.5 }

const maps = new Map<string, Texture>()
export function loadFabrics(manager: LoadingManager) {
  const loader = new TextureLoader(manager)
  for (const kind of KINDS) for (const suffix of ['', '_n']) {
    const map = loader.load(`${import.meta.env.BASE_URL}assets/textures/${kind}${suffix}.webp`)
    map.wrapS = map.wrapT = RepeatWrapping
    map.colorSpace = suffix ? NoColorSpace : SRGBColorSpace
    map.anisotropy = 4
    maps.set(kind + suffix, map)
  }
}
/** The picture of a fabric, to paint with. */
export const weave = (kind: Kind) => maps.get(kind)!.image as CanvasImageSource
/** Its bumps, repeated this many times across and up. */
export function bumps(kind: Kind, across: number, up = across) { const map = maps.get(kind + '_n')!.clone(); map.repeat.set(across, up); return map }

export interface Cloth extends MeshStandardMaterialParameters { /** Texture repeats for each unit of the mesh's own UVs. */ tile?: number }
/** A piece of fabric in any colour. */
export function fabric(kind: Kind, color: string | Color, { tile = 1, ...rest }: Cloth = {}) {
  const map = maps.get(kind)!.clone()
  map.repeat.setScalar(tile)
  const material = new MeshStandardMaterial({ color, map, normalMap: bumps(kind, tile), roughness: kind === 'wood' ? 0.45 : 0.95, envMapIntensity: kind === 'wood' ? 1 : 0.4, ...rest })
  material.normalScale.setScalar(BUMP[kind])
  return material
}

/** One stitch of thick thread, a metre long, lying along x. */
const STITCH = new CapsuleGeometry(0.09, 0.82, 2, 6).rotateZ(Math.PI / 2)
export interface Point { x: number; y: number }
/** Sews along some lines, with stitches this long and gaps between them. */
export function sew(lines: Point[][], material: MeshStandardMaterial, { z = 0, length = 0.36, gap = 0.16, thick = 0.75 } = {}) {
  const at: { x: number; y: number; angle: number; length: number }[] = []
  for (const line of lines) {
    const run: number[] = [0]
    for (let i = 1; i < line.length; i++) run.push(run[i - 1]! + Math.hypot(line[i]!.x - line[i - 1]!.x, line[i]!.y - line[i - 1]!.y))
    const total = run.at(-1)!, count = Math.max(1, Math.round((total + gap) / (length + gap))), each = (total + gap) / count - gap
    const point = (d: number) => { let i = 1; while (i < run.length - 1 && run[i]! < d) i++; const a = line[i - 1]!, b = line[i]!, t = (d - run[i - 1]!) / (run[i]! - run[i - 1]! || 1); return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t } }
    for (let n = 0; n < count; n++) { const a = point(n * (each + gap)), b = point(n * (each + gap) + each); at.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, angle: Math.atan2(b.y - a.y, b.x - a.x), length: Math.hypot(b.x - a.x, b.y - a.y) }) }
  }
  const mesh = new InstancedMesh(STITCH, material, at.length), m = new Matrix4(), q = new Quaternion(), axis = new Vector3(0, 0, 1)
  at.forEach((s, i) => mesh.setMatrixAt(i, m.compose(new Vector3(s.x, s.y, z), q.setFromAxisAngle(axis, s.angle), new Vector3(s.length, thick, thick * 0.7))))
  mesh.instanceMatrix.needsUpdate = true
  mesh.frustumCulled = false; mesh.castShadow = true
  return mesh
}
