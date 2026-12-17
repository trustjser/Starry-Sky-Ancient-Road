import * as THREE from 'three'
import { createCoffin } from './coffin.js'

const { sin, cos, PI, abs, sqrt, max, min, hypot, pow } = Math
const { lerp, clamp, smoothstep } = THREE.MathUtils
const tau = 2 * PI
const length = 17
const joints = 40
const jaw = joints + 1
const up = new THREE.Vector3(0, 1, 0)
const right = new THREE.Vector3(1, 0, 0)

// Primordial Obsidian-Iron Dragon palette (太古玄铁乌金黑龙):
// Calibrated for Flight's strong cosmic lighting (key 1.86 + cyan rim 3.42 + hemi 0.87)
// so scales read as deep meteoric obsidian-iron with burnished gunmetal/bronze keels.
const obsidian = 0x05070b
const darkIron = 0x0f151e
const coldSteel = 0x1a2533
const steelEdge = 0x3b4d61
const hornRoot = 0x161a20
const hornMid = 0x383028
const hornTip = 0x7c6a53
const ivoryFang = 0xe3d2b0
const gumDark = 0x260808
const gumMid = 0x4a1210
const tongueTip = 0x6b1b15
const darkBronze = 0x322212
const antiqueBronze = 0x75552d
const giltBronze = 0xad8247
const moltenGold = 0xe89820
const fire = 0xd65812
const ember = 0x6b1a06

const random = seed => {
  const n = sin(seed * 127.1) * 43758.5453
  return n - Math.floor(n)
}

// Shared high-detail dragon skinning batcher supporting dual-bone jaw blending,
// explicit UVs, per-vertex hair tangents, and cambered feathered silk hair-card ribbons.
function sculpture() {
  const vertices = [], colors = [], uvs = [], indices = [], bones = [], weights = [], wind = [], hairDirs = []
  const tint = new THREE.Color()
  let anchor = undefined
  let blendBone = null
  let blendWeight = 0

  function vertex(v, color, flow = 0, u = null, wUv = null, dir = null) {
    vertices.push(v.x, v.y, v.z)
    tint.set(color)
    colors.push(tint.r, tint.g, tint.b)
    uvs.push(u ?? (v.x * 0.65 + v.y * 0.35), wUv ?? (v.z * 0.65))
    wind.push(flow)
    if (dir) hairDirs.push(dir.x, dir.y, dir.z)
    else hairDirs.push(0, 0, 1)

    if (anchor !== undefined && blendBone !== null) {
      bones.push(anchor, blendBone, 0, 0)
      weights.push(1 - blendWeight, blendWeight, 0, 0)
    } else {
      const index = anchor ?? clamp(v.z / length, 0, 1) * joints
      const i = Math.floor(index)
      bones.push(i, Math.ceil(index), 0, 0)
      weights.push(1 - (index - i), index - i, 0, 0)
    }
    return vertices.length / 3 - 1
  }

  function pin(id, id2 = null, w2 = 0) {
    anchor = id
    blendBone = id2
    blendWeight = w2
  }

  function shape(geo, color, position, scale, euler = [0, 0, 0]) {
    const start = vertices.length / 3
    const v = new THREE.Vector3()
    const rot = new THREE.Euler(...euler)
    const offset = new THREE.Vector3(...position)
    const size = new THREE.Vector3(...scale)
    const posAttr = geo.attributes.position
    const uvAttr = geo.attributes.uv
    for (let i = 0; i < posAttr.count; i++) {
      v.fromBufferAttribute(posAttr, i).multiply(size).applyEuler(rot).add(offset)
      const u = uvAttr ? uvAttr.getX(i) : null
      const w = uvAttr ? uvAttr.getY(i) : null
      vertex(v, color, 0, u, w)
    }
    for (const i of geo.index.array) indices.push(start + i)
  }

  const sphere = new THREE.SphereGeometry(1, 14, 10)
  function bulb(...args) { shape(sphere, ...args) }

  // Parametric sweep strip with closed wrap-around seam so UVs tile cleanly without discontinuity.
  function strip(color, sides, segments, flow, section, uScale = 1.6, vScale = 3.0) {
    const ramp = Array.isArray(color) ? color.map(c => new THREE.Color(c)) : null
    const stride = sides + 1
    for (let i = 0; i <= segments; i++) {
      const t = i / segments
      if (ramp) {
        const a = t * (ramp.length - 1), j = min(ramp.length - 2, Math.floor(a))
        color = tint.copy(ramp[j]).lerp(ramp[j + 1], a - j)
      }
      const point = section(t, i)
      for (let k = 0; k <= sides; k++) {
        const uFrac = k / sides
        const angle = tau * (k % sides) / sides
        const id = vertex(point(angle), color, flow * t * t, uFrac * uScale, t * vScale)
        if (i > 0 && k < sides) {
          const prevRow = id - stride
          indices.push(prevRow, prevRow + 1, id, prevRow + 1, id + 1, id)
        }
      }
    }
  }

  // Sculpted cranial / jaw loft supporting cranial ridge & cheek-hollow shaping fn(angle, t).
  function loft(color, profile, sides = 24, sculptShape = null, uScale = 1.6, vScale = 2.8) {
    const p = new THREE.Vector3()
    strip(color, sides, profile.length - 1, 0, (t, i) => {
      const [z, y, w, h] = profile[i]
      return a => {
        if (sculptShape) return sculptShape(p, a, t, z, y, w, h)
        return p.set(w * cos(a), y + h * sin(a), z)
      }
    }, uScale, vScale)
  }

  function sweep(color, path, sides = 6, segments = path.length - 1, flatten = 1, flow = 0, ridge = 0, uScale = 1.2, vScale = 2.6) {
    const curve = new THREE.CatmullRomCurve3(path.map(([x, y, z]) => new THREE.Vector3(x, y, z)))
    const v = new THREE.Vector3(), u = new THREE.Vector3(), p = new THREE.Vector3()
    const axis = new THREE.Vector3(), center = new THREE.Vector3()
    strip(color, sides, segments, flow, (t, i) => {
      const a = t * (path.length - 1)
      const j = min(path.length - 2, Math.floor(a))
      const ringWave = ridge ? (1 + ridge * sin(t * segments * PI)) : 1
      const r = lerp(path[j][3], path[j + 1][3], a - j) * ringWave
      curve.getPoint(t, center)
      curve.getTangent(t, axis)
      if (!i) v.copy(abs(axis.y) < 0.96 ? up : right)
      u.crossVectors(v, axis).normalize()
      v.crossVectors(axis, u).normalize()
      return angle => p.copy(center)
        .addScaledVector(u, cos(angle) * r * flatten)
        .addScaledVector(v, sin(angle) * r)
    }, uScale, vScale)
  }

  // Cambered 3-column Feathered Silk Hair-Card Ribbon with exact strand tangent for Kajiya-Kay shading.
  function ribbon(color, path, segments = 24, flow = 0.25, twist0 = 0, twist1 = 0.8, camber = 0.28) {
    const curve = new THREE.CatmullRomCurve3(path.map(([x, y, z]) => new THREE.Vector3(x, y, z)))
    const ramp = Array.isArray(color) ? color.map(c => new THREE.Color(c)) : null
    const v = new THREE.Vector3(), u = new THREE.Vector3(), p = new THREE.Vector3()
    const axis = new THREE.Vector3(), center = new THREE.Vector3()
    const ru = new THREE.Vector3(), rv = new THREE.Vector3()
    const cols = 3
    for (let i = 0; i <= segments; i++) {
      const t = i / segments
      const a = t * (path.length - 1)
      const j = min(path.length - 2, Math.floor(a))
      const halfW = lerp(path[j][3], path[j + 1][3], a - j)
      if (ramp) {
        const ra = t * (ramp.length - 1), rj = min(ramp.length - 2, Math.floor(ra))
        color = tint.copy(ramp[rj]).lerp(ramp[rj + 1], ra - rj)
      }
      curve.getPoint(t, center)
      curve.getTangent(t, axis).normalize()
      if (!i) v.copy(abs(axis.y) < 0.96 ? up : right)
      u.crossVectors(v, axis).normalize()
      v.crossVectors(axis, u).normalize()

      const tw = lerp(twist0, twist1, t)
      const ct = cos(tw), st = sin(tw)
      ru.copy(u).multiplyScalar(ct).addScaledVector(v, st)
      rv.copy(v).multiplyScalar(ct).addScaledVector(u, -st)

      const rowFlow = flow * t * t
      for (let k = 0; k < cols; k++) {
        const uFrac = k / (cols - 1)
        const sgn = uFrac * 2 - 1 // -1, 0, +1
        const arch = (1 - sgn * sgn) * camber * halfW
        p.copy(center).addScaledVector(ru, sgn * halfW).addScaledVector(rv, arch)
        const id = vertex(p, color, rowFlow, uFrac, t, axis)
        if (i > 0 && k < cols - 1) {
          const prev = id - cols
          indices.push(prev, prev + 1, id, prev + 1, id + 1, id)
        }
      }
    }
  }

  // Interlocking dual-crossed cambered hair-card plume for 360-degree volumetric silk mane locks.
  function crossedRibbon(color, path, segments = 24, flow = 0.25, twist0 = 0, twist1 = 0.7, camber = 0.25) {
    ribbon(color, path, segments, flow, twist0, twist1, camber)
    ribbon(color, path, segments, flow, twist0 + 1.12, twist1 + 1.12, -camber * 0.85)
  }

  // Individual 3D keeled armor scale / shield scute with shadowed recessed root & raised specular keel.
  function armorPlate(centerFn, darkBase, bodyCol, rimCol) {
    const p = new THREE.Vector3()
    const put = (dz, da, lift, col, su, sv) => vertex(centerFn(p, dz, da, lift), col, 0, su, sv)
    const v = put(0.0, 0.0, 0.984, darkBase, 0.5, 0.05)
    put(0.26, 0.56, 1.012, obsidian, 0.92, 0.28)
    put(0.60, 0.46, 1.055, bodyCol, 0.86, 0.64)
    put(0.84, 0.25, 1.096, rimCol, 0.70, 0.88)
    put(1.00, 0.00, 1.142, rimCol, 0.50, 0.98)
    put(0.84, -0.25, 1.096, rimCol, 0.30, 0.88)
    put(0.60, -0.46, 1.055, bodyCol, 0.14, 0.64)
    put(0.26, -0.56, 1.012, obsidian, 0.08, 0.28)
    put(0.55, 0.00, 1.158, rimCol, 0.50, 0.55)
    for (let k = 0; k < 8; k++) indices.push(v + 8, v + ((k + 1) % 8), v + k)
  }

  function finish() {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(bones, 4))
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4))
    geometry.setAttribute('wind', new THREE.Float32BufferAttribute(wind, 1))
    geometry.setAttribute('hairDir', new THREE.Float32BufferAttribute(hairDirs, 3))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    return geometry
  }

  return { vertex, indices, bulb, sweep, loft, shape, ribbon, crossedRibbon, armorPlate, pin, finish }
}

// Close-up Hero Dragon Head (Cut 1 hero asset):
// Chiseled imperial dragon skull, overlapping facial armor scales, sinuous flared dragon lips & sculpted gums,
// living dual-bone stretching cheek-corner webbing, hierarchical curved predator fangs, coiled 3D dragon tongue,
// hooded armored eyelids framing glossy 3D eyeballs, ribbed stag antlers, and feathered silk hair plumes!
function head(hide, light, maneCore, maneWisp) {
  const { bulb, sweep, loft, armorPlate } = hide
  hide.pin(0)
  light.pin(0)
  maneCore.pin(0)
  maneWisp.pin(0)

  // 1. Contoured Imperial Cranium & Sleek Chiseled Snout with Cheek Hollows and Sagittal Crest
  loft([obsidian, darkIron, coldSteel, darkIron, obsidian], [
    [-2.16, 0.07, 0.05, 0.03], [-2.04, 0.10, 0.35, 0.16], [-1.86, 0.15, 0.51, 0.26],
    [-1.64, 0.17, 0.56, 0.33], [-1.36, 0.17, 0.48, 0.27], [-1.06, 0.19, 0.48, 0.31],
    [-0.80, 0.20, 0.54, 0.39], [-0.56, 0.15, 0.66, 0.49], [-0.32, 0.09, 0.83, 0.61],
    [-0.04, 0.06, 0.88, 0.70], [0.26, 0.05, 0.82, 0.66], [0.64, 0.01, 0.69, 0.55],
    [0.96, 0.0, 0.45, 0.38], [1.18, 0.0, 0.03, 0.03]
  ], 28, (p, a, t, z, y, w, h) => {
    const cheek = 1 + 0.15 * cos(a * 2) * smoothstep(t, 0.34, 0.78)
    const muzzleFlare = 1 + 0.08 * sin(t * PI * 3.0) * (1 - smoothstep(t, 0.15, 0.45))
    const crest = sin(a) > 0.5 ? 0.07 * pow(sin(a), 3) : 0
    const palate = sin(a) < -0.35 ? 0.76 : 1.0
    return p.set(w * cos(a) * cheek * muzzleFlare, y + (h * sin(a) + crest) * palate, z)
  }, 1.5, 2.4)

  // Dark fleshy vaulted upper palate lining the inside of the mouth (zero raw flat orange polygon!)
  loft([gumDark, gumMid, gumDark, obsidian], [
    [-1.92, -0.05, 0.14, 0.03], [-1.56, -0.04, 0.44, 0.05], [-0.92, -0.10, 0.46, 0.10],
    [-0.50, -0.22, 0.48, 0.18], [-0.14, -0.27, 0.42, 0.20], [0.12, -0.22, 0.06, 0.04]
  ], 16)

  // Overlapping keeled Nasal Bridge Armor Scutes (鼻梁叠甲) marching cleanly from muzzle to crown
  for (let i = 0; i < 10; i++) {
    const t = i / 9
    const z0 = lerp(-1.94, 0.36, t)
    const y0 = lerp(0.25, 0.74, pow(t, 0.82)) + 0.045 * sin(t * PI)
    const w0 = lerp(0.16, 0.31, sin(t * PI * 0.85 + 0.25))
    const len = 0.31
    armorPlate((p, dz, da, lift) => {
      const zz = z0 + dz * len
      const arch = cos(da * 1.35)
      return p.set(da * w0 * 1.44, y0 + (lift - 1) * 0.34 + arch * 0.055, zz)
    }, obsidian, darkIron, i % 3 === 0 ? antiqueBronze : steelEdge)
  }

  const fangRamp = [darkBronze, hornTip, ivoryFang, 0xfaf0d8]
  const antlerRamp = [obsidian, hornRoot, hornMid, antiqueBronze, hornTip]
  const hairCoreColors = [0x04060a, obsidian, darkIron, 0x1d2836]
  const hairBronzeColors = [0x04060a, obsidian, 0x1b1510, 0x45321e]
  const hairWispColors = [obsidian, darkIron, 0x223040, 0x5c4224]

  for (const s of [-1, 1]) {
    // Sculpted Flared Imperial Scroll Nostrils (如意卷云龙鼻) with recessed ember breathing cavity
    bulb(obsidian, [s * 0.32, 0.29, -1.91], [0.118, 0.082, 0.128], [-0.36, s * 0.28, s * 0.22])
    light.bulb(ember, [s * 0.31, 0.28, -1.90], [0.048, 0.032, 0.052], [-0.36, s * 0.28, s * 0.22])
    sweep([obsidian, darkIron, steelEdge, coldSteel, darkIron], [
      [s * 0.14, 0.20, -2.07, 0.046], [s * 0.22, 0.38, -1.94, 0.064],
      [s * 0.39, 0.42, -1.80, 0.068], [s * 0.47, 0.31, -1.65, 0.042], [s * 0.48, 0.21, -1.42, 0.020]
    ], 8, 18, 0.88)
    // Sculpted cheek whisker-pad swell (须囊) cleanly above the upper lip line
    bulb(darkIron, [s * 0.46, 0.14, -1.78], [0.11, 0.085, 0.14], [0, s * 0.3, 0])

    // Overlapping Lateral Snout Armor Scales (吻侧精细叠鳞) eliminating smooth clay snout sides
    for (let k = 0; k < 7; k++) {
      const f = k / 6
      const zz = lerp(-1.72, -0.78, f)
      const xx = s * lerp(0.55, 0.50, sin(f * PI))
      const yy = lerp(0.18, 0.24, f)
      armorPlate((p, dz, da, lift) => {
        return p.set(xx * (0.94 + (lift - 1) * 0.55), yy + da * 0.14, zz + dz * 0.24)
      }, obsidian, darkIron, k % 3 === 0 ? antiqueBronze : steelEdge)
    }

    // Snout-to-brow armored ridge
    sweep([darkIron, coldSteel, steelEdge, darkIron], [
      [s * 0.37, 0.28, -1.82, 0.088], [s * 0.44, 0.27, -1.26, 0.064],
      [s * 0.41, 0.39, -0.88, 0.088], [s * 0.33, 0.54, -0.56, 0.122], [s * 0.21, 0.68, -0.26, 0.058]
    ], 8, 16)

    // 2. Organic Sinuous Flared Dragon Upper Lip (波浪翻卷上龙唇 — arches high over saber fang, swells at jowl!)
    sweep([obsidian, darkIron, steelEdge, antiqueBronze, darkIron], [
      [0, 0.02, -2.10, 0.058],
      [s * 0.36, -0.05, -1.96, 0.078],
      [s * 0.54, 0.055, -1.72, 0.098], // High snarling lip arch revealing the hero upper saber fang & gum!
      [s * 0.53, -0.02, -1.36, 0.078],
      [s * 0.56, -0.095, -0.96, 0.096],
      [s * 0.68, -0.17, -0.52, 0.102],
      [s * 0.74, -0.16, -0.12, 0.048]
    ], 8, 24, 0.88)

    // Sculpted Fleshy Dark-Crimson Upper Gum Ridge (上牙龈肉槽) seated right under the snarling upper lip
    sweep([gumDark, gumMid, gumDark], [
      [s * 0.16, -0.02, -1.98, 0.042],
      [s * 0.44, -0.015, -1.74, 0.062],
      [s * 0.47, -0.05, -1.32, 0.055],
      [s * 0.50, -0.11, -0.82, 0.058],
      [s * 0.56, -0.18, -0.42, 0.048]
    ], 7, 16)

    // 3. Sculpted Deep-Set Armored Eyelids & Recessed Socket (深陷威严立体眼眶与上睑压甲)
    // Real 3D glossy eyeball sits recessed at (s * 0.520, 0.242, -0.595) with radius 0.160!
    bulb(obsidian, [s * 0.43, 0.240, -0.570], [0.22, 0.21, 0.22])
    bulb(gumMid, [s * 0.425, 0.195, -0.755], [0.046, 0.036, 0.052])
    // Heavy Hooded Armored Upper Eyelid (上睑压眉厚甲 — overhangs top 28% of iris for menacing predator scowl!)
    sweep([obsidian, darkIron, steelEdge, antiqueBronze, darkIron], [
      [s * 0.39, 0.190, -0.82, 0.042],
      [s * 0.54, 0.315, -0.75, 0.072],
      [s * 0.625, 0.342, -0.62, 0.080],
      [s * 0.675, 0.312, -0.48, 0.070],
      [s * 0.71, 0.265, -0.35, 0.036]
    ], 8, 18, 0.72)
    // Snug Sculpted Lower Armored Eyelid Rim (下睑卧蚕鳞缘 — hugs tightly under the recessed eyeball!)
    sweep([obsidian, darkIron, coldSteel, darkIron], [
      [s * 0.40, 0.175, -0.81, 0.038],
      [s * 0.545, 0.132, -0.73, 0.060],
      [s * 0.618, 0.128, -0.59, 0.064],
      [s * 0.665, 0.175, -0.45, 0.056],
      [s * 0.71, 0.258, -0.35, 0.032]
    ], 8, 18, 0.76)

    // Proud Arched Samurai-Armor Supraorbital Brow Horn (怒眉刀锋骨刺 — framing above the hooded lid)
    sweep([obsidian, darkIron, coldSteel, steelEdge, antiqueBronze], [
      [s * 0.24, 0.40, -0.92, 0.048], [s * 0.45, 0.46, -0.75, 0.095],
      [s * 0.64, 0.58, -0.48, 0.122], [s * 0.92, 0.71, -0.14, 0.082],
      [s * 1.18, 0.85, 0.34, 0.044], [s * 1.32, 0.99, 0.76, 0.002]
    ], 8, 20, 0.54)
    // Secondary swept temple crest blade
    sweep([darkIron, steelEdge, coldSteel], [
      [s * 0.54, 0.52, -0.56, 0.058], [s * 0.80, 0.64, -0.26, 0.052],
      [s * 1.05, 0.77, 0.12, 0.030], [s * 1.20, 0.90, 0.48, 0.002]
    ], 6, 14, 0.56)
    // Sub-orbital sculpted zygomatic cheek armor ridge cleanly below the lower eyelid
    sweep([obsidian, darkIron, steelEdge, darkIron], [
      [s * 0.34, 0.05, -0.88, 0.042], [s * 0.56, 0.06, -0.68, 0.054],
      [s * 0.78, 0.12, -0.38, 0.084], [s * 0.95, 0.30, -0.14, 0.082], [s * 1.24, 0.45, 0.38, 0.002]
    ], 7, 16, 0.66)

    // Delicate spirit-fire wisp feathering subtly off the outer eye corner (maneWisp card — wispy, not solid wire!)
    maneWisp.ribbon([ember, fire, moltenGold, 0x3b0d02], [
      [s * 0.69, 0.28, -0.45, 0.055],
      [s * 0.86, 0.37, -0.12, 0.068],
      [s * 1.08, 0.49, 0.38, 0.054],
      [s * 1.32, 0.64, 1.02, 0.015]
    ], 18, 0.24, s * 0.4, s * 1.1, 0.22)

    // 4. Brow-Tail & Temple Feathered Silk Hair Plumes (眉尾飞鬃与颊鬓飘毛 — sleek & wind-parted!)
    for (let k = 0; k < 4; k++) {
      const f = k / 3
      const p0 = [s * (0.58 + f * 0.26), 0.56 + f * 0.14, -0.50 + f * 0.26, 0.085 + f * 0.03]
      const p1 = [s * (0.98 + f * 0.26), 0.72 + f * 0.16, 0.08 + f * 0.32, 0.125 + f * 0.03]
      const p2 = [s * (1.38 + f * 0.22), 0.76 + f * 0.14, 0.98 + f * 0.44, 0.10]
      const p3 = [s * (1.66 + f * 0.18), 0.58 + f * 0.10, 1.96 + f * 0.52, 0.035]
      maneCore.ribbon(k % 2 ? hairCoreColors : hairBronzeColors, [p0, p1, p2, p3], 20, 0.28 + f * 0.08, s * (0.3 + k * 0.4), s * (1.1 + k * 0.4), 0.26)
    }

    // 5. Swept Cheek Armor Spines + Wind-Parted Ink-Silk Cheek Mane Locks (腮甲骨刺 + 颊侧疏密飞鬃)
    for (let k = 0; k < 5; k++) {
      const x = s * (0.64 + k * 0.036), y = 0.23 - k * 0.125
      sweep([obsidian, darkIron, k % 2 ? steelEdge : antiqueBronze, hornTip], [
        [x * 0.80, y, -0.60 + k * 0.04, 0.044],
        [x * 1.02, y - 0.05, -0.22 + k * 0.05, 0.118],
        [x * 1.26, y * 1.32, 0.32 + k * 0.08, 0.082],
        [x * 1.56, y * 1.72, 0.92 + 0.35 * random(k + 3), 0.002]
      ], 6, 14, 0.58)
    }
    for (let k = 0; k < 6; k++) {
      const f = k / 5
      const y0 = 0.22 - f * 0.48
      const z0 = -0.40 + f * 0.34
      const reach = 2.0 + random(k + 19) * 1.5
      const cardPath = [
        [s * (0.68 + f * 0.10), y0, z0, 0.095 + random(k + 5) * 0.045],
        [s * (1.08 + f * 0.16), y0 - 0.06 - f * 0.10, z0 + reach * 0.32, 0.145 + random(k + 9) * 0.05],
        [s * (1.40 + f * 0.14), y0 - 0.22 - f * 0.18, z0 + reach * 0.68, 0.115],
        [s * (1.58 + f * 0.10), y0 - 0.32 - f * 0.22, z0 + reach, 0.035]
      ]
      maneCore.crossedRibbon(k % 3 === 0 ? hairBronzeColors : hairCoreColors, cardPath, 22, 0.30 + f * 0.08, s * (0.4 + k * 0.5), s * (1.2 + k * 0.5), 0.24)
      if (k % 2 === 1) {
        maneWisp.ribbon(hairWispColors, cardPath.map(([x, y, z, w], idx) => [x * 1.06, y + 0.05, z + idx * 0.14, w * 1.12]), 22, 0.36, s * (0.8 + k * 0.35), s * (1.7 + k * 0.35), 0.22)
      }
    }

    // 6. Hierarchical Curved Predator Upper Dentition (主獠牙 + 参差后倾龙齿)
    const upperTeeth = [
      { z: -1.96, x: 0.22, d: 0.24, r: 0.046, curve: 0.04, out: 1.05 }, // Front fierce incisor
      { z: -1.74, x: 0.44, d: 0.62, r: 0.098, curve: 0.15, out: 1.10 }, // HERO UPPER SABER FANG!
      { z: -1.53, x: 0.45, d: 0.41, r: 0.068, curve: 0.12, out: 1.06 }, // Secondary canine
      { z: -1.35, x: 0.44, d: 0.24, r: 0.048, curve: 0.09, out: 0.98 },
      { z: -1.19, x: 0.45, d: 0.30, r: 0.052, curve: 0.11, out: 0.96 },
      { z: -1.03, x: 0.46, d: 0.22, r: 0.044, curve: 0.10, out: 0.95 },
      { z: -0.88, x: 0.47, d: 0.26, r: 0.046, curve: 0.11, out: 0.94 },
      { z: -0.74, x: 0.48, d: 0.19, r: 0.038, curve: 0.09, out: 0.93 },
      { z: -0.60, x: 0.49, d: 0.16, r: 0.032, curve: 0.08, out: 0.92 }
    ]
    for (const t of upperTeeth) {
      const tx = s * t.x
      const ty = t.z < -1.45 ? -0.025 : -0.06 - (t.z + 1.45) * 0.12
      bulb(gumDark, [tx, ty + 0.02, t.z], [t.r * 1.25, 0.048, t.r * 1.25])
      sweep(fangRamp, [
        [tx, ty, t.z, t.r],
        [tx * t.out, ty - t.d * 0.46, t.z + t.curve * 0.35, t.r * 0.66],
        [tx * (t.out * 0.94), ty - t.d * 0.80, t.z + t.curve * 0.82, t.r * 0.32],
        [tx * (t.out * 0.88), ty - t.d, t.z + t.curve * 1.25, 0.002]
      ], 7, 10)
    }

    // 7. Majestic Ancient Stag-Antler Dragon Horns (盘节苍古鹿角)
    light.bulb(ember, [s * 0.42, 0.47, -0.17], [0.16, 0.10, 0.16])
    sweep(antlerRamp, [
      [s * 0.42, 0.467, -0.17, 0.235], [s * 0.585, 0.85, 0.30, 0.188], [s * 0.71, 1.11, 0.84, 0.150],
      [s * 0.83, 1.20, 1.45, 0.112], [s * 1.09, 1.46, 1.96, 0.078], [s * 1.16, 1.76, 2.48, 0.042],
      [s * 1.06, 2.02, 2.94, 0.002]
    ], 12, 34, 0.86, 0, 0.055, 1.2, 3.2)
    sweep(antlerRamp, [
      [s * 0.63, 0.95, 0.58, 0.138], [s * 0.48, 1.30, 0.78, 0.106],
      [s * 0.45, 1.60, 1.08, 0.060], [s * 0.52, 1.90, 1.60, 0.002]
    ], 9, 18, 0.86, 0, 0.05, 1.2, 2.6)
    sweep(antlerRamp, [
      [s * 0.77, 1.13, 1.24, 0.108], [s * 1.12, 1.21, 1.46, 0.084],
      [s * 1.45, 1.31, 2.00, 0.050], [s * 1.74, 1.63, 2.30, 0.002]
    ], 9, 18, 0.86, 0, 0.05, 1.2, 2.6)
    sweep(antlerRamp, [
      [s * 1.08, 1.41, 1.90, 0.064], [s * 1.42, 1.52, 2.36, 0.036], [s * 1.50, 1.85, 2.74, 0.002]
    ], 8, 14, 0.86, 0, 0.045, 1.2, 2.2)
    // Armored ear-fin behind temple
    sweep([obsidian, darkIron, steelEdge, antiqueBronze], [
      [s * 0.52, 0.16, 0, 0.21], [s * 0.98, 0.36, 0.52, 0.22], [s * 1.38, 0.66, 1.38, 0.006]
    ], 8, 14, 0.50)

    // 8. Regal Sweeping Imperial Dragon Whiskers (飘逸上扬双龙须 — arches cleanly high & clear of the snarling jaws!)
    for (let k = 0; k < 2; k++) {
      const d = k * 0.095
      const whisker = [
        [s * 0.46, 0.16 - d * 0.28, -1.78, 0.032 - k * 0.008],
        [s * (0.96 + d), 0.30 - d * 0.42, -1.64, 0.026 - k * 0.006],
        [s * (1.54 + d), 0.40 + d * 0.30, -0.88, 0.019],
        [s * (1.76 + d), 0.24 * s + 0.18 + d, 0.36, 0.014],
        [s * (2.02 - d), -0.10 - d * 1.0, 1.58, 0.011],
        [s * (1.82 + d), -0.36 + s * d, 2.90, 0.007],
        [s * (1.60 - d), 0.02 + s * 0.20, 4.02, 0.004],
        [s * (1.76 + d), -0.18, 5.22 + d * 1.4, 0.001]
      ]
      hide.sweep([darkBronze, antiqueBronze, giltBronze, hornTip], whisker, 6, 58, 1, 0.38 + d * 0.25)
      if (k === 0) {
        maneWisp.ribbon(hairWispColors, whisker.map(([x, y, z, r]) => [x, y, z, max(0.014, r * 1.45)]), 36, 0.40 + d * 0.25, s * 0.5, s * 2.2, 0.16)
      }
    }

    // 9. Living Dual-Bone Stretching Cheek-Corner Webbing & Jaw Tendons (口角牵肌与咬肌膜 — eliminates rigid jaw gap!)
    // Top row is pinned to cranium (bone 0), bottom row to lower jaw (bone jaw), intermediate rows blend seamlessly!
    const webCols = 7, webRows = 4
    const webBase = hide.vertex(new THREE.Vector3(s * 0.50, -0.15, -0.82), gumDark) // dummy anchor skipped by index start
    const webStart = webBase + 1
    const wp = new THREE.Vector3()
    for (let r = 0; r <= webRows; r++) {
      const vFrac = r / webRows // 0 = upper jaw lip, 1 = lower jaw rim
      hide.pin(0, jaw, vFrac)
      const col = r === 0 || r === webRows ? darkIron : (r === 2 ? gumDark : 0x1a090a)
      for (let c = 0; c <= webCols; c++) {
        const uFrac = c / webCols // 0 = mouth corner at z=-0.92, 1 = deep cheek hinge at z=-0.12
        const zz = lerp(-0.92, -0.12, uFrac)
        const yTop = lerp(-0.09, -0.14, uFrac)
        const yBot = lerp(-0.56, -0.28, uFrac)
        const yy = lerp(yTop, yBot, vFrac)
        // Concave muscular cheek pouch curving inward toward the oral cavity in the middle
        const inward = sin(vFrac * PI) * (0.14 - uFrac * 0.06)
        const xx = s * (lerp(0.49, 0.65, uFrac) - inward)
        hide.vertex(wp.set(xx, yy, zz), col, 0, uFrac * 1.2, vFrac)
      }
    }
    const webStride = webCols + 1
    for (let r = 0; r < webRows; r++) {
      for (let c = 0; c < webCols; c++) {
        const a = webStart + r * webStride + c
        const b = a + webStride
        hide.indices.push(a, a + 1, b, a + 1, b + 1, b)
      }
    }
    // Outer muscular jaw-angle cheek fold (咬肌外褶) bridging smoothly across upper & lower jaw
    for (let r = 0; r <= 3; r++) {
      const w2 = r / 3
      hide.pin(0, jaw, w2)
      const yy = lerp(-0.14, -0.34, w2)
      const xx = s * (0.64 - sin(w2 * PI) * 0.05)
      sweep([obsidian, darkIron, coldSteel], [
        [xx * 0.86, yy - 0.04, -0.78, 0.042],
        [xx, yy, -0.46, 0.062],
        [xx * 1.02, yy + 0.05, -0.10, 0.048]
      ], 6, 10)
    }
    hide.pin(0)
  }

  // Crown & Occiput Sweeping Ink-Silk Hair Crest (枕骨冲天墨鬃)
  for (let k = 0; k < 8; k++) {
    const f = k / 7
    const sideOff = (f - 0.5) * 0.68
    const z0 = -0.32 + abs(f - 0.5) * 0.52
    const l = 2.6 + random(k + 41) * 1.9
    const p = [
      [sideOff * 0.65, 0.68 - abs(sideOff) * 0.22, z0, 0.105],
      [sideOff * 1.15, 0.98 - abs(sideOff) * 0.16, z0 + l * 0.30, 0.16],
      [sideOff * 1.45, 1.00 - abs(sideOff) * 0.22, z0 + l * 0.66, 0.12],
      [sideOff * 1.60, 0.84 - abs(sideOff) * 0.20, z0 + l, 0.035]
    ]
    maneCore.crossedRibbon(k % 3 === 0 ? hairBronzeColors : hairCoreColors, p, 24, 0.32, sideOff * 1.6, sideOff * 2.4, 0.26)
    if (k % 3 === 1) {
      maneWisp.ribbon(hairWispColors, p.map(([x, y, z, w], idx) => [x, y + 0.08, z + idx * 0.15, w * 1.12]), 24, 0.38, sideOff * 1.2, sideOff * 2.0, 0.22)
    }
  }

  // 10. Articulated Lower Jaw, Sculpted Lower Lips/Gums, Curled 3D Dragon Tongue, Predator Fangs & Silky Chin Beard!
  hide.pin(jaw)
  light.pin(jaw)
  maneCore.pin(jaw)
  maneWisp.pin(jaw)

  loft([obsidian, darkIron, coldSteel, darkIron, obsidian], [
    [-1.88, -0.71, 0.08, 0.04], [-1.74, -0.69, 0.36, 0.115], [-1.46, -0.65, 0.46, 0.165],
    [-1.20, -0.60, 0.44, 0.172], [-0.74, -0.46, 0.48, 0.198], [-0.42, -0.40, 0.59, 0.238],
    [0.0, -0.28, 0.64, 0.265], [0.42, -0.21, 0.40, 0.178], [0.66, -0.19, 0.03, 0.02]
  ], 24, null, 1.5, 2.4)

  // Proud forward-sculpted obsidian chin-keel armor (龙颏甲)
  sweep([obsidian, darkIron, steelEdge, antiqueBronze], [
    [0, -0.73, -1.70, 0.098], [0, -0.79, -1.86, 0.064], [0, -0.81, -1.98, 0.002]
  ], 7, 10, 0.72)

  // Sculpted 3D Sinuous Coiled Dragon Tongue (动感卷曲龙舌 — rich dark wet wine-crimson with parted curled tip!)
  sweep([gumDark, gumMid, tongueTip, gumMid, tongueTip], [
    [0, -0.34, -0.38, 0.24],
    [0.02, -0.39, -0.78, 0.21],
    [-0.03, -0.44, -1.16, 0.16],
    [0.02, -0.52, -1.44, 0.105],
    [0.0, -0.57, -1.66, 0.048]
  ], 10, 18, 1.48, 0.04)
  // Subtle forked dragon tongue tips curling gracefully inside the lower front fangs
  for (const s of [-1, 1]) {
    sweep([tongueTip, gumMid, 0x8a241a], [
      [0, -0.57, -1.64, 0.038],
      [s * 0.055, -0.59, -1.74, 0.022],
      [s * 0.095, -0.56, -1.83, 0.004]
    ], 6, 8, 1.2, 0.05)
  }

  // Deep recessed internal throat magma glow (喉间暗炽龙炎 — tucked deep in gullet, illuminating tongue from behind!)
  light.loft([0x240602, 0x5c1405, 0x992808, ember], [
    [-0.92, -0.44, 0.08, 0.03], [-0.66, -0.34, 0.22, 0.065],
    [-0.44, -0.26, 0.26, 0.105], [-0.24, -0.20, 0.05, 0.13]
  ], 12)

  for (const s of [-1, 1]) {
    // Sculpted undulating lower lip armor roll & lower dark-crimson gum rim
    sweep([obsidian, darkIron, steelEdge, darkIron], [
      [0, -0.68, -1.84, 0.048],
      [s * 0.34, -0.64, -1.68, 0.064],
      [s * 0.42, -0.58, -1.30, 0.068],
      [s * 0.46, -0.48, -0.84, 0.072],
      [s * 0.56, -0.34, -0.40, 0.065]
    ], 7, 16, 0.85)
    sweep([gumDark, gumMid, gumDark], [
      [s * 0.18, -0.64, -1.74, 0.038],
      [s * 0.35, -0.61, -1.52, 0.048],
      [s * 0.38, -0.54, -1.10, 0.046],
      [s * 0.42, -0.44, -0.72, 0.044]
    ], 6, 12)

    // Overlapping lower jaw armor scales along the mandible side
    for (let k = 0; k < 5; k++) {
      const f = k / 4
      const zz = lerp(-1.58, -0.68, f)
      const xx = s * lerp(0.41, 0.48, f)
      const yy = lerp(-0.70, -0.49, f)
      armorPlate((p, dz, da, lift) => {
        return p.set(xx * (0.94 + (lift - 1) * 0.48), yy + da * 0.10, zz + dz * 0.22)
      }, obsidian, darkIron, k % 2 ? steelEdge : antiqueBronze)
    }

    // Hierarchical Organic Curved Lower Predator Fangs (下犬獠 + 厚实后弯下齿 — natural apex predator silhouette!)
    const lowerTeeth = [
      { z: -1.72, x: 0.19, y: -0.62, h: 0.18, r: 0.044, lean: -0.02, out: 1.06 },
      { z: -1.56, x: 0.35, y: -0.59, h: 0.34, r: 0.070, lean: 0.03, out: 1.12 }, // HERO LOWER TUSK CANINE!
      { z: -1.36, x: 0.36, y: -0.55, h: 0.16, r: 0.046, lean: 0.06, out: 0.99 },
      { z: -1.19, x: 0.37, y: -0.51, h: 0.19, r: 0.050, lean: 0.08, out: 0.97 },
      { z: -1.03, x: 0.38, y: -0.47, h: 0.14, r: 0.042, lean: 0.08, out: 0.96 },
      { z: -0.88, x: 0.39, y: -0.43, h: 0.16, r: 0.044, lean: 0.09, out: 0.94 },
      { z: -0.74, x: 0.40, y: -0.39, h: 0.12, r: 0.036, lean: 0.08, out: 0.93 }
    ]
    for (const t of lowerTeeth) {
      const tx = s * t.x
      sweep(fangRamp, [
        [tx, t.y, t.z, t.r],
        [tx * t.out, t.y + t.h * 0.56, t.z + t.lean * 0.4, t.r * 0.62],
        [tx * (t.out * 0.95), t.y + t.h * 0.86, t.z + t.lean * 0.9, t.r * 0.28],
        [tx * (t.out * 0.90), t.y + t.h, t.z + t.lean * 1.2, 0.002]
      ], 6, 8)
    }

    // Sleek Wind-Parted Ink-Silk Imperial Chin Beard (飘逸分缕颌下龙髯 — never blocks the sculpted lower jaw!)
    for (let k = 0; k < 6; k++) {
      const f = k / 5
      const x0 = s * (0.04 + 0.072 * k)
      const z0 = -1.66 + 0.22 * k
      const y0 = -0.78 + 0.055 * k
      const reach = lerp(2.85, 1.45, f)
      const wBase = lerp(0.105, 0.075, f)
      const beardPath = [
        [x0, y0, z0, wBase],
        [x0 * 1.28, y0 - 0.26 + f * 0.06, z0 + reach * 0.28, wBase * 1.32],
        [x0 * 1.62, y0 - 0.46 + f * 0.10, z0 + reach * 0.62, wBase * 1.02],
        [x0 * 1.88, y0 - 0.54 + f * 0.14, z0 + reach, wBase * 0.28]
      ]
      maneCore.crossedRibbon(k % 3 === 0 ? hairBronzeColors : hairCoreColors, beardPath, 22, 0.28 + f * 0.06, s * (0.2 + k * 0.45), s * (1.0 + k * 0.45), 0.24)
      if (k % 2 === 0) {
        maneWisp.ribbon(hairWispColors, beardPath.map(([x, y, z, w], idx) => [x * 1.05, y - 0.05, z + idx * 0.14, w * 1.12]), 22, 0.34, s * (0.6 + k * 0.35), s * (1.5 + k * 0.35), 0.20)
      }
    }
  }

  hide.pin()
  light.pin()
  maneCore.pin()
  maneWisp.pin()
}

function radius(z) {
  const u = z / length
  const chest = 0.096 * Math.exp(-((z - 2.5) ** 2) / 1.45)
  const hip = 0.086 * Math.exp(-((z - 11.47) ** 2) / 2.5)
  return 0.145 + 0.43 * (1 - u ** 2.45) + chest + hip
}

// Dense Zero-Gap Keeled Obsidian Scales, Broad Patinated-Bronze Ventral Belly Scutes (横排腹甲), & Sword Dorsal Spines.
function scales(hide, light) {
  const { sweep, armorPlate } = hide
  const spine = Array.from({ length: 45 }, (_, i) => {
    const z = i * length / 44
    return [0, 0, z, radius(z) * 0.985]
  })
  sweep([obsidian, darkIron, obsidian], spine, 18, 64, 1, 0, 0, 2.5, 16)

  // 1. Dense Shingled Dorsal & Flank Keeled Obsidian-Iron Scales (86 rows)
  const rows = 86
  for (let i = 0; i < rows; i++) {
    const z = i * (16.52 / rows)
    const columns = i < 58 ? 18 : i < 74 ? 14 : 10
    const step = tau / columns
    const rowPitch = 0.44
    for (let j = 0; j < columns; j++) {
      const seed = i * 19 + j
      const a = (j + 0.5 * (i % 2) + 0.038 * random(seed)) * step
      if (cos(a) < -0.60) continue

      const dorsal = cos(a) > 0.55
      const bodyCol = dorsal
        ? (random(seed + 7) < 0.32 ? 0x16202c : 0x0d141d)
        : (random(seed + 12) < 0.38 ? 0x1b2736 : 0x101822)
      const rimCol = random(seed + 19) < 0.22
        ? antiqueBronze
        : (dorsal ? steelEdge : 0x334456)

      const tipStretch = rowPitch + random(seed) * 0.045
      armorPlate((p, dz, da, lift) => {
        const b = a + da * step
        const l = z + dz * tipStretch
        const r = radius(min(length, l)) * lift
        return p.set(r * sin(b), r * cos(b), l)
      }, 0x04060a, bodyCol, rimCol)
    }
  }

  // 2. Broad Segmented Aged-Bronze Ventral Belly Scutes (76 overlapping horizontal plates)
  const scutes = 76
  const scutePos = new THREE.Vector3()
  for (let i = 0; i < scutes; i++) {
    const z0 = 0.25 + i * (16.1 / scutes)
    const z1 = z0 + 0.30
    const r0 = radius(z0), r1 = radius(min(length, z1))
    const segCols = 6
    const baseIdx = hide.vertex(scutePos.set(0, -r0 * 1.02, z0), 0x1b1208, 0, 0.5, 0)
    for (let row = 0; row <= 2; row++) {
      const f = row / 2
      const zz = lerp(z0, z1, f)
      const rr = lerp(r0, r1, f) * (row === 1 ? 1.11 : (row === 2 ? 1.08 : 0.99))
      const col = row === 0 ? 0x26190c : (row === 1 ? antiqueBronze : giltBronze)
      for (let c = 0; c <= segCols; c++) {
        const u = c / segCols
        const ang = PI + (u - 0.5) * 1.34
        const rib = 1 + 0.03 * cos(u * PI * 4)
        hide.vertex(scutePos.set(rr * rib * sin(ang), rr * rib * cos(ang), zz), col, 0, u * 1.5, f)
      }
    }
    const stride = segCols + 1
    const start = baseIdx + 1
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < segCols; c++) {
        const a = start + r * stride + c
        const b = a + stride
        hide.indices.push(a, a + 1, b, a + 1, b + 1, b)
      }
    }
  }

  // 3. Swept Sword-Spine Dorsal Bone Blades (背鳍剑棘) with delicate vertebral ember fissures
  for (let i = 0; i < 54; i++) {
    const z = 0.36 + i * 0.295, r = radius(z)
    const scale = 1 + 0.72 * Math.exp(-i * 0.21)
    const h = scale * r * (0.52 + random(i + 3.3) * 0.84)
    const d = r * (0.94 + random(i * 0.521)) * scale
    const s = (i % 2 ? 0.26 : -0.26) * h
    const path = [
      [0, r * 0.97, z, r * 0.35],
      [s * 0.28, r + h * 0.58, z + d * 0.32, r * 0.21],
      [s * 0.66, r + h * 0.88, z + d * 0.64, r * 0.095],
      [s, r + h, z + d, 0.002]
    ]
    sweep([obsidian, darkIron, coldSteel, i % 3 ? steelEdge : antiqueBronze], path, 6, 10, 0.44, 0.05)
    if (i % 3 === 0) {
      light.sweep([ember, fire, moltenGold, ember], path.map(([x, y, l, w]) => [x - w * 0.45, y, l, w * 0.055]), 4, 10, 1, 0.05)
    }
  }
}

// Feathered Multi-Strand Ink-Silk Neck Mane, Imperial Cloud-Flame Tail Plume, and Snug Cast-Bronze Shackle!
function mane(hide, light, maneCore, maneWisp) {
  const hairCoreColors = [0x04060a, obsidian, darkIron, 0x1d2836]
  const hairBronzeColors = [0x04060a, obsidian, 0x1b1510, 0x45321e]
  const hairWispColors = [obsidian, darkIron, 0x223040, 0x5c4224]

  for (const s of [-1, 1]) {
    // 1. 28 Sculpted Wind-Parted Ink-Silk Neck & Shoulder Mane Locks per side (revealing dark scales underneath!)
    for (let i = 0; i < 28; i++) {
      const f = i / 27
      const a = f * 2.84 + 0.05
      const z = -0.26 + 1.55 * random(i + 67)
      const l = 2.15 + 3.25 * random(i + 0.53)
      const flare = 0.96 + 0.56 * random(i + 23)
      const curl = (random(i + 91) - 0.5) * 0.48
      const wScale = 0.105 + 0.078 * random(i + 13)
      const strand = (t, r, w) => [
        s * r * sin(a + t * 0.20 + curl * sin(t * PI)),
        r * cos(a + t * 0.32 + curl * 0.5 * sin(t * PI)),
        z + l * t,
        w
      ]
      const path = [
        strand(0.0, 0.56, wScale * 0.80),
        strand(0.24, 0.88, wScale * 1.32),
        strand(0.52, flare, wScale * 1.12),
        strand(0.80, flare * 0.98, wScale * 0.66),
        strand(1.0, flare * 1.18, wScale * 0.20)
      ]
      const tw0 = s * (a * 0.85 + random(i + 7) * 1.5)
      const tw1 = tw0 + s * (0.8 + random(i + 11) * 0.95)
      const cols = i % 4 === 0 ? hairBronzeColors : hairCoreColors
      if (i % 2 === 0) {
        maneCore.crossedRibbon(cols, path, 24, 0.30 + random(i + 3) * 0.12, tw0, tw1, 0.26)
      } else {
        maneCore.ribbon(cols, path, 24, 0.32 + random(i + 3) * 0.12, tw0, tw1, 0.28)
      }

      // Delicate translucent ink-to-gilded-tip outer cosmic wisps
      if (i % 3 === 1) {
        const wispPath = [
          strand(0.08, 0.74, wScale * 0.92),
          strand(0.34, flare * 1.08, wScale * 1.36),
          strand(0.66, flare * 1.10, wScale * 1.08),
          strand(0.94, flare * 1.26, wScale * 0.58),
          strand(1.18, flare * 1.22, wScale * 0.18)
        ]
        maneWisp.ribbon(hairWispColors, wispPath, 24, 0.38 + random(i + 17) * 0.10, tw0 + 0.5, tw1 + 1.1, 0.24)
      }
    }

    // 2. Sleek Ink-Obsidian Imperial Tail Plume (12 layered dark-silk tail-fin cards with gilded tips)
    for (let i = 0; i < 12; i++) {
      const a = (i / 11) * 1.42 + 0.08
      const strand = (z, r, w) => [s * r * sin(a), r * cos(a) * 0.72, z, w]
      const feather = 0.82 + random(i + 3.4) * 0.72
      const wScale = 0.075 + 0.045 * random(i + 9)
      const path = [
        strand(14.82 + i * 0.07, 0.16, wScale * 0.78),
        strand(15.48 + i * 0.05, 0.25, wScale * 1.26),
        strand(16.16, 0.34 + 0.14 * random(i + 5), wScale * 1.15),
        strand(16.82, 0.39, wScale * 0.68),
        strand(17.24 + feather, 0.48, wScale * 0.20)
      ]
      maneCore.crossedRibbon(i % 3 === 0 ? hairBronzeColors : hairCoreColors, path, 22, 0.18, s * a, s * (a + 0.9), 0.24)
      if (i % 3 === 0) {
        maneWisp.ribbon(hairWispColors, path.map(([x, y, z, w]) => [x * 1.07, y * 1.07, z + 0.14, w * 1.12]), 20, 0.22, s * (a + 0.4), s * (a + 1.3), 0.20)
      }
    }
  }

  // Snug Ornate Cast-Bronze Dragon-Lock Shackle Collar (贴合雕花青铜锁龙重箍)
  const shackleBand = new THREE.CylinderGeometry(0.198, 0.180, 0.42, 16, 1)
  hide.shape(shackleBand, darkBronze, [0, 0, 16.65], [1, 1, 1], [PI / 2, 0, 0])
  const collarRim = new THREE.TorusGeometry(0.196, 0.036, 8, 20)
  for (let i = 0; i < 3; i++) {
    const r = 1.03 - 0.05 * i
    hide.shape(collarRim, i === 1 ? giltBronze : antiqueBronze, [0, 0, 16.47 + 0.175 * i], [r, r, 1])
  }
  const runeRing = new THREE.TorusGeometry(0.194, 0.013, 6, 18)
  light.shape(runeRing, moltenGold, [0, 0, 16.65], [1, 1, 1])
  const rivet = new THREE.ConeGeometry(0.028, 0.056, 6)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * tau
    hide.shape(rivet, giltBronze, [sin(a) * 0.210, cos(a) * 0.210, 16.65], [1, 1, 1], [0, 0, -a])
  }
  hide.shape(collarRim, antiqueBronze, [0, 0, 16.96], [0.58, 0.86, 0.84], [PI / 2, 0, 0])
}

// Muscular Five-Clawed Imperial Dragon Limbs (五爪苍龙巨足) with Shoulder Armor & Feathered Elbow Fur Plumes!
function claws(hide, light, maneCore, maneWisp) {
  const hairCoreColors = [0x04060a, obsidian, darkIron, 0x1d2836]
  const hairWispColors = [obsidian, darkIron, 0x223040, 0x5c4224]

  for (let i = 0; i < 4; i++) {
    const s = i % 2 ? 1 : -1
    const fore = i < 2
    const z = length * (fore ? 6 : 27) / joints
    const sign = fore ? 1 : -1
    hide.pin(jaw + 1 + i)
    light.pin(jaw + 1 + i)
    maneCore.pin(jaw + 1 + i)
    maneWisp.pin(jaw + 1 + i)

    // Muscular armored shoulder/thigh -> elbow/hock -> forearm -> wrist
    hide.sweep([obsidian, darkIron, coldSteel, darkIron, coldSteel, darkIron], [
      [s * 0.22, 0.04, z, 0.335],
      [s * 0.78, -0.20, z + 0.29 * sign, 0.312],
      [s * 0.97, -0.69, z + 0.70 * sign, 0.215],
      [s * 1.10, -0.88, z + 0.54 * sign, 0.208],
      [s * 1.28, -1.07, z + 0.16 * sign, 0.236],
      [s * 1.35, -1.27, z - 0.16, 0.128]
    ], 10, 18, 0.90)

    // Overlapping outer limb scale plates along forearm
    for (let p = 0; p < 5; p++) {
      const f = p / 4
      const py = lerp(-0.26, -1.08, f)
      const px = s * lerp(0.84, 1.32, f)
      const pz = z + lerp(0.36 * sign, 0.05 * sign, f)
      hide.bulb(p % 2 ? coldSteel : antiqueBronze, [px, py, pz], [0.11, 0.16, 0.15], [0.25, 0, -s * 0.35])
    }

    // Feathered Silky Elbow / Hock Cloud-Fur Plumes (肘后飞毛)
    for (let j = 0; j < 7; j++) {
      const l = j * 0.085, d = 0.52 * random(j + 7)
      const finPath = [
        [s * (0.64 + l), -0.18 - l, z + 0.36 * sign, 0.13],
        [s * (0.94 + l), -0.12 - l, z + 0.52 * sign + 0.36, 0.18],
        [s * (1.06 + l), 0.02 - l, z + 0.54 * sign + 0.86 + d, 0.05]
      ]
      maneCore.crossedRibbon(hairCoreColors, finPath, 16, 0.14, s * (0.3 + j * 0.3), s * (1.0 + j * 0.3), 0.22)
      if (j % 3 === 0) {
        maneWisp.ribbon(hairWispColors, finPath.map(([x, y, lz, w]) => [x * 1.04, y, lz + 0.08, w * 1.15]), 16, 0.18, s * 0.6, s * 1.4, 0.20)
      }
    }

    // Armored dorsal paw back & 5-Clawed Imperial Talons (4 forward articulated digits + 1 inner opposing dewclaw!)
    hide.bulb(darkIron, [s * 1.35, -1.22, z - 0.15], [0.30, 0.175, 0.31])
    for (let k = 0; k < 5; k++) {
      const isThumb = k === 4
      const a = isThumb ? -1.48 : (k - 1.5) * 0.64
      const reach = isThumb ? 0.78 : (k === 1 || k === 2 ? 1.08 : 0.94)
      const toe = (d, h, w) => [s * (1.35 + d * reach * sin(a)), h, z - 0.19 - d * reach * cos(a), w]

      hide.sweep([darkIron, coldSteel, steelEdge], [
        toe(0.06, -1.23, 0.098),
        toe(0.24, -1.18, 0.105),
        toe(0.42, -1.27, 0.086)
      ], 7, 8, 1, 0, 0.09)
      hide.bulb(antiqueBronze, [s * (1.35 + 0.36 * reach * sin(a)), -1.23, z - 0.19 - 0.36 * reach * cos(a)], [0.072, 0.072, 0.072])

      hide.sweep([darkBronze, antiqueBronze, hornTip, ivoryFang], [
        toe(0.38, -1.26, 0.086),
        toe(0.51, -1.35, 0.066),
        toe(0.55, -1.55, 0.038),
        toe(0.46, -1.74, 0.002)
      ], 7, 9)
    }
  }
  hide.pin()
  light.pin()
  maneCore.pin()
  maneWisp.pin()
}

function buildDragon() {
  const hide = sculpture(), light = sculpture(), maneCore = sculpture(), maneWisp = sculpture()
  scales(hide, light)
  head(hide, light, maneCore, maneWisp)
  mane(hide, light, maneCore, maneWisp)
  claws(hide, light, maneCore, maneWisp)
  return [hide.finish(), light.finish(), maneCore.finish(), maneWisp.finish()]
}

// Custom 3D Glossy Textured Molten-Gold Dragon Eye Shader (放射熔金虹膜 + 尖梭竖瞳 + 上睑压影 + 湿润角膜折射高光).
// 100% NaN-safe under WebGL 2 / Metal 4x MSAA HalfFloatType (zero pow(<=0) or zero-length normalize).
function makeEyeMaterial(time) {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      { uTime: time }
    ]),
    fog: true,
    vertexShader: `
      varying vec3 vLocalDir;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      #include <fog_pars_vertex>
      void main() {
        vLocalDir = normalize(position);
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPosition.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vec4 mvPosition = viewMatrix * worldPosition;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec3 vLocalDir;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      #include <fog_pars_fragment>

      void main() {
        vec3 Ldir = normalize(vLocalDir);
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);

        // Corneal refraction parallax: viewing at an oblique angle subtly shifts the sunken iris plane beneath the glass dome!
        vec3 sideAxis = normalize(cross(vec3(0.0, 1.0, 0.0), N) + vec3(1e-4, 0.0, 0.0));
        vec3 upAxis = normalize(cross(N, sideAxis));
        vec2 parallax = vec2(dot(V, sideAxis), dot(V, upAxis)) * 0.055;
        vec2 p = Ldir.xy - parallax;

        float frontMask = smoothstep(-0.08, 0.25, Ldir.z);
        float r = length(p);
        float ang = atan(p.y, p.x);

        // Living tapered spindle-diamond vertical dragon slit pupil with subtle breathing dilation
        float dilate = 1.0 + 0.10 * sin(uTime * 2.1);
        float sh = 0.50;
        float ny = clamp(abs(p.y) / sh, 0.0, 1.0);
        float slitHalfW = 0.098 * dilate * (1.0 - ny * ny) * (1.0 - 0.32 * ny);
        float inHeight = 1.0 - smoothstep(sh * 0.86, sh * 1.02, abs(p.y));
        float pupilCore = (1.0 - smoothstep(slitHalfW * 0.68, slitHalfW * 1.18, abs(p.x))) * inHeight * frontMask;

        // Multi-layered radial fibrous molten-gold iris trabeculae (organic sunburst fibers & magma crypts)
        float swirl = sin(ang * 7.0 - uTime * 0.55) * 0.35 + cos(ang * 11.0 + r * 5.0) * 0.25;
        float f1 = 0.5 + 0.5 * sin(ang * 28.0 + r * 8.5 + swirl * 3.8);
        float f2 = 0.5 + 0.5 * sin(ang * 62.0 - r * 15.0 + f1 * 2.8);
        float f3 = 0.5 + 0.5 * cos(ang * 14.0 + r * 20.0 - uTime * 0.75);
        float fibers = clamp(f1 * 0.46 + f2 * 0.34 + f3 * 0.20, 0.0, 1.0);
        float fiberSharp = fibers * fibers;

        // Iris zone masks: inner blazing collarette -> fibrous molten amber -> dark charred limbal ring -> dark sclera
        float distFromSlit = max(abs(p.x) - slitHalfW, 0.0) + max(abs(p.y) - sh * 0.78, 0.0) * 0.65;
        float collarette = (1.0 - smoothstep(0.01, 0.16, distFromSlit)) * (1.0 - pupilCore);
        float irisArea = (1.0 - smoothstep(0.58, 0.70, r)) * frontMask;
        float limbalRing = smoothstep(0.46, 0.64, r) * irisArea;

        // Rich molten dragon-eye palette (calibrated for crisp detail under HDR bloom — never flat cartoon yellow!)
        vec3 deepCrypt = vec3(0.24, 0.035, 0.008);
        vec3 midAmber = vec3(0.95, 0.38, 0.035);
        vec3 hotGold = vec3(1.48, 0.92, 0.20);
        vec3 collaretteGold = vec3(1.72, 1.18, 0.32);

        vec3 irisCol = mix(deepCrypt, midAmber, 0.32 + 0.68 * fibers);
        irisCol = mix(irisCol, hotGold, fiberSharp * 0.85);
        irisCol = mix(irisCol, collaretteGold, collarette * 0.78);
        // Dark charred crimson limbal border framing the iris realistically
        irisCol = mix(irisCol, vec3(0.07, 0.014, 0.006), limbalRing * 0.88);

        // Dark obsidian-crimson sclera with faint fiery capillary veins receding into the shadowed eye socket
        float veins = smoothstep(0.76, 0.96, 0.5 + 0.5 * sin(ang * 19.0 + r * 14.0 + f1 * 2.5));
        vec3 scleraCol = vec3(0.045, 0.012, 0.010) + vec3(0.24, 0.04, 0.01) * veins * smoothstep(0.95, 0.66, r);

        vec3 baseCol = mix(scleraCol, irisCol, irisArea);
        // Pitch-black velvety abyssal slit pupil with subtle deep-crimson interior depth
        vec3 pupilCol = vec3(0.006, 0.003, 0.004);
        baseCol = mix(baseCol, pupilCol, pupilCore);

        // Brooding upper-eyelid cast shadow (上睑威压阴影) + spherical ambient depth!
        float upperLidShadow = 1.0 - 0.74 * smoothstep(0.10, 0.54, Ldir.y);
        float edgeAO = 0.52 + 0.48 * clamp(Ldir.z, 0.0, 1.0);
        vec3 litCol = baseCol * upperLidShadow * edgeAO;

        // Wet Glass Corneal Specular Reflections & Tear-Film Fresnel (zero pow() — safe repeated squaring!)
        vec3 L1 = normalize(vec3(-0.52, 0.74, -0.42));
        vec3 H1 = normalize(L1 + V);
        float nh1 = max(dot(N, H1), 0.0);
        float h1_2 = nh1 * nh1;
        float h1_4 = h1_2 * h1_2;
        float h1_8 = h1_4 * h1_4;
        float specBroad = h1_8 * h1_8;           // nh^16 glossy dome sheen
        float specPin = specBroad * specBroad * specBroad; // nh^48 razor-sharp wet glass catchlight!

        vec3 L2 = normalize(vec3(0.42, -0.30, 0.85));
        vec3 H2 = normalize(L2 + V);
        float nh2 = max(dot(N, H2), 0.0);
        float h2_4 = (nh2 * nh2) * (nh2 * nh2);
        float specWarm = h2_4 * h2_4 * h2_4;

        float ndv = 1.0 - clamp(dot(N, V), 0.0, 1.0);
        float fresnel = (ndv * ndv) * (ndv * ndv);

        vec3 finalCol = litCol
          + vec3(0.86, 0.96, 1.0) * (specBroad * 0.28 + specPin * 1.45)
          + vec3(1.0, 0.66, 0.24) * specWarm * 0.26
          + vec3(0.32, 0.74, 1.0) * fresnel * 0.36;

        gl_FragColor = vec4(finalCol, 1.0);
        #include <fog_fragment>
      }
    `
  })
}

const lanes = [
  [[-5.4, 1.8, -4.6], [-16.3, 4.6, -14.2], 1.53],
  [[5.1, 1.4, -4.2], [18.4, 6.3, -16.6], 5.14],
  [[-5.3, -0.9, -4.1], [-18.7, -4.2, -16.7], 4.08],
  [[5.4, -0.6, -4.6], [15.8, -3.7, -13.6], 0.37],
  [[-2.7, 1.9, -6.1], [-10.4, 10.3, -19.2], 3.72],
  [[2.3, 1.7, -6.7], [12.9, 9.4, -21.8], 1.21],
  [[-2.6, -1.7, -5.5], [-10.5, -11.5, -18.2], 0.8],
  [[2.3, -1.8, -6.1], [11.2, -12.8, -20.1], 3.92],
  [[-0.4, 3.7, -7.6], [0.6, 11.6, -23.9], 2.09]
]

function makeFlight(root, parts, materials, eyeGeo, eyeMat, lane) {
  const [tail, headPos, phase] = lanes[lane]
  const bones = Array.from({ length: joints + 1 }, (_, i) => {
    const bone = new THREE.Bone()
    bone.position.z = length * i / joints
    root.add(bone)
    return bone
  })
  for (const parent of [0, 6, 6, 27, 27]) {
    const bone = new THREE.Bone()
    bones[parent].add(bone)
    bones.push(bone)
  }

  // Attach paired 3D glossy sculpted dragon eyeballs recessed deeply inside the armored orbital sockets
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat)
    eye.name = 'dragon-eye'
    eye.position.set(s * 0.520, 0.242, -0.595)
    eye.scale.set(0.98, 0.90, 1.04)
    eye.lookAt(s * 0.520 + s * 0.84, 0.242 + 0.03, -0.595 - 0.54)
    eye.rotateZ(s * 0.14)
    bones[0].add(eye)
  }

  for (let i = 0; i <= joints; i++) bones[i].updateMatrixWorld()
  const skeleton = new THREE.Skeleton(bones)
  parts.forEach((part, i) => {
    const mesh = new THREE.SkinnedMesh(part, materials[i])
    mesh.bind(skeleton, new THREE.Matrix4())
    mesh.frustumCulled = false
    if (i === 3) mesh.renderOrder = 2 // Soft wispy outer silk veil renders cleanly after opaque core
    root.add(mesh)
  })

  const x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3()
  const orientation = new THREE.Matrix4()
  const outer = lane < 4
  const central = lane === 8
  const side = Math.sign(tail[0])
  const origin = new THREE.Vector3(side * 0.72, -0.55, -2.15)
  const span = origin.distanceTo(new THREE.Vector3(...tail))
  const count = Math.round(span / 0.227)
  const base = new THREE.Vector3()
  const target = new THREE.Vector3()
  const speed = 1.19 + 0.43 * random(lane + 4)
  const size = central ? 1.16 : 0.955 + 0.169 * random(lane + 0.1)

  function pose(time) {
    const wave = time * speed + phase
    const drift = wave * 0.63 + phase
    base.set(tail[0] + 0.59 * cos(wave), tail[1] + 0.619 * sin(wave), tail[2] + 0.33 * sin(drift))
      .sub(origin).setLength(span).add(origin)
    target.set(headPos[0] + (central ? 2.38 : 1.23) * sin(drift + 0.65), headPos[1] + 1.168 * cos(drift),
      headPos[2] + 1.417 * sin(wave * 0.53))
    for (let i = 0; i <= joints; i++) {
      const t = 1 - i / joints
      const arc = sin(PI * t)
      const reach = t ** 5 - t
      const bend = sin(t * (8.14 + 0.52 * cos(phase)) + wave) * (arc + 0.19 * sin(t * 2 * PI))
      const rise = cos(t * (7.54 + 0.58 * sin(phase)) + wave + 0.61) * arc
      const p = bones[i].position.lerpVectors(base, target, t)
      p.x += side * (bend * (outer ? 1.31 : 2.056) + reach * (central ? 0.3 : 1.14))
      p.y += rise * (outer ? 1.99 : 1.124) + reach * (outer ? 0.691 : -0.276)
      p.z += bend * (outer ? 1.571 : 0.75) + rise * 0.184
    }
    for (let i = 0; i <= joints; i++) {
      z.subVectors(bones[min(i + 1, joints)].position, bones[max(i - 1, 0)].position).normalize()
      x.crossVectors(up, z).normalize()
      y.crossVectors(z, x)
      const joint = bones[i]
      joint.quaternion.setFromRotationMatrix(orientation.makeBasis(x, y, z))
      joint.rotateZ(side * (sin(wave - i * 0.19) * 0.392 + cos(drift + i * 0.175) * 0.165))
      joint.scale.set(size, size, 1)
      if (i < 5) {
        const u = 1 - i / 5
        joint.rotateY(u * (0.141 * sin(drift) - side * 0.081))
        joint.rotateX(u * 0.111 * cos(wave))
      }
    }
    // Natural snarling breathing rhythm on the lower jaw (stretching cheek webbing smoothly!)
    bones[jaw].rotation.x = -0.07 - 0.105 * sin(wave * 1.03 + 1.76)
    for (let i = 0; i < 4; i++) {
      const s = i % 2 ? 1 : -1
      const limb = wave * 0.91 + i * 1.57
      bones[jaw + 1 + i].rotation.set(-0.161 + 0.18 * sin(limb), s * 0.165 * cos(limb), s * 0.21 * cos(limb - 0.89))
    }
  }
  return { origin, count, pose, bones, tail: bones[joints].position }
}

// True elongated Stadium Chain-Link Geometry with uniform circular bar cross-section & central stud brace.
function forgedLinkGeometry() {
  const rx = 0.068, straight = 0.088, barR = 0.025
  const loopSegs = 28, tubeSides = 8
  const centerPts = []
  for (let i = 0; i < loopSegs; i++) {
    const a = (i / loopSegs) * tau
    const ca = cos(a), sa = sin(a)
    const yOff = sa >= 0 ? straight : -straight
    centerPts.push(new THREE.Vector3(rx * ca, rx * sa + yOff, 0))
  }
  const curve = new THREE.CatmullRomCurve3(centerPts, true)
  const geo = new THREE.TubeGeometry(curve, 32, barR, tubeSides, true)
  const brace = new THREE.CylinderGeometry(barR * 0.72, barR * 0.72, rx * 1.75, 6)
  brace.rotateZ(PI / 2)

  const p1 = geo.attributes.position, n1 = geo.attributes.normal, u1 = geo.attributes.uv, idx1 = geo.index.array
  const p2 = brace.attributes.position, n2 = brace.attributes.normal, u2 = brace.attributes.uv, idx2 = brace.index.array
  const total = p1.count + p2.count
  const pos = new Float32Array(total * 3), norm = new Float32Array(total * 3), uv = new Float32Array(total * 2)
  pos.set(p1.array); pos.set(p2.array, p1.count * 3)
  norm.set(n1.array); norm.set(n2.array, n1.count * 3)
  uv.set(u1.array); uv.set(u2.array, u1.count * 2)
  const indices = new Uint16Array(idx1.length + idx2.length)
  indices.set(idx1)
  for (let i = 0; i < idx2.length; i++) indices[idx1.length + i] = idx2[i] + p1.count

  const merged = new THREE.BufferGeometry()
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3))
  merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  merged.setIndex(new THREE.BufferAttribute(indices, 1))
  return merged
}

function chains(root, flights, pbr, time) {
  const chainMat = new THREE.MeshStandardMaterial({
    color: 0x6b5336,
    emissive: 0x120802,
    metalness: 0.80,
    roughness: 1.0,
    normalMap: pbr.normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughnessMap: pbr.roughnessMap
  })
  chainMat.onBeforeCompile = shader => {
    shader.uniforms.chainAge = time
    shader.vertexShader = `
      varying vec3 vChainWorld;
    ` + shader.vertexShader.replace('#include <worldpos_vertex>', `
      #include <worldpos_vertex>
      vChainWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
    `)
    shader.fragmentShader = `
      uniform float chainAge;
      varying vec3 vChainWorld;
    ` + shader.fragmentShader.replace('#include <opaque_fragment>', `
      float wave = 0.5 + 0.5 * sin(vChainWorld.z * 1.45 + chainAge * 3.8);
      float w2 = wave * wave;
      float w6 = w2 * w2 * w2;
      outgoingLight += vec3(0.88, 0.44, 0.10) * w6 * 0.52;
      #include <opaque_fragment>
    `)
  }

  const links = new THREE.InstancedMesh(
    forgedLinkGeometry(),
    chainMat,
    flights.reduce((sum, flight) => sum + flight.count, 0)
  )
  links.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  links.frustumCulled = false
  root.add(links)

  const link = new THREE.Object3D()
  const tangent = new THREE.Vector3()
  const restPitch = 0.255
  return function updateChains(clock) {
    let index = 0
    for (const { origin, count, tail } of flights) {
      const sag = 0.194 + 0.073 * sin(clock * 2.29 + tail.x)
      const twist = clock * 2.153 + tail.z
      for (let i = 0; i < count; i++) {
        const t = (i + 0.5) / count
        link.position.lerpVectors(origin, tail, t)
        link.position.y -= sag * sin(t * PI)
        tangent.subVectors(tail, origin)
        tangent.y -= sag * PI * cos(t * PI)
        const pitch = tangent.length() / count
        const sy = pitch / restPitch
        link.scale.set(1.0, sy, 1.0)
        link.quaternion.setFromUnitVectors(up, tangent.normalize())
        link.rotateY((i % 2) * PI * 0.5 + 0.205 * sin(twist + i * 0.26) + t * 1.361)
        link.updateMatrix()
        links.setMatrixAt(index++, link.matrix)
      }
    }
    links.instanceMatrix.needsUpdate = true
  }
}

// Node-safe 256x256 Procedural Hammered Meteoric-Iron & Micro-Scale Relief PBR Maps.
function dragonPBRMaps() {
  const n = 256
  const field = Float32Array.from({ length: n * n }, (_, i) => random(i + 17))
  const smooth = x => x * x * (3 - 2 * x)
  const octave = (x, y, cells) => {
    const u = (x / n) * cells, v = (y / n) * cells
    const i = Math.floor(u), j = Math.floor(v)
    const sx = smooth(u - i), sy = smooth(v - j)
    const at = (a, b) => field[((a % cells + cells) % cells) + n * ((b % cells + cells) % cells)]
    return lerp(lerp(at(i, j), at(i + 1, j), sx), lerp(at(i, j + 1), at(i + 1, j + 1), sx), sy)
  }

  const height = new Float32Array(n * n)
  const roughPixels = new Uint8Array(n * n * 4)
  const grainPixels = new Uint8Array(n * n * 4)

  for (let y = 0; y < n; y++) {
    const ny = y / n
    for (let x = 0; x < n; x++) {
      const nx = x / n
      const idx = y * n + x

      const fbmCoarse = octave(x, y, 5) * 0.55 + octave(x, y, 10) * 0.45
      const fbmFine = octave(x, y, 22) * 0.62 + octave(x, y, 48) * 0.38
      const fbm = fbmCoarse * 0.62 + fbmFine * 0.38

      const gentleGrain = 0.5 + 0.5 * sin((nx * 2.0 + fbmCoarse * 0.8) * tau * 3.0)
      const centralKeel = Math.exp(-abs(nx - 0.5) * 9.5) * smoothstep(ny, 0.08, 0.85)
      const scar1 = Math.exp(-abs((nx - 0.36) * 1.2 + (ny - 0.52) - 0.06 * fbmCoarse) * 88)
      const scar2 = Math.exp(-abs((nx - 0.68) * 1.0 - (ny - 0.42) + 0.05 * fbmCoarse) * 95)
      const pit = fbmFine < 0.24 ? (0.24 - fbmFine) * 1.6 : 0
      const battleScars = clamp(scar1 + scar2, 0, 1)

      const h = clamp(fbm * 0.68 + gentleGrain * 0.08 + centralKeel * 0.22 - battleScars * 0.28 - pit * 0.24, 0, 1)
      height[idx] = h

      const rVal = clamp(Math.round((0.66 - centralKeel * 0.26 - (fbmCoarse - 0.5) * 0.18 + battleScars * 0.20 + pit * 0.24) * 255), 94, 224)
      roughPixels.set([rVal, rVal, rVal, 255], idx * 4)

      const rad = hypot(2 * nx - 1, 2 * ny - 1)
      const mineral = clamp(Math.round((0.42 + fbm * 0.52 - battleScars * 0.14) * 255), 0, 255)
      const smokeAlpha = Math.round(255 * clamp((fbm - 0.31) * 3.6, 0, 1) * max(0, 1 - rad * rad) ** 2)
      grainPixels.set([mineral, mineral, mineral, smokeAlpha], idx * 4)
    }
  }

  const normPixels = new Uint8Array(n * n * 4)
  const atH = (x, y) => height[((y % n + n) % n) * n + ((x % n + n) % n)]
  const strength = 1.85
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const tl = atH(x - 1, y - 1), t = atH(x, y - 1), tr = atH(x + 1, y - 1)
      const l = atH(x - 1, y), r = atH(x + 1, y)
      const bl = atH(x - 1, y + 1), b = atH(x, y + 1), br = atH(x + 1, y + 1)
      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength
      const inv = 1 / sqrt(dx * dx + dy * dy + 1)
      const i = (y * n + x) * 4
      normPixels[i] = clamp(Math.round((-dx * inv * 0.5 + 0.5) * 255), 0, 255)
      normPixels[i + 1] = clamp(Math.round((-dy * inv * 0.5 + 0.5) * 255), 0, 255)
      normPixels[i + 2] = clamp(Math.round((inv * 0.5 + 0.5) * 255), 0, 255)
      normPixels[i + 3] = 255
    }
  }

  const wrapTex = pixels => {
    const tex = new THREE.DataTexture(pixels, n, n)
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping
    tex.magFilter = THREE.LinearFilter
    tex.minFilter = THREE.LinearMipmapLinearFilter
    tex.generateMipmaps = tex.needsUpdate = true
    return tex
  }

  return {
    normalMap: wrapTex(normPixels),
    roughnessMap: wrapTex(roughPixels),
    grainMap: wrapTex(grainPixels)
  }
}

// Node-safe 512x256 Multi-Strand Feathered Silk Dragon-Hair Texture:
// R = individual cylindrical hair strand shading, G = Kajiya-Kay tangent shift jitter,
// B = staggered wispy golden-ember tip mask, A = razor-fine feathered multi-strand hair alpha!
function dragonHairTexture() {
  const W = 512, H = 256
  const pixels = new Uint8Array(W * H * 4)

  // Generate 30 overlapping organic silky hair strands + wispy flyaway edge filaments
  const strands = Array.from({ length: 30 }, (_, i) => {
    const isFlyaway = i >= 24
    const baseU = isFlyaway
      ? (i % 2 ? 0.08 + random(i * 3.1) * 0.14 : 0.78 + random(i * 3.7) * 0.14)
      : lerp(0.11, 0.89, i / 23) + (random(i * 5.3) - 0.5) * 0.032
    return {
      u0: baseU,
      halfW: isFlyaway ? (0.007 + random(i + 1) * 0.006) : (0.017 + random(i + 2) * 0.014),
      waveAmp: (isFlyaway ? 0.042 : 0.024) * (random(i + 11) + 0.35),
      waveFreq: 2.2 + random(i + 17) * 3.6,
      phase: random(i + 29) * tau,
      drift: (baseU - 0.5) * (isFlyaway ? 0.18 : 0.06),
      vEnd: isFlyaway ? (0.48 + random(i + 41) * 0.46) : (0.58 + random(i + 43) * 0.42),
      lum: 0.35 + random(i + 53) * 0.65,
      shift: 0.15 + random(i + 61) * 0.80,
      gilt: random(i + 73) > 0.72 ? (0.50 + random(i + 79) * 0.50) : 0.0
    }
  })

  for (let y = 0; y < H; y++) {
    const v = y / (H - 1) // 0 = firmly anchored root, 1 = wispy feathered hair tip
    const rootFade = smoothstep(v, 0.0, 0.06)
    for (let x = 0; x < W; x++) {
      const u = x / (W - 1)
      const edgeFade = smoothstep(u, 0.01, 0.10) * smoothstep(1 - u, 0.01, 0.10)

      let bestA = 0
      let bestR = 0.25
      let bestG = 0.5
      let bestB = 0

      for (let s = 0; s < strands.length; s++) {
        const st = strands[s]
        if (v > st.vEnd) continue
        const vt = v / st.vEnd
        // Taper width smoothly into razor-fine hair points toward each strand's individual end
        const taper = max(0.06, 1 - pow(vt, 1.35))
        const curU = st.u0 + st.waveAmp * sin(v * st.waveFreq + st.phase) + st.drift * v * v
        const dist = abs(u - curU)
        const hw = st.halfW * taper
        if (dist < hw) {
          const profile = 1 - dist / hw
          const cyl = sqrt(max(0, 1 - (dist / hw) * (dist / hw))) // Smooth cylindrical hair cross-section
          const tipFade = 1 - smoothstep(vt, 0.76, 1.0)
          const a = clamp(profile * 1.45, 0, 1) * (0.28 + 0.72 * tipFade) * (0.35 + 0.65 * rootFade) * edgeFade
          if (a > bestA) {
            bestA = a
            bestR = st.lum * (0.35 + 0.65 * cyl)
            bestG = st.shift
            bestB = st.gilt * smoothstep(vt, 0.45, 0.94)
          }
        }
      }

      // Subtle dark root binding only at the very base (v < 0.24) so individual silk filaments separate cleanly!
      const underRoot = (1 - smoothstep(v, 0.06, 0.26)) * smoothstep(u, 0.06, 0.26) * smoothstep(1 - u, 0.06, 0.26) * 0.46
      const finalA = clamp(max(bestA, underRoot), 0, 1)
      const idx = (y * W + x) * 4
      pixels[idx] = clamp(Math.round(bestR * 255), 0, 255)
      pixels[idx + 1] = clamp(Math.round(bestG * 255), 0, 255)
      pixels[idx + 2] = clamp(Math.round(bestB * 255), 0, 255)
      pixels[idx + 3] = clamp(Math.round(finalA * 255), 0, 255)
    }
  }

  const tex = new THREE.DataTexture(pixels, W, H)
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.generateMipmaps = tex.needsUpdate = true
  return tex
}

// Anisotropic Kajiya-Kay Feathered Silk Hair Shaders (dense alpha-tested core + airy translucent golden-tipped veil).
function makeHairMaterial(time, hairTex, isWisp) {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: time,
        hairMap: { value: hairTex },
        uWisp: { value: isWisp ? 1.0 : 0.0 }
      }
    ]),
    fog: true,
    transparent: isWisp,
    depthWrite: !isWisp,
    side: THREE.DoubleSide,
    vertexColors: true,
    vertexShader: `
      attribute float wind;
      attribute vec3 hairDir;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vColor;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying vec3 vHairDir;
      #include <skinning_pars_vertex>
      #include <fog_pars_vertex>

      void main() {
        vUv = uv;
        vColor = color;
        vec3 objectNormal = normal;
        vec3 transformed = position;

        // Multi-harmonic silky cosmic wind wave (root stays locked to skin, wispy ends billow freely!)
        float phase = 3.1 * uTime - position.z * 0.88 + position.x * 0.72;
        float flutter = 5.4 * uTime - position.z * 1.65 + position.y * 1.1;
        transformed.xy += wind * (
          vec2(sin(phase), 0.72 * cos(phase * 1.16 + position.y * 0.6))
          + 0.26 * vec2(cos(flutter), sin(flutter * 1.12))
        );

        vec3 localDir = hairDir;
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #ifdef USE_SKINNING
          localDir = (skinMatrix * vec4(hairDir, 0.0)).xyz;
        #endif
        #include <skinning_vertex>

        vec4 worldPosition = modelMatrix * vec4(transformed, 1.0);
        vWorldPos = worldPosition.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
        vHairDir = normalize(mat3(modelMatrix) * localDir + vec3(1e-5, 0.0, 0.0));

        vec4 mvPosition = viewMatrix * worldPosition;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      uniform sampler2D hairMap;
      uniform float uWisp;
      varying vec2 vUv;
      varying vec3 vColor;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying vec3 vHairDir;
      #include <fog_pars_fragment>

      void main() {
        vec4 h = texture2D(hairMap, vUv);
        if (uWisp < 0.5) {
          if (h.a < 0.28) discard;
        } else {
          if (h.a < 0.04) discard;
        }

        vec3 N = normalize(vWorldNormal) * (gl_FrontFacing ? 1.0 : -1.0);
        vec3 V = normalize(cameraPosition - vWorldPos);
        // Shift hair strand tangent slightly by per-strand texture jitter for authentic Kajiya-Kay silky breakup!
        vec3 T = normalize(vHairDir + N * ((h.g - 0.5) * 0.46));

        // Cosmic starlight key & warm coffin-fire fill
        vec3 L1 = normalize(vec3(-0.35, 0.65, -0.68));
        vec3 L2 = normalize(vec3(0.45, 0.55, 0.70));
        vec3 H1 = normalize(L1 + V);
        vec3 H2 = normalize(L2 + V);

        // Wrapped diffuse shading across individual ink-obsidian silky hair fibers
        float diff1 = clamp(dot(N, L1) * 0.5 + 0.5, 0.0, 1.0);
        float diff2 = clamp(dot(N, L2) * 0.5 + 0.5, 0.0, 1.0);
        float rootAO = 0.24 + 0.76 * smoothstep(0.0, 0.46, vUv.y);

        // Razor-tight Kajiya-Kay Anisotropic Hair Specular (deep ink-black hair with sharp silk highlight ribbons!)
        float th1 = clamp(dot(T, H1), -1.0, 1.0);
        float sin1 = sqrt(max(0.0, 1.0 - th1 * th1));
        float s1_2 = sin1 * sin1;
        float s1_4 = s1_2 * s1_2;
        float s1_16 = (s1_4 * s1_4) * (s1_4 * s1_4);
        float kajiyaStar = s1_16 * s1_16 * s1_16; // sin^48 crisp starlight silk sheen band

        float th2 = clamp(dot(T, H2), -1.0, 1.0);
        float sin2 = sqrt(max(0.0, 1.0 - th2 * th2));
        float s2_2 = sin2 * sin2;
        float s2_4 = s2_2 * s2_2;
        float s2_16 = (s2_4 * s2_4) * (s2_4 * s2_4);
        float kajiyaWarm = s2_16 * s2_16; // sin^32 restrained antique-bronze warm glint

        // Grazing-only backlit translucent rim illuminating the feathery obsidian hair silhouette!
        float ndv = 1.0 - clamp(abs(dot(N, V)), 0.0, 1.0);
        float rim4 = (ndv * ndv) * (ndv * ndv);
        float tipMask = smoothstep(0.54, 0.96, vUv.y);

        // Deep obsidian-ink base modulated by high-contrast individual hair fiber shading (h.r^2)
        float fiber = h.r * h.r;
        vec3 baseStrand = vColor * (0.28 + 1.15 * fiber) * rootAO;
        vec3 lit = baseStrand * (vec3(0.36, 0.52, 0.72) * diff1 + vec3(0.48, 0.36, 0.22) * diff2 + vec3(0.10, 0.15, 0.22));

        // Sweeping razor-fine anisotropic silk specular sheen (stays ink-dark outside the highlight band!)
        lit += vec3(0.24, 0.58, 0.88) * kajiyaStar * (0.14 + 0.34 * h.r) * rootAO;
        lit += vec3(0.72, 0.44, 0.16) * kajiyaWarm * (0.06 + 0.16 * h.r) * rootAO;

        // Backlit cosmic starlight translucency + restrained ember-gold kiss ONLY on select wispy hair ends!
        lit += vec3(0.18, 0.54, 0.90) * rim4 * (0.18 + 0.32 * tipMask);
        float giltBreath = h.b * tipMask * (uWisp > 0.5 ? 0.58 : 0.16);
        lit += vec3(0.95, 0.38, 0.07) * giltBreath;

        float outAlpha = uWisp > 0.5 ? clamp(h.a * (0.44 + 0.32 * tipMask) * (1.0 - smoothstep(0.86, 1.0, vUv.y) * 0.50), 0.0, 0.76) : 1.0;
        gl_FragColor = vec4(lit, outAlpha);
        #include <fog_fragment>
      }
    `
  })
}

function makeMaterials(time, pbr, hairTex) {
  const hide = new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.68,
    roughness: 1.0,
    normalMap: pbr.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: pbr.roughnessMap,
    side: THREE.DoubleSide
  })
  const firelight = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })

  for (const mat of [hide, firelight]) {
    mat.onBeforeCompile = shader => {
      shader.uniforms.age = time
      shader.vertexShader = `
        attribute float wind;
        uniform float age;
        varying vec3 carving;
      ` + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        carving = position;
        float phase = 3.2 * age - position.z * 0.95;
        transformed.xy += wind * vec2(sin(phase + position.x * 0.7), 0.72 * cos(phase * 1.18 + position.y * 0.7));
      `)
      if (mat !== hide) return
      shader.uniforms.grain = { value: pbr.grainMap }
      shader.fragmentShader = `
        varying vec3 carving;
        uniform sampler2D grain;
      ` + shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        vec2 vein = carving.xy * 0.55 + carving.z * vec2(0.52, -0.26);
        float stone = texture2D(grain, vein).r;
        diffuseColor.rgb *= 0.78 + 0.36 * stone;
      `).replace('#include <opaque_fragment>', `
        float ndv = 1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0);
        float ndv2 = ndv * ndv;
        float edge4 = ndv2 * ndv2;
        vec3 coldStarlight = vec3(0.16, 0.48, 0.86);
        vec3 moltenRim = vec3(0.88, 0.42, 0.10);
        float warmSide = smoothstep(-0.55, 0.55, -normal.y + normal.x * 0.35);
        vec3 dualGlint = mix(coldStarlight, moltenRim, warmSide);
        outgoingLight += dualGlint * (edge4 * 0.54 + ndv2 * ndv * 0.08) * (0.55 + 0.55 * stone);
        #include <opaque_fragment>
      `)
    }
  }
  const maneCore = makeHairMaterial(time, hairTex, false)
  const maneWisp = makeHairMaterial(time, hairTex, true)
  return [hide, firelight, maneCore, maneWisp]
}

function makeFire(root, flights, smokeTex) {
  const pixels = new Uint8Array(64 * 64 * 4)
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const r = hypot(x - 31.5, y - 31.5) / 32
      pixels.set([255, 255, 255, 255 * max(0, 1 - r) ** 3], 4 * (x + y * 64))
    }
  }
  const map = new THREE.DataTexture(pixels, 64, 64)
  map.magFilter = map.minFilter = THREE.LinearFilter
  map.needsUpdate = true

  function cloud(count, size, color, opacity, texture = map) {
    const positions = new THREE.BufferAttribute(new Float32Array(flights.length * count * 3), 3)
    positions.setUsage(THREE.DynamicDrawUsage)
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', positions)
    const points = new THREE.Points(geometry, new THREE.PointsMaterial({
      map: texture, size, color, transparent: true, opacity, depthWrite: false,
      blending: THREE.AdditiveBlending
    }))
    points.frustumCulled = false
    root.add(points)
    return positions
  }

  // Soft outer-corner ambient ember aura (never obscuring the glossy wet cornea or radial molten-gold iris!)
  const halos = cloud(4, 1.05, fire, 0.22)
  const sparks = cloud(96, 0.155, 0xffb85c, 0.90)
  const smoke = cloud(20, 5.2, 0x7b92aa, 0.09, smokeTex)
  const p = new THREE.Vector3()

  return function updateFire(time) {
    let h = 0, k = 0, m = 0
    for (const { origin, tail, bones } of flights) {
      const headBone = bones[0]
      for (const s of [-1, 1]) {
        p.set(s * 0.70, 0.28, -0.46).multiply(headBone.scale).applyQuaternion(headBone.quaternion).add(headBone.position)
        halos.setXYZ(h++, p.x, p.y, p.z)
      }
      // Subtle ember breath shimmer deep inside the maw
      p.set(0, -0.34, -1.20).applyQuaternion(headBone.quaternion).add(headBone.position)
      halos.setXYZ(h++, p.x, p.y, p.z)
      const pulse = (time * 0.58 + h * 0.173) % 1
      p.lerpVectors(tail, origin, pulse)
      halos.setXYZ(h++, p.x, p.y - 0.19 * sin(PI * pulse), p.z)
      for (let i = 0; i < 96; i++) {
        const t = (time * 0.65 + k * 0.618) % 1
        const parent = bones[i % joints]
        const r = (0.55 + t * 1.62) * (1 - t * t)
        const a = time * 0.76 + k * 2.39
        p.set(r * cos(a), r * sin(a), t * 2.5).applyQuaternion(parent.quaternion).add(parent.position)
        sparks.setXYZ(k++, p.x, p.y, p.z)
      }
      for (let i = 0; i < 20; i++) {
        const parent = bones[i * 2]
        const a = 1.311 * m + time * 0.832
        p.set(cos(a), sin(a), 0.8 + cos(a * 1.33)).applyQuaternion(parent.quaternion).add(parent.position)
        smoke.setXYZ(m++, p.x, p.y, p.z)
      }
    }
    halos.needsUpdate = sparks.needsUpdate = smoke.needsUpdate = true
  }
}

export function createDragons() {
  const root = new THREE.Group()
  root.name = '九龙拉棺'
  root.add(createCoffin())
  const age = { value: 0 }
  const pbr = dragonPBRMaps()
  const hairTex = dragonHairTexture()
  const materials = makeMaterials(age, pbr, hairTex)
  const eyeGeo = new THREE.SphereGeometry(0.160, 28, 20)
  const eyeMat = makeEyeMaterial(age)
  const parts = buildDragon()
  const flights = lanes.map((_, i) => makeFlight(root, parts, materials, eyeGeo, eyeMat, i))
  const updateFire = makeFire(root, flights, pbr.grainMap)
  const updateChains = chains(root, flights, pbr, age)
  function update(time) {
    age.value = time
    materials[1].color.setScalar(1.38 + 0.20 * sin(3.6 * time) + 0.10 * sin(8.54 * time))
    for (const flight of flights) flight.pose(time)
    updateChains(time)
    updateFire(time)
  }
  update(0)
  return { root, update, heads: flights.map(f => f.bones[0]) }
}
