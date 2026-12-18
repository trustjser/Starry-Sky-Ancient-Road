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

const ARTICULATED_PIVOTS = Object.freeze([
  ...BOSS_PIVOTS,
  'ForearmUpperL',
  'ForearmUpperR',
  'ForearmLowerL',
  'ForearmLowerR',
  'SpineLower'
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
  const materialLists = {}
  gltfScene.traverse(obj => {
    if (obj.name && !nodes[obj.name]) nodes[obj.name] = obj
    if (obj.isMesh && obj.material) {
      const list = Array.isArray(obj.material) ? obj.material : [obj.material]
      for (const mat of list) {
        if (!mat.name) continue
        if (!materials[mat.name]) materials[mat.name] = mat
        const bucket = (materialLists[mat.name] ??= [])
        if (!bucket.includes(mat)) bucket.push(mat)
      }
    }
  })

  // Capture rest transforms for all core + articulated child pivots so animation stays drift-free.
  const rest = {}
  for (const name of ARTICULATED_PIVOTS) {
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
    const cores = materialLists.BossCoreGlow || []
    const runes = materialLists.BossRuneGlow || []
    if (phase === BOSS_PHASES.BERSERK) {
      for (const core of cores) {
        core.color?.setRGB(1.0, 0.34, 0.08)
        core.emissive?.setRGB(1.0, 0.22, 0.05)
        core.emissiveIntensity = 7.2
      }
      for (const rune of runes) {
        rune.color?.setRGB(0.92, 0.24, 0.06)
        rune.emissive?.setRGB(1.0, 0.32, 0.08)
        rune.emissiveIntensity = 4.8
      }
    } else {
      for (const core of cores) {
        core.color?.setRGB(1.0, 0.62, 0.16)
        core.emissive?.setRGB(1.0, 0.50, 0.10)
        core.emissiveIntensity = 5.4
      }
      for (const rune of runes) {
        rune.color?.setRGB(0.22, 0.62, 0.58)
        rune.emissive?.setRGB(0.24, 0.90, 0.78)
        rune.emissiveIntensity = 3.2
      }
    }
  }

  setPhase(BOSS_PHASES.GUARDIAN)

  function update(t, charge = 0, strike = 0, ctx = null) {
    const rage = phase === BOSS_PHASES.BERSERK ? 1.32 : 1.0
    const isRage = phase === BOSS_PHASES.BERSERK
    const w = t * rage

    // Combat context (optional 4th arg; defaults keep legacy 3-arg calls smoothly articulated)
    const move = ctx ? ctx.move : 2
    const stagger = ctx?.stagger || 0
    const rise = ctx?.rise || 0
    const ignite = ctx?.ignite || 0
    const impact = ctx?.impact || 0
    const aimX = ctx?.aimX || 0
    const aimY = ctx?.aimY || 0

    // Slow weighty sovereign tidal breathing (phase-shifted down the kinematic chain)
    const breath = Math.sin(w * 1.55)
    const breathLag = Math.sin(w * 1.55 - 0.75)
    const breathTip = Math.sin(w * 1.55 - 1.45)
    const sway = Math.sin(w * 0.92)
    const swayLag = Math.sin(w * 0.92 - 0.85)

    // Move-specific combat weights
    const mSweep = move === 0 ? 1 : 0 // 横斩: Left Ge horizontal cleave
    const mStar = move === 1 ? 1 : 0  // 星葬: Sovereign twin-winged star-burial invocation
    const mSlam = move === 2 ? 1 : 0  // 落戈 / 十字断: Overhead Halberd slam (+ cross sweep in rage)

    // 1. TorsoCore: weighty coil, pitch, lunge, roar arch, and parry slump
    const torsoYaw =
      0.06 * sway
      + mSweep * (-0.42 * charge + 0.54 * strike)
      + mSlam * (0.28 * charge - 0.24 * strike)
    const torsoPitch =
      0.035 * Math.cos(w * 1.55)
      - 0.10 * charge * mSweep
      - 0.16 * charge * mStar
      - 0.18 * charge * mSlam
      + 0.16 * strike * mSweep
      + 0.18 * strike * mStar
      + 0.30 * strike * mSlam
      - 0.26 * ignite
      - 0.12 * impact
      + 0.28 * stagger
      + 0.18 * rise
    const torsoRoll =
      0.025 * sway
      + mSweep * (0.10 * charge - 0.12 * strike)
      + mSlam * (-0.08 * charge + 0.08 * strike)

    if (nodes.TorsoCore && rest.TorsoCore) {
      const r = rest.TorsoCore
      nodes.TorsoCore.position.set(
        r.pos.x + 0.05 * sway + mSweep * (-0.12 * charge + 0.14 * strike),
        r.pos.y + 0.13 * breath + 0.14 * charge * mStar + 0.12 * ignite - 0.22 * stagger,
        r.pos.z - 0.18 * charge + 0.34 * strike - 0.16 * impact
      )
      nodes.TorsoCore.rotation.set(r.rot.x + torsoPitch, r.rot.y + torsoYaw, r.rot.z + torsoRoll)
    }

    // 2. SpineLower: secondary trailing drag on the shattered war-skirt, chains & monoliths
    if (nodes.SpineLower && rest.SpineLower) {
      const r = rest.SpineLower
      nodes.SpineLower.rotation.set(
        r.rot.x - 0.35 * torsoPitch + 0.05 * breathLag + 0.16 * impact,
        r.rot.y - 0.45 * torsoYaw + 0.07 * swayLag,
        r.rot.z - 0.40 * torsoRoll + 0.04 * swayLag
      )
    }

    // 3. FurnaceHeart: spinning caged star-core with breathing surge
    if (nodes.FurnaceHeart) {
      nodes.FurnaceHeart.rotation.set(
        w * 1.35 + ignite * 2.4,
        w * 2.15 + charge * 2.6 + ignite * 3.5,
        w * 0.95
      )
      const pulse = 1 + 0.08 * Math.sin(w * 6.0) + 0.20 * charge + 0.14 * strike + 0.26 * ignite
      nodes.FurnaceHeart.scale.setScalar(pulse)
    }

    // 4. HeadCrown: imperious gaze locked on rider, roaring arch on ignite, drooping bow on stagger
    if (nodes.HeadCrown && rest.HeadCrown) {
      const r = rest.HeadCrown
      const lookYaw = THREE.MathUtils.clamp(aimX * 0.032, -0.22, 0.22)
      const lookPitch = THREE.MathUtils.clamp(-aimY * 0.022, -0.14, 0.14)
      nodes.HeadCrown.rotation.set(
        r.rot.x
        + lookPitch
        + 0.04 * breathLag
        - 0.10 * charge
        + 0.10 * strike
        - 0.32 * ignite
        - 0.18 * impact
        + 0.46 * stagger
        + 0.38 * rise,
        r.rot.y + lookYaw - 0.35 * torsoYaw + 0.05 * Math.sin(w * 1.1),
        r.rot.z - 0.30 * torsoRoll
      )
    }

    // 5. Counter-Rotating Grand Armillary Halos
    if (nodes.HaloOuter && rest.HaloOuter) {
      const slow = 1 - 0.65 * stagger
      nodes.HaloOuter.rotation.set(
        rest.HaloOuter.rot.x + 0.04 * Math.sin(w * 0.7) - 0.12 * ignite,
        rest.HaloOuter.rot.y + 0.05 * Math.cos(w * 0.55),
        rest.HaloOuter.rot.z + w * 0.28 * slow + charge * 0.48 + ignite * 0.85
      )
    }
    if (nodes.HaloInner && rest.HaloInner) {
      const slow = 1 - 0.65 * stagger
      nodes.HaloInner.rotation.set(
        rest.HaloInner.rot.x - 0.04 * Math.sin(w * 0.85),
        rest.HaloInner.rot.y,
        rest.HaloInner.rot.z - w * 0.62 * slow - charge * 1.05 + strike * 0.75 - ignite * 1.4
      )
    }

    // 6. Articulated Upper Arms (Shoulder -> Elbow Forearm -> Weapon) — ZERO self-clipping!
    // Left Upper Arm (ArmUpperL -> ForearmUpperL -> WeaponGe)
    if (nodes.ArmUpperL && rest.ArmUpperL) {
      const r = rest.ArmUpperL
      const crossRage = isRage ? mSlam : 0
      const rx =
        0.05 * breath
        + mSweep * (-0.26 * charge + 0.38 * strike)
        + mStar * (-0.30 * charge + 0.14 * strike)
        + mSlam * (-0.18 * charge + 0.24 * strike + crossRage * (-0.16 * charge + 0.32 * strike))
        - 0.34 * ignite
        + 0.36 * stagger
        + 0.28 * rise
      const ry =
        0.04 * sway
        + mSweep * (-0.42 * charge + 0.88 * strike)
        + mStar * (-0.34 * charge + 0.18 * strike)
        + mSlam * (-0.12 * charge + crossRage * (-0.34 * charge + 0.74 * strike))
        - 0.36 * ignite
        + 0.26 * rise
      const rz =
        -0.04 * breath
        + mSweep * (-0.54 * charge + 0.26 * strike)
        + mStar * (-0.46 * charge - 0.12 * strike)
        + mSlam * (-0.14 * charge - crossRage * 0.32 * charge)
        - 0.44 * ignite
        + 0.24 * stagger
        + 0.34 * rise
      nodes.ArmUpperL.rotation.set(r.rot.x + rx, r.rot.y + ry, r.rot.z + rz)
    }
    if (nodes.ForearmUpperL && rest.ForearmUpperL) {
      const r = rest.ForearmUpperL
      const crossRage = isRage ? mSlam : 0
      const rx =
        0.06 * breathLag
        + mSweep * (-0.22 * charge + 0.26 * strike)
        + mStar * (-0.24 * charge + 0.28 * strike)
        + mSlam * (-0.12 * charge + 0.18 * strike)
        - 0.22 * ignite
        + 0.34 * stagger
        - 0.24 * rise
      const ry =
        mSweep * (-0.36 * charge + 0.46 * strike)
        + mStar * (-0.18 * charge + 0.12 * strike)
        + crossRage * (-0.26 * charge + 0.40 * strike)
        + 0.22 * rise
      // Counter-roll outward during Star-Burial & Ignite so WeaponGe frames outward, NEVER stabbing HeadCrown!
      const rz =
        0.04 * breathLag
        + mSweep * (0.22 * charge - 0.16 * strike)
        + mStar * (0.34 * charge + 0.08 * strike)
        + 0.30 * ignite
      nodes.ForearmUpperL.rotation.set(r.rot.x + rx, r.rot.y + ry, r.rot.z + rz)
    }
    if (nodes.WeaponGe && rest.WeaponGe) {
      const r = rest.WeaponGe
      nodes.WeaponGe.rotation.set(
        r.rot.x + 0.03 * breathTip + mSweep * (0.18 * charge + 0.42 * strike) - 0.14 * ignite,
        r.rot.y + mSweep * (-0.24 * charge + 0.38 * strike),
        r.rot.z + mSweep * (0.38 * charge - 0.56 * strike) + mStar * (0.26 * charge) + 0.22 * ignite
      )
    }

    // Right Upper Arm (ArmUpperR -> ForearmUpperR -> WeaponHalberd)
    if (nodes.ArmUpperR && rest.ArmUpperR) {
      const r = rest.ArmUpperR
      const rx =
        0.05 * breath
        + mSweep * (-0.14 * charge + 0.16 * strike)
        + mStar * (-0.30 * charge + 0.14 * strike)
        + mSlam * (-0.54 * charge + 0.84 * strike)
        - 0.34 * ignite
        + 0.36 * stagger
        + 0.28 * rise
      const ry =
        -0.04 * sway
        + mSweep * (0.24 * charge - 0.20 * strike)
        + mStar * (0.34 * charge - 0.18 * strike)
        + mSlam * (0.14 * charge - 0.26 * strike)
        + 0.36 * ignite
        - 0.26 * rise
      const rz =
        0.04 * breath
        + mSweep * (0.22 * charge - 0.10 * strike)
        + mStar * (0.46 * charge + 0.12 * strike)
        + mSlam * (0.64 * charge - 0.24 * strike)
        + 0.44 * ignite
        - 0.24 * stagger
        - 0.34 * rise
      nodes.ArmUpperR.rotation.set(r.rot.x + rx, r.rot.y + ry, r.rot.z + rz)
    }
    if (nodes.ForearmUpperR && rest.ForearmUpperR) {
      const r = rest.ForearmUpperR
      const rx =
        0.06 * breathLag
        + mSweep * (-0.14 * charge + 0.12 * strike)
        + mStar * (-0.24 * charge + 0.28 * strike)
        + mSlam * (-0.28 * charge + 0.56 * strike)
        - 0.22 * ignite
        + 0.34 * stagger
        - 0.24 * rise
      const ry =
        mStar * (0.18 * charge - 0.12 * strike)
        + mSlam * (0.12 * charge - 0.18 * strike)
        - 0.22 * rise
      // Counter-roll outward during Star-Burial, Slam, & Ignite so Halberd crescent gleams FULL-PROFILE outside head!
      const rz =
        -0.04 * breathLag
        + mStar * (-0.34 * charge - 0.08 * strike)
        + mSlam * (-0.36 * charge + 0.14 * strike)
        - 0.30 * ignite
      nodes.ForearmUpperR.rotation.set(r.rot.x + rx, r.rot.y + ry, r.rot.z + rz)
    }
    if (nodes.WeaponHalberd && rest.WeaponHalberd) {
      const r = rest.WeaponHalberd
      nodes.WeaponHalberd.rotation.set(
        r.rot.x + 0.03 * breathTip + mSlam * (-0.16 * charge + 0.48 * strike) - 0.14 * ignite,
        r.rot.y + mSlam * (0.16 * charge - 0.18 * strike),
        r.rot.z + mStar * (-0.26 * charge) + mSlam * (-0.24 * charge + 0.14 * strike) - 0.22 * ignite
      )
    }

    // 7. Articulated Lower Ritual Arms (ArmLowerL/R -> ForearmLowerL/R) channeling StarSeal Mandala
    for (const [shKey, fKey, s] of [
      ['ArmLowerL', 'ForearmLowerL', -1],
      ['ArmLowerR', 'ForearmLowerR', 1]
    ]) {
      const sh = nodes[shKey], rSh = rest[shKey]
      if (sh && rSh) {
        sh.rotation.set(
          rSh.rot.x + 0.05 * breathLag + mStar * (-0.24 * charge + 0.18 * strike) - 0.18 * ignite + 0.30 * stagger,
          rSh.rot.y + s * (0.04 * breath + mStar * (0.20 * charge - 0.32 * strike) + 0.24 * ignite),
          rSh.rot.z + s * (0.04 * breath + mStar * (0.28 * charge + 0.14 * strike) + 0.34 * ignite - 0.18 * stagger)
        )
      }
      const fa = nodes[fKey], rFa = rest[fKey]
      if (fa && rFa) {
        fa.rotation.set(
          rFa.rot.x + 0.06 * breathTip + mStar * (-0.18 * charge + 0.24 * strike) + 0.26 * stagger,
          rFa.rot.y + s * (-0.05 * breathTip + mStar * (-0.28 * charge + 0.36 * strike)),
          rFa.rot.z + s * (-0.14 * mStar * charge)
        )
      }
    }

    // 8. StarSeal Celestial Bi-Disc Mandala: clean axial Y-spin (zero wobble!), thrusts forward on 星葬!
    if (nodes.StarSeal && rest.StarSeal) {
      const r = rest.StarSeal
      nodes.StarSeal.position.set(
        r.pos.x,
        r.pos.y + 0.06 * Math.sin(w * 2.4) + 0.14 * charge * mStar + 0.08 * ignite,
        r.pos.z + 0.24 * charge * mStar + 0.52 * strike * mStar + 0.16 * charge * (1 - mStar)
      )
      nodes.StarSeal.rotation.set(
        r.rot.x + 0.44 * charge * mStar + 0.16 * strike * mStar + 0.12 * ignite,
        r.rot.y + w * 1.15 + charge * (1.8 + 1.8 * mStar) + ignite * 2.4,
        r.rot.z
      )
      nodes.StarSeal.scale.setScalar(1 + (0.14 + 0.22 * mStar) * charge + 0.18 * strike * mStar + 0.14 * ignite)
    }
  }

  return { root, nodes, materials, materialLists, setPhase, update }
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
