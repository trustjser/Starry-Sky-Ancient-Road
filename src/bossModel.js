import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

export const BOSS_PIVOTS = Object.freeze([
  'BossRoot',
  'TorsoCore',
  'FurnaceHeart',
  'HeadCrown',
  'HaloOuter',
  'HaloInner',
  'ArmUpperL',
  'ArmUpperR',
  'ArmLowerL',
  'ArmLowerR',
  'WeaponHalberd',
  'WeaponGe',
  'StarSeal'
])

export const BOSS_PHASES = Object.freeze({
  GUARDIAN: 0,
  BERSERK: 1
})

function decodeBase64ToArrayBuffer(b64) {
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(b64, 'base64')
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
  }
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out.buffer
}

export function createBossAnimator(gltfScene) {
  const root = new THREE.Group()
  root.name = '镇路太古战傀'
  root.add(gltfScene)

  const nodes = {}
  const materials = {}
  gltfScene.traverse(obj => {
    if (obj.name && !nodes[obj.name]) nodes[obj.name] = obj
    if (obj.isMesh && obj.material) {
      const list = Array.isArray(obj.material) ? obj.material : [obj.material]
      for (const mat of list) {
        if (mat.name && !materials[mat.name]) materials[mat.name] = mat
      }
    }
  })

  // Capture rest transforms so procedural animation offsets remain drift-free.
  const rest = {}
  for (const name of BOSS_PIVOTS) {
    const n = nodes[name]
    if (n) {
      rest[name] = {
        pos: n.position.clone(),
        rot: n.rotation.clone()
      }
    }
  }

  let phase = BOSS_PHASES.GUARDIAN

  function setPhase(nextPhase) {
    phase = nextPhase === BOSS_PHASES.BERSERK ? BOSS_PHASES.BERSERK : BOSS_PHASES.GUARDIAN
    const core = materials.BossCoreGlow
    const rune = materials.BossRuneGlow
    if (phase === BOSS_PHASES.BERSERK) {
      core?.emissive?.setRGB(1.0, 0.22, 0.06)
      if (core) core.emissiveIntensity = 11.5
      rune?.emissive?.setRGB(1.0, 0.34, 0.12)
      if (rune) rune.emissiveIntensity = 7.2
    } else {
      core?.emissive?.setRGB(1.0, 0.58, 0.16)
      if (core) core.emissiveIntensity = 8.5
      rune?.emissive?.setRGB(0.24, 0.92, 0.78)
      if (rune) rune.emissiveIntensity = 5.2
    }
  }

  setPhase(BOSS_PHASES.GUARDIAN)

  function update(t, charge = 0, strike = 0) {
    const rage = phase === BOSS_PHASES.BERSERK ? 1.38 : 1.0
    const w = t * rage

    if (nodes.TorsoCore) {
      const r = rest.TorsoCore
      nodes.TorsoCore.position.set(
        r.pos.x + 0.06 * Math.sin(w * 1.4),
        r.pos.y + 0.14 * Math.sin(w * 2.1),
        r.pos.z - 0.24 * charge + 0.36 * strike
      )
      nodes.TorsoCore.rotation.set(
        r.rot.x - 0.12 * charge + 0.22 * strike + 0.04 * Math.cos(w * 1.8),
        r.rot.y + 0.07 * Math.sin(w * 1.1),
        r.rot.z + 0.03 * Math.sin(w * 1.6)
      )
    }

    if (nodes.FurnaceHeart) {
      nodes.FurnaceHeart.rotation.set(w * 1.9, w * 2.7 + charge * 2.2, w * 1.3)
      const pulse = 1 + 0.11 * Math.sin(w * 7.5) + 0.28 * charge + 0.16 * strike
      nodes.FurnaceHeart.scale.setScalar(pulse)
    }

    if (nodes.HeadCrown && rest.HeadCrown) {
      const r = rest.HeadCrown
      nodes.HeadCrown.rotation.set(
        r.rot.x - 0.14 * charge + 0.12 * strike + 0.05 * Math.sin(w * 2.0),
        r.rot.y + 0.08 * Math.sin(w * 1.3),
        r.rot.z
      )
    }

    if (nodes.HaloOuter && rest.HaloOuter) {
      nodes.HaloOuter.rotation.z = rest.HaloOuter.rot.z + w * 0.34 + charge * 0.55
    }
    if (nodes.HaloInner && rest.HaloInner) {
      nodes.HaloInner.rotation.z = rest.HaloInner.rot.z - w * 0.68 - charge * 1.15 + strike * 0.8
    }

    for (const [key, s] of [['ArmUpperL', -1], ['ArmUpperR', 1]]) {
      const n = nodes[key], r = rest[key]
      if (!n || !r) continue
      n.rotation.set(
        r.rot.x - 0.52 * charge + 0.88 * strike + 0.07 * Math.sin(w * 2.2 + s),
        r.rot.y + s * (0.24 * charge - 0.32 * strike),
        r.rot.z + s * (0.18 * charge - 0.26 * strike)
      )
    }

    for (const [key, s] of [['ArmLowerL', -1], ['ArmLowerR', 1]]) {
      const n = nodes[key], r = rest[key]
      if (!n || !r) continue
      n.rotation.set(
        r.rot.x + 0.26 * charge - 0.44 * strike + 0.06 * Math.cos(w * 2.5 + s),
        r.rot.y - s * (0.18 * charge - 0.28 * strike),
        r.rot.z
      )
    }

    if (nodes.StarSeal && rest.StarSeal) {
      const r = rest.StarSeal
      nodes.StarSeal.position.set(
        r.pos.x,
        r.pos.y + 0.08 * Math.sin(w * 3.2) + 0.18 * charge,
        r.pos.z - 0.22 * charge + 0.85 * strike
      )
      nodes.StarSeal.rotation.y = r.rot.y + w * 1.5 + charge * 2.4
      nodes.StarSeal.scale.setScalar(1 + 0.22 * charge + 0.15 * strike)
    }
  }

  return { root, nodes, materials, setPhase, update }
}

export function parseBossGlb(arrayBuffer) {
  const loader = new GLTFLoader()
  return new Promise((resolve, reject) => {
    loader.parse(arrayBuffer, '', gltf => resolve(createBossAnimator(gltf.scene)), reject)
  })
}

export async function loadBossModel(url = './models/boss-sentinel.glb', doc = globalThis.document) {
  const fileName = url.split('/').pop()
  const offlineEl = doc?.getElementById?.('offline-models')
  if (offlineEl?.textContent) {
    const map = JSON.parse(offlineEl.textContent)
    if (map[fileName]) {
      return parseBossGlb(decodeBase64ToArrayBuffer(map[fileName]))
    }
  }
  const res = await globalThis.fetch(url)
  if (!res.ok) throw new Error(`Failed to load boss model ${url}: ${res.status}`)
  return parseBossGlb(await res.arrayBuffer())
}
