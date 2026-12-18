export const NOVA_DURATION = 1.2
export const NOVA_RADIUS = 32
export const HEAL_DURATION = 4
export const RELIC_DURATION = 8

// Multipliers except for the extra warning time, measured in seconds.
export const DIFFICULTIES = {
  easy:   { enemySpacing: 1.30, warning:  .55, damage: .65, recovery: 1.25 },
  normal: { enemySpacing: 1,    warning:    0, damage:   1, recovery: 1 },
  hard:   { enemySpacing:  .72, warning: -.42, damage: 1.4, recovery: .75 }
}

// Place rewards in the quiet stretches between encounters. The first jade
// comes just before a trail of stars, on the rider's natural flight path.
const caches = [
  [74,   'magnet',  .8,  .4],
  [218,  'power', -2.4,  .9],
  [790,  'elixir', 2.1, -.7],
  [950,  'magnet',  -1, 1.1],
  [1350, 'power',  1.5,  .2],
  [1680, 'elixir',  -2,  .7],
  [1810, 'magnet', 2.4,  -1],
  [1940, 'power', -1.5,  .2],
  [2560, 'elixir',   2,  .5],
  [2680, 'magnet',  -2, -.6],
  [2800, 'power',    1,  .5]
]

export function spawnRelics(game) {
  while (game.nextCache < caches.length && game.distance >= caches[game.nextCache][0]) {
    const [distance, type, x, y] = caches[game.nextCache++]
    const z = game.distance - distance - 48
    if (z < 0 && !game.revealing && !game.hazard) game.add(type, x, y, z)
  }
}

export function isPickup(type) {
  return type === 'orb' || type === 'elixir' || type === 'magnet' || type === 'power'
}
