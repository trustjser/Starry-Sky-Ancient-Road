import { execFile as execFileCb } from 'node:child_process'
import { promisify } from 'node:util'
import { readFile, writeFile, unlink, stat, rename } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const execFile = promisify(execFileCb)
export const SR = 48000
export const hz = midi => 440 * 2 ** ((midi - 69) / 12)
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x))

const SWIFT_SRC = fileURLToPath(new URL('./render-music.swift', import.meta.url))
const SWIFT_BIN = '/tmp/star-road-render-music'
let compiled = false
const loopBuffers = new WeakSet()

export async function ensureSwiftRenderer() {
  if (compiled) return SWIFT_BIN
  const srcInfo = await stat(SWIFT_SRC)
  const binInfo = await stat(SWIFT_BIN).catch(() => null)
  if (!binInfo || srcInfo.mtimeMs > binInfo.mtimeMs) {
    const tmpBin = `${SWIFT_BIN}.${process.pid}`
    await execFile('swiftc', ['-O', SWIFT_SRC, '-o', tmpBin], { maxBuffer: 10 * 1024 * 1024 })
    await rename(tmpBin, SWIFT_BIN)
  }
  compiled = true
  return SWIFT_BIN
}

export function createStereo(seconds) {
  const n = Math.max(1, Math.round(seconds * SR))
  return { L: new Float32Array(n), R: new Float32Array(n) }
}

export async function readWav(path) {
  const buf = await readFile(path)
  if (buf.byteLength < 44 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error(`Invalid WAV file: ${path}`)
  }
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  let offset = 12
  let channels = 2, sampleRate = SR, bitDepth = 32, audioFormat = 3
  let dataOffset = 0, dataSize = 0

  while (offset + 8 <= buf.byteLength) {
    const id = buf.toString('ascii', offset, offset + 4)
    const size = view.getUint32(offset + 4, true)
    if (id === 'fmt ') {
      audioFormat = view.getUint16(offset + 8, true)
      channels = view.getUint16(offset + 10, true)
      sampleRate = view.getUint32(offset + 12, true)
      bitDepth = view.getUint16(offset + 22, true)
      if (audioFormat === 0xfffe && size >= 40) {
        audioFormat = view.getUint16(offset + 32, true)
      }
    } else if (id === 'data') {
      dataOffset = offset + 8
      dataSize = Math.min(size, buf.byteLength - dataOffset)
      break
    }
    offset += 8 + size + (size % 2)
  }

  if (!dataOffset || !channels || !bitDepth) {
    throw new Error(`Missing fmt/data chunk in WAV: ${path}`)
  }

  const bytesPerSample = bitDepth / 8
  const frames = Math.floor(dataSize / (channels * bytesPerSample))
  const L = new Float32Array(frames)
  const R = new Float32Array(frames)
  const stride = channels * bytesPerSample

  if (audioFormat === 3 && bitDepth === 32) {
    for (let i = 0; i < frames; i++) {
      const base = dataOffset + i * stride
      L[i] = view.getFloat32(base, true)
      R[i] = channels > 1 ? view.getFloat32(base + 4, true) : L[i]
    }
  } else if (audioFormat === 1 && bitDepth === 16) {
    for (let i = 0; i < frames; i++) {
      const base = dataOffset + i * stride
      L[i] = view.getInt16(base, true) / 32768
      R[i] = channels > 1 ? view.getInt16(base + 2, true) / 32768 : L[i]
    }
  } else if (audioFormat === 1 && bitDepth === 24) {
    for (let i = 0; i < frames; i++) {
      const base = dataOffset + i * stride
      const read24 = off => {
        const v = buf[off] | (buf[off + 1] << 8) | (buf[off + 2] << 16)
        return (v & 0x800000 ? v - 0x1000000 : v) / 8388608
      }
      L[i] = read24(base)
      R[i] = channels > 1 ? read24(base + 3) : L[i]
    }
  } else if (audioFormat === 1 && bitDepth === 32) {
    for (let i = 0; i < frames; i++) {
      const base = dataOffset + i * stride
      L[i] = view.getInt32(base, true) / 2147483648
      R[i] = channels > 1 ? view.getInt32(base + 4, true) / 2147483648 : L[i]
    }
  } else {
    throw new Error(`Unsupported WAV format=${audioFormat} bitDepth=${bitDepth}: ${path}`)
  }

  return { L, R, sampleRate }
}

export async function writeWav(path, L, R, sampleRate = SR) {
  const frames = L.length
  const dataBytes = frames * 2 * 4
  const buf = Buffer.alloc(44 + dataBytes)
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  buf.write('RIFF', 0)
  view.setUint32(4, 36 + dataBytes, true)
  buf.write('WAVE', 8)
  buf.write('fmt ', 12)
  view.setUint32(16, 16, true)
  view.setUint16(20, 3, true) // IEEE float
  view.setUint16(22, 2, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 8, true)
  view.setUint16(32, 8, true)
  view.setUint16(34, 32, true)
  buf.write('data', 36)
  view.setUint32(40, dataBytes, true)
  let o = 44
  for (let i = 0; i < frames; i++) {
    const l = Number.isFinite(L[i]) ? clamp(L[i], -1, 1) : 0
    const r = Number.isFinite(R[i]) ? clamp(R[i], -1, 1) : 0
    view.setFloat32(o, l, true); o += 4
    view.setFloat32(o, r, true); o += 4
  }
  await writeFile(path, buf)
}

export async function renderDls(scoreObj, tmpPrefix = 'dls') {
  const bin = await ensureSwiftRenderer()
  const unique = `${tmpPrefix}-${process.pid}-${Math.random().toString(36).slice(2, 8)}`
  const jsonPath = `/tmp/star-road-${unique}.json`
  const wavPath = `/tmp/star-road-${unique}.wav`
  try {
    await writeFile(jsonPath, JSON.stringify(scoreObj))
    await execFile(bin, [jsonPath, wavPath], { maxBuffer: 10 * 1024 * 1024 })
    return await readWav(wavPath)
  } finally {
    await Promise.all([unlink(jsonPath).catch(() => {}), unlink(wavPath).catch(() => {})])
  }
}

export function mixInto(dst, src, gain = 1) {
  const n = Math.min(dst.L.length, src.L.length)
  for (let i = 0; i < n; i++) {
    dst.L[i] += src.L[i] * gain
    dst.R[i] += src.R[i] * gain
  }
}

export function wrapLoop(L, R, loopSec) {
  const n = Math.max(1, Math.round(loopSec * SR))
  const outL = new Float32Array(n)
  const outR = new Float32Array(n)
  const total = L.length
  const tailFade = total > n ? Math.min(960, Math.floor((total - n) / 2)) : 0
  const fadeStart = total - tailFade

  for (let i = 0; i < total; i++) {
    let w = 1
    if (tailFade > 0 && i >= fadeStart) {
      const u = (i - fadeStart) / tailFade
      w = 0.5 * (1 + Math.cos(Math.PI * u))
    }
    const idx = i % n
    outL[idx] += L[i] * w
    outR[idx] += R[i] * w
  }

  // Symmetric 8ms raised-cosine step correction across (n-1) <-> 0 eliminates loop clicks without dipping sustained levels.
  const seam = Math.min(384, Math.floor(n / 16))
  if (seam >= 2) {
    const dL = outL[0] - outL[n - 1]
    const dR = outR[0] - outR[n - 1]
    for (let i = 0; i < seam; i++) {
      const w = 0.5 * (1 + Math.cos(Math.PI * i / seam))
      outL[i] -= 0.5 * dL * w
      outR[i] -= 0.5 * dR * w
      outL[n - 1 - i] += 0.5 * dL * w
      outR[n - 1 - i] += 0.5 * dR * w
    }
  }

  loopBuffers.add(outL)
  loopBuffers.add(outR)
  return { L: outL, R: outR }
}

export function applyBiquad(input, type, freq, Q = 0.707, gainDb = 0, warmupSamples = 0) {
  const out = new Float32Array(input.length)
  if (input.length === 0) return out
  const w0 = 2 * Math.PI * clamp(freq, 10, SR * 0.48) / SR
  const cos = Math.cos(w0), sin = Math.sin(w0)
  const alpha = sin / (2 * Math.max(0.05, Q))
  const A = 10 ** (gainDb / 40)
  let b0, b1, b2, a0, a1, a2

  switch (type) {
    case 'lowpass':
      b0 = (1 - cos) / 2; b1 = 1 - cos; b2 = (1 - cos) / 2
      a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha
      break
    case 'highpass':
      b0 = (1 + cos) / 2; b1 = -(1 + cos); b2 = (1 + cos) / 2
      a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha
      break
    case 'bandpass':
      b0 = alpha; b1 = 0; b2 = -alpha
      a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha
      break
    case 'notch':
      b0 = 1; b1 = -2 * cos; b2 = 1
      a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha
      break
    case 'peaking':
      b0 = 1 + alpha * A; b1 = -2 * cos; b2 = 1 - alpha * A
      a0 = 1 + alpha / A; a1 = -2 * cos; a2 = 1 - alpha / A
      break
    case 'lowshelf': {
      const sq = 2 * Math.sqrt(A) * alpha
      b0 = A * ((A + 1) - (A - 1) * cos + sq)
      b1 = 2 * A * ((A - 1) - (A + 1) * cos)
      b2 = A * ((A + 1) - (A - 1) * cos - sq)
      a0 = (A + 1) + (A - 1) * cos + sq
      a1 = -2 * ((A - 1) + (A + 1) * cos)
      a2 = (A + 1) + (A - 1) * cos - sq
      break
    }
    case 'highshelf': {
      const sq = 2 * Math.sqrt(A) * alpha
      b0 = A * ((A + 1) + (A - 1) * cos + sq)
      b1 = -2 * A * ((A - 1) + (A + 1) * cos)
      b2 = A * ((A + 1) + (A - 1) * cos - sq)
      a0 = (A + 1) - (A - 1) * cos + sq
      a1 = 2 * ((A - 1) - (A + 1) * cos)
      a2 = (A + 1) - (A - 1) * cos - sq
      break
    }
    default:
      throw new Error(`Unsupported biquad filter type: ${type}`)
  }

  b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0

  if (warmupSamples > 0) {
    const start = Math.max(0, input.length - warmupSamples)
    for (let i = start; i < input.length; i++) {
      const x = input[i]
      const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
      x2 = x1; x1 = x; y2 = y1; y1 = y
    }
  }

  for (let i = 0; i < input.length; i++) {
    const x = input[i]
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
    out[i] = y
    x2 = x1; x1 = x; y2 = y1; y1 = y
  }
  return out
}

export function applyReverb(L, R, { wet = 0.24, decay = 0.78, preDelayMs = 18, dampHz = 8500 } = {}) {
  const n = L.length
  const pre = Math.max(0, Math.floor((preDelayMs / 1000) * SR))
  const fb = clamp(decay, 0, 0.98)
  const dampAlpha = 1 - Math.exp((-2 * Math.PI * clamp(dampHz, 400, SR * 0.45)) / SR)
  const delaysL = [1557, 1617, 1491, 1422].map(d => Math.round((d * SR) / 44100))
  const delaysR = [1580, 1640, 1514, 1445].map(d => Math.round((d * SR) / 44100))
  const apLensL = [225, 556].map(d => Math.round((d * SR) / 44100))
  const apLensR = [248, 579].map(d => Math.round((d * SR) / 44100))

  const runBank = (src, delays, apLens) => {
    const sum = new Float32Array(n)
    for (const d of delays) {
      const buf = new Float32Array(d)
      let idx = 0, lp = 0
      for (let i = 0; i < n; i++) {
        const inp = i >= pre ? src[i - pre] : 0
        const delayed = buf[idx]
        lp += dampAlpha * (delayed - lp)
        buf[idx] = inp + lp * fb
        sum[i] += delayed * 0.25
        idx = (idx + 1) % d
      }
    }
    let diffused = sum
    for (const len of apLens) {
      const ap = new Float32Array(len)
      const next = new Float32Array(n)
      let idx = 0
      const g = 0.5
      for (let i = 0; i < n; i++) {
        const x = diffused[i]
        const d = ap[idx]
        const v = x - g * d
        next[i] = d + g * v
        ap[idx] = v
        idx = (idx + 1) % len
      }
      diffused = next
    }
    return applyBiquad(diffused, 'highpass', 180, 0.707)
  }

  const wetL = runBank(L, delaysL, apLensL)
  const wetR = runBank(R, delaysR, apLensR)
  const outL = new Float32Array(n)
  const outR = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    outL[i] = L[i] + wetL[i] * wet
    outR[i] = R[i] + wetR[i] * wet
  }
  return { L: outL, R: outR }
}

export function addStereo(dst, startSec, durSec, pan, fn) {
  const s = Math.max(0, Math.floor(startSec * SR))
  const e = Math.min(dst.L.length, Math.floor((startSec + durSec) * SR))
  const clampedPan = clamp(pan, -1, 1)
  const lg = Math.cos((clampedPan + 1) * Math.PI * 0.25)
  const rg = Math.sin((clampedPan + 1) * Math.PI * 0.25)
  for (let i = s; i < e; i++) {
    const t = (i - s) / SR
    const u = (i - s) / Math.max(1, e - s)
    const v = fn(t, u, i - s)
    dst.L[i] += v * lg
    dst.R[i] += v * rg
  }
}

export function makePrng(seed = 1337) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return (s / 0xffffffff) * 2 - 1
  }
}

function hasCircularEndpoint(L, R) {
  const n = L.length
  if (n < SR) return false
  const eps = 0.02
  if (Math.abs(L[0] - L[n - 1]) > eps || Math.abs(R[0] - R[n - 1]) > eps) return false
  const d0L = L[1] - L[0], d1L = L[0] - L[n - 1]
  const d0R = R[1] - R[0], d1R = R[0] - R[n - 1]
  if (Math.abs(d0L - d1L) > eps || Math.abs(d0R - d1R) > eps) return false
  let tailSq = 0
  const checkLen = Math.min(n, 2400)
  for (let i = n - checkLen; i < n; i++) tailSq += L[i] * L[i] + R[i] * R[i]
  return Math.sqrt(tailSq / (2 * checkLen)) > 1e-3
}

export function masterAndNormalize(L, R, { targetRmsDb = -13.5, peakDb = -1.0, softDrive = 1.2, loop } = {}) {
  const n = L.length
  if (n === 0) return { L: new Float32Array(0), R: new Float32Array(0) }
  const isLoop = loop ?? (loopBuffers.has(L) || loopBuffers.has(R) || hasCircularEndpoint(L, R))
  const warmup = isLoop ? Math.min(n, SR) : 0

  // Remove DC + tighten sub-28Hz rumble; warm up filter state on loops to prevent seam phase jumps.
  let mL = applyBiquad(L, 'highpass', 28, 0.707, 0, warmup)
  let mR = applyBiquad(R, 'highpass', 28, 0.707, 0, warmup)
  // Subtle punchy low-shelf & crisp air
  mL = applyBiquad(mL, 'lowshelf', 95, 0.707, 1.8, warmup)
  mR = applyBiquad(mR, 'lowshelf', 95, 0.707, 1.8, warmup)
  mL = applyBiquad(mL, 'highshelf', 6500, 0.707, 1.4, warmup)
  mR = applyBiquad(mR, 'highshelf', 6500, 0.707, 1.4, warmup)

  let sumSq = 0
  for (let i = 0; i < n; i++) sumSq += mL[i] * mL[i] + mR[i] * mR[i]
  const curRms = Math.sqrt(sumSq / (2 * n)) || 1e-6
  const targetRms = 10 ** (targetRmsDb / 20)
  const gain = clamp(targetRms / curRms, 0.2, 8.0)

  const ceiling = 10 ** (peakDb / 20)
  const drive = Math.max(0.05, softDrive)
  const normDrive = Math.tanh(drive)
  const outL = new Float32Array(n)
  const outR = new Float32Array(n)
  let peak = 0
  for (let i = 0; i < n; i++) {
    outL[i] = Math.tanh(mL[i] * gain * drive) / normDrive
    outR[i] = Math.tanh(mR[i] * gain * drive) / normDrive
    peak = Math.max(peak, Math.abs(outL[i]), Math.abs(outR[i]))
  }
  const scale = peak > ceiling ? ceiling / peak : 1
  for (let i = 0; i < n; i++) {
    outL[i] *= scale
    outR[i] *= scale
  }
  return { L: outL, R: outR }
}

export async function encodeM4a(wavPath, m4aPath, bitrate = 96000) {
  await execFile('afconvert', [
    '-f', 'm4af',
    '-d', 'aac',
    '-b', String(bitrate),
    '-q', '127',
    '-s', '2',
    wavPath,
    m4aPath,
  ])
  const info = await stat(m4aPath)
  return info.size
}

export function measureAudio(L, R, isLoop = false) {
  const n = L.length
  let peak = 0, sumSq = 0
  for (let i = 0; i < n; i++) {
    const l = L[i], r = R[i]
    if (!Number.isFinite(l) || !Number.isFinite(r)) {
      throw new Error(`Non-finite sample detected at frame ${i}`)
    }
    const aL = Math.abs(l), aR = Math.abs(r)
    if (aL > peak) peak = aL
    if (aR > peak) peak = aR
    sumSq += l * l + r * r
  }
  const rms = n > 0 ? Math.sqrt(sumSq / (2 * n)) : 0
  const seamDelta = isLoop && n > 1
    ? Math.max(Math.abs(L[0] - L[n - 1]), Math.abs(R[0] - R[n - 1]))
    : 0
  return {
    duration: n / SR,
    peakDb: 20 * Math.log10(Math.max(1e-9, peak)),
    rmsDb: 20 * Math.log10(Math.max(1e-9, rms)),
    seamDelta,
  }
}
