import test from 'node:test'
import assert from 'node:assert/strict'
import { Voyage, INTRO, ROUTE, RIDE, X_LIMIT, Y_LIMIT, cooldown, stages } from '../src/voyage.js'

const frame = 1 / 60
const events = (game, name) => game.events.filter(e => e.name === name).length

function flight(roll = 0.5) {
  const game = new Voyage(() => roll)
  game.launch()
  return game
}

function until(game, done, seconds, input = () => ({})) {
  for (let i = 0; i < seconds * 60 && !done(); i++) game.tick(frame, input(game))
  assert.ok(done(), `Timed out at ${game.phase}, distance ${game.distance}, HP ${game.hp}`)
}

// Hold fire and steer away from each marked line using the same directional inputs as a player.
function pilot(game) {
  const input = { shot: true }
  for (const { axis, pos } of game.rays) {
    if (Math.abs(game[axis] - pos) < 1.8) input[axis] = pos > 0 ? -1 : 1
  }
  const b = game.boss
  if (b?.skill && b.move !== 1) {
    if (b.move === 0 || (b.rage && !b.melee)) input.y = b.aimY > 0 ? -1 : 1
    if (b.move === 2) input.x = b.aimX > 0 ? -1 : 1
  }
  return input
}

test('from the altar through all stages to Beidou using only player inputs', () => {
  const game = new Voyage(() => 0.8)
  game.cast('dash')
  game.tick(frame, { shot: true, x: 1 })
  assert.equal(game.phase, 'intro')
  assert.equal(game.distance, 0)
  assert.equal(game.dash, 0)
  assert.equal(game.objects.length, 0)

  until(game, () => game.phase === 'flight', INTRO + 1)
  assert.equal(events(game, 'launch'), 1)
  for (let stage = 1; stage < stages.length; stage++) {
    until(game, () => game.stage === stage, 60, pilot)
  }
  until(game, () => game.phase === 'win', 60, pilot)
  assert.equal(game.distance, ROUTE)
  assert.ok(game.hp > 0)
  assert.ok(game.stats.kills > 0)
  assert.ok(game.stats.dodges > 0)
  assert.equal(game.stats.rides, 0)
  assert.equal(events(game, 'stage'), stages.length - 1)
  game.tick(frame, { shot: true })
  assert.equal(events(game, 'win'), 1)
})

test('an undefended flight ends in a single loss, then movement and spells stop', () => {
  const game = flight()
  until(game, () => game.phase === 'loss', 120)
  assert.equal(game.hp, 0)
  const distance = game.distance
  assert.ok(distance < ROUTE)
  game.cast('shield')
  game.tick(frame, { x: 1, shot: true })
  assert.equal(game.distance, distance)
  assert.equal(game.shield, 0)
  assert.equal(events(game, 'loss'), 1)
  assert.equal(events(game, 'win'), 0)
})

test('movement stays within the road and responds to both directions', () => {
  const game = flight()
  for (const sign of [1, -1]) {
    for (let i = 0; i < 90; i++) game.tick(frame, { x: sign, y: sign })
    assert.equal(game.x, X_LIMIT * sign)
    assert.equal(game.y, Y_LIMIT * sign)
  }
})

test('a ray warns before firing, hits a stationary rider once, then disappears', () => {
  const game = flight()
  const fire = () => ({ shot: true })
  until(game, () => game.rays.length > 0, 15, fire)
  const [ray] = game.rays
  assert.equal(events(game, 'warning'), 1)
  assert.equal(ray.pos, game[ray.axis])
  assert.ok(ray.time < -1)
  until(game, () => ray.time >= -0.1, 5, fire)
  assert.equal(events(game, 'laser'), 0)
  assert.equal(game.hp, 100)
  until(game, () => !game.rays.length, 2, fire)
  assert.equal(events(game, 'laser'), 1)
  assert.equal(events(game, 'damage'), 1)
  assert.ok(game.hp < 100)
  assert.equal(game.stats.dodges, 0)
})

test('steering clear of the marked lane counts as a dodge on either axis', () => {
  for (const [roll, axis] of [[0.2, 'x'], [0.8, 'y']]) {
    const game = flight(roll)
    until(game, () => game.rays.length > 0, 15, pilot)
    assert.equal(game.rays[0].axis, axis)
    until(game, () => !game.rays.length, 5, pilot)
    assert.equal(events(game, 'laser'), 1)
    assert.equal(events(game, 'damage'), 0)
    assert.equal(game.stats.dodges, 1)
  }
})

test('a timed shield absorbs a direct ray without awarding a dodge', () => {
  const game = flight()
  const fire = () => ({ shot: true })
  until(game, () => game.rays.some(r => r.time > -0.5), 15, fire)
  game.cast('shield')
  until(game, () => !game.rays.length, 2, fire)
  assert.equal(events(game, 'block'), 1)
  assert.equal(game.hp, 100)
  assert.equal(game.stats.dodges, 0)
})

test('each spell respects its own cooldown and can be recast after recovery', () => {
  const game = flight(0.8)
  for (const skill of Object.keys(cooldown)) {
    game.cast(skill)
    game.cast(skill)
    assert.equal(events(game, skill), 1)
    assert.equal(game.cd[skill], cooldown[skill])
  }
  for (const skill of Object.keys(cooldown)) {
    until(game, () => game.cd[skill] === 0, cooldown[skill] + 1)
    game.cast(skill)
    assert.equal(events(game, skill), 2)
  }
})

test('shots pursue the nearest approaching enemy and count a kill only once', () => {
  const game = flight()
  for (const z of [-30, -12]) game.add('wyvern', 0, 0, z, { hp: 1, homeX: 0, homeY: 0 })
  const [far, near] = game.objects
  game.cast('shot')
  until(game, () => game.stats.kills > 0, 1)
  assert.ok(game.objects.includes(far))
  assert.ok(!game.objects.includes(near))
  assert.equal(game.stats.kills, 1)
  assert.equal(events(game, 'kill'), 1)
})

test('dash accelerates, destroys a colliding monster and expires before its cooldown', () => {
  const game = flight()
  game.tick(frame)
  const normal = game.speed
  game.add('wyvern', 0, 0, -1, { hp: 3, homeX: 0, homeY: 0 })
  game.cast('dash')
  game.tick(frame)
  assert.ok(game.speed > normal)
  assert.equal(game.hp, 100)
  assert.equal(game.stats.kills, 1)
  until(game, () => !game.invincible, 3)
  assert.equal(game.speed, normal)
  assert.ok(game.cd.dash > 0)
})

test('low and high random rolls produce different rides, with temporary protection and speed', () => {
  const game = flight(0.2)
  until(game, () => game.dragon > 0, 35, pilot)
  const other = flight(0.8)
  until(other, () => other.distance >= game.distance, 35, pilot)
  assert.equal(other.stats.rides, 0)
  assert.equal(game.stats.rides, 1)
  assert.equal(events(game, 'dragon'), 1)
  const hp = game.hp
  game.tick(frame)
  const rideSpeed = game.speed
  assert.ok(rideSpeed > other.speed)
  game.hurt(24)
  assert.equal(game.hp, hp)
  until(game, () => game.dragon === 0, RIDE + 1, pilot)
  assert.equal(game.invincible, false)
  assert.ok(game.speed < rideSpeed)
  assert.equal(game.speed, 26 + 3 * game.stage)
})

test('orbs heal up to full health and reduce cooldowns only when collected', () => {
  const game = flight()
  game.hurt(7)
  game.cast('shield')
  game.add('orb', 5, 0, -0.5)
  game.tick(frame)
  assert.equal(game.hp, 93)
  assert.equal(game.stats.orbs, 0)
  const before = game.cd.shield
  game.add('orb', 0, 0, -0.5)
  game.tick(frame)
  assert.ok(game.hp > 93 && game.hp < 100)
  assert.ok(game.cd.shield < before - frame)
  assert.equal(game.cd.dash, 0)
  game.add('orb', 0, 0, -0.5)
  game.tick(frame)
  assert.equal(game.hp, 100)
  assert.equal(game.stats.orbs, 2)
  assert.equal(events(game, 'orb'), 2)
})

test('a lethal collision stops same-frame pickups and ray effects', () => {
  const game = flight()
  game.hurt(95)
  until(game, () => !game.invincible, 2)
  game.add('wyvern', 0, 0, -1, { hp: 3, homeX: 0, homeY: 0 })
  game.add('orb', 0, 0, -0.5)
  game.rays.push({ axis: 'x', pos: 0, time: -frame / 2 })
  game.tick(frame)
  assert.equal(game.phase, 'loss')
  assert.equal(game.hp, 0)
  assert.equal(game.stats.orbs, 0)
  assert.equal(game.events.at(-1).name, 'loss')
})

test('a zero time frame after pause leaves movement and shot bearings finite', () => {
  const game = flight()
  game.add('eye', 2, 1, -12, {hp: 4, homeX: 2, homeY: 1})
  game.cast('shot')
  game.tick(frame)
  const before = structuredClone(game.objects)
  game.tick(0)
  assert.deepEqual(game.objects, before)
  for (const value of [game.objects[0].bank, game.objects[0].pitch, game.objects[1].dx, game.objects[1].dy]) {
    assert.ok(Number.isFinite(value))
  }
})

test('boarding clears telegraphs and delays combat until the camera returns', () => {
  const game = flight()
  game.add('fire', 0, 0, -1, {toX: 0, toY: 0})
  game.rays.push({axis: 'y', pos: 0, time: -.1})
  game.board()
  assert.equal(game.objects.length, 0)
  assert.equal(game.rays.length, 0)
  while (game.revealing) {
    assert.equal(game.x,0)
    assert.equal(game.objects.length,0)
    assert.equal(game.rays.length,0)
    game.cast('dash')
    game.tick(frame, {x:1,shot:true})
  }
  assert.equal(game.stats.kills,0)
  assert.equal(game.hp,100)
  assert.ok(game.dragon>0)
  game.tick(frame, {x:1,shot:true})
  assert.ok(game.x>0)
  assert.ok(game.objects.some(o=>o.type==='shot'))
})

test('the winged beast banks, charges and commits to a dive', () => {
  const game=flight()
  until(game,()=>game.objects.some(o=>o.type==='wyvern'),3)
  const beast=game.objects.find(o=>o.type==='wyvern')
  const start=beast.x
  until(game,()=>beast.charge>.8,3)
  assert.ok(Math.abs(beast.x-start)>5)
  assert.ok(Math.abs(beast.bank)>.01)
  until(game,()=>beast.strike===1,2)
  assert.equal(beast.charge,0)
  assert.ok(beast.z<0)
})
