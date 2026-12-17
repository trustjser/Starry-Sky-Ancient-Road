import { sigilRing, constellations } from './sigils.js'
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

function smoothstepCrack(v, e0, e1) {
  const t = clamp((v - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}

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

export function createDipperRuneMap() {
  if(typeof document==='undefined')return fallbackTex(0,0,0,255)
  const canvas=makeCanvas(2048)
  const c=canvas.getContext('2d')
  c.translate(1024,1024)
  c.fillStyle=c.strokeStyle='white'
  // 301 pixels per metre, registered to the bronze trim in the stone.
  for(const r of [128,149,203,247,289,349,369,392,566,582,600,656,667]){
    c.beginPath()
    c.arc(0,0,r,0,TAU)
    c.lineWidth=r===582||r===349?3:1.6
    c.stroke()
  }
  sigilRing(c,24,319,48,21)
  sigilRing(c,56,628,50)
  constellations(c,402,555,15)
  for(let i=0;i<120;i++){
    c.rotate(TAU/120)
    c.fillRect(-1,-246,i%5===0?3:2,i%5===0?32:12)
    if(i%15)continue
    for(let j=0;j<3;j++){
      const y=-160-j*13
      if((i/15>>j)&1)c.fillRect(-29,y,58,6)
      else{
        c.fillRect(-29,y,22,6)
        c.fillRect(7,y,22,6)
      }
    }
  }
  const tex=new T.CanvasTexture(canvas)
  tex.anisotropy=8
  return tex
}
