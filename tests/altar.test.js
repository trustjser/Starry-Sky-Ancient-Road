import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { createDais } from '../src/dais.js'
import { makeDing } from '../src/ding.js'
import { createIncense } from '../src/incense.js'
import { createRider } from '../src/rider.js'
import { Rituals } from '../src/rituals.js'
import { buildSummitAltar } from '../src/summitAltar.js'
import { ARRIVAL, INTRO } from '../src/voyage.js'

function checkGeometry(root) {
  root.traverse(({ geometry, name }) => {
    if (!geometry) return
    const { attributes, index } = geometry
    const { count } = attributes.position
    assert.ok(count > 0)
    for (const [key, field] of Object.entries(attributes)) {
      assert.equal(field.count, count, name + ' ' + key)
      assert.ok(field.array.every(Number.isFinite), name + ' ' + key)
    }
    if (index) assert.ok(index.array.every(i => i < count), name + ' index')
  })
}

test('the cast vessel retains its silhouette and shares geometry without sharing the qi pulse', () => {
  const intro = new T.Group(), flight = new T.Group()
  const first = makeDing(intro), second = makeDing(flight)
  checkGeometry(intro)
  const bounds = new T.Box3().setFromObject(intro)
  assert.ok(bounds.min.x < -.9 && bounds.max.x > .9, 'missing flared ears')
  assert.ok(bounds.max.y > .3 && bounds.max.y < .5)
  assert.ok(Math.abs(bounds.min.y + 1.22) < .01, 'foot-to-rim distance changed')
  assert.ok(bounds.max.z > .85 && bounds.min.z < -.8)
  const geometries = new Set(intro.children.map(m => m.geometry))
  assert.ok(flight.children.every(m => geometries.has(m.geometry)))
  assert.ok(intro.children.some(m => m.material === first))
  assert.ok(flight.children.some(m => m.material === second))
  const initial = second.emissiveIntensity
  first.emissiveIntensity = initial + 1
  assert.equal(second.emissiveIntensity, initial)
})

test('the three feet meet the basalt at rest and the altar charges before takeoff, including on replay', () => {
  const group = new T.Group()
  const update = createDais(group)
  const stone = group.getObjectByName('玄武岩祭台')
  const heat = group.getObjectByName('熔金地脉').material.uniforms
  checkGeometry(group)
  group.updateMatrixWorld()
  // Use the actual cinematic height and deployment timeline. Only the mist,
  // overhead glow and other browser-dependent textures need substitutes.
  const rider = createRider()
  const stage = Object.assign(Object.create(Rituals.prototype), {
    rider, scene: { fog: new T.FogExp2() }, sun: new T.DirectionalLight(),
    skyLight: new T.HemisphereLight(), glint: new T.Sprite(), mist() {}, dust() {},
    places: { intro: { group, update } }
  })
  const camera = new T.PerspectiveCamera(52, 16 / 9, .1, 300)
  const draw = t => {
    stage.draw({ phase: 'intro', t }, camera)
    rider.root.updateMatrixWorld()
    assert.equal(heat.clock.value, t)
  }
  draw(0)
  assert.equal(heat.charge.value, 0)
  const feet = []
  const point = new T.Vector3()
  rider.vessel.traverse(node => {
    if (!node.isMesh) return
    const { position } = node.geometry.attributes
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld)
      assert.ok(point.y >= -.005, 'vessel intersects stone')
      if (point.y > .01) continue
      let foot = feet.find(f => f.distanceToPoint(point) < .4)
      if (!foot) {
        foot = new T.Box3()
        feet.push(foot)
      }
      foot.expandByPoint(point)
    }
  })
  assert.equal(feet.length, 3)
  const ray = new T.Raycaster()
  for (const foot of feet) {
    const center = foot.getCenter(new T.Vector3())
    ray.set(center.clone().setY(1), new T.Vector3(0, -1, 0))
    const [hit] = ray.intersectObject(stone)
    assert.ok(hit && Math.abs(hit.point.y - foot.min.y) < .01)
  }
  draw(INTRO * .5)
  assert.ok(heat.charge.value > 0 && heat.charge.value < 1)
  draw(INTRO * .9)
  assert.equal(heat.charge.value, 1)
  assert.ok(new T.Box3().setFromObject(rider.vessel).min.y > 1)
  draw(0)
  assert.equal(heat.charge.value, 0)
  assert.ok(Math.abs(new T.Box3().setFromObject(rider.vessel).min.y) < .01)
})

test('the five-colour landing altar shares stone with Hangu but keeps its stairs clear and lights independent', () => {
  const departure = new T.Group(), arrival = new T.Group()
  const launch = createDais(departure)
  const land = buildSummitAltar(arrival, { value: 0 }, { value: 0 })
  checkGeometry(arrival)
  const gems = arrival.getObjectByName('五色玉髓')
  const colors = new Set()
  for (let i = 0; i < gems.count; i++) {
    const color = new T.Color()
    gems.getColorAt(i, color)
    colors.add(color.getHex())
  }
  assert.equal(colors.size, 5)
  const before = departure.getObjectByName('玄武岩祭台').geometry
  const after = arrival.getObjectByName('玄武岩祭台').geometry
  assert.equal(before.attributes.position, after.attributes.position)
  assert.ok(after.drawRange.count < before.index.count && before.drawRange.count >= before.index.count)
  const heat = group => group.getObjectByName('熔金地脉').material.uniforms.charge.value
  launch(0, 0)
  land(ARRIVAL)
  assert.equal(heat(departure), 0)
  assert.equal(heat(arrival), 1)
  launch(INTRO, 1)
  land(0)
  assert.equal(heat(departure), 1)
  assert.equal(heat(arrival), 0)
})

test('the five currents ignite at their own steles, carry sparks upward and fade cleanly', () => {
  const tablets = [0xffebbe, 0xff9853, 0x60e6c5, 0x8fcfff, 0xffbd60].map((hex, i) => {
    const angle = (i - 2) * .54
    const source = new T.Vector3(14 * Math.sin(angle), 3 + i, 14 * Math.cos(angle))
    return { angle, source, tint: new T.Color(hex) }
  })
  const root = new T.Group()
  const update = createIncense(root, tablets)
  const lines = root.children.find(o => o.isMesh)
  const dust = root.children.find(o => o.isPoints)
  const { position, sideWidth, radiance } = lines.geometry.attributes
  const sparks = dust.geometry.attributes.position
  const p = new T.Vector3()
  function centralHeight() {
    let top = 0
    for (let i = 0; i < sparks.count; i++) {
      p.fromBufferAttribute(sparks, i)
      if (Math.hypot(p.x, p.z) < 4) top = Math.max(top, p.y)
    }
    return top
  }
  const advance = (t, height) => {
    update(t, t / INTRO, height)
    checkGeometry(root)
    assert.equal(lines.geometry.attributes.position, position)
    assert.equal(dust.geometry.attributes.position, sparks)
  }
  advance(0, 1.222)
  const start = centralHeight()
  advance(INTRO * .58, 1.3)
  const found = new Set()
  for (let i = 0; i < position.count; i += 2) {
    // Camera-facing strands need a signed width on each side of the same point.
    assert.ok(sideWidth.getX(i) < 0 && sideWidth.getX(i) === -sideWidth.getX(i + 1))
    if (radiance.getX(i) + radiance.getY(i) + radiance.getZ(i) < .05) continue
    p.fromBufferAttribute(position, i)
    for (const tablet of tablets) if (tablet.source.distanceTo(p) < 1) found.add(tablet)
  }
  assert.equal(found.size, tablets.length)
  const mid = position.array.slice()
  advance(INTRO * .91, 6)
  assert.ok(centralHeight() > start + 5)
  advance(INTRO, 16)
  assert.ok(radiance.array.every(v => v === 0))
  advance(INTRO * .58, 1.3)
  assert.deepEqual(position.array, mid, 'replay retained a previous-frame deformation')
})
