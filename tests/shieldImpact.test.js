import test from 'node:test'
import assert from 'node:assert/strict'
import { Group, Quaternion, Vector3 } from 'three'
import { Voyage, SHIELD_DURATION } from '../src/voyage.js'
import { createShield } from '../src/shield.js'

const dt = 1 / 75
const blocks = game => game.events.filter(e => e.name === 'block')

function guardedFlight() {
  const game = new Voyage(() => .8)
  game.launch()
  game.cast('shield')
  return game
}

function checkDirection({ direction }, x, y, z) {
  const length = Math.hypot(x, y, z)
  assert.ok(Math.abs(direction.x - x / length) < 1e-6)
  assert.ok(Math.abs(direction.y - y / length) < 1e-6)
  assert.ok(Math.abs(direction.z - z / length) < 1e-6)
}

test('shield impacts use the approaching body while the event stays on the rider', () => {
  for (const type of ['fire', 'wyvern', 'eye']) {
    const game = guardedFlight()
    game.x = -2
    game.y = 1
    game.add(type, -1.5, .8, -1, { homeX: -1.5, homeY: .8, fired: true })
    const [body] = game.objects
    game.tick(dt)
    assert.equal(game.hp, 100)
    assert.equal(game.objects.length, 0)
    const [impact] = blocks(game)
    assert.deepEqual([impact.x, impact.y, impact.z], [game.x, game.y, 0])
    checkDirection(impact, body.x - game.x, body.y - game.y, body.z)
  }
})

test('crossing rays have distinct entry directions and still hit just once each', () => {
  const game = guardedFlight()
  game.rays.push({ axis: 'x', pos: 0, time: 0 }, { axis: 'y', pos: .5, time: 0 })
  game.tick(dt)
  game.tick(dt)
  const hits = blocks(game)
  assert.equal(hits.length, 2)
  checkDirection(hits[0], 0, -1.07, .12)
  checkDirection(hits[1], -Math.sqrt(1.07 ** 2 - .5 ** 2), .5, .12)
  assert.equal(game.hp, 100)
  assert.equal(game.stats.dodges, 0)
})

test('pulse and horizon impacts point toward the celestial source at contact', () => {
  for (const distance of [345, 1100]) {
    const game = guardedFlight()
    game.distance = distance
    game.nextEnemy = game.nextRay = game.nextOrb = game.nextDragon = Infinity
    for (let i = 0; i < SHIELD_DURATION / dt && !blocks(game).length; i++) game.tick(dt)
    assert.equal(blocks(game).length, 1)
    const { x, y } = game.hazard
    checkDirection(blocks(game)[0], x - game.x, y - game.y, -.56)
    assert.equal(game.hp, 100)
  }
})

test('central and unlocated impacts are finite and only the active shield emits a bearing', () => {
  const game = guardedFlight()
  assert.equal(SHIELD_DURATION, 3)
  assert.equal(game.shield, SHIELD_DURATION)
  game.hurt(8)
  game.hurt(8, { x: game.x, y: game.y, z: 0 })
  assert.equal(blocks(game).length, 2)
  for (const event of blocks(game)) checkDirection(event, 0, 0, -1)
  game.tick(SHIELD_DURATION)
  game.cast('dash')
  game.hurt(8)
  assert.equal('direction' in game.events.at(-1), false)
  assert.equal(blocks(game).length, 3)
  game.tick(game.dash)
  game.hurt(8)
  game.hurt(8)
  assert.equal(game.hp, 92)
  assert.equal(blocks(game).length, 3)
})

test('createShield builds NaN-safe shaders, 4 hit slots, and banked world-to-local impacts', () => {
  const craft = new Group()
  const shield = createShield(craft)
  const root = craft.getObjectByName('玄黄母气盾')
  const shell = root.getObjectByName('青玉护罩')
  const threads = root.getObjectByName('绕鼎灵丝')
  const sparks = root.getObjectByName('玄黄星尘')
  assert.ok(root && shell && threads && sparks)
  assert.equal(root.visible, false)

  // Verify shader NaN safety under 4x MSAA / Metal WebGL2 (no pow on potentially-zero bases).
  for (const node of [shell, threads, sparks]) {
    for (const src of [node.material.vertexShader, node.material.fragmentShader]) {
      assert.ok(!/pow\(\s*(?:fract|max\(\s*0\.?0*\s*,)/.test(src), `unsafe pow() found in ${node.name}`)
    }
    const pos = node.geometry.attributes.position
    assert.ok(pos.array.every(Number.isFinite))
  }
  assert.equal(sparks.geometry.attributes.position.array[0] > 0, true, 'spark seeds must avoid exact 0')

  const { uniforms } = shell.material
  assert.equal(uniforms.hits.value.length, 4)

  // Rotate craft without pre-updating matrixWorld; shield.update must still resolve fresh local bearings.
  craft.rotation.set(0.12, -0.18, 0.35, 'YXZ')
  const worldBearing = new Vector3(0.6, 0.5, -0.62).normalize()
  shield.block(worldBearing)
  shield.block({ x: 0, y: 0, z: 0 }) // degenerate input falls back safely to -Z
  shield.resize(1440)
  assert.equal(uniforms.viewport.value, 1440)

  const sim = { t: 10, shield: SHIELD_DURATION - 0.5 }
  shield.update(sim, 0)
  assert.equal(root.visible, true)
  assert.equal(uniforms.warn.value, 0)

  const inv = new Quaternion()
  craft.getWorldQuaternion(inv).invert()
  const expected = worldBearing.clone().applyQuaternion(inv).normalize()
  const hit0 = uniforms.hits.value[0]
  assert.ok(Math.abs(hit0.x - expected.x) < 1e-5)
  assert.ok(Math.abs(hit0.y - expected.y) < 1e-5)
  assert.ok(Math.abs(hit0.z - expected.z) < 1e-5)
  assert.equal(hit0.w, 0)

  const hit1 = uniforms.hits.value[1]
  assert.deepEqual([hit1.x, hit1.y, hit1.z, hit1.w], [0, 0, -1, 0])

  // Expiring breath activates in the final ~0.85s, then clears cleanly at shield === 0.
  shield.update({ t: 12.6, shield: 0.4 }, 0)
  assert.ok(uniforms.warn.value > 0.5 && uniforms.warn.value < 1)
  assert.ok(uniforms.hits.value[0].w === 1)

  shield.update({ t: 13.0, shield: 0 }, 0)
  assert.equal(root.visible, false)
  assert.equal(uniforms.warn.value, 0)
  assert.ok(uniforms.hits.value.every(h => h.w === 1))
})
