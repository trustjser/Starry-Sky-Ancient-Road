import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { Box3, Vector3 } from 'three'
import { BOSS_PHASES, BOSS_PIVOTS, loadBossModel, parseBossGlb } from '../src/bossModel.js'

const GLB_FILE = resolve('public/models/boss-sentinel.glb')

test('boss-sentinel.glb parses in Three.js with complete pivots, 5 PBR materials, finite geometry, and colossus bounds', async () => {
  const bytes = await readFile(GLB_FILE)
  assert.ok(bytes.byteLength > 1024 && bytes.byteLength <= 650 * 1024)
  const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)

  const boss = await parseBossGlb(arrayBuffer)
  for (const name of BOSS_PIVOTS) {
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
    assert.ok(pos && pos.count >= 4 && pos.array.every(Number.isFinite))
    assert.ok(norm && norm.array.every(Number.isFinite))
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
