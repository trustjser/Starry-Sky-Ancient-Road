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

// Primordial Obsidian-Iron Dragon palette: dark meteoric iron scales with burnished steel/bronze keels
// and molten-gold / crimson-ember internal spirit fire.
const obsidian = 0x0c1118
const darkIron = 0x1a2430
const coldSteel = 0x3b4b5c
const silverEdge = 0x6d8094
const ashBone = 0x999588
const ivoryFang = 0xe8d7b4
const darkBronze = 0x6b4a2e
const antiqueBronze = 0xb88c52
const giltBronze = 0xdfb26d
const moltenGold = 0xffbe46
const fire = 0xff7620
const ember = 0x962e10

const random = seed => {
  const n = sin(seed * 127.1) * 43758.5453
  return n - Math.floor(n)
}

// Shared high-detail dragon skinning batcher with explicit UVs for tangent-space PBR normal/roughness maps.
function sculpture() {
  const vertices = [], colors = [], uvs = [], indices = [], bones = [], weights = [], wind = []
  const tint = new THREE.Color()
  let anchor

  function vertex(v, color, flow = 0, u = null, wUv = null) {
    vertices.push(v.x, v.y, v.z)
    tint.set(color)
    colors.push(tint.r, tint.g, tint.b)
    uvs.push(u ?? (v.x * 0.85 + v.y * 0.45), wUv ?? (v.z * 0.85))
    wind.push(flow)
    const index = anchor ?? clamp(v.z / length, 0, 1) * joints
    const i = Math.floor(index)
    bones.push(i, Math.ceil(index), 0, 0)
    weights.push(1 - (index - i), index - i, 0, 0)
    return vertices.length / 3 - 1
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
  function strip(color, sides, segments, flow, section, uScale = 2, vScale = 4) {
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
  function loft(color, profile, sides = 22, sculptShape = null) {
    const p = new THREE.Vector3()
    strip(color, sides, profile.length - 1, 0, (t, i) => {
      const [z, y, w, h] = profile[i]
      return a => {
        if (sculptShape) return sculptShape(p, a, t, z, y, w, h)
        return p.set(w * cos(a), y + h * sin(a), z)
      }
    }, 3, 5)
  }

  function sweep(color, path, sides = 6, segments = path.length - 1, flatten = 1, flow = 0, ridge = 0, uScale = 1.5, vScale = 4) {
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

  // Individual 3D keeled armor scale / shield scute with raised central ridge & local [0..1] scale UVs.
  function armorPlate(centerFn, darkBase, bodyCol, rimCol) {
    const p = new THREE.Vector3()
    const put = (dz, da, lift, col, su, sv) => vertex(centerFn(p, dz, da, lift), col, 0, su, sv)
    const v = put(0.0, 0.0, 0.988, darkBase, 0.5, 0.05)
    put(0.28, 0.56, 1.018, darkIron, 0.92, 0.30)
    put(0.62, 0.46, 1.058, bodyCol, 0.86, 0.66)
    put(0.84, 0.25, 1.096, rimCol, 0.70, 0.88)
    put(1.00, 0.00, 1.135, rimCol, 0.50, 0.98)
    put(0.84, -0.25, 1.096, rimCol, 0.30, 0.88)
    put(0.62, -0.46, 1.058, bodyCol, 0.14, 0.66)
    put(0.28, -0.56, 1.018, darkIron, 0.08, 0.30)
    // Raised central keel spine catching sharp specular light
    put(0.56, 0.00, 1.152, rimCol, 0.50, 0.56)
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
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    return geometry
  }

  return { vertex, indices, bulb, sweep, loft, shape, armorPlate, pin(id) { anchor = id }, finish }
}

// Close-up Hero Dragon Head: layered cranial armor, keeled nasal bridge plates, flared nostril scrolls,
// fierce recessed molten-gold slit eyes, multi-tiered brow horns, cheek spines, ribbed antlers, and flowing whiskers.
function head(hide, light) {
  const { bulb, sweep, loft, armorPlate } = hide
  hide.pin(0)
  light.pin(0)

  // Contoured cranium & snout with sculpted cheekbone ridges, sub-ocular hollows, and dorsal sagittal crest
  loft([obsidian, darkIron, coldSteel, darkIron, obsidian], [
    [-2.06, 0.08, 0.05, 0.04], [-1.99, 0.10, 0.38, 0.19], [-1.84, 0.16, 0.55, 0.30],
    [-1.66, 0.17, 0.59, 0.36], [-1.42, 0.17, 0.49, 0.28], [-1.10, 0.18, 0.47, 0.31],
    [-0.84, 0.19, 0.52, 0.38], [-0.60, 0.14, 0.66, 0.48], [-0.36, 0.08, 0.83, 0.60],
    [-0.08, 0.06, 0.88, 0.71], [0.22, 0.05, 0.83, 0.67], [0.62, 0.01, 0.70, 0.56],
    [0.95, 0.0, 0.45, 0.38], [1.18, 0.0, 0.03, 0.03]
  ], 26, (p, a, t, z, y, w, h) => {
    // Pronounced zygomatic cheek flare & dorsal skull ridge
    const cheek = 1 + 0.14 * cos(a * 2) * smoothstep(t, 0.35, 0.78)
    const crest = sin(a) > 0.5 ? 0.06 * pow(sin(a), 3) : 0
    const palate = sin(a) < -0.4 ? 0.82 : 1.0
    return p.set(w * cos(a) * cheek, y + (h * sin(a) + crest) * palate, z)
  })

  // Glowing ember roof of the upper oral palate
  loft([0x220a06, 0x5c1c0a, obsidian], [
    [-1.88, -0.095, 0.12, 0.03], [-1.54, -0.095, 0.42, 0.048], [-0.84, -0.155, 0.47, 0.12],
    [-0.46, -0.27, 0.50, 0.22], [-0.10, -0.31, 0.46, 0.24], [0.12, -0.24, 0.06, 0.04]
  ], 16)

  // Overlapping keeled Nasal Bridge Armor Scutes (鼻梁叠甲) marching up the snout to the crown
  for (let i = 0; i < 9; i++) {
    const t = i / 8
    const z0 = lerp(-1.88, 0.38, t)
    const y0 = lerp(0.24, 0.74, pow(t, 0.82)) + 0.04 * sin(t * PI)
    const w0 = lerp(0.16, 0.32, sin(t * PI * 0.85 + 0.25))
    const len = 0.34
    armorPlate((p, dz, da, lift) => {
      const zz = z0 + dz * len
      const arch = cos(da * 1.35)
      return p.set(da * w0 * 1.45, y0 + (lift - 1) * 0.42 + arch * 0.06, zz)
    }, obsidian, coldSteel, i % 3 === 0 ? antiqueBronze : silverEdge)
  }

  const fangRamp = [darkBronze, ashBone, ivoryFang, 0xfff3d6]
  const antlerRamp = [obsidian, darkIron, 0x4f4336, 0x877259, antiqueBronze, ivoryFang]

  for (const s of [-1, 1]) {
    // Sculpted flaring Nostril Scrolls (翻卷龙鼻) + inner ember nasal glow
    bulb(obsidian, [s * 0.34, 0.36, -1.84], [0.155, 0.115, 0.168], [-0.42, 0, s * 0.26])
    light.bulb(ember, [s * 0.33, 0.34, -1.83], [0.082, 0.058, 0.088], [-0.42, 0, s * 0.26])
    sweep([darkIron, silverEdge, coldSteel, darkIron], [
      [s * 0.18, 0.24, -1.98, 0.062], [s * 0.23, 0.47, -1.86, 0.085],
      [s * 0.39, 0.52, -1.74, 0.096], [s * 0.49, 0.39, -1.62, 0.054], [s * 0.52, 0.24, -1.42, 0.024]
    ], 8, 12, 1.1)

    // Snout-to-brow armored ridge & sculpted upper-lip plates
    sweep([darkIron, coldSteel, silverEdge, darkIron], [
      [s * 0.37, 0.29, -1.78, 0.108], [s * 0.46, 0.26, -1.24, 0.074],
      [s * 0.41, 0.37, -0.86, 0.108], [s * 0.32, 0.51, -0.54, 0.155], [s * 0.21, 0.66, -0.28, 0.068]
    ], 8, 12)
    sweep([darkIron, silverEdge, coldSteel, antiqueBronze, darkIron], [
      [0, 0.01, -2.02, 0.068], [s * 0.42, -0.06, -1.88, 0.096],
      [s * 0.56, -0.068, -1.62, 0.112], [s * 0.50, 0.015, -1.25, 0.072],
      [s * 0.56, -0.078, -0.82, 0.112], [s * 0.72, -0.19, -0.44, 0.095], [s * 0.78, -0.11, -0.10, 0.028]
    ], 8, 18)

    // Fierce Sunken Dragon Eye (深陷怒目熔金竖瞳):
    // Deep armored socket + ember sclera + molten-gold iris + razor vertical obsidian slit pupil + spirit-fire wisp
    const slant = [0, -s * 0.87, s * 0.45]
    bulb(obsidian, [s * 0.555, 0.225, -0.59], [0.365, 0.218, 0.115], slant)
    light.bulb(ember, [s * 0.572, 0.240, -0.618], [0.275, 0.118, 0.078], slant)
    light.bulb(moltenGold, [s * 0.586, 0.244, -0.634], [0.218, 0.088, 0.072], slant)
    light.bulb(0xfff4c2, [s * 0.598, 0.245, -0.646], [0.135, 0.056, 0.055], slant)
    // Razor-sharp vertical obsidian dragon slit pupil
    bulb(obsidian, [s * 0.646, 0.244, -0.682], [0.020, 0.106, 0.026], slant)
    // Trailing spirit-flame streamer flaring from the outer corner of the dragon eye
    light.sweep([moltenGold, fire, ember, 0x240500], [
      [s * 0.66, 0.27, -0.56, 0.028], [s * 0.84, 0.36, -0.24, 0.022],
      [s * 1.06, 0.49, 0.24, 0.014], [s * 1.24, 0.62, 0.82, 0.002]
    ], 4, 12, 1, 0.24)

    // Three-tiered Blade-Like Supraorbital Brow Horns (三叠刀锋眉弓骨刺)
    sweep([coldSteel, silverEdge, antiqueBronze, coldSteel, obsidian], [
      [s * 0.23, 0.33, -0.91, 0.052], [s * 0.44, 0.30, -0.78, 0.128],
      [s * 0.64, 0.48, -0.54, 0.184], [s * 0.92, 0.64, -0.22, 0.115],
      [s * 1.16, 0.79, 0.26, 0.058], [s * 1.28, 0.96, 0.68, 0.002]
    ], 8, 14, 0.72)
    sweep([darkIron, silverEdge, coldSteel], [
      [s * 0.52, 0.42, -0.62, 0.076], [s * 0.78, 0.56, -0.34, 0.068],
      [s * 1.02, 0.72, 0.05, 0.036], [s * 1.15, 0.85, 0.38, 0.002]
    ], 6, 9, 0.68)
    // Sub-orbital armored zygomatic ridge
    sweep([obsidian, silverEdge, coldSteel, darkIron], [
      [s * 0.33, 0.065, -0.88, 0.05], [s * 0.54, 0.10, -0.70, 0.064],
      [s * 0.78, 0.17, -0.41, 0.112], [s * 0.92, 0.36, -0.18, 0.118], [s * 1.22, 0.51, 0.34, 0.002]
    ], 7, 10, 0.78)

    // 6 Swept Razor Cheek & Jaw-Angle Armor Spines (腮甲骨刺)
    for (let k = 0; k < 6; k++) {
      const x = s * (0.66 + k * 0.038), y = 0.28 - k * 0.135
      sweep([darkIron, coldSteel, k % 2 ? silverEdge : antiqueBronze, ashBone], [
        [x * 0.80, y, -0.66 + k * 0.04, 0.054],
        [x * 1.02, y - 0.07, -0.26 + k * 0.05, 0.165],
        [x * 1.28, y * 1.45, 0.30 + k * 0.08, 0.118],
        [x * 1.62, y * 1.95, 0.92 + 0.42 * random(k + 3), 0.002]
      ], 6, 9, 0.68)
    }

    // 11 Curved Fluted Upper Predator Fangs + Saber Canines with dark gum sockets
    for (let k = 0; k < 11; k++) {
      const z = -1.88 + 0.132 * k
      const x = s * (k === 0 ? 0.24 : k <= 2 ? 0.43 : 0.455)
      const isSaber = k === 1 || k === 2
      const d = isSaber ? (k === 1 ? 0.56 : 0.38) : (0.17 + 0.11 * random(0.89 + k))
      bulb(obsidian, [x, -0.045, z], [d * 0.21, 0.05, d * 0.21])
      sweep(fangRamp, [
        [x, -0.05, z, d * 0.195],
        [x * 1.04, -d * 0.58, z + 0.035, d * 0.118],
        [x * 0.95, -d * 0.88, z + 0.11, d * 0.048],
        [x * 0.90, -d * 1.04, z + 0.17, 0.002]
      ], 7, 6)
    }

    // Ancient Ribbed Stag-Antler Dragon Horns (盘节苍古龙角) with ember-cracked crown sockets
    light.bulb(ember, [s * 0.42, 0.47, -0.17], [0.22, 0.14, 0.22])
    sweep(antlerRamp, [
      [s * 0.42, 0.467, -0.17, 0.245], [s * 0.585, 0.84, 0.29, 0.195], [s * 0.71, 1.09, 0.83, 0.158],
      [s * 0.83, 1.17, 1.44, 0.118], [s * 1.09, 1.44, 1.94, 0.082], [s * 1.16, 1.73, 2.46, 0.044],
      [s * 1.06, 1.98, 2.90, 0.002]
    ], 12, 30, 0.84, 0, 0.095, 2, 8)
    // Crown inner tine
    sweep(antlerRamp, [
      [s * 0.63, 0.93, 0.57, 0.148], [s * 0.48, 1.28, 0.76, 0.114],
      [s * 0.45, 1.58, 1.06, 0.064], [s * 0.52, 1.88, 1.58, 0.002]
    ], 9, 16, 0.84, 0, 0.085, 2, 5)
    // Swept outer battle tine
    sweep(antlerRamp, [
      [s * 0.77, 1.11, 1.23, 0.114], [s * 1.12, 1.18, 1.44, 0.090],
      [s * 1.45, 1.28, 1.98, 0.054], [s * 1.74, 1.60, 2.26, 0.002]
    ], 9, 14, 0.84, 0, 0.085, 2, 5)
    // Upper rear tine
    sweep(antlerRamp, [
      [s * 1.08, 1.39, 1.89, 0.066], [s * 1.42, 1.50, 2.35, 0.038], [s * 1.50, 1.82, 2.72, 0.002]
    ], 8, 10, 0.85, 0, 0.07)
    // Armored ear-fin behind temple
    sweep([darkIron, silverEdge, antiqueBronze, obsidian], [
      [s * 0.52, 0.16, 0, 0.25], [s * 0.98, 0.36, 0.50, 0.26], [s * 1.36, 0.66, 1.35, 0.008]
    ], 8, 10, 0.56)

    // Flowing Long Dragon Whiskers (飘逸长龙须) with glowing molten-gold filament cores
    for (let k = 0; k < 4; k++) {
      const d = k * 0.072
      const whisker = [
        [s * 0.37, 0.19 - d * 0.2, -1.86, 0.058 - k * 0.008],
        [s * (0.94 + d), 0.17 - d, -1.82, 0.050 - k * 0.006],
        [s * (1.46 + d), 0.34 + d, -1.10, 0.036],
        [s * (1.64 + d), 0.26 * s + d, 0.18, 0.028],
        [s * (2.02 - d), -0.24 - d * 2.5, 1.34, 0.022],
        [s * (1.82 + d), -0.58 + s * d, 2.68, 0.017],
        [s * (1.58 - d), 0.02 + s * 0.28, 3.76, 0.011],
        [s * (1.76 + d), -0.26, 4.95 + d * 2, 0.002]
      ]
      if (k < 2) hide.sweep([darkBronze, antiqueBronze, silverEdge, ashBone], whisker, 6, 46, 1, 0.58 + d * 0.4)
      else light.sweep([ember, fire, moltenGold, ember], whisker.map(([x, y, z, r]) => [x, y, z, r * 0.30]), 4, 42, 1, 0.56 + d * 0.4)
    }
  }

  // Articulated Lower Jaw with sculpted chin spike, ember throat, curved lower fangs & flowing dragon beard
  hide.pin(jaw)
  light.pin(jaw)
  loft([darkIron, coldSteel, silverEdge, darkIron, obsidian], [
    [-1.83, -0.74, 0.06, 0.03], [-1.72, -0.72, 0.34, 0.09], [-1.47, -0.68, 0.43, 0.135],
    [-1.23, -0.63, 0.40, 0.138], [-0.73, -0.47, 0.44, 0.165], [-0.43, -0.42, 0.57, 0.22],
    [0.0, -0.29, 0.63, 0.255], [0.41, -0.21, 0.40, 0.175], [0.66, -0.19, 0.03, 0.02]
  ], 20)
  // Fierce forward chin-horn spike
  sweep([darkIron, coldSteel, antiqueBronze, ivoryFang], [
    [0, -0.75, -1.74, 0.11], [0, -0.92, -1.84, 0.065], [0, -1.06, -1.78, 0.002]
  ], 7, 6, 0.72)

  light.loft([0x451208, ember, fire, moltenGold, ember], [
    [-1.62, -0.65, 0.015, 0.028], [-1.12, -0.53, 0.24, 0.045], [-0.79, -0.33, 0.30, 0.070],
    [-0.50, -0.27, 0.28, 0.11], [-0.34, -0.21, 0.03, 0.155]
  ], 12)

  for (const s of [-1, 1]) {
    for (let k = 0; k < 8; k++) {
      const x = s * (k === 0 ? 0.21 : 0.355), y = -0.70 + k * 0.041, z = -1.64 + 0.128 * k
      const h = k === 1 ? 0.36 : 0.18 + random(k) * 0.09
      sweep(fangRamp, [
        [x, y, z, 0.072], [x * 1.12, y + h * 0.68, z + 0.02, 0.042], [x * 1.14, y + h, z + 0.07, 0.002]
      ], 6, 5)
    }
    // Layered Chin Dragon Beard (颌下龙髯)
    for (let k = 0; k < 7; k++) {
      const x = s * (0.015 + 0.064 * k), z = -1.68 + 0.118 * k
      sweep([darkIron, coldSteel, silverEdge, ashBone], [
        [x, -0.71, z, 0.068], [x * 1.42, -1.04, z + 0.36, 0.062],
        [x * 2.15, -1.28 + 0.08 * k, z + 1.38, 0.042], [x * 1.82, -1.16, z + 2.65 - 0.22 * k, 0.015],
        [x * 2.24, -1.22, z + 3.55 - 0.24 * k, 0.002]
      ], 5, 12, 0.68, 0.34)
    }
  }
  hide.pin()
  light.pin()
}

function radius(z) {
  const u = z / length
  const chest = 0.096 * Math.exp(-((z - 2.5) ** 2) / 1.45)
  const hip = 0.086 * Math.exp(-((z - 11.47) ** 2) / 2.5)
  return 0.145 + 0.43 * (1 - u ** 2.45) + chest + hip
}

// Dense Zero-Gap Keeled Obsidian Scales, Broad Segmented Ventral Belly Scutes (横排腹甲), & Sword Dorsal Spines.
function scales(hide, light) {
  const { sweep, armorPlate } = hide
  const spine = Array.from({ length: 45 }, (_, i) => {
    const z = i * length / 44
    return [0, 0, z, radius(z) * 0.985]
  })
  sweep([obsidian, darkIron, obsidian], spine, 18, 64, 1, 0, 0, 4, 24)

  // 1. Dense Shingled Dorsal & Flank Keeled Obsidian-Iron Scales (86 rows, zero black gaps!)
  const rows = 86
  for (let i = 0; i < rows; i++) {
    const z = i * (16.52 / rows)
    const columns = i < 58 ? 18 : i < 74 ? 14 : 10
    const step = tau / columns
    const rowPitch = 0.44
    for (let j = 0; j < columns; j++) {
      const seed = i * 19 + j
      const a = (j + 0.5 * (i % 2) + 0.038 * random(seed)) * step
      // Reserve bottom sector (cos(a) < -0.60) for broad horizontal Chinese dragon ventral scutes!
      if (cos(a) < -0.60) continue

      const dorsal = cos(a) > 0.55
      const bodyCol = dorsal
        ? (random(seed + 7) < 0.3 ? 0x263545 : 0x182330)
        : (random(seed + 12) < 0.38 ? 0x2c3a4a : 0x1b2735)
      const rimCol = random(seed + 19) < 0.18
        ? antiqueBronze
        : (dorsal ? silverEdge : 0x5d7084)

      const tipStretch = rowPitch + random(seed) * 0.045
      armorPlate((p, dz, da, lift) => {
        const b = a + da * step
        const l = z + dz * tipStretch
        const r = radius(min(length, l)) * lift
        return p.set(r * sin(b), r * cos(b), l)
      }, obsidian, bodyCol, rimCol)
    }
  }

  // 2. Authentic Chinese Dragon Broad Segmented Ventral Belly Scutes (76 overlapping horizontal bronze-bone plates!)
  const scutes = 76
  const scutePos = new THREE.Vector3()
  for (let i = 0; i < scutes; i++) {
    const z0 = 0.25 + i * (16.1 / scutes)
    const z1 = z0 + 0.30
    const r0 = radius(z0), r1 = radius(min(length, z1))
    const segCols = 6
    const baseIdx = hide.vertex(scutePos.set(0, -r0 * 1.02, z0), obsidian, 0, 0.5, 0)
    // Build a ribbed overlapping crescent scute plate across the ventral arc [-2.35 .. -3.93 rad]
    for (let row = 0; row <= 2; row++) {
      const f = row / 2
      const zz = lerp(z0, z1, f)
      const rr = lerp(r0, r1, f) * (row === 1 ? 1.11 : (row === 2 ? 1.08 : 0.99))
      const col = row === 0 ? darkBronze : (row === 1 ? antiqueBronze : giltBronze)
      for (let c = 0; c <= segCols; c++) {
        const u = c / segCols
        const ang = PI + (u - 0.5) * 1.34
        const rib = 1 + 0.03 * cos(u * PI * 4)
        hide.vertex(scutePos.set(rr * rib * sin(ang), rr * rib * cos(ang), zz), col, 0, u * 2, f)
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

  // 3. Swept Sword-Spine Dorsal Bone Blades lit by molten-ember vertebral fissures
  for (let i = 0; i < 54; i++) {
    const z = 0.36 + i * 0.295, r = radius(z)
    const scale = 1 + 0.72 * Math.exp(-i * 0.21)
    const h = scale * r * (0.52 + random(i + 3.3) * 0.86)
    const d = r * (0.94 + random(i * 0.521)) * scale
    const s = (i % 2 ? 0.28 : -0.28) * h
    const path = [
      [0, r * 0.97, z, r * 0.36],
      [s * 0.28, r + h * 0.58, z + d * 0.32, r * 0.22],
      [s * 0.66, r + h * 0.88, z + d * 0.64, r * 0.098],
      [s, r + h, z + d, 0.002]
    ]
    sweep([obsidian, darkIron, coldSteel, i % 3 ? silverEdge : antiqueBronze], path, 6, 6, 0.46, 0.06)
    if (i % 2 === 0) {
      light.sweep([ember, fire, moltenGold, ember], path.map(([x, y, l, w]) => [x - w * 0.48, y, l, w * 0.085]), 4, 5, 1, 0.06)
    }
  }
}

// Layered Flowing Dragon Mane, Imperial Flame-Sword Tail Fan, and Cast-Bronze Dragon-Lock Shackle Collar!
function mane(hide, light) {
  for (const s of [-1, 1]) {
    // Rich multi-layered neck & shoulder mane locks streaming in the cosmic wind
    for (let i = 0; i < 36; i++) {
      const a = (i / 35) * 2.82 + 0.05
      const z = 0.58 * random(i + 67) - 0.26
      const l = 1.85 + 2.85 * random(i + 0.53)
      const flare = 1.04 + 0.52 * random(i + 23)
      const strand = (t, r, w) => [s * r * sin(a + t * 0.16), r * cos(a + t * 0.32), z + l * t, w]
      const path = [
        strand(0, 0.60, 0.115),
        strand(0.24, 0.88, 0.132),
        strand(0.50, flare, 0.078),
        strand(0.80, flare * 0.91, 0.040),
        strand(1.0, flare * 1.18, 0.002)
      ]
      hide.sweep([obsidian, i % 2 ? coldSteel : darkIron, i % 4 ? silverEdge : antiqueBronze, ashBone], path, 5, 11, 0.58, 0.38)
      if (i % 3 === 1) {
        light.sweep([ember, fire, moltenGold, 0x370801], [
          strand(0.10, 0.78, 0.011), strand(0.34, flare + 0.14, 0.021),
          strand(0.68, flare + 0.03, 0.013), strand(0.94, 1.28, 0.008), strand(1.32, 1.15, 0.002)
        ], 4, 10, 1, 0.39)
      }
    }

    // Majestic Imperial Flame-Sword Tail Fan (14 sweeping blade-feathers per side + ember filaments)
    for (let i = 0; i < 14; i++) {
      const a = (i / 13) * 1.45 + 0.12
      const strand = (z, r, w) => [s * r * sin(a), r * cos(a) * 0.72, z, w]
      const feather = 0.65 + random(i + 3.4) * 0.55
      const path = [
        strand(14.75 + i * 0.07, 0.19, 0.082),
        strand(15.42 + i * 0.05, 0.34, 0.094),
        strand(16.08, 0.46 + 0.24 * random(i + 5), 0.070),
        strand(16.65, 0.48, 0.036),
        strand(16.85 + feather, 0.62, 0.002)
      ]
      hide.sweep([darkIron, coldSteel, i % 3 ? silverEdge : antiqueBronze, giltBronze], path, 5, 14, 0.52, 0.15)
      if (i % 4 === 0) {
        light.sweep([ember, fire, moltenGold], path.map(([x, y, z, r]) => [x, y, z, r * 0.25]), 3, 10, 1, 0.16)
      }
    }
  }

  // Ornate Cast-Bronze Dragon-Lock Shackle Collar (雕花青铜锁龙重箍) with rivets, rune band & forged towing ring
  const shackleBand = new THREE.CylinderGeometry(0.285, 0.265, 0.44, 16, 1)
  hide.shape(shackleBand, darkBronze, [0, 0, 16.68], [1, 1, 1], [PI / 2, 0, 0])
  const collarRim = new THREE.TorusGeometry(0.282, 0.046, 8, 20)
  for (let i = 0; i < 4; i++) {
    const r = 1.04 - 0.075 * i
    hide.shape(collarRim, i % 2 ? giltBronze : antiqueBronze, [0, 0, 16.48 + 0.135 * i], [r, r, 1])
  }
  // Glowing molten-rune channel inside the dragon shackle
  const runeRing = new THREE.TorusGeometry(0.278, 0.018, 6, 18)
  light.shape(runeRing, moltenGold, [0, 0, 16.68], [1, 1, 1])
  // 8 conical bronze locking rivets around the shackle collar
  const rivet = new THREE.ConeGeometry(0.036, 0.075, 6)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * tau
    hide.shape(rivet, giltBronze, [sin(a) * 0.295, cos(a) * 0.295, 16.68], [1, 1, 1], [0, 0, -a])
  }
  // Heavy forged towing clevis ring at the tail tip (z = 17.04) where the coffin chain locks in
  hide.shape(collarRim, giltBronze, [0, 0, 17.03], [0.72, 1.02, 0.96], [PI / 2, 0, 0])
}

// Muscular Five-Clawed Imperial Dragon Limbs (五爪苍龙巨足) with Shoulder Armor & Elbow Blade-Fins!
function claws(hide, light) {
  for (let i = 0; i < 4; i++) {
    const s = i % 2 ? 1 : -1
    const fore = i < 2
    const z = length * (fore ? 6 : 27) / joints
    const sign = fore ? 1 : -1
    hide.pin(jaw + 1 + i)
    light.pin(jaw + 1 + i)

    // Muscular armored shoulder/thigh -> elbow/hock -> forearm -> wrist
    hide.sweep([darkIron, coldSteel, silverEdge, darkIron, coldSteel, darkIron], [
      [s * 0.22, 0.04, z, 0.335],
      [s * 0.78, -0.20, z + 0.29 * sign, 0.312],
      [s * 0.97, -0.69, z + 0.70 * sign, 0.215],
      [s * 1.10, -0.88, z + 0.54 * sign, 0.208],
      [s * 1.28, -1.07, z + 0.16 * sign, 0.236],
      [s * 1.35, -1.27, z - 0.16, 0.128]
    ], 10, 16, 0.90)

    // Overlapping outer limb scale plates along forearm
    for (let p = 0; p < 5; p++) {
      const f = p / 4
      const py = lerp(-0.26, -1.08, f)
      const px = s * lerp(0.84, 1.32, f)
      const pz = z + lerp(0.36 * sign, 0.05 * sign, f)
      hide.bulb(p % 2 ? coldSteel : antiqueBronze, [px, py, pz], [0.11, 0.16, 0.15], [0.25, 0, -s * 0.35])
    }

    // Swept Razor Elbow / Hock Flame-Blade Fins (肘后刀鳍)
    for (let j = 0; j < 8; j++) {
      const l = j * 0.072, d = 0.46 * random(j + 7)
      const finPath = [
        [s * (0.48 + l), -0.04 - l, z + 0.32 * sign, 0.165],
        [s * (0.86 + l), 0.02 - l, z + 0.49 * sign + 0.34, 0.105],
        [s * (0.98 + l), 0.14 - l, z + 0.50 * sign + 0.74 + d, 0.002]
      ]
      hide.sweep([obsidian, coldSteel, j % 3 ? silverEdge : antiqueBronze], finPath, 6, 6, 0.65, 0.08)
      if (j % 3 === 0) {
        light.sweep([ember, fire, ember], finPath.map(([x, y, lz, r]) => [x, y, lz, r * 0.18]), 3, 5, 1, 0.08)
      }
    }

    // Armored dorsal paw back & wrist knuckles
    hide.bulb(coldSteel, [s * 1.35, -1.22, z - 0.15], [0.30, 0.175, 0.31])

    // Authentic 5-Clawed Imperial Talons (4 forward articulated digits + 1 inner opposing dewclaw!)
    for (let k = 0; k < 5; k++) {
      const isThumb = k === 4
      const a = isThumb ? -1.48 : (k - 1.5) * 0.64
      const reach = isThumb ? 0.78 : (k === 1 || k === 2 ? 1.08 : 0.94)
      const toe = (d, h, w) => [s * (1.35 + d * reach * sin(a)), h, z - 0.19 - d * reach * cos(a), w]

      // Articulated scaly phalanges with knuckle bulb
      hide.sweep([coldSteel, silverEdge, coldSteel], [
        toe(0.06, -1.23, 0.098),
        toe(0.24, -1.18, 0.105),
        toe(0.42, -1.27, 0.086)
      ], 7, 6, 1, 0, 0.12)
      hide.bulb(antiqueBronze, [s * (1.35 + 0.36 * reach * sin(a)), -1.23, z - 0.19 - 0.36 * reach * cos(a)], [0.075, 0.075, 0.075])

      // Wickedly curved, razor-sharp hooked bronze-ivory talon
      hide.sweep([darkBronze, antiqueBronze, ashBone, ivoryFang], [
        toe(0.38, -1.26, 0.088),
        toe(0.51, -1.35, 0.068),
        toe(0.55, -1.55, 0.040),
        toe(0.46, -1.74, 0.002)
      ], 7, 7)
    }
  }
  hide.pin()
  light.pin()
}

function buildDragon() {
  const hide = sculpture(), light = sculpture()
  scales(hide, light)
  head(hide, light)
  mane(hide, light)
  claws(hide, light)
  return [hide.finish(), light.finish()]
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

function makeFlight(root, parts, materials, lane) {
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
  for (let i = 0; i <= joints; i++) bones[i].updateMatrixWorld()
  const skeleton = new THREE.Skeleton(bones)
  parts.forEach((part, i) => {
    const mesh = new THREE.SkinnedMesh(part, materials[i])
    mesh.bind(skeleton, new THREE.Matrix4())
    mesh.frustumCulled = false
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
    bones[jaw].rotation.x = -0.11 - 0.128 * sin(wave * 1.03 + 1.76)
    for (let i = 0; i < 4; i++) {
      const s = i % 2 ? 1 : -1
      const limb = wave * 0.91 + i * 1.57
      bones[jaw + 1 + i].rotation.set(-0.161 + 0.18 * sin(limb), s * 0.165 * cos(limb), s * 0.21 * cos(limb - 0.89))
    }
  }
  return { origin, count, pose, bones, tail: bones[joints].position }
}

// True elongated Stadium Chain-Link Geometry with uniform circular bar cross-section (zero 8x ribbon distortion!).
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
  // Add central stud-link cross brace (横档锁龙链环) for heavy ancient forged look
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
    color: 0xc99c63,
    emissive: 0x381b07,
    metalness: 0.74,
    roughness: 0.34,
    normalMap: pbr.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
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
      // Traveling molten-gold rune pulse surging along the taut chains from the bronze coffin to the nine dragons
      float wave = 0.5 + 0.5 * sin(vChainWorld.z * 1.45 + chainAge * 3.8);
      float w2 = wave * wave;
      outgoingLight += vec3(0.75, 0.36, 0.08) * (w2 * w2) * 0.65;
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
  const restPitch = 0.255 // Stadium link internal span so links interlock at ~1:1 proportional scale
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

// Node-safe 256x256 Procedural Dragon Scale Striation & Battle-Scar PBR Maps (Normal + Roughness + Smoke/Grain).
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

      const fbm = octave(x, y, 6) * 0.42 + octave(x, y, 14) * 0.28 + octave(x, y, 32) * 0.18 + octave(x, y, 64) * 0.12
      // Radiating chitin/iron scale striations + central keel ridge + diagonal ancient battle scars
      const fanAngle = (nx - 0.5) * (1.15 - ny * 0.45)
      const striations = 0.5 + 0.5 * sin(fanAngle * 96 + fbm * 4.5)
      const fineFlutes = 0.5 + 0.5 * sin(fanAngle * 220 + ny * 18)
      const centralKeel = Math.exp(-abs(nx - 0.5) * 14) * smoothstep(0.05, 0.85, ny)
      const scar1 = Math.exp(-abs((nx - 0.34) * 1.4 + (ny - 0.52) - 0.05 * fbm) * 65)
      const scar2 = Math.exp(-abs((nx - 0.68) * 1.1 - (ny - 0.44) + 0.04 * fbm) * 75)
      const battleScars = clamp(scar1 + scar2, 0, 1)

      const h = clamp(fbm * 0.42 + striations * 0.22 + fineFlutes * 0.08 + centralKeel * 0.32 - battleScars * 0.38, 0, 1)
      height[idx] = h

      // Burnished keel & scale rims have low roughness (0.24) for sharp starlight glints; scarred pits are matte (0.78)
      const rVal = clamp(Math.round((0.72 - centralKeel * 0.36 - striations * 0.12 + battleScars * 0.20) * 255), 48, 238)
      roughPixels.set([rVal, rVal, rVal, 255], idx * 4)

      // Tileable mineral grain in RGB + radial soft miasma smoke puff in Alpha
      const rad = hypot(2 * nx - 1, 2 * ny - 1)
      const mineral = clamp(Math.round((0.36 + fbm * 0.46 + striations * 0.18) * 255), 0, 255)
      const smokeAlpha = Math.round(255 * clamp((fbm - 0.31) * 3.6, 0, 1) * max(0, 1 - rad * rad) ** 2)
      grainPixels.set([mineral, mineral, mineral, smokeAlpha], idx * 4)
    }
  }

  // Convert height field into a crisp 3x3 Sobel Tangent-Space Normal DataTexture
  const normPixels = new Uint8Array(n * n * 4)
  const atH = (x, y) => height[((y % n + n) % n) * n + ((x % n + n) % n)]
  const strength = 3.8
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

function makeMaterials(time, pbr) {
  const hide = new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.62,
    roughness: 0.44,
    normalMap: pbr.normalMap,
    normalScale: new THREE.Vector2(1.42, 1.42),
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
        float phase = 3.7 * age - position.z * 2.09;
        transformed.xy += wind * vec2(sin(phase + position.x), 0.72 * cos(phase * 1.29 + position.y));
      `)
      if (mat !== hide) return
      shader.uniforms.grain = { value: pbr.grainMap }
      shader.fragmentShader = `
        varying vec3 carving;
        uniform sampler2D grain;
      ` + shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        vec2 vein = carving.xy * 0.78 + carving.z * vec2(0.82, -0.38);
        float stone = texture2D(grain, vein).r;
        diffuseColor.rgb *= 0.64 + 0.88 * stone;
      `).replace('#include <opaque_fragment>', `
        // Dual-Rim Anisotropic Cosmic Lighting (zero-NaN safe multiplication!):
        // Cold cyan-silver starlight traces upper scale keels & horns; molten coffin-gold warms ventral scutes & jaws!
        float ndv = 1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0);
        float edge = ndv * ndv * ndv;
        float rimSharp = ndv * ndv;
        vec3 coldStarlight = vec3(0.28, 0.64, 0.96);
        vec3 moltenRim = vec3(1.12, 0.56, 0.16);
        float warmSide = smoothstep(-0.55, 0.55, -normal.y + normal.x * 0.35);
        vec3 dualGlint = mix(coldStarlight, moltenRim, warmSide);
        outgoingLight += dualGlint * (edge * 0.92 + rimSharp * 0.24) * (0.42 + 0.78 * stone);
        #include <opaque_fragment>
      `)
    }
  }
  return [hide, firelight]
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

  const halos = cloud(4, 2.55, fire, 0.82)
  const sparks = cloud(96, 0.165, 0xffb85c, 1)
  const smoke = cloud(20, 5.4, 0x9aaec2, 0.11, smokeTex)
  const p = new THREE.Vector3()

  return function updateFire(time) {
    let h = 0, k = 0, m = 0
    for (const { origin, tail, bones } of flights) {
      const headBone = bones[0]
      for (const s of [-1, 1]) {
        p.set(s * 0.647, 0.265, -0.71).multiply(headBone.scale).applyQuaternion(headBone.quaternion).add(headBone.position)
        halos.setXYZ(h++, p.x, p.y, p.z)
      }
      p.set(0, -0.322, -1.58).applyQuaternion(headBone.quaternion).add(headBone.position)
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
  const materials = makeMaterials(age, pbr)
  const parts = buildDragon()
  const flights = lanes.map((_, i) => makeFlight(root, parts, materials, i))
  const updateFire = makeFire(root, flights, pbr.grainMap)
  const updateChains = chains(root, flights, pbr, age)
  function update(time) {
    age.value = time
    materials[1].color.setScalar(1.82 + 0.32 * sin(3.6 * time) + 0.18 * sin(8.54 * time))
    for (const flight of flights) flight.pose(time)
    updateChains(time)
    updateFire(time)
  }
  update(0)
  return { root, update, heads: flights.map(f => f.bones[0]) }
}
