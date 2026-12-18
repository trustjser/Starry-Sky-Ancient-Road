import test from 'node:test'
import assert from 'node:assert/strict'
import { Voyage, ROUTE, cooldown } from '../src/voyage.js'
import { HEAL_DURATION, NOVA_DURATION, NOVA_RADIUS, RELIC_DURATION } from '../src/arts.js'

function flight(difficulty) {
  const game = new Voyage(() => .8, { difficulty })
  game.launch()
  return game
}

const dt = 1 / 75
const events = (game, name) => game.events.filter(e => e.name === name)

test('difficulty changes enemy cadence, telegraph, damage and recovery, with normal as fallback', () => {
  const runs = ['easy', 'normal', 'hard'].map(flight)
  assert.equal(flight().difficulty, 'normal')
  assert.equal(flight('constructor').difficulty, 'normal')
  for (const g of runs) {
    g.distance = g.nextEnemy = g.nextRay = 45
    g.populate()
    g.hurt(50)
  }
  const [easy, normal, hard] = runs
  assert.ok(easy.nextEnemy > normal.nextEnemy && normal.nextEnemy > hard.nextEnemy)
  assert.ok(easy.rays[0].time < normal.rays[0].time && normal.rays[0].time < hard.rays[0].time)
  assert.equal(normal.rays[0].time, -2.2)
  assert.ok(easy.hp > normal.hp && normal.hp > hard.hp)
  assert.equal(normal.hp, 50)
  for (const g of runs) {
    g.hp = 50
    g.collect('elixir')
  }
  assert.deepEqual(runs.map(g => g.hp), [75, 70, 65])
})

test('nova clears nearby enemies and flames without counting projectiles or consuming pickups', () => {
  const g = flight()
  g.x = 4
  g.add('eye', 4, 0, -NOVA_RADIUS, { hp: 4, homeX: 4, homeY: 0 })
  g.add('wyvern', 3, 0, -12, { hp: 3, homeX: 3, homeY: 0 })
  g.add('fire', 0, 1, -8, { toX: 0, toY: 1 })
  g.add('orb', 0, 0, -5)
  g.add('elixir', 0, 0, -8)
  g.add('wyvern', 4, 1, -NOVA_RADIUS, { hp: 3, homeX: 4, homeY: 1 })
  g.cast('shot')
  g.cast('nova')
  g.cast('nova')
  assert.deepEqual(g.objects.map(o => o.type), ['orb', 'elixir', 'wyvern', 'shot'])
  assert.equal(g.nova, NOVA_DURATION)
  assert.equal(events(g, 'nova').length, 1)
  assert.equal(g.cd.nova, cooldown.nova)
  for (let i = 0; i < 30; i++) g.tick(dt)
  assert.equal(g.stats.kills, 2)
  assert.equal(events(g, 'kill').length, 2)
  g.stepTimers(NOVA_DURATION)
  assert.equal(g.nova, 0)
  assert.ok(g.cd.nova > 0)
})

test('regeneration is independent of frame rate and can be prepared before a hit', () => {
  for (const step of [1 / 30, 1 / 75, .71, HEAL_DURATION]) {
    const g = flight()
    g.hp = 10
    g.cast('heal')
    assert.equal(g.hp, 22)
    assert.equal(g.heal, 4)
    for (let i = 0; i < Math.ceil(HEAL_DURATION / step) + 1; i++) g.stepTimers(step)
    assert.equal(g.hp, 38)
    assert.equal(g.heal, 0)
  }
  const g = flight()
  g.cast('heal')
  g.stepTimers(1)
  g.hurt(20)
  g.stepTimers(3)
  assert.equal(g.hp, 92)
  g.collect('elixir')
  assert.equal(g.hp, 100)
})

test('jade draws nearby items, expires, and cannot attract enemies or distant stars', () => {
  const g = flight()
  g.hp = 45
  g.cast('nova')
  g.add('magnet', 0, 0, -.5)
  g.tick(dt)
  assert.equal(g.magnet, RELIC_DURATION)
  g.add('orb', -5, 1, -8)
  g.add('elixir', 5, 1, -6)
  g.add('power', 5, -2, -9)
  g.add('orb', 6, 0, -40)
  g.add('fire', 5, 0, -3, { toX: 0, toY: 0 })
  for (let i = 0; i < 15; i++) g.tick(dt)
  assert.equal(g.stats.orbs, 1)
  assert.equal(g.stats.relics, 3)
  assert.equal(g.hp, 70)
  assert.ok(g.cd.nova < cooldown.nova - .5)
  assert.ok(g.power > 0)
  assert.deepEqual(g.objects.map(o => o.x), [6, 5])
  g.stepTimers(RELIC_DURATION)
  g.add('orb', 4, 1, -.8)
  g.tick(dt)
  assert.equal(g.objects.at(-1).x, 4)
  assert.equal(g.magnet + g.power, 0)
})

test('power doubles the next shots including one in flight at expiry, with overkill credited once', () => {
  for (const [hp, kills] of [[1, 1], [2, 1], [3, 0]]) {
    const g = flight()
    g.add('wyvern', 0, 0, -12, { hp, homeX: 0, homeY: 0 })
    const beast = g.objects[0]
    g.collect('power')
    g.stepTimers(RELIC_DURATION - dt)
    g.cast('shot')
    for (let i = 0; i < 22; i++) g.tick(dt)
    assert.equal(g.stats.kills, kills)
    assert.equal(events(g, 'kill').length, kills)
    if (!kills) assert.equal(beast.hp, 1)
    g.cast('shot')
    assert.equal(g.objects.at(-1).damage, 1)
  }
})

test('a volley cannot score a guard that has already left the encounter', () => {
  const g = flight()
  g.add('eye', 0, 0, -7, { hp: 1, homeX: 0, homeY: 0 })
  g.cast('shot')
  g.objects = g.objects.filter(o => o.type === 'shot')
  for (let i = 0; i < 12; i++) g.tick(dt)
  assert.equal(g.stats.kills, 0)
  assert.equal(events(g, 'kill').length, 0)
})

test('route places all three rewards outside celestial encounters and clears buffs on arrival', () => {
  const g = flight()
  const found = new Set()
  g.grace = 180
  while (g.phase === 'flight' && g.elapsed < 130) {
    if (g.distance >= ROUTE - 1) {
      g.collect('magnet')
      g.collect('power')
      g.cast('heal')
    }
    g.tick(dt, {shot: true})
    for (const { type } of g.objects) {
      if (!['magnet', 'power', 'elixir'].includes(type)) continue
      assert.equal(g.hazard, null)
      found.add(type)
    }
  }
  assert.deepEqual(found, new Set(['magnet', 'power', 'elixir']))
  assert.ok(events(g, 'magnet').length > 0)
  assert.equal(g.phase, 'win')
  assert.equal(g.magnet + g.power + g.heal, 0)
})
