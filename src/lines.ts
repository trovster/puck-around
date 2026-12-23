/** Every remark, by what has just happened. */
export const LINES = {
  first: ['Elbows on. Gloves off.', 'No leaning on the table.', 'May the best plastic win.'],
  score: ['Straight in. No refunds.', 'Fetch.', 'That made a lovely noise.', 'They’d like a word with the puck.', 'Post it on the fridge.'],
  concede: ['You left the door open.', 'It went straight past you.', 'That was going so well.', 'Your mallet looked away.', 'Nobody saw that. Everybody saw that.'],
  own: ['It was definitely on purpose.', 'Wrong end.', 'A bold reading of the rules.'],
  theirOwn: ['They did that all by themselves.', 'You could have stayed at home.', 'So generous.'],
  bumpers: ['Exactly as planned.', 'You called it. Quietly.', 'Geometry.'],
  theirBumpers: ['They meant that. Look at them.', 'The cushions are on their side.'],
  ahead: ['Somebody’s been practising.', 'Leave them some dignity.'],
  behind: ['It’s only plastic.', 'There’s always dominoes.'],
  nag: ['Any day now.', 'It won’t bite.', 'Whenever you’re ready.'],
  theirNag: ['They’re thinking.', 'Don’t rush them.'],
  handover: ['Use it or lose it. You lost it.', 'Seven seconds. Theirs now.'],
  theirHandover: ['Dithered. It’s yours.', 'They’ve posted it back.'],
  point: ['One more and they find out.'],
  theirPoint: ['One more and you find out.'],
  sixAll: ['Nobody blink.', 'Next one wins. No pressure.'],
  won: ['Do a lap of the table.', 'Frame the puck.', 'Try not to be unbearable about it.'],
  lost: ['The table was slippery. Say that.', 'Best of three?', 'It’s the taking part that stings.'],
  close: ['So close. You could hear it.', 'Six. You had six.'],
} as const
export type When = keyof typeof LINES

const last = new Map<When, string>()
/** Something to say, and never the same thing twice running. */
export function remark(when: When, random: () => number = Math.random): string {
  const all: readonly string[] = LINES[when], others = all.length > 1 ? all.filter(l => l !== last.get(when)) : all, line = others[Math.floor(random() * others.length)]!
  last.set(when, line)
  return line
}

/** What to say about a goal: the oddest thing about it. `score` is yours, then theirs. */
export function aboutGoal({ by, own, bumps }: { by: 0 | 1; own: boolean; bumps: number }, [you, them]: readonly [number, number]): When {
  if (you === 6 && them === 6) return 'sixAll'
  if (own) return by ? 'own' : 'theirOwn'
  if (bumps >= 3) return by ? 'theirBumpers' : 'bumpers'
  if (by ? them === 6 : you === 6) return by ? 'theirPoint' : 'point'
  if (Math.abs(you - them) >= 4) return you > them ? 'ahead' : 'behind'
  return by ? 'concede' : 'score'
}
/** The punchline. */
export const punchline = ([you, them]: readonly [number, number]) => `${you > them ? 'They' : 'You'} found out${Math.min(you, them) ? '' : ' quickly'}.`
