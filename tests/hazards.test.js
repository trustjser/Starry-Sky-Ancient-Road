import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene } from 'three'
import { Voyage } from '../src/voyage.js'
import { createHazards, hazardMessage, stepHazards } from '../src/hazards.js'

const dt = 1 / 60
const count = (game, name) => game.events.filter(e => e.name === name).length

function start(distance) {
  const game = new Voyage(() => .8)
  game.launch()
  game.distance = distance
  game.stage = Math.floor(distance / 1000)
  game.nextEnemy = game.nextOrb = game.nextDragon = game.nextRay = Infinity
  game.tick(dt)
  return game
}

function until(game, done, input = () => ({})) {
  for (let i = 0; i < 600 && !done(); i++) game.tick(dt, input())
  assert.ok(done(), 'Timed out at ' + game.distance)
}

test('celestial encounters never share a ray or ride, even on a dash-heavy flight', () => {
  const cases = [
    // With RIDE=15, the three dragon rides span past the later encounter windows without overlapping them.
    { roll: .2, dash: true, rides: 3, expected: ['pulsar'] },
    { roll: .8, dash: true, rides: 0, expected: ['pulsar', 'blackHole', 'pulsar'] },
    { roll: .8, dash: false, rides: 0, expected: ['pulsar', 'blackHole', 'pulsar'] }
  ]
  for (const { roll, dash, rides, expected } of cases) {
    const game = new Voyage(() => roll)
    game.launch()
    game.grace = 180 // Isolate scheduling from combat losses.
    const seen = []
    let previous = null
    for (let i = 0; i < 7500 && game.phase === 'flight'; i++) {
      if (dash) game.cast('dash')
      game.tick(dt)
      if (game.hazard) {
        if (game.hazard !== previous) seen.push(game.hazard.type)
        assert.equal(game.rays.length, 0)
        assert.equal(game.dragon, 0)
        assert.ok(game.objects.every(o => o.type === 'orb'))
        assert.ok(game.nextEnemy > game.distance && game.nextRay > game.distance)
      }
      previous = game.hazard
    }
    assert.equal(game.stats.rides, rides)
    assert.deepEqual(seen, expected)
    assert.equal(game.hazard, null)
  }
})

test('an earlier ray resolves before a new warning and preview does not advance hazards', () => {
  const game = start(344)
  game.distance = 346
  game.rays.push({ axis: 'y', pos: 2, time: .51, fired: true })
  game.tick(dt)
  assert.equal(game.hazard, null)
  until(game, () => game.hazard)
  assert.equal(game.rays.length, 0)
  const h = structuredClone(game.hazard)
  game.phase = 'preview'
  game.distance += 10
  stepHazards(game, dt)
  assert.deepEqual(game.hazard, h)
})

test('black hole pulls a drifting rider inward but steering can overcome gravity', () => {
  const idle = start(1100)
  assert.match(hazardMessage(idle), /向左/)
  until(idle, () => idle.hazard.progress > .30)
  assert.ok(idle.x > 1 && idle.y > 0)
  until(idle, () => !idle.hazard)
  assert.equal(count(idle, 'damage'), 2)
  assert.equal(idle.hp, 76)
  assert.equal(hazardMessage(idle), '')

  const steer = start(1100)
  until(steer, () => steer.x > 1)
  until(steer, () => !steer.hazard, () => ({ x: -1 }))
  assert.ok(steer.x < -5)
  assert.equal(steer.hp, 100)
})

test('dash escapes gravity while the shield absorbs horizon damage without stopping the drift', () => {
  const game = start(1100)
  until(game, () => game.x > .4)
  game.cast('dash')
  const x = game.x
  for (let i = 0; i < 30; i++) game.tick(dt)
  assert.equal(game.x, x)
  game.cast('shield')
  until(game, () => count(game, 'block'))
  assert.ok(game.x > x)
  assert.equal(game.hp, 100)
})

test('both radiation fronts give advance warning and hit only once as the expanding ring crosses', () => {
  const game = start(345)
  assert.equal(count(game, 'warning'), 1)
  assert.match(hazardMessage(game), /向左出圈/)
  until(game, () => game.hazard.radius > 0)
  assert.equal(game.hp, 100)
  assert.equal(count(game, 'laser'), 1)
  until(game, () => game.hp < 100)
  assert.ok(game.hazard.radius > 2 && game.hazard.radius < 3)
  until(game, () => !game.hazard)
  assert.equal(count(game, 'warning'), 2)
  assert.equal(count(game, 'laser'), 2)
  assert.equal(count(game, 'damage'), 2)
  assert.equal(game.hp, 84)
})

test('steer beyond each pulse, or time a shield and a dash to cross both fronts', () => {
  const steer = start(345)
  until(steer, () => !steer.hazard, () => ({ x: steer.hazard.cycle ? 1 : -1 }))
  assert.equal(steer.hp, 100)
  assert.equal(count(steer, 'block'), 0)

  const guard = start(2020)
  until(guard, () => count(guard, 'laser') === 1)
  guard.cast('shield')
  until(guard, () => count(guard, 'laser') === 2)
  guard.cast('dash')
  until(guard, () => !guard.hazard)
  assert.equal(count(guard, 'block'), 2)
  assert.equal(guard.hp, 100)
})

test('a lethal pulse ends the frame before a same-frame pickup', () => {
  const game = start(345)
  until(game, () => game.hazard.radius > 2.2)
  game.hp = 1
  game.add('orb', game.x, game.y, -4)
  until(game, () => game.phase === 'loss')
  assert.equal(game.stats.orbs, 0)
  assert.equal(game.events.at(-1).name, 'loss')
})

test('the renderer can be reused through both encounters and hides after exit', () => {
  const scene = new Scene()
  const draw = createHazards(scene)
  for (const d of [345, 1100]) {
    const game = start(d)
    until(game, () => !game.hazard, () => {
      draw(game)
      assert.ok(scene.children.some(child => child.visible))
    })
    draw(game)
    assert.ok(scene.children.every(child => !child.visible))
  }
})

test('distant apparitions settle onto their damage radii before contact without changing the sky', () => {
  const scene = new Scene()
  const sky = { roll: {value: .16}, mixStage: {value: .42}, speed: {value: .51} }
  const draw = createHazards(scene, sky)
  const field = scene.children[0]
  const snapshot = structuredClone(sky)
  for (const distance of [1100,345]) {
    const game = start(distance)
    until(game, () => game.hazard.progress > .08)
    draw(game)
    const surface = field.children.find(mesh => mesh.visible)
    const uniforms = surface.material.uniforms
    assert.ok(surface.scale.x > 1 && field.position.z < -2)
    assert.ok(surface.renderOrder > 0 && surface.renderOrder < 5)
    assert.equal(surface.material.depthWrite,false)
    assert.equal(uniforms.mixStage,sky.mixStage)
    until(game, () => game.hp < 100)
    draw(game)
    assert.equal(surface.scale.x,1)
    assert.equal(uniforms.opacity.value,1)
    assert.equal(field.position.x,game.hazard.x)
    assert.equal(field.position.y,game.hazard.y)
    if (game.hazard.type === 'pulsar') {
      assert.equal(uniforms.radius.value,game.hazard.radius)
      assert.equal(uniforms.frontOpacity.value,1)
    } else {
      assert.equal(uniforms.horizon.value,1.48)
    }
  }
  assert.deepEqual(sky,snapshot)
})

test('hazard warning and laser events carry hazard type and spatial x for differentiated spatial audio', () => {
  const pulsarGame = start(345)
  const pulsarWarn = pulsarGame.events.find(e => e.name === 'warning')
  assert.equal(pulsarWarn.type, 'pulsar')
  assert.ok(Number.isFinite(pulsarWarn.x) && pulsarWarn.x !== 0)
  until(pulsarGame, () => count(pulsarGame, 'laser') === 1)
  const pulsarWave = pulsarGame.events.find(e => e.name === 'laser')
  assert.equal(pulsarWave.type, 'pulsar')
  assert.ok(Number.isFinite(pulsarWave.x))

  const holeGame = start(1100)
  const holeWarn = holeGame.events.find(e => e.name === 'warning')
  assert.equal(holeWarn.type, 'blackHole')
  assert.ok(Number.isFinite(holeWarn.x) && holeWarn.x !== 0)
})
