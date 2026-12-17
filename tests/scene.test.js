import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3, Group, Vector3 } from 'three'
import { createDragons } from '../src/dragons.js'
import { createRider } from '../src/rider.js'
import { createBeast } from '../src/beasts.js'
import { createSummit } from '../src/summit.js'
import { fissure, wake } from '../src/sorcery.js'
import { ARRIVAL, LANDING } from '../src/voyage.js'

test('the procession has nine independent moving skeletons and finite chain transforms', () => {
  const {root,heads,update}=createDragons()
  assert.equal(new Set(heads).size,9)
  const chains=root.children.find(o=>o.isInstancedMesh)
  assert.ok(chains.count>9)
  const start=heads.map(h=>h.position.clone())
  for(let frame=0;frame<=120;frame++){
    update(frame/15+23.3)
    root.updateMatrixWorld()
    for(const head of heads){
      const eye=head.localToWorld(new Vector3(0,.16,-.18))
      assert.ok(eye.toArray().every(Number.isFinite))
      assert.ok(eye.z<-9)
    }
    assert.ok(chains.instanceMatrix.array.every(Number.isFinite))
  }
  assert.ok(heads.every((h,i)=>h.position.distanceTo(start[i])>.1))
})

test('dragon sculpture equips UV-mapped PBR scale normal/roughness maps, 3D glossy eyes, feathered hair-card mane and forged stadium chain links', () => {
  const { root, heads, update } = createDragons()
  update(12.4)
  const skinned = []
  root.traverse(node => {
    if (node.isSkinnedMesh) skinned.push(node)
  })
  assert.equal(skinned.length, 36, 'expected 9 dragons x 4 skinned passes (hide + ember firelight + maneCore + maneWisp)')

  const hideMesh = skinned[0]
  const { position, normal, uv } = hideMesh.geometry.attributes
  assert.ok(uv && uv.count === position.count, 'expected UV attribute on dragon geometry for tangent-space PBR normal mapping')
  assert.ok(uv.array.every(Number.isFinite) && normal.array.every(Number.isFinite))
  assert.ok(position.count > 25000, `expected high-detail dragon sculpt (>25k shared vertices), got ${position.count}`)
  assert.ok(hideMesh.material.normalMap && hideMesh.material.roughnessMap, 'expected procedural PBR normalMap and roughnessMap on dragon hide')

  // Verify dedicated feathered silk hair-card mane passes (alpha-tested dense core + wispy translucent outer veil)
  const maneCore = skinned[2]
  const maneWisp = skinned[3]
  const hairTex = maneCore.material.uniforms?.hairMap?.value
  assert.ok(hairTex?.isDataTexture, 'expected procedural multi-strand hair texture on maneCore')
  let opaqueHair = 0, clearHair = 0
  for (let i = 3; i < hairTex.image.data.length; i += 4) {
    if (hairTex.image.data[i] > 180) opaqueHair++
    else if (hairTex.image.data[i] < 30) clearHair++
  }
  const texPixels = hairTex.image.width * hairTex.image.height
  assert.ok(opaqueHair > texPixels * 0.20, `expected dense hair strand alpha (>20% opaque pixels), got ${(100 * opaqueHair / texPixels).toFixed(1)}%`)
  assert.ok(clearHair > texPixels * 0.15, `expected feathered transparent hair gaps (>15% clear pixels), got ${(100 * clearHair / texPixels).toFixed(1)}%`)
  assert.ok(maneWisp.material.transparent && !maneWisp.material.depthWrite, 'expected soft translucent wispy outer mane veil')
  assert.ok(maneCore.geometry.attributes.position.count > 6000, 'expected dense feathered hair-card mane geometry')

  // Verify dedicated 3D glossy sculpted dragon eyes attached to each head bone (2 eyes per dragon = 18 total)
  const eyes = []
  for (const head of heads) {
    head.traverse(node => {
      if (node.isMesh && node.name === 'dragon-eye') eyes.push(node)
    })
  }
  assert.equal(eyes.length, 18, 'expected 18 dedicated 3D glossy dragon eyeballs (2 per dragon head)')
  const eyeFrag = eyes[0].material.fragmentShader
  assert.ok(eyeFrag && !/pow\(\s*max\(\s*0\.?0*\s*,/.test(eyeFrag), 'expected NaN-safe custom dragon iris/cornea shader')

  // Verify forged chain links have elongated stadium geometry natively rather than 8x non-uniform torus stretching
  const chains = root.children.find(o => o.isInstancedMesh)
  chains.geometry.computeBoundingBox()
  const size = new Vector3()
  chains.geometry.boundingBox.getSize(size)
  assert.ok(size.y / size.x > 1.55, `expected elongated stadium chain-link geometry, got aspect ${(size.y / size.x).toFixed(2)}`)
  const m = chains.instanceMatrix.array
  const sx = Math.hypot(m[0], m[1], m[2])
  const sy = Math.hypot(m[4], m[5], m[6])
  assert.ok(sy / sx < 2.2, `expected proportional chain-link instance scaling without 8x ribbon distortion, got ${(sy / sx).toFixed(2)}`)
})

test('rider and both beasts animate without invalid vertices or pose transforms',()=>{
  for(const model of [createRider(),createBeast('wyvern'),createBeast('eye')]){
    for(const args of [[.1,0,0],[3.1,1,.25],[6.2,0,1]]){
      model.update(...args)
      model.root.updateMatrixWorld()
      model.root.traverse(node=>{
        assert.ok(node.matrixWorld.elements.every(Number.isFinite))
        if(!node.geometry)return
        const {position}=node.geometry.attributes
        assert.ok(position.array.every(Number.isFinite))
        if(node.geometry.index)assert.ok(node.geometry.index.array.every(i=>i<position.count))
      })
    }
  }
})

test('summit keeps the armillary below the palace vista and lights its seven stars on landing', () => {
  const root = new Group()
  const update = createSummit(root)
  for (const name of ['仙台断阶', '迎客古松', '北斗浑天仪', '北斗星脉', '云海仙鹤', '苍岩叠嶂', '苍松针簇', '山蕨与芒草']) {
    assert.ok(root.getObjectByName(name), `missing summit landmark: ${name}`)
  }
  const instrument = root.getObjectByName('北斗浑天仪')
  const stars = instrument.getObjectByName('北斗七星')
  const calendar = instrument.getObjectByName('符文历带')
  assert.equal(stars.count, 7)
  update(0)
  const dormant = stars.instanceMatrix.array.slice()
  const initial = calendar.rotation.y
  update(ARRIVAL)
  root.updateMatrixWorld()
  const bounds = new Box3().setFromObject(instrument, true)
  assert.ok(bounds.max.y < 2 && bounds.min.x > 2.5, 'casting blocks the dawn')
  assert.ok(calendar.rotation.y > initial)
  for (let i = 0; i < stars.count; i++) {
    assert.ok(stars.instanceMatrix.array[i * 16] > dormant[i * 16], 'dormant guide star')
  }
  update(0)
  assert.equal(calendar.rotation.y, initial)
  assert.deepEqual(stars.instanceMatrix.array, dormant)

  // Ensure no distant 3D floating island blocks the right-side painted celestial palace (x > 8, z < -25).
  for (const child of root.children) {
    if (child.position.z < -25) {
      assert.ok(child.position.x <= 8, `distant 3D peak at (${child.position.x}, ${child.position.z}) blocks eastern palace vista`)
    }
  }

  const veins = root.getObjectByName('北斗星脉')
  update(2.0)
  const before = veins.material.uniforms.awaken.value
  update(7.5)
  const after = veins.material.uniforms.awaken.value
  assert.ok(before < 0.15 && after > 0.8, `expected dipper veins to awaken after landing (before=${before}, after=${after})`)

  for (const t of [0, 2.5, LANDING, 6.2, ARRIVAL, ARRIVAL + 15]) {
    update(t)
    root.updateMatrixWorld()
    root.traverse(node => {
      assert.ok(node.matrixWorld.elements.every(Number.isFinite))
      if (node.isInstancedMesh) {
        assert.ok(node.instanceMatrix.array.every(Number.isFinite))
      }
      if (!node.geometry) return
      const { position } = node.geometry.attributes
      assert.ok(position.array.every(Number.isFinite))
      if (node.geometry.index) assert.ok(node.geometry.index.array.every(i => i < position.count))
    })
  }
})

test('sorcery trail and spell shaders guard against negative pow bases and zero-length normalize under 4x MSAA', () => {
  const root = new Group()
  const updateWake = wake(root)
  updateWake({ speed: 26, dragon: 0, x: 0, y: 0, t: 1.2 }, 1 / 60, 0.5)
  fissure(root)

  const shaders = []
  root.traverse(node => {
    if (node.isMesh && node.material?.fragmentShader) {
      shaders.push(node.material.fragmentShader)
    }
  })
  assert.ok(shaders.length >= 15, 'expected wake and fissure ShaderMaterials to be collected')
  for (const frag of shaders) {
    assert.ok(!/pow\(\s*1\.\s*-\s*x\s*,/.test(frag), `unguarded pow(1.-x, ...) causes NaN under 4x MSAA UV extrapolation:\n${frag}`)
    assert.ok(!/pow\(\s*max\(\s*0\.?0*\s*,/.test(frag), `pow(max(0., ...), ...) can produce NaN when base is 0 on Metal/WebGL:\n${frag}`)
    assert.ok(!/normalize\(\s*p\s*\)/.test(frag), `normalize(p) produces NaN at p=(0,0):\n${frag}`)
  }
})
