import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { Box3, Group, Vector3 } from 'three'
import { Voyage } from '../src/voyage.js'
import { MELEE_CONTACT } from '../src/sentinel.js'
import { meleePose } from '../src/sentinelPose.js'
import { BOSS_PHASES, BOSS_PIVOTS, loadBossModel, parseBossGlb } from '../src/bossModel.js'

const GLB_FILE = resolve('public/models/boss-sentinel.glb')

test('boss-sentinel.glb parses in Three.js with complete pivots, 5 PBR materials, finite geometry, and colossus bounds', async () => {
  const bytes = await readFile(GLB_FILE)
  assert.ok(bytes.byteLength > 1024 && bytes.byteLength <= 650 * 1024)
  const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)

  const boss = await parseBossGlb(arrayBuffer)
  for (const name of [...BOSS_PIVOTS, 'ForearmUpperL', 'ForearmUpperR', 'ForearmLowerL', 'ForearmLowerR', 'SpineLower']) {
    assert.ok(boss.nodes[name], `missing pivot node in parsed scene: ${name}`)
  }
  for (const matName of ['BossBronzeDark', 'BossBronzeGilt', 'BossStoneRuins', 'BossCoreGlow', 'BossRuneGlow']) {
    assert.ok(boss.materials[matName], `missing PBR material: ${matName}`)
  }

  let meshCount = 0
  boss.root.updateMatrixWorld(true)
  boss.root.traverse(node => {
    assert.ok(node.matrixWorld.elements.every(Number.isFinite))
    if (!node.isMesh) return
    meshCount++
    const pos = node.geometry.attributes.position
    const norm = node.geometry.attributes.normal
    const col = node.geometry.attributes.color
    assert.ok(pos && pos.count >= 4 && pos.array.every(Number.isFinite))
    assert.ok(norm && norm.array.every(Number.isFinite))
    assert.ok(col && col.count === pos.count && col.array.every(Number.isFinite))
  })
  assert.ok(meshCount >= 20, `expected sculpted multi-part assembly, got ${meshCount} meshes`)

  const box = new Box3().setFromObject(boss.root)
  const size = box.getSize(new Vector3())
  assert.ok(size.x > 4.5 && size.x < 9.0, `unexpected width ${size.x}`)
  assert.ok(size.y > 4.5 && size.y < 9.5, `unexpected height ${size.y}`)
})

test('boss animator articulates halos, furnace heart, four arms, and phase 1/2 aura colors cleanly', async () => {
  const bytes = await readFile(GLB_FILE)
  const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
  const boss = await parseBossGlb(arrayBuffer)

  const outer0 = boss.nodes.HaloOuter.rotation.z
  const inner0 = boss.nodes.HaloInner.rotation.z
  const armR0 = boss.nodes.ArmUpperR.rotation.x

  boss.update(2.4, 0.85, 0)
  assert.notEqual(boss.nodes.HaloOuter.rotation.z, outer0)
  assert.notEqual(boss.nodes.HaloInner.rotation.z, inner0)
  assert.ok(Math.sign(boss.nodes.HaloOuter.rotation.z - outer0) !== Math.sign(boss.nodes.HaloInner.rotation.z - inner0))
  const chargedArmR = boss.nodes.ArmUpperR.rotation.x
  assert.notEqual(chargedArmR, armR0)

  boss.update(2.6, 0, 1.0)
  assert.notEqual(boss.nodes.ArmUpperR.rotation.x, chargedArmR)

  // Verify articulated elbow & lower-spine choreography across all 3 moves + rage roar + stagger
  const foreR0 = boss.nodes.ForearmUpperR.rotation.z
  const spine0 = boss.nodes.SpineLower.rotation.y
  boss.update(3.2, 0.9, 0, { move: 1, rage: false })
  assert.notEqual(boss.nodes.ForearmUpperR.rotation.z, foreR0)
  boss.update(3.5, 0.85, 0, { move: 0, rage: false })
  assert.notEqual(boss.nodes.SpineLower.rotation.y, spine0)
  boss.update(3.8, 0, 0, { move: 2, rage: true, ignite: 0.9, stagger: 0.4, rise: 0.2, impact: 0.5 })
  boss.root.updateMatrixWorld(true)
  boss.root.traverse(node => assert.ok(node.matrixWorld.elements.every(Number.isFinite)))

  // Phase color toggle: GUARDIAN (jade-gold) -> BERSERK (crimson-magma)
  boss.setPhase(BOSS_PHASES.GUARDIAN)
  const guardianRuneG = boss.materials.BossRuneGlow.emissive.g
  boss.setPhase(BOSS_PHASES.BERSERK)
  assert.ok(boss.materials.BossRuneGlow.emissive.r > boss.materials.BossRuneGlow.emissive.g)
  assert.ok(boss.materials.BossRuneGlow.emissive.g < guardianRuneG)

  // Verify offline base64 bundle loading path without network fetch
  const fakeDoc = {
    getElementById(id) {
      if (id !== 'offline-models') return null
      return { textContent: JSON.stringify({ 'boss-sentinel.glb': bytes.toString('base64') }) }
    }
  }
  const offlineBoss = await loadBossModel('./models/boss-sentinel.glb', fakeDoc)
  assert.ok(offlineBoss.nodes.BossRoot)
})

test('the three pursuit strikes bring the actual GLB cutting edges to the locked point',async()=>{
  const bytes=await readFile(GLB_FILE)
  const model=await parseBossGlb(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength))
  const group=new Group()
  group.add(model.root)
  model.root.scale.setScalar(3.15)
  model.root.position.set(0,-.92*3.15,-.58*3.15)
  model.setPhase(BOSS_PHASES.BERSERK)
  const g=new Voyage()
  g.startBossTest()
  g.boss.rage=true
  const strikes=[]
  for(let i=0;i<60*9;i++){
    g.tick(1/60)
    const b=g.boss, m=b.melee
    if(!m?.contact || strikes.length===b.round)continue
    assert.equal(m.u,MELEE_CONTACT)
    group.position.set(b.x,b.y,b.z)
    const reverse=m.move===0 && m.side<0
    const blade=m.move===0 && !reverse?'GeMoltenEdge':'HalberdMoltenEdge'
    const edge=model.nodes[blade]
    strikes.push(blade)
    for(const scale of [1,.53]){
      group.scale.setScalar(scale)
      model.update(b.age*.72,0,1,{move:b.move,melee:true,reverse,aimX:b.aimX,aimY:b.aimY})
      meleePose(model,m)
      const point=edge.localToWorld(edge.geometry.boundingSphere.center.clone())
      assert.ok(point.distanceTo(new Vector3(m.aimX,m.aimY,0))<.35)
    }
  }
  assert.deepEqual(strikes,['GeMoltenEdge','HalberdMoltenEdge','HalberdMoltenEdge'])
})
