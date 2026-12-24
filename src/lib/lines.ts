/** One line per exhale. Each set has to stay BREATHS long. */
export const LINE_SETS = [
  [
    'You’ve been carrying this for a while.',
    'It can sit outside you for a minute.',
    'Nothing needs solving right now.',
    'Look how much of it was only noise.',
    'If it matters, it will still be there later.',
    'Let the last of it go.',
  ],
  [
    'There it is. Just some words.',
    'You don’t have to argue with it.',
    'Drop your shoulders a little.',
    'This minute asks nothing of you.',
    'It’s smaller than it was.',
    'One more. Let it leave.',
  ],
  [
    'It makes sense that this feels heavy.',
    'You can put it down without fixing it.',
    'Unclench your jaw.',
    'You’ve got through hard days before.',
    'Only a little of it left.',
    'And let go.',
  ],
]

export const pickLines = (random = Math.random) =>
  LINE_SETS[Math.floor(random() * LINE_SETS.length)]
