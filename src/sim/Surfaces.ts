/** The seven tables. They only look different. `wins`: how many unlock it. */
export const SURFACES = [
  { id: 'ice', name: 'Ice', line: 'The proper one.', wins: 0 },
  { id: 'baize', name: 'Baize', line: 'Snooker’s loss.', wins: 0 },
  { id: 'picnic', name: 'Picnic', line: 'Mind the jam.', wins: 0 },
  { id: 'denim', name: 'Denim', line: 'Double stitched, twice.', wins: 0 },
  { id: 'carpet', name: 'Pub Carpet', line: 'It was like this when we got here.', wins: 2 },
  { id: 'curtains', name: 'Nan’s Curtains', line: 'She hasn’t noticed yet.', wins: 4 },
  { id: 'leopard', name: 'Leopard', line: 'No apology.', wins: 6 },
] as const
export type Surface = (typeof SURFACES)[number]
export type SurfaceId = Surface['id']

export const isOpen = (surface: Surface, wins: number) => wins >= surface.wins
/** The table that this win unlocks, if it does. */
export const unlockedBy = (wins: number) => wins > 0 ? SURFACES.find(s => s.wins === wins) : undefined
/** The next one to unlock, and how many wins it is away. */
export function nextLock(wins: number) { const surface = SURFACES.find(s => s.wins > wins); return surface && { surface, togo: surface.wins - wins } }
