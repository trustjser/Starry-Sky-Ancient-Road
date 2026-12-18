import test from 'node:test'
import assert from 'node:assert/strict'
import { Exploration, stars, trialTime } from '../src/explore.js'
import { ARRIVAL } from '../src/voyage.js'

const dt = 1 / 60
const explore = options => new Exploration(() => .8, options)
const events = (game, name) => game.events.filter(e => e.name === name)
function fly(game, seconds, input = {}) {
  for (let i = 0; i < Math.round(seconds / dt); i++) game.tick(dt, input)
}
function until(game, condition, limit, input = {}) {
  for (let i = 0; i < limit / dt && !condition() && game.phase === 'flight'; i++) {
    game.tick(dt, input)
  }
  assert.ok(condition(), `pilot stalled at ${game.east}, ${game.north} facing ${game.heading}, phase ${game.phase}`)
}

test('free flight can stop, reverse, turn and take over a guided trip', () => {
  const game = explore()
  const { east, north } = game
  fly(game, 1, { y: 1 })
  assert.ok(game.north > north + 12)
  assert.equal(game.east, east)
  fly(game, 2)
  const stopped = game.north
  fly(game, 1)
  assert.ok(Math.abs(game.north - stopped) < .01)
  fly(game, 1, { y: -1 })
  assert.ok(game.north < stopped - 8)
  game.navigate(4)
  assert.ok(game.pilot)
  fly(game, .8, { x: 1 })
  assert.ok(!game.pilot && game.heading > 1)
  fly(game, 1, { y: 1, lift: 1 })
  assert.ok(game.east > east + 10 && game.y > 0)
})

test('the chart reaches an out-of-order destination and a return trip cannot duplicate a seal', () => {
  const game = explore()
  game.navigate(1)
  assert.equal(game.target, 1)
  until(game, () => game.seals.has(1), 30, { shot: true })
  assert.deepEqual([...game.seals], [1])
  assert.ok(game.range(1) < 32 && !game.pilot)
  assert.ok(events(game, 'kill').length >= stars[1].guards)
  assert.ok(game.power > 0)
  game.navigate(0)
  until(game, () => game.seals.has(0), 25, { shot: true })
  game.navigate(1)
  until(game, () => game.active === 1 && !game.pilot, 25, { shot: true })
  assert.equal(events(game, 'seal').length, 2)
  assert.equal(game.seals.size, 2)
  game.descend()
  assert.equal(game.phase, 'flight')
})

test('treasures have fixed positions, a respawn interval and a larger reach with jade', () => {
  const game = explore()
  const item = game.treasures.find(o => o.type === 'orb')
  const { east, north } = item
  game.east = east
  game.north = north - 8
  game.tick(dt)
  assert.ok(game.loot.includes(item))
  assert.equal(game.stats.orbs, 0)
  game.collect('magnet')
  game.tick(dt)
  assert.equal(game.stats.orbs, 1)
  assert.ok(!game.loot.includes(item))
  game.north = north
  game.tick(dt)
  assert.equal(game.stats.orbs, 1)
  assert.ok(item.ready > game.t)
  game.t = item.ready
  game.tick(dt)
  assert.equal(game.stats.orbs, 2)
  assert.deepEqual([item.east, item.north], [east, north])
})

test('leaving a trial clears its hazard and resets progress before a new attempt', () => {
  const game = explore()
  const i = stars.findIndex(o => o.hazard === 'pulsar')
  game.east = stars[i].east
  game.north = stars[i].north
  fly(game, 1)
  assert.equal(game.hazard.type, 'pulsar')
  assert.ok(game.trial > 0)
  fly(game, 3, { y: 1 })
  assert.equal(game.active, -1)
  assert.equal(game.hazard, null)
  assert.equal(game.trial, 0)
  assert.ok(!game.seals.has(i))
  game.navigate(i)
  until(game, () => game.active === i, 10)
  assert.ok(game.trial < dt * 2)
})

test('all seven trials complete through flight controls, then descent plays the Beidou ending once', () => {
  for (const difficulty of ['easy', 'normal', 'hard']) {
    const game = explore({ difficulty })
    const encounters = new Set()
    for (const [i, site] of stars.entries()) {
      game.navigate(i)
      for (let step = 0; step < 45 / dt && !game.seals.has(i) && game.phase === 'flight'; step++) {
        if (game.hazard) {
          encounters.add(game.hazard.type)
          if (game.trial > trialTime * .22) game.cast('shield')
        }
        if (game.hp < 75) game.cast('heal')
        if (game.objects.some(o => o.hp > 0 && o.z > -24)) game.cast('nova')
        game.tick(dt, { shot: true })
      }
      assert.ok(game.seals.has(i), `${difficulty}: missed ${site.name}`)
    }
    assert.deepEqual(encounters, new Set(['pulsar', 'blackHole']))
    assert.equal(events(game, 'laser').length, 2)
    assert.ok(events(game, 'block').length > 0)
    assert.ok(game.stats.kills >= stars.reduce((n, s) => n + (s.guards || 0), 0))
    assert.ok(game.stats.orbs > 0 && game.stats.relics >= stars.length)
    assert.equal(events(game, 'seal').length, stars.length)
    assert.equal(game.phase, 'flight')
    game.descend()
    game.descend()
    assert.equal(game.phase, 'win')
    assert.equal(events(game, 'win').length, 1)
    assert.equal(game.objects.length + game.loot.length, 0)
    fly(game, ARRIVAL + 1)
    assert.equal(events(game, 'land').length, 1)
    assert.equal(events(game, 'dawn').length, 1)
  }
})

test('saved seals restore once, ignore invalid indices and allow finishing a resumed journey', () => {
  const stamps = [0, 1, 2, 3, 4, 5, 1, -1, 100]
  const game = explore({ difficulty: 'hard', stamps: JSON.parse(JSON.stringify(stamps)) })
  assert.equal(game.difficulty, 'hard')
  assert.deepEqual([...game.seals], [0, 1, 2, 3, 4, 5])
  assert.equal(game.target, 6)
  game.navigate(6)
  until(game, () => game.seals.size === stars.length, 55, { shot: true })
  assert.equal(events(game, 'seal').length, 1)
  const complete = explore({ stamps: [...game.seals] })
  assert.equal(complete.phase, 'flight')
  complete.descend()
  assert.equal(complete.phase, 'win')
})
