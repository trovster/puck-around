import { LEVELS } from './sim/Rival.ts'
import type { Level } from './sim/Rival.ts'
import { SURFACES, isOpen } from './sim/Surfaces.ts'
import type { Surface } from './sim/Surfaces.ts'

const NS = 'puck-around:'
const read = (key: string) => { try { return localStorage.getItem(NS + key) } catch { return null } }
const write = (key: string, value: string) => { try { localStorage.setItem(NS + key, value) } catch { /* Storage may be full or switched off. */ } }

/** Every match won. They unlock tables, and are never taken away. Anything that isn't a sensible number starts again from nought. */
export const readWins = () => { const v = Number(read('wins')); return Number.isSafeInteger(v) && v > 0 ? v : 0 }
export const saveWins = (wins: number) => write('wins', String(wins))
export const readLevel = (): Level => LEVELS.find(l => l === read('level')) ?? 'easy'
export const saveLevel = (level: Level) => write('level', level)
/** Ice, unless another was chosen and is still open. */
export const readTable = (wins: number): Surface => SURFACES.find(s => s.id === read('table') && isOpen(s, wins)) ?? SURFACES[0]
export const saveTable = (surface: Surface) => write('table', surface.id)
export const readCrazy = () => read('crazy') === '1'
export const saveCrazy = (crazy: boolean) => write('crazy', crazy ? '1' : '0')
export const readMuted = () => read('muted') === '1'
export const saveMuted = (muted: boolean) => write('muted', muted ? '1' : '0')
