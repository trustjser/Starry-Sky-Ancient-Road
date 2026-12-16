import * as T from 'three'

const { sin, cos, PI, pow, hypot, abs, max, min, sqrt } = Math
const TAU = PI * 2
const { lerp, clamp } = T.MathUtils

function fallbackTex(r = 128, g = 128, b = 128, a = 255) {
  const tex = new T.DataTexture(new Uint8Array([r, g, b, a]), 1, 1)
  tex.needsUpdate = true
  return tex
}

function makeCanvas(w, h = w) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

// Convert a scalar height buffer [0..1] into a crisp tangent-space RGB Normal DataTexture using 3x3 Sobel gradients.
function heightToNormalTexture(height, w, h, strength = 3.2, wrap = true) {
  const out = new Uint8Array(w * h * 4)
  const at = (x, y) => {
    const ix = wrap ? ((x % w) + w) % w : clamp(x, 0, w - 1)
    const iy = wrap ? ((y % h) + h) % h : clamp(y, 0, h - 1)
    return height[iy * w + ix]
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = at(x - 1, y - 1), t = at(x, y - 1), tr = at(x + 1, y - 1)
      const l = at(x - 1, y), r = at(x + 1, y)
      const bl = at(x - 1, y + 1), b = at(x, y + 1), br = at(x + 1, y + 1)
      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength
      const dz = 1.0
      const inv = 1 / sqrt(dx * dx + dy * dy + dz * dz)
      const i = (y * w + x) * 4
      out[i] = clamp(Math.round((-dx * inv * 0.5 + 0.5) * 255), 0, 255)
      out[i + 1] = clamp(Math.round((dy * inv * 0.5 + 0.5) * 255), 0, 255)
      out[i + 2] = clamp(Math.round((dz * inv * 0.5 + 0.5) * 255), 0, 255)
      out[i + 3] = 255
    }
  }
  const tex = new T.DataTexture(out, w, h)
  tex.flipY = true
  tex.wrapS = tex.wrapT = wrap ? T.RepeatWrapping : T.ClampToEdgeWrapping
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.generateMipmaps = tex.needsUpdate = true
  return tex
}

function makeDataTex(pixels, w, h, srgb = false, wrap = true) {
  const tex = new T.DataTexture(new Uint8Array(pixels.buffer), w, h)
  tex.flipY = true
  tex.wrapS = tex.wrapT = wrap ? T.RepeatWrapping : T.ClampToEdgeWrapping
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  if (srgb) tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  tex.generateMipmaps = tex.needsUpdate = true
  return tex
}

function makeTileableNoise(size, random) {
  const base = Float32Array.from({ length: size * size }, random)
  return (x, y, period) => {
    const u = x / period, v = y / period
    const m = (size / period) - 1
    const i = Math.floor(u) & m, j = Math.floor(v) & m
    const i1 = (i + 1) & m, j1 = (j + 1) & m
    const fx = u - Math.floor(u), fy = v - Math.floor(v)
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy)
    const a = lerp(base[j * size + i], base[j * size + i1], sx)
    const b = lerp(base[j1 * size + i], base[j1 * size + i1], sx)
    return lerp(a, b, sy)
  }
}

// Tileable cellular Worley crack distance for authentic fractured granite & stone blocks.
function makeWorleyField(size, cells, random) {
  const pts = Array.from({ length: cells * cells }, () => [random(), random()])
  const field = new Float32Array(size * size)
  const cellSize = size / cells
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const gx = x / cellSize, gy = y / cellSize
      const cx = Math.floor(gx), cy = Math.floor(gy)
      let d1 = 9, d2 = 9
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const nx = ((cx + ox) % cells + cells) % cells
          const ny = ((cy + oy) % cells + cells) % cells
          const [px, py] = pts[ny * cells + nx]
          const dist = hypot((cx + ox + px) - gx, (cy + oy + py) - gy)
          if (dist < d1) { d2 = d1; d1 = dist }
          else if (dist < d2) d2 = dist
        }
      }
      field[y * size + x] = clamp(d2 - d1, 0, 1)
    }
  }
  return field
}

// 1. Photorealistic Stratified Mountain Granite PBR Suite (512x512 Albedo + Normal + Roughness)
export function createRockPBR(random) {
  if (typeof document === 'undefined') {
    return { map: fallbackTex(120, 130, 140), normalMap: fallbackTex(128, 128, 255), roughnessMap: fallbackTex(210, 210, 210) }
  }
  const n = 512
  const sample = makeTileableNoise(n, random)
  const cracksA = makeWorleyField(n, 7, random)
  const cracksB = makeWorleyField(n, 17, random)

  const height = new Float32Array(n * n)
  const albedo = new Uint8ClampedArray(n * n * 4)
  const rough = new Uint8ClampedArray(n * n * 4)

  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const idx = y * n + x
      // Stratified horizontal & angled geological bedding planes
      const warp = (sample(x, y, 64) - 0.5) * 42 + (sample(x, y, 32) - 0.5) * 18
      const sx = ((x + warp * 0.55) % n + n) % n
      const sy = ((y * 1.4 + warp) % n + n) % n

      const fbm = sample(sx, sy, 128) * 0.34 + sample(sx, sy, 64) * 0.25 +
        sample(sx, sy, 32) * 0.18 + sample(x, y, 16) * 0.12 +
        sample(x, y, 8) * 0.07 + sample(x, y, 4) * 0.04
      const ridge = 1.0 - abs(fbm * 2.0 - 1.0)
      const strata = 0.5 + 0.5 * sin((y + warp * 1.15) * 0.135) * cos((x * 0.35 + warp) * 0.04)

      const fracture = smoothstepCrack(cracksA[idx], 0.015, 0.12) * 0.72 +
        smoothstepCrack(cracksB[idx], 0.01, 0.09) * 0.28
      const micro = sample(x, y, 4) * 0.65 + random() * 0.35

      const hVal = clamp(fbm * 0.48 + ridge * 0.24 + strata * 0.14 + micro * 0.08 - (1 - fracture) * 0.42, 0, 1)
      height[idx] = hVal

      // Mineral color palette: cool blue-grey Huangshan granite + warm ochre iron stains + crystalline quartz specks + dark fissures
      const warmVein = clamp((sample(x, y, 64) - 0.46) * 2.4, 0, 1)
      const lichen = clamp((sample(x, y, 32) - 0.66) * 4.5, 0, 1) * fracture
      const speck = micro > 0.86 ? 26 : (micro < 0.16 ? -24 : 0)
      const cavity = 0.32 + 0.68 * fracture
      const base = (84 + hVal * 96 + speck) * cavity

      let r = base * (0.92 + warmVein * 0.20) + lichen * 18
      let g = base * (0.98 + warmVein * 0.08) + lichen * 28
      let b = base * (1.06 - warmVein * 0.14) - lichen * 10
      albedo.set([clamp(r, 18, 238), clamp(g, 20, 240), clamp(b, 24, 245), 255], idx * 4)

      const rv = clamp(Math.round((0.88 - (micro > 0.86 ? 0.34 : 0) - (1 - fracture) * 0.22 + lichen * 0.1) * 255), 60, 250)
      rough.set([rv, rv, rv, 255], idx * 4)
    }
  }

  return {
    map: makeDataTex(albedo, n, n, true),
    normalMap: heightToNormalTexture(height, n, n, 4.2, true),
    roughnessMap: makeDataTex(rough, n, n, false)
  }
}

function smoothstepCrack(v, e0, e1) {
  const t = clamp((v - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}

// 2. Photorealistic Huangshan Ancient Pine Bark PBR Suite (512x512 Albedo + Normal + Roughness)
export function createPineBarkPBR(random) {
  if (typeof document === 'undefined') {
    return { map: fallbackTex(96, 72, 58), normalMap: fallbackTex(128, 128, 255), roughnessMap: fallbackTex(235, 235, 235) }
  }
  const n = 512
  const sample = makeTileableNoise(n, random)
  const scales = makeWorleyField(n, 14, random)

  const height = new Float32Array(n * n)
  const albedo = new Uint8ClampedArray(n * n * 4)
  const rough = new Uint8ClampedArray(n * n * 4)

  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const idx = y * n + x
      // Stretch vertically along trunk to form realistic flaking scaly pine bark plates
      const wx = ((x * 2 + (sample(x, y, 64) - 0.5) * 28) % n + n) % n
      const wy = ((y * 0.65) % n + n) % n

      const furrow = sample(wx, wy, 32) * 0.45 + sample(wx, wy, 16) * 0.30 + sample(x, y, 8) * 0.16 + sample(x, y, 4) * 0.09
      const plateIdx = (Math.floor(wy) % n) * n + (Math.floor(wx) % n)
      const plateMask = smoothstepCrack(scales[plateIdx], 0.02, 0.16)
      const crossCrack = smoothstepCrack(abs(sin(y * 0.11 + sample(x, y, 32) * 6.0)), 0.04, 0.22)

      const hVal = clamp((furrow * 0.65 + 0.35) * plateMask * (0.55 + 0.45 * crossCrack), 0, 1)
      height[idx] = hVal

      // Authentic mountain pine bark: weathered silver-umber flaky plates, warm reddish-brown inner bark, charcoal cracks, pale alpine lichen
      const redInner = clamp((1 - plateMask) * 1.4, 0, 1)
      const silverScale = smoothstepCrack(hVal, 0.64, 0.92)
      const lichen = clamp((sample(x, y, 32) - 0.68) * 5.2, 0, 1) * plateMask

      const lum = 34 + hVal * 102
      let r = lum * (1.06 + redInner * 0.25) + silverScale * 26 - lichen * 12
      let g = lum * (0.88 + redInner * 0.05) + silverScale * 24 + lichen * 24
      let b = lum * (0.76 - redInner * 0.12) + silverScale * 24 + lichen * 8
      albedo.set([clamp(r, 14, 215), clamp(g, 12, 208), clamp(b, 12, 198), 255], idx * 4)

      const rv = clamp(Math.round((0.86 + (1 - hVal) * 0.11) * 255), 180, 252)
      rough.set([rv, rv, rv, 255], idx * 4)
    }
  }

  return {
    map: makeDataTex(albedo, n, n, true),
    normalMap: heightToNormalTexture(height, n, n, 5.4, true),
    roughnessMap: makeDataTex(rough, n, n, false)
  }
}

// 3. Photorealistic Alpha-Cutout Pine Branchlet Foliage Card Atlas (512x512 RGBA)
// Paints airy, razor-thin (1.1-1.6px) deep-emerald Pinus taiwanensis needle whorls with authentic
// negative sky-space between needles so sunlight filters cleanly through the silhouette!
export function createPineNeedleAtlas(random) {
  if (typeof document === 'undefined') return fallbackTex(22, 68, 44, 255)
  const size = 512
  const canvas = makeCanvas(size)
  const c = canvas.getContext('2d')
  c.clearRect(0, 0, size, size)

  const stems = [
    [[256, 482], [254, 382], [258, 266], [252, 152]],
    [[255, 398], [190, 336], [126, 264], [88, 206]],
    [[256, 394], [322, 334], [386, 262], [424, 204]],
    [[256, 316], [184, 244], [132, 174]],
    [[257, 314], [328, 242], [380, 172]],
    [[254, 232], [204, 154], [174, 98]],
    [[256, 230], [308, 152], [338, 98]]
  ]

  c.lineCap = 'round'
  for (const stem of stems) {
    for (let i = 0; i < stem.length - 1; i++) {
      c.strokeStyle = i === 0 ? '#36261d' : '#4a3427'
      c.lineWidth = max(1.6, 6.5 - i * 1.8)
      c.beginPath()
      c.moveTo(stem[i][0], stem[i][1])
      c.lineTo(stem[i + 1][0], stem[i + 1][1])
      c.stroke()
    }
  }

  // Paint delicate, airy pine-needle whorls (clear star-like needle spikes, never solid oval blobs!)
  const drawFascicle = (cx, cy, radius, count, tier) => {
    for (let i = 0; i < count; i++) {
      // Fan needles mostly upward & outward like real Huangshan pine shoots
      const a = -PI * 0.92 + (i / (count - 1)) * PI * 1.24 + (random() - 0.5) * 0.22
      const len = radius * (0.55 + 0.58 * random())
      const curve = (random() - 0.5) * 0.22
      const mx = cx + cos(a + curve) * len * 0.52
      const my = cy + sin(a + curve) * len * 0.52
      const ex = cx + cos(a) * len
      const ey = cy + sin(a) * len

      const grad = c.createLinearGradient(cx, cy, ex, ey)
      if (tier === 0) {
        grad.addColorStop(0, '#05150f')
        grad.addColorStop(0.55, '#0c291e')
        grad.addColorStop(1, '#16402e')
      } else if (tier === 1) {
        grad.addColorStop(0, '#091f16')
        grad.addColorStop(0.58, '#153d2b')
        grad.addColorStop(1, '#255c3e')
      } else {
        grad.addColorStop(0, '#0f2b1f')
        grad.addColorStop(0.62, '#1f5237')
        grad.addColorStop(1, random() > 0.65 ? '#487642' : '#2e6b46')
      }

      c.strokeStyle = grad
      c.lineWidth = tier === 0 ? 1.55 : (tier === 1 ? 1.25 : 1.05)
      c.beginPath()
      c.moveTo(cx, cy)
      c.quadraticCurveTo(mx, my, ex, ey)
      c.stroke()
    }
    c.fillStyle = '#332218'
    c.beginPath()
    c.arc(cx, cy, 1.8, 0, TAU)
    c.fill()
  }

  for (let tier = 0; tier < 3; tier++) {
    for (const stem of stems) {
      for (let i = 1; i < stem.length; i++) {
        const [x0, y0] = stem[i - 1], [x1, y1] = stem[i]
        const sub = i === stem.length - 1 ? 3 : 2
        for (let s = 1; s <= sub; s++) {
          const t = s / sub
          const fx = lerp(x0, x1, t) + (random() - 0.5) * 24
          const fy = lerp(y0, y1, t) + (random() - 0.5) * 18
          const r = (44 + 26 * random()) * (tier === 2 ? 0.85 : 1.0)
          drawFascicle(fx, fy, r, tier === 0 ? 20 : 18, tier)
        }
      }
    }
  }

  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}

// 4. Photorealistic Alpha-Cutout Alpine Grass, Ferns & Silver-Gold Plumes Atlas (512x512 RGBA, 2x2 grid)
export function createBotanicalGrassAtlas(random) {
  if (typeof document === 'undefined') return fallbackTex(44, 78, 42, 255)
  const size = 512
  const canvas = makeCanvas(size)
  const c = canvas.getContext('2d')
  c.clearRect(0, 0, size, size)
  c.lineCap = 'round'

  const drawTuft = (ox, oy, w, h, variant) => {
    const cx = ox + w * 0.5, by = oy + h - 8
    const bladeCount = variant === 2 ? 18 : 34

    for (let i = 0; i < bladeCount; i++) {
      const frac = (i / (bladeCount - 1)) * 2 - 1
      const bx = cx + frac * w * 0.30 + (random() - 0.5) * 14
      const tall = h * (0.44 + 0.48 * (1 - abs(frac) * 0.42) * (0.72 + 0.28 * random()))
      const arch = frac * w * (0.40 + 0.26 * random()) + (random() - 0.5) * 24
      const mx = bx + arch * 0.50
      const my = by - tall * 0.64
      const tx = bx + arch
      const ty = by - tall

      const grad = c.createLinearGradient(bx, by, tx, ty)
      if (variant === 0) {
        // Deep alpine emerald & sage mountain grass
        grad.addColorStop(0, '#0e1e15')
        grad.addColorStop(0.55, '#214027')
        grad.addColorStop(1, random() > 0.45 ? '#486a3a' : '#335833')
      } else if (variant === 1) {
        // Dark green reed stalks with delicate warm-gold feathery tips
        grad.addColorStop(0, '#122216')
        grad.addColorStop(0.55, '#2d4929')
        grad.addColorStop(0.86, '#7b743e')
        grad.addColorStop(1, '#c8a55a')
      } else if (variant === 2) {
        // Rich dark-jade mountain cliff fern fronds
        grad.addColorStop(0, '#0b1e14')
        grad.addColorStop(0.58, '#1d4628')
        grad.addColorStop(1, '#3b6a3b')
      } else {
        // Mossy alpine tussock with subtle pale blossoms
        grad.addColorStop(0, '#102116')
        grad.addColorStop(0.62, '#27492b')
        grad.addColorStop(1, '#587540')
      }

      c.strokeStyle = grad
      c.lineWidth = variant === 2 ? 2.1 : (2.0 + (1 - abs(frac)) * 1.3)
      c.beginPath()
      c.moveTo(bx, by)
      c.quadraticCurveTo(mx, my, tx, ty)
      c.stroke()

      if (variant === 1 && i % 6 === 0 && tall > h * 0.68) {
        for (let f = 0; f < 18; f++) {
          const ft = f / 18
          const px = lerp(mx, tx, 0.5 + ft * 0.5)
          const py = lerp(my, ty, 0.5 + ft * 0.5)
          const spread = (1 - ft * 0.7) * 15
          const side = f % 2 ? 1 : -1
          c.strokeStyle = ft > 0.45 ? 'rgba(235, 206, 138, 0.78)' : 'rgba(182, 148, 86, 0.72)'
          c.lineWidth = 1.2
          c.beginPath()
          c.moveTo(px, py)
          c.lineTo(px + side * spread + arch * 0.08, py - 9 - random() * 5)
          c.stroke()
        }
      }

      if (variant === 2 && i % 2 === 0) {
        for (let p = 2; p < 12; p++) {
          const pt = p / 12
          const px = (1 - pt) * (1 - pt) * bx + 2 * (1 - pt) * pt * mx + pt * pt * tx
          const py = (1 - pt) * (1 - pt) * by + 2 * (1 - pt) * pt * my + pt * pt * ty
          const leafLen = (1 - pt * 0.65) * 12
          for (const side of [-1, 1]) {
            c.strokeStyle = pt > 0.7 ? '#416f3d' : '#1e4829'
            c.lineWidth = 1.9
            c.beginPath()
            c.moveTo(px, py)
            c.lineTo(px + side * leafLen, py - leafLen * 0.42)
            c.stroke()
          }
        }
      }

      if (variant === 3 && i % 10 === 0 && tall > h * 0.54) {
        c.fillStyle = random() > 0.45 ? '#eed698' : '#d8e4cc'
        for (let p = 0; p < 5; p++) {
          const pa = p * TAU / 5
          c.beginPath()
          c.arc(tx + cos(pa) * 2.8, ty + sin(pa) * 2.8, 1.9, 0, TAU)
          c.fill()
        }
      }
    }
  }

  drawTuft(0, 0, 256, 256, 0)
  drawTuft(256, 0, 256, 256, 1)
  drawTuft(0, 256, 256, 256, 2)
  drawTuft(256, 256, 256, 256, 3)

  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}

// 5. Photorealistic Carved Cliff Monolith Stele PBR Suite (512x1024 Albedo + Normal + Roughness + Emissive)
// Generates genuine chiseled 3D V-groove stone normals for "北斗", ancient cloud border, moss base & gilded wear!
export function createStelePBR(random) {
  if (typeof document === 'undefined') {
    return {
      map: fallbackTex(90, 102, 114),
      normalMap: fallbackTex(128, 128, 255),
      roughnessMap: fallbackTex(205, 205, 205),
      emissiveMap: fallbackTex(0, 0, 0)
    }
  }
  const w = 512, h = 1024

  // Step A: Paint carving depth mask (bright white = deeply carved groove)
  const carveCanvas = makeCanvas(w, h)
  const cc = carveCanvas.getContext('2d')
  cc.fillStyle = '#000'
  cc.fillRect(0, 0, w, h)
  cc.textAlign = 'center'
  cc.textBaseline = 'middle'

  // Recessed ancient cloud-key border frame (回纹古框)
  cc.strokeStyle = 'rgba(255,255,255,0.68)'
  cc.lineWidth = 6
  cc.strokeRect(46, 72, w - 92, h - 156)
  cc.lineWidth = 2.5
  cc.strokeRect(60, 86, w - 120, h - 184)
  // Corner fretwork notches
  for (const [cx, cy] of [[60, 86], [w - 60, 86], [60, h - 98], [w - 60, h - 98]]) {
    cc.strokeRect(cx - 14, cy - 14, 28, 28)
  }

  // Deeply chiseled "北" and "斗" calligraphy strokes (soft blur creates V-groove slope for Sobel normal map!)
  cc.shadowColor = '#ffffff'
  cc.shadowBlur = 9
  cc.fillStyle = '#ffffff'
  cc.font = 'bold 288px "STKaiti", "KaiTi", "Kaiti SC", "Songti SC", serif'
  cc.fillText('北', w * 0.51, 330)
  cc.fillText('斗', w * 0.51, 648)
  cc.shadowBlur = 3

  // Secondary vertical chronicle engraving along right column
  cc.font = '26px "STKaiti", "KaiTi", serif'
  cc.fillStyle = 'rgba(255,255,255,0.58)'
  const chronicle = '星路尽头道归东荒'
  for (let i = 0; i < chronicle.length; i++) {
    cc.fillText(chronicle[i], w - 92, 186 + i * 44)
  }

  // Carved diagonal weathering cracks across the stone slab
  cc.strokeStyle = 'rgba(255,255,255,0.82)'
  for (const [x0, y0, dx, dy, segs] of [
    [68, 128, 12, 34, 9],
    [w - 72, 460, -14, 38, 10],
    [94, 730, 22, 26, 7]
  ]) {
    cc.lineWidth = 2.2
    cc.beginPath()
    let px = x0, py = y0
    cc.moveTo(px, py)
    for (let s = 0; s < segs; s++) {
      px += dx + (random() - 0.5) * 16
      py += dy + (random() - 0.5) * 14
      cc.lineTo(px, py)
    }
    cc.stroke()
  }

  const carveData = cc.getImageData(0, 0, w, h).data

  // Step B: Combine granite stone height field + carved V-grooves -> Height, Albedo, Roughness, Emissive
  const sample = makeTileableNoise(256, random)
  const height = new Float32Array(w * h)
  const albedo = new Uint8ClampedArray(w * h * 4)
  const rough = new Uint8ClampedArray(w * h * 4)
  const emissive = new Uint8ClampedArray(w * h * 4)

  // Vermilion seal coordinates
  const sx0 = 96, sy0 = 768, sw = 84

  for (let y = 0; y < h; y++) {
    const ny = y / h
    for (let x = 0; x < w; x++) {
      const idx = y * w + x
      const carve = carveData[idx * 4] / 255
      const sx = x & 255, sy = y & 255

      const fbm = sample(sx, sy, 64) * 0.36 + sample(sx, sy, 32) * 0.27 +
        sample(sx, sy, 16) * 0.21 + sample(sx, sy, 8) * 0.11 + sample(sx, sy, 4) * 0.05
      const rainStreak = sample((x * 2) & 255, (y >> 2) & 255, 16)
      const grain = (random() - 0.5) * 0.08
      const rockH = clamp(fbm * 0.72 + 0.24 + grain - (1 - ny) * 0.05, 0, 1)

      // Carved grooves cut physically INTO the rock surface (lower height = concave chiseled stone!)
      height[idx] = clamp(rockH - carve * 0.62, 0, 1)

      // Deep weathered charcoal-slate mountain granite matching the cliff body seamlessly!
      const edgeWear = smoothstepCrack(min(x / w, 1 - x / w), 0.0, 0.14)
      const mossZone = smoothstepCrack(ny, 0.74, 0.98) * clamp((fbm - 0.34) * 3.0, 0, 1)
      const topWeather = smoothstepCrack(1 - ny, 0.80, 1.0) * 14
      const baseTone = (56 + rockH * 46 + topWeather) * (0.80 + 0.20 * rainStreak) * (0.82 + 0.18 * edgeWear)

      let r = baseTone * 0.92 - mossZone * 20
      let g = baseTone * 0.98 + mossZone * 16
      let b = baseTone * 1.03 - mossZone * 22

      // Inside carved grooves: antique weathered gold-leaf patina mottled with stone wear
      const goldWear = clamp(0.45 + 0.75 * sample((x * 2) & 255, (y * 2) & 255, 16), 0.25, 1.0)
      const isMainGlyph = y > 165 && y < 760 && x > 110 && x < w - 120
      const gilt = carve * (isMainGlyph ? goldWear : 0.42 * goldWear)
      if (gilt > 0.05) {
        r = lerp(r, 232, gilt)
        g = lerp(g, 174, gilt)
        b = lerp(b, 74, gilt)
      }

      // Roughness: stone ~0.82, moss ~0.95, gilded engraving ~0.28
      const rv = clamp(Math.round(lerp(0.82 + mossZone * 0.14 - rockH * 0.12, 0.28, gilt) * 255), 55, 250)
      rough.set([rv, rv, rv, 255], idx * 4)

      // Emissive: refined warm Dao-gold radiating strictly from the deepest heart of carved strokes
      const coreGlow = smoothstepCrack(carve, 0.48, 0.96) * (isMainGlyph ? 1.0 : 0.48) * (0.68 + 0.32 * goldWear)
      emissive.set([
        clamp(Math.round(coreGlow * 255), 0, 255),
        clamp(Math.round(coreGlow * 168), 0, 255),
        clamp(Math.round(coreGlow * 64), 0, 255),
        255
      ], idx * 4)

      albedo.set([clamp(r, 20, 245), clamp(g, 24, 242), clamp(b, 28, 245), 255], idx * 4)
    }
  }

  // Paint authentic weathered vermilion cinnabar seal ("东荒") onto Albedo + subtle Emissive
  const sealCanvas = makeCanvas(w, h)
  const sc = sealCanvas.getContext('2d')
  const imgData = new ImageData(albedo, w, h)
  sc.putImageData(imgData, 0, 0)
  sc.fillStyle = 'rgba(168, 36, 24, 0.88)'
  sc.fillRect(sx0, sy0, sw, sw)
  sc.strokeStyle = 'rgba(242, 134, 96, 0.78)'
  sc.lineWidth = 3
  sc.strokeRect(sx0 + 6, sy0 + 6, sw - 12, sw - 12)
  sc.textAlign = 'center'
  sc.textBaseline = 'middle'
  sc.font = 'bold 31px "STKaiti", "KaiTi", serif'
  sc.fillStyle = '#fae2cf'
  sc.fillText('东', sx0 + sw * 0.5, sy0 + 26)
  sc.fillText('荒', sx0 + sw * 0.5, sy0 + 59)
  // Subtle stone fleck weathering over the vermilion ink
  sc.fillStyle = 'rgba(72, 84, 96, 0.42)'
  for (let i = 0; i < 65; i++) {
    sc.fillRect(sx0 + random() * sw, sy0 + random() * sw, 1.8, 1.8)
  }

  const albedoTex = new T.CanvasTexture(sealCanvas)
  albedoTex.colorSpace = T.SRGBColorSpace
  albedoTex.anisotropy = 4
  albedoTex.needsUpdate = true

  return {
    map: albedoTex,
    normalMap: heightToNormalTexture(height, w, h, 4.8, false),
    roughnessMap: makeDataTex(rough, w, h, false, false),
    emissiveMap: makeDataTex(emissive, w, h, true, false)
  }
}

// 6. Engraved Celestial Astrolabe & Big Dipper Terrace Rune Map (1024x1024)
export function createDipperRuneMap() {
  if (typeof document === 'undefined') return fallbackTex(0, 0, 0, 255)
  const size = 1024
  const canvas = makeCanvas(size)
  const c = canvas.getContext('2d')
  c.translate(size / 2, size / 2)
  c.strokeStyle = c.fillStyle = '#ffffff'
  c.textAlign = 'center'
  c.textBaseline = 'middle'

  const ring = (r, lw = 2) => {
    c.lineWidth = lw
    c.beginPath()
    c.arc(0, 0, r, 0, TAU)
    c.stroke()
  }
  for (const [r, lw] of [[52, 2], [186, 2.2], [202, 3.8], [214, 1.4], [356, 2], [374, 3.4], [386, 1.4], [438, 1.8]]) {
    ring(r, lw)
  }

  for (let i = 0; i < 8; i++) {
    c.save()
    c.rotate((i / 8) * TAU)
    for (let j = 0; j < 3; j++) {
      const y = -112 - j * 14
      if ((i >> j) & 1) c.fillRect(-26, y, 52, 5)
      else {
        c.fillRect(-26, y, 21, 5)
        c.fillRect(5, y, 21, 5)
      }
    }
    c.restore()
  }

  const chronicle = '天枢天璇天玑天权玉衡开阳摇光北斗七星万古长明东荒仙域道归星海乾坤玄黄'
  c.font = '28px "STKaiti", "KaiTi", "Kaiti SC", serif'
  for (let i = 0; i < chronicle.length; i++) {
    c.save()
    c.rotate((i / chronicle.length) * TAU)
    c.fillText(chronicle[i], 0, -284)
    c.restore()
  }

  for (let i = 0; i < 72; i++) {
    c.save()
    c.rotate((i / 72) * TAU)
    c.fillRect(-1, -372, i % 6 === 0 ? 2.5 : 1.3, i % 6 === 0 ? 15 : 8)
    c.restore()
  }

  const tex = new T.CanvasTexture(canvas)
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}
