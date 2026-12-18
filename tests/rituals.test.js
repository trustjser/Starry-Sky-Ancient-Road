import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { createRider } from '../src/rider.js'
import { Rituals } from '../src/rituals.js'
import { buildArmillary } from '../src/summitArmillary.js'
import { ARRIVAL, INTRO, LANDING, ROUTE, Voyage } from '../src/voyage.js'

const events = game => game.events.map(e => e.name)

test('the altar, flight and summit play in order, then only the scenery clock advances', () => {
  const game = new Voyage(() => .8)
  const dt = 1 / 75
  for (let i = 0; i < (INTRO + 1) / dt && game.phase === 'intro'; i++) game.tick(dt)
  assert.deepEqual(events(game), ['ritual', 'ascend', 'launch'])
  for (let i = 0; i < 120 / dt && game.phase === 'flight'; i++) {
    game.cast('dash')
    if (!game.invincible) game.cast('shield')
    game.tick(dt, { shot: true })
  }
  assert.equal(game.phase, 'win')
  assert.equal(game.distance, ROUTE)
  assert.equal(game.arrival, 0)
  assert.equal(game.hazard, null)
  assert.equal(game.objects.length + game.rays.length, 0)
  assert.equal(game.speed + game.dash + game.shield + game.dragon, 0)
  const { t, elapsed, hp } = game
  const stats = { ...game.stats }
  game.tick(LANDING - dt)
  assert.equal(events(game).at(-1), 'win')
  game.tick(dt * 2)
  assert.equal(events(game).at(-1), 'land')
  for (let i = 0; i < ARRIVAL / dt; i++) {
    game.cast('dash')
    game.tick(dt, { shot: true, x: 1, y: 1 })
  }
  assert.deepEqual(events(game).filter(e => ['win', 'land', 'dawn'].includes(e)), ['win', 'land', 'dawn'])
  assert.ok(game.arrival > ARRIVAL && game.t > t + ARRIVAL)
  assert.equal(game.elapsed, elapsed)
  assert.equal(game.hp, hp)
  assert.equal(game.objects.length, 0)
  assert.deepEqual(game.stats, stats)
})

test('skip and replay apply only after victory and never queue stale arrival cues', () => {
  const game = new Voyage()
  game.launch()
  game.skipArrival()
  game.replayArrival()
  assert.equal(game.arrival, 0)
  assert.deepEqual(events(game), ['launch'])
  game.bossDefeated = true
  game.distance = ROUTE - .1
  game.tick(1 / 60)
  assert.equal(game.phase, 'win')
  game.events.length = 0
  game.tick(1)
  game.skipArrival()
  assert.equal(game.arrival, ARRIVAL)
  game.tick(2)
  game.skipArrival()
  assert.equal(game.arrival, ARRIVAL + 2)
  assert.deepEqual(events(game), [])
  game.replayArrival()
  assert.equal(game.arrival, 0)
  game.tick(ARRIVAL)
  assert.deepEqual(events(game), ['win', 'land', 'dawn'])
  assert.equal(game.distance, ROUTE)
})

// Exercise real rider geometry, wind, camera and scene switching in Node.
// Substitute only the landscape and atmospheric layers that need DOM textures.
function stage() {
  const place = () => ({ group: new T.Group(), update() {} })
  return Object.assign(Object.create(Rituals.prototype), {
    scene: { fog: new T.FogExp2() },
    rider: createRider(),
    sun: new T.DirectionalLight(),
    skyLight: new T.HemisphereLight(),
    glint: new T.Sprite(),
    mist() {},
    dust() {},
    places: { intro: place(), win: place() }
  })
}

test('the traveler lands and remains on stone, then a new journey restores the tripod', () => {
  const scene = stage()
  const camera = new T.PerspectiveCamera(56, 16 / 9, .1, 300)
  const { traveler, vessel } = scene.rider
  const draw = arrival => scene.draw({ phase: 'win', arrival }, camera)
  draw(0)
  assert.ok(traveler.getWorldPosition(new T.Vector3()).y > 5)
  assert.ok(vessel.visible)
  draw(LANDING - 1)
  assert.ok(vessel.position.x < 0 && vessel.scale.x < 1)
  for (const time of [LANDING, ARRIVAL, ARRIVAL + 30]) {
    draw(time)
    assert.ok(scene.places.win.group.visible && !scene.places.intro.group.visible)
    assert.equal(vessel.visible, false)
    assert.ok(traveler.getWorldPosition(new T.Vector3()).length() < .01)
  }
  scene.draw(new Voyage(), camera)
  assert.ok(!scene.places.win.group.visible && scene.places.intro.group.visible)
  assert.ok(vessel.visible && vessel.scale.equals(new T.Vector3(1, 1, 1)))
  assert.ok(vessel.position.length() === 0 && traveler.scale.y === 1)
  const height = traveler.getWorldPosition(new T.Vector3()).y
  scene.draw({ phase: 'intro', t: INTRO - .1 }, camera)
  assert.ok(traveler.getWorldPosition(new T.Vector3()).y > height + 5)
})

test('cinematic framing keeps the rider and tripod in view on desktop and phone', () => {
  const scene = stage()
  const point = new T.Vector3()
  const matrix = new T.Matrix4()
  const bounds = new T.Box3()
  for (const aspect of [16 / 9, 1, 390 / 844]) {
    const camera = new T.PerspectiveCamera(56, aspect, .1, 300)
    for (const phase of ['intro', 'win']) {
      const duration = phase === 'intro' ? INTRO : ARRIVAL
      for (let t = 0; t <= duration; t += .25) {
        scene.draw({ phase, t, arrival: t }, camera)
        camera.updateMatrixWorld()
        scene.rider.root.updateMatrixWorld()
        bounds.makeEmpty()
        scene.rider.root.traverseVisible(node => {
          if (!node.isMesh) return
          matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(node.matrixWorld)
          const { position } = node.geometry.attributes
          for (let i = 0; i < position.count; i++) {
            bounds.expandByPoint(point.fromBufferAttribute(position, i).applyMatrix4(matrix))
          }
        })
        const { min, max } = bounds
        const shot = `${phase} at ${t}s, aspect ${aspect}: ${min.toArray()} to ${max.toArray()}`
        assert.ok(min.x > -1 && max.x < 1 && min.z > -1 && max.z < 1, shot)
        assert.ok(min.y > -.9 && max.y < .9 && max.y - min.y > .1, shot)
      }
    }
  }
})

test('the seven-star calendar stays in frame throughout the final camera drift', () => {
  const scene = stage()
  const summit = scene.places.win
  summit.update = buildArmillary(summit.group)
  const ring = summit.group.getObjectByName('符文历带')
  const point = new T.Vector3()
  for (const aspect of [1240 / 588, 16 / 9, 390 / 844]) {
    const camera = new T.PerspectiveCamera(56, aspect, .1, 300)
    for (let arrival = ARRIVAL; arrival <= ARRIVAL + 27; arrival++) {
      scene.draw({ phase: 'win', arrival }, camera)
      camera.updateMatrixWorld()
      summit.group.updateMatrixWorld()
      const { position } = ring.geometry.attributes
      for (let i = 0; i < position.count; i++) {
        point.fromBufferAttribute(position, i).applyMatrix4(ring.matrixWorld).project(camera)
        assert.ok(point.x > 0 && point.x < 1 && Math.abs(point.y) < 1, `ring clipped at ${arrival}s on ${aspect}`)
      }
    }
  }
})

test('touchdown uses physical cloth billow and dignified tripod dissolution instead of rubber squash or top-spin', () => {
  const scene = stage()
  const camera = new T.PerspectiveCamera(56, 16 / 9, .1, 300)
  const { traveler, vessel } = scene.rider

  for (let t = 0; t <= ARRIVAL; t += 0.1) {
    scene.draw({ phase: 'win', arrival: t }, camera)
    assert.ok(Math.abs(traveler.scale.y - 1) < 1e-6, `unexpected rubber Y-squash at t=${t}: ${traveler.scale.y}`)
    if (vessel.visible) {
      assert.ok(Math.abs(vessel.rotation.y) < 0.85, `unexpected tripod top-spin at t=${t}: ${vessel.rotation.y}`)
    }
  }

  const spanAt = t => {
    scene.draw({ phase: 'win', arrival: t }, camera)
    let maxSpan = 0
    traveler.traverse(node => {
      if (!node.isMesh) return
      const { position } = node.geometry.attributes
      for (let i = 0; i < position.count; i++) {
        maxSpan = Math.max(maxSpan, Math.hypot(position.getX(i), position.getZ(i)))
      }
    })
    return maxSpan
  }

  const shockSpan = spanAt(LANDING + 0.22)
  const calmSpan = spanAt(ARRIVAL + 10)
  assert.ok(shockSpan > calmSpan + 0.08, `expected landing qi-wave to billow garments wider (${shockSpan} vs ${calmSpan})`)
})
