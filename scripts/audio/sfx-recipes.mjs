import {
  SR,
  hz,
  clamp,
  createStereo,
  addStereo,
  applyBiquad,
  applyReverb,
  mixInto,
  renderDls,
  makePrng,
} from './dsp.mjs'

// ── Reusable DSP Synthesis Helpers ───────────────────────────────────────────

function applyFadeEdges(buf, fadeInSec = 0.002, fadeOutSec = 0.025) {
  const n = buf.L.length
  const fi = Math.min(n, Math.max(0, Math.floor(fadeInSec * SR)))
  const fo = Math.min(n, Math.max(0, Math.floor(fadeOutSec * SR)))
  for (let i = 0; i < fi; i++) {
    const g = i / Math.max(1, fi)
    buf.L[i] *= g
    buf.R[i] *= g
  }
  for (let i = 0; i < fo; i++) {
    const idx = n - 1 - i
    const g = i / Math.max(1, fo)
    buf.L[idx] *= g
    buf.R[idx] *= g
  }
  return buf
}

function addFilteredNoiseSweep(dst, startSec, durSec, fStart, fEnd, Q = 1.2, panStart = 0, panEnd = 0, gain = 0.35, seed = 101, attackSec = 0.004, decayRate = 4.5) {
  const rand = makePrng(seed)
  const n = Math.max(1, Math.floor(durSec * SR))
  const raw = new Float32Array(n)
  for (let i = 0; i < n; i++) raw[i] = rand()
  const fMid = Math.sqrt(Math.max(40, fStart) * Math.max(40, fEnd))
  const bp = applyBiquad(raw, 'bandpass', fMid, Q)
  // Second dynamic sweep layer via time-varying state-variable bandpass
  const svf = new Float32Array(n)
  let low = 0, band = 0
  for (let i = 0; i < n; i++) {
    const u = i / Math.max(1, n - 1)
    const fc = clamp(fStart * (fEnd / Math.max(20, fStart)) ** u, 40, SR * 0.24)
    const f = 2 * Math.sin(Math.PI * fc / SR)
    const q = 1 / Math.max(0.5, Q)
    const high = raw[i] - low - q * band
    band += f * high
    low += f * band
    svf[i] = band
  }
  const s = Math.max(0, Math.floor(startSec * SR))
  const end = Math.min(dst.L.length, s + n)
  for (let i = s; i < end; i++) {
    const idx = i - s
    const t = idx / SR
    const u = idx / Math.max(1, n - 1)
    const atk = Math.min(1, t / Math.max(0.001, attackSec))
    const rel = Math.min(1, (durSec - t) / Math.max(0.01, durSec * 0.15))
    const env = atk * rel * Math.exp(-t * decayRate)
    const pan = clamp(panStart + (panEnd - panStart) * u, -1, 1)
    const lg = Math.cos((pan + 1) * Math.PI * 0.25)
    const rg = Math.sin((pan + 1) * Math.PI * 0.25)
    const sample = (svf[idx] * 0.72 + bp[idx] * 0.28) * env * gain
    dst.L[i] += sample * lg
    dst.R[i] += sample * rg
  }
}

function addSubPunch(dst, startSec, durSec, fStart, fEnd, gain = 0.55, drive = 1.6, decayRate = 11, pan = 0) {
  addStereo(dst, startSec, durSec, pan, t => {
    const k = Math.max(4, decayRate * 2.2)
    const ph = 2 * Math.PI * (fEnd * t + ((fStart - fEnd) / k) * (1 - Math.exp(-t * k)))
    const env = Math.min(1, t / 0.002) * Math.exp(-t * decayRate)
    return (Math.tanh(Math.sin(ph) * drive) / Math.tanh(drive)) * env * gain
  })
}

function addModalPartials(dst, startSec, durSec, pan, baseHz, partials, gain = 0.35, atkSec = 0.002) {
  addStereo(dst, startSec, durSec, pan, t => {
    const atk = Math.min(1, t / Math.max(0.0008, atkSec))
    const rel = Math.min(1, Math.max(0, (durSec - t) / Math.min(0.08, durSec * 0.25)))
    let sum = 0
    for (let i = 0; i < partials.length; i++) {
      const [ratio, amp, damp] = partials[i]
      sum += Math.sin(2 * Math.PI * baseHz * ratio * t + i * 0.37) * amp * Math.exp(-t * damp)
    }
    return sum * atk * rel * gain
  })
}

function addChainClank(dst, startSec, pan, baseHz = 920, gain = 0.32, seed = 31) {
  const rand = makePrng(seed)
  addSubPunch(dst, startSec, 0.08, 340, 120, gain * 0.55, 1.8, 28, pan)
  addModalPartials(dst, startSec, 0.42, pan, baseHz, [
    [1.0, 0.75, 14],
    [1.58, 0.90, 17],
    [2.41, 0.80, 21],
    [3.37, 0.55, 26],
    [4.62, 0.38, 32],
  ], gain * 0.5, 0.001)
  addStereo(dst, startSec, 0.06, pan, t => rand() * Math.exp(-t * 60) * gain * 0.45)
}

function addCraneCall(dst, startSec, durSec, pan, fBase, syllables = [[0, 0.55, 1.0], [0.60, 0.40, 0.82]], seed = 404) {
  const rand = makePrng(seed)
  const raw = new Float32Array(Math.floor(durSec * SR))
  let phase = 0
  for (let i = 0; i < raw.length; i++) {
    const t = i / SR
    const u = i / Math.max(1, raw.length - 1)
    let sylEnv = 0
    for (const [s0, sLen, sAmp] of syllables) {
      if (u >= s0 && u <= s0 + sLen) {
        const su = (u - s0) / sLen
        const arch = Math.sin(Math.PI * su) ** 0.7
        const flutter = 0.78 + 0.22 * Math.sin(2 * Math.PI * 31 * t)
        sylEnv = Math.max(sylEnv, arch * flutter * sAmp)
      }
    }
    const pitchContour = 1 + 0.24 * Math.sin(Math.PI * clamp(u * 1.15, 0, 1)) - 0.14 * u
    const vibrato = 1 + 0.015 * Math.sin(2 * Math.PI * 7.5 * t)
    const f = fBase * pitchContour * vibrato
    phase += (2 * Math.PI * f) / SR
    const harmonic =
      Math.sin(phase) * 0.65 +
      Math.sin(phase * 2.0) * 0.52 +
      Math.sin(phase * 3.0) * 0.30 +
      Math.sin(phase * 4.0) * 0.14 +
      rand() * 0.04
    raw[i] = harmonic * sylEnv
  }
  const f1 = applyBiquad(raw, 'bandpass', fBase * 1.18, 3.2)
  const f2 = applyBiquad(raw, 'bandpass', fBase * 2.35, 3.8)
  const s = Math.max(0, Math.floor(startSec * SR))
  const lg = Math.cos((pan + 1) * Math.PI * 0.25)
  const rg = Math.sin((pan + 1) * Math.PI * 0.25)
  const end = Math.min(dst.L.length, s + raw.length)
  for (let i = s; i < end; i++) {
    const idx = i - s
    const v = (f1[idx] * 1.2 + f2[idx] * 0.9 + raw[idx] * 0.16) * 0.42
    dst.L[i] += v * lg
    dst.R[i] += v * rg
  }
}

function makePinkBuffer(n, seed = 101) {
  const rand = makePrng(seed)
  const out = new Float32Array(n)
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0
  for (let i = 0; i < n; i++) {
    const w = rand()
    b0 = 0.99765 * b0 + w * 0.099046
    b1 = 0.96300 * b1 + w * 0.2965164
    b2 = 0.57000 * b2 + w * 1.0526913
    b3 = 0.18480 * w
    out[i] = (b0 + b1 + b2 + b3) * 0.22
  }
  return out
}

function addSilkyWindSweep(dst, startSec, durSec, fStart, fEnd, Q = 1.1, panStart = 0, panEnd = 0, gain = 0.35, seed = 101, attackSec = 0.008, decayRate = 4.0, lpCutoff = 2400) {
  const n = Math.max(1, Math.floor(durSec * SR))
  const pink = makePinkBuffer(n, seed)
  const svf = new Float32Array(n)
  let low = 0, band = 0
  for (let i = 0; i < n; i++) {
    const u = i / Math.max(1, n - 1)
    const fc = clamp(fStart * (fEnd / Math.max(20, fStart)) ** u, 40, SR * 0.20)
    const f = 2 * Math.sin(Math.PI * fc / SR)
    const q = 1 / Math.max(0.55, Q)
    const high = pink[i] - low - q * band
    band += f * high
    low += f * band
    svf[i] = band
  }
  const smooth = applyBiquad(svf, 'lowpass', lpCutoff, 0.707)
  const s = Math.max(0, Math.floor(startSec * SR))
  const end = Math.min(dst.L.length, s + n)
  for (let i = s; i < end; i++) {
    const idx = i - s
    const t = idx / SR
    const u = idx / Math.max(1, n - 1)
    const atk = Math.min(1, t / Math.max(0.001, attackSec))
    const rel = Math.min(1, (durSec - t) / Math.max(0.015, durSec * 0.22))
    const env = atk * rel * Math.exp(-t * decayRate)
    const pan = clamp(panStart + (panEnd - panStart) * u, -1, 1)
    const lg = Math.cos((pan + 1) * Math.PI * 0.25)
    const rg = Math.sin((pan + 1) * Math.PI * 0.25)
    const sample = smooth[idx] * env * gain
    dst.L[i] += sample * lg
    dst.R[i] += sample * rg
  }
}

function lowpassStereo(buf, cutoffHz) {
  return {
    L: applyBiquad(buf.L, 'lowpass', cutoffHz, 0.707),
    R: applyBiquad(buf.R, 'lowpass', cutoffHz, 0.707),
  }
}

// ── All 24 SFX Recipes ───────────────────────────────────────────────────────

async function sfxShot() {
  const buf = createStereo(0.22)
  // Crisp, light, non-fatiguing xianxia sword-qi: silky wind blade + clean pentatonic glide + light pluck
  addSilkyWindSweep(buf, 0, 0.16, 1850, 520, 1.35, -0.12, 0.12, 0.62, 11, 0.004, 17, 2500)
  // Feather-light silk-wood trigger pluck (no heavy sub-kick fatigue on rapid fire)
  addSubPunch(buf, 0, 0.042, 294, 147, 0.18, 1.15, 42, 0)
  // Clean jade-sword whistle glide (E5 659Hz -> A4 440Hz, pure sine + soft 2nd harmonic, zero FM harshness)
  let phase = 0
  addStereo(buf, 0, 0.17, 0.04, t => {
    const env = Math.min(1, t / 0.005) * Math.exp(-t * 20)
    const f = 440 + 220 * Math.exp(-t * 24)
    phase += (2 * Math.PI * f) / SR
    return (Math.sin(phase) * 0.78 + Math.sin(phase * 2) * 0.18) * env * 0.26
  })
  const warm = lowpassStereo(buf, 2800)
  return { ...applyFadeEdges(warm, 0.002, 0.025), bitrate: 80000, targetRmsDb: -16.5, peakDb: -2.0, softDrive: 1.05 }
}

async function sfxHitWyvern() {
  const buf = createStereo(0.26)
  // Heavy flesh/bone scale punch
  addSubPunch(buf, 0, 0.16, 215, 48, 0.68, 2.1, 18, 0)
  addFilteredNoiseSweep(buf, 0, 0.14, 1500, 260, 1.1, -0.1, 0.1, 0.48, 22, 0.001, 18)
  addModalPartials(buf, 0, 0.18, 0, 310, [
    [1.0, 0.8, 22],
    [1.42, 0.55, 28],
    [2.1, 0.3, 35],
  ], 0.28, 0.0015)
  return { ...applyFadeEdges(buf, 0.001, 0.02), bitrate: 80000, targetRmsDb: -11.8, peakDb: -1.0, softDrive: 1.35 }
}

async function sfxHitEye() {
  const buf = createStereo(0.26)
  // Crystalline magic-eye ping + high-freq glass crack
  addSubPunch(buf, 0, 0.09, 380, 115, 0.42, 1.5, 24, 0)
  addModalPartials(buf, 0, 0.24, 0, 1960, [
    [1.0, 0.9, 15],
    [1.52, 0.78, 18],
    [2.37, 0.60, 24],
    [3.44, 0.40, 30],
  ], 0.38, 0.001)
  addFilteredNoiseSweep(buf, 0, 0.15, 6800, 1800, 1.4, -0.2, 0.2, 0.46, 33, 0.001, 18)
  return { ...applyFadeEdges(buf, 0.001, 0.02), bitrate: 80000, targetRmsDb: -12.2, peakDb: -1.0, softDrive: 1.25 }
}

async function sfxKillWyvern() {
  const buf = createStereo(0.68)
  addSubPunch(buf, 0, 0.48, 132, 30, 0.78, 2.2, 6.5, 0)
  addFilteredNoiseSweep(buf, 0, 0.52, 2200, 130, 0.9, -0.35, 0.35, 0.56, 44, 0.002, 5.5)
  addModalPartials(buf, 0.02, 0.55, 0.1, hz(74), [
    [1.0, 0.7, 7],
    [1.5, 0.5, 9],
    [2.02, 0.4, 11],
  ], 0.26, 0.004)
  const verb = applyReverb(buf.L, buf.R, { wet: 0.16, decay: 0.62, preDelayMs: 12, dampHz: 6800 })
  return { ...applyFadeEdges(verb, 0.001, 0.04), bitrate: 80000, targetRmsDb: -12.0, peakDb: -1.0, softDrive: 1.38 }
}

async function sfxKillEye() {
  const buf = createStereo(0.68)
  addSubPunch(buf, 0, 0.28, 165, 42, 0.62, 1.8, 9.5, 0)
  // Staggered stereo crystal shatter cascade
  const shards = [
    [0.00, -0.45, 2240],
    [0.03, 0.52, 2890],
    [0.07, -0.25, 3420],
    [0.11, 0.35, 1980],
    [0.16, -0.60, 4180],
    [0.21, 0.18, 2640],
  ]
  for (const [st, pan, f] of shards) {
    addModalPartials(buf, st, 0.36, pan, f, [
      [1.0, 0.85, 11],
      [1.61, 0.62, 15],
      [2.48, 0.40, 20],
    ], 0.24, 0.001)
  }
  addFilteredNoiseSweep(buf, 0, 0.46, 7400, 520, 1.1, -0.4, 0.4, 0.50, 55, 0.002, 7.0)
  const verb = applyReverb(buf.L, buf.R, { wet: 0.20, decay: 0.68, preDelayMs: 14, dampHz: 9200 })
  return { ...applyFadeEdges(verb, 0.001, 0.04), bitrate: 80000, targetRmsDb: -12.4, peakDb: -1.0, softDrive: 1.28 }
}

async function sfxDamage() {
  const buf = createStereo(0.72)
  // Heavy bronze tripod impact + sub slam + qi shatter crackle
  addSubPunch(buf, 0, 0.54, 155, 34, 0.85, 2.4, 6.2, 0)
  addModalPartials(buf, 0, 0.64, 0, 146.83, [
    [1.0, 0.9, 6.5],
    [1.58, 0.72, 8.5],
    [2.42, 0.52, 12],
    [3.65, 0.34, 18],
  ], 0.42, 0.0015)
  addFilteredNoiseSweep(buf, 0, 0.38, 3600, 220, 1.0, -0.3, 0.3, 0.52, 66, 0.0015, 8.5)
  const verb = applyReverb(buf.L, buf.R, { wet: 0.16, decay: 0.64, preDelayMs: 14, dampHz: 6200 })
  return { ...applyFadeEdges(verb, 0.001, 0.04), bitrate: 80000, targetRmsDb: -11.6, peakDb: -1.0, softDrive: 1.42 }
}

async function sfxDash() {
  const buf = createStereo(0.84)
  // Xianxia Xingzi-mi (缩地成寸): velvety air burst + single arched silky wind rush + warm D-pentatonic shimmer
  addSubPunch(buf, 0, 0.19, 135, 52, 0.42, 1.15, 12, 0)
  // Smooth arched stereo wind flow: low -> mid surge -> soft settling tail, rolled off cleanly at 2300 Hz
  addSilkyWindSweep(buf, 0.0, 0.26, 260, 1650, 1.05, -0.45, 0.0, 0.72, 77, 0.014, 4.2, 2300)
  addSilkyWindSweep(buf, 0.14, 0.64, 1550, 360, 1.15, 0.0, 0.48, 0.68, 78, 0.035, 3.8, 2200)
  // Warm ethereal D4 -> A4 -> D5 flute/jade glide (no piercing 2-3kHz whistle)
  let phase = 0
  addStereo(buf, 0.03, 0.62, 0.12, (t, u) => {
    const f = 293.66 * 2 ** (u * 1.0) // smooth 1-octave glide D4 -> D5
    phase += (2 * Math.PI * f) / SR
    const env = Math.min(1, t / 0.045) * Math.exp(-t * 4.8) * Math.min(1, (0.62 - t) / 0.08)
    return (Math.sin(phase) * 0.76 + Math.sin(phase * 2) * 0.20) * env * 0.22
  })
  // Delicate pentatonic starlight shimmer echoes
  const shimmer = [[0.08, -0.22, 440.0], [0.16, 0.18, 587.33], [0.24, 0.34, 659.25]]
  for (const [st, pan, f] of shimmer) {
    addModalPartials(buf, st, 0.46, pan, f, [
      [1.0, 0.85, 6.5],
      [2.0, 0.22, 10.0],
    ], 0.10, 0.008)
  }
  const verb = applyReverb(buf.L, buf.R, { wet: 0.22, decay: 0.68, preDelayMs: 16, dampHz: 4600 })
  const warm = lowpassStereo(verb, 2600)
  return { ...applyFadeEdges(warm, 0.002, 0.06), bitrate: 80000, targetRmsDb: -15.0, peakDb: -1.5, softDrive: 1.08 }
}

async function sfxShield() {
  const buf = createStereo(1.05)
  // Bronze tripod D-chord resonance + staggered golden rune locks
  addSubPunch(buf, 0, 0.32, 146.83, 55, 0.52, 1.5, 8.0, 0)
  addModalPartials(buf, 0, 0.98, 0, 146.83, [
    [1.0, 0.85, 3.2],
    [1.50, 0.72, 3.8],
    [2.00, 0.68, 4.2],
    [3.00, 0.48, 5.5],
    [4.02, 0.28, 7.0],
  ], 0.34, 0.006)
  const runeNotes = [587.33, 880.0, 1174.66]
  for (let i = 0; i < runeNotes.length; i++) {
    addModalPartials(buf, 0.03 + i * 0.065, 0.65, (i - 1) * 0.32, runeNotes[i], [
      [1.0, 0.9, 5.5],
      [2.0, 0.45, 7.5],
      [3.02, 0.25, 10.0],
    ], 0.22, 0.002)
  }
  addFilteredNoiseSweep(buf, 0, 0.45, 800, 4600, 1.4, -0.3, 0.3, 0.24, 88, 0.02, 5.5)
  const verb = applyReverb(buf.L, buf.R, { wet: 0.22, decay: 0.72, preDelayMs: 18, dampHz: 8500 })
  return { ...applyFadeEdges(verb, 0.002, 0.06), bitrate: 80000, targetRmsDb: -12.6, peakDb: -1.0, softDrive: 1.2 }
}

async function sfxBlock() {
  const buf = createStereo(0.45)
  // Thick bronze bell-wall deflection + stereo sparks
  addSubPunch(buf, 0, 0.14, 240, 82, 0.50, 1.8, 16, 0)
  addModalPartials(buf, 0, 0.42, 0, 620, [
    [1.0, 0.85, 8.5],
    [1.52, 0.76, 10.5],
    [2.39, 0.62, 14.0],
    [3.54, 0.42, 18.0],
  ], 0.38, 0.001)
  addFilteredNoiseSweep(buf, 0, 0.22, 4800, 1200, 1.6, -0.4, 0.4, 0.42, 99, 0.001, 14)
  const verb = applyReverb(buf.L, buf.R, { wet: 0.16, decay: 0.60, preDelayMs: 12, dampHz: 8400 })
  return { ...applyFadeEdges(verb, 0.001, 0.03), bitrate: 80000, targetRmsDb: -12.2, peakDb: -1.0, softDrive: 1.3 }
}

async function sfxOrb() {
  const buf = createStereo(0.62)
  // Pure D-root jade chime + guzheng harmonic shimmer (clean when pitched up +12 semitones by SfxEngine)
  const d5 = hz(74) // 587.33 Hz
  addModalPartials(buf, 0, 0.58, -0.08, d5, [
    [1.0, 1.0, 5.2],
    [2.0, 0.62, 6.8],
    [1.5, 0.28, 7.5],
    [3.0, 0.20, 10.5],
    [4.0, 0.10, 14.0],
  ], 0.38, 0.0025)
  addModalPartials(buf, 0.035, 0.52, 0.14, d5 * 2, [
    [1.0, 0.85, 6.5],
    [2.0, 0.32, 9.5],
  ], 0.22, 0.002)
  const verb = applyReverb(buf.L, buf.R, { wet: 0.20, decay: 0.68, preDelayMs: 16, dampHz: 9600 })
  return { ...applyFadeEdges(verb, 0.002, 0.05), bitrate: 80000, targetRmsDb: -12.8, peakDb: -1.0, softDrive: 1.12 }
}

async function sfxRayWarn() {
  const buf = createStereo(0.72)
  // Clear, dignified celestial jade-bell double warning (D5 -> A5) + soft cosmic breath (zero distorted siren)
  const chimes = [
    [0.00, 587.33, -0.16, 0.34],
    [0.24, 880.00, 0.16, 0.38],
  ]
  for (const [st, f, pan, gain] of chimes) {
    addModalPartials(buf, st, 0.42, pan, f, [
      [0.5, 0.30, 7.2],
      [1.0, 1.00, 6.0],
      [2.0, 0.32, 9.5],
      [3.0, 0.11, 14.0],
    ], gain, 0.004)
  }
  addSilkyWindSweep(buf, 0.06, 0.58, 380, 1050, 1.4, -0.18, 0.18, 0.24, 112, 0.04, 3.8, 2200)
  const verb = applyReverb(buf.L, buf.R, { wet: 0.22, decay: 0.64, preDelayMs: 14, dampHz: 4800 })
  const warm = lowpassStereo(verb, 3200)
  return { ...applyFadeEdges(warm, 0.002, 0.05), bitrate: 80000, targetRmsDb: -15.5, peakDb: -1.8, softDrive: 1.06 }
}

async function sfxRayFire() {
  const buf = createStereo(1.18)
  // Deep, majestic cosmic energy discharge: chest-felt sub drop + warm lowpass plasma torrent + solemn D-octave resonance (zero raw sawtooth buzz)
  addSubPunch(buf, 0, 0.72, 125, 42, 0.76, 1.35, 3.8, 0)
  // Warm stereo low-pass cosmic wind roar
  addSilkyWindSweep(buf, 0.0, 1.08, 1450, 210, 0.95, -0.42, 0.42, 0.92, 121, 0.012, 2.5, 2000)
  addSilkyWindSweep(buf, 0.04, 0.96, 680, 160, 1.10, 0.35, -0.35, 0.64, 122, 0.020, 2.8, 1400)
  // Warm resonant low-mid energy beam chord (D2 + A2 + D3 detuned chorus, pure sine/triangle, no buzzy clipping)
  addStereo(buf, 0.0, 1.06, 0, t => {
    const env = Math.min(1, t / 0.018) * Math.exp(-t * 2.5) * Math.min(1, (1.06 - t) / 0.12)
    const beam =
      Math.sin(2 * Math.PI * 73.42 * t) * 0.48 +
      Math.sin(2 * Math.PI * 110.0 * t) * 0.32 +
      Math.sin(2 * Math.PI * 146.83 * t) * 0.24 +
      Math.sin(2 * Math.PI * 147.65 * t) * 0.18 +
      Math.sin(2 * Math.PI * 220.0 * t) * 0.12 * Math.exp(-t * 3.5)
    return beam * env * 0.42
  })
  const verb = applyReverb(buf.L, buf.R, { wet: 0.20, decay: 0.70, preDelayMs: 16, dampHz: 3400 })
  const warm = lowpassStereo(verb, 2100)
  return { ...applyFadeEdges(warm, 0.002, 0.07), bitrate: 96000, targetRmsDb: -14.2, peakDb: -1.2, softDrive: 1.14 }
}

async function sfxPulsarWarn() {
  const buf = createStereo(0.72)
  // Icy blue accelerating EM sonar ticks
  const ticks = [
    [0.00, 1975, -0.35],
    [0.17, 2349, 0.35],
    [0.32, 2793, -0.22],
    [0.45, 3520, 0.22],
  ]
  for (const [st, f, pan] of ticks) {
    addStereo(buf, st, 0.16, pan, t => {
      const env = Math.min(1, t / 0.002) * Math.exp(-t * 20)
      const fm = Math.sin(2 * Math.PI * (f * 1.41) * t) * 1.4 * Math.exp(-t * 24)
      return Math.sin(2 * Math.PI * f * t + fm) * env * 0.40
    })
  }
  addFilteredNoiseSweep(buf, 0, 0.65, 2200, 6400, 2.4, -0.2, 0.2, 0.18, 131, 0.05, 3.0)
  const verb = applyReverb(buf.L, buf.R, { wet: 0.18, decay: 0.62, preDelayMs: 14, dampHz: 9500 })
  return { ...applyFadeEdges(verb, 0.002, 0.04), bitrate: 80000, targetRmsDb: -12.6, peakDb: -1.0, softDrive: 1.22 }
}

async function sfxPulsarWave() {
  const buf = createStereo(1.18)
  // Heavy expanding EMP shockwave + metallic comb/phaser ring
  addSubPunch(buf, 0, 0.72, 145, 32, 0.85, 2.2, 4.2, 0)
  let phase = 0
  let phasePartial = 0
  addStereo(buf, 0, 1.05, 0, (t, u) => {
    const fSweep = 1600 * (120 / 1600) ** (u ** 0.75)
    phase += (2 * Math.PI * fSweep) / SR
    phasePartial += (2 * Math.PI * fSweep * 1.414) / SR
    const mod = Math.sin(2 * Math.PI * 19 * t) * 2.2 * Math.exp(-t * 2.2)
    const env = Math.min(1, t / 0.004) * Math.exp(-t * 3.0) * Math.min(1, (1.05 - t) / 0.08)
    return (Math.sin(phase + mod) * 0.55 + Math.sin(phasePartial) * 0.32) * env * 0.36
  })
  addFilteredNoiseSweep(buf, 0, 1.05, 4800, 190, 1.6, -0.7, 0.7, 0.56, 141, 0.003, 2.8)
  const verb = applyReverb(buf.L, buf.R, { wet: 0.22, decay: 0.74, preDelayMs: 16, dampHz: 8400 })
  return { ...applyFadeEdges(verb, 0.002, 0.06), bitrate: 96000, targetRmsDb: -11.6, peakDb: -1.0, softDrive: 1.38 }
}

async function sfxBlackholeWarn() {
  const buf = createStereo(1.35)
  // Gravitational collapse sub-bass groan + sucked-in dark whoosh
  let phase = 0
  let pulsePhase = 0
  addStereo(buf, 0, 1.28, 0, (t, u) => {
    const f = 92 * (34 / 92) ** (u ** 0.65)
    phase += (2 * Math.PI * f) / SR
    pulsePhase += (2 * Math.PI * (4 + 8 * u)) / SR
    const env = Math.min(1, t / 0.06) * Math.min(1, (1.28 - t) / 0.14)
    const pulse = 0.72 + 0.28 * Math.sin(pulsePhase)
    const raw = Math.sin(phase) * 0.72 + Math.sin(phase * 1.498) * 0.38
    return Math.tanh(raw * 1.9) * pulse * env * 0.52
  })
  addFilteredNoiseSweep(buf, 0.02, 1.22, 1500, 75, 1.3, 0.5, -0.5, 0.48, 151, 0.08, 1.8)
  addModalPartials(buf, 0.05, 1.15, 0, 190, [
    [1.0, 0.75, 2.8],
    [1.41, 0.58, 3.4],
    [2.13, 0.34, 4.8],
  ], 0.24, 0.04)
  const verb = applyReverb(buf.L, buf.R, { wet: 0.22, decay: 0.76, preDelayMs: 18, dampHz: 4200 })
  return { ...applyFadeEdges(verb, 0.004, 0.08), bitrate: 96000, targetRmsDb: -13.6, peakDb: -1.0, softDrive: 1.25 }
}

async function sfxRitual() {
  const buf = createStereo(1.60)
  // 5-stele rune surge + molten gold shimmer + tripod resonance
  const stele = [50, 53, 55, 57, 62]
  const dls = await renderDls({
    duration: 1.60,
    sampleRate: SR,
    reverbWet: 14,
    tracks: [
      { channel: 0, program: 14, volume: 1.3, pan: -0.2, reverb: 0.25 },
      { channel: 1, program: 107, volume: 1.25, pan: 0.25, reverb: 0.20 },
    ],
    events: stele.flatMap((n, i) => [
      { time: i * 0.14, duration: 1.1, channel: 0, note: n + 12, velocity: 96 + i * 6 },
      { time: i * 0.14 + 0.02, duration: 0.9, channel: 1, note: n + 12, velocity: 102 + i * 5 },
    ]),
  }, 'sfx-ritual')
  mixInto(buf, dls, 0.85)
  addSubPunch(buf, 0, 0.85, 110, 52, 0.48, 1.5, 3.2, 0)
  addModalPartials(buf, 0.02, 1.45, 0, 146.83, [
    [1.0, 0.7, 2.2],
    [1.5, 0.5, 2.8],
    [2.0, 0.45, 3.4],
  ], 0.28, 0.02)
  addFilteredNoiseSweep(buf, 0.05, 1.40, 320, 4800, 1.3, -0.4, 0.4, 0.34, 161, 0.08, 2.0)
  const verb = applyReverb(buf.L, buf.R, { wet: 0.22, decay: 0.76, preDelayMs: 18, dampHz: 8600 })
  return { ...applyFadeEdges(verb, 0.002, 0.08), bitrate: 88000, targetRmsDb: -12.4, peakDb: -1.0, softDrive: 1.25 }
}

async function sfxAscend() {
  const buf = createStereo(1.75)
  // War-drum hits + spiraling qi-wind ascent + Koto rush
  const dls = await renderDls({
    duration: 1.75,
    sampleRate: SR,
    reverbWet: 12,
    tracks: [
      { channel: 0, program: 116, volume: 1.15, pan: 0, reverb: 0.12 },
      { channel: 1, program: 107, volume: 1.25, pan: 0.22, reverb: 0.22 },
    ],
    events: [
      { time: 0.00, duration: 0.5, channel: 0, note: 38, velocity: 118 },
      { time: 0.34, duration: 0.5, channel: 0, note: 41, velocity: 120 },
      { time: 0.64, duration: 0.5, channel: 0, note: 45, velocity: 124 },
      ...[50, 55, 57, 62, 67, 69, 74, 81].map((n, i) => ({
        time: 0.12 + i * 0.13,
        duration: 0.8,
        channel: 1,
        note: n,
        velocity: 92 + i * 4,
      })),
    ],
  }, 'sfx-ascend')
  mixInto(buf, dls, 0.90)
  addSubPunch(buf, 0.00, 0.35, 110, 42, 0.55, 1.8, 7.5, 0)
  addSubPunch(buf, 0.34, 0.35, 120, 44, 0.55, 1.8, 7.5, 0)
  addSubPunch(buf, 0.64, 0.45, 130, 46, 0.62, 1.9, 6.0, 0)
  addFilteredNoiseSweep(buf, 0.05, 1.55, 240, 3200, 1.2, -0.55, 0.55, 0.44, 171, 0.06, 1.8)
  const verb = applyReverb(buf.L, buf.R, { wet: 0.20, decay: 0.74, preDelayMs: 18, dampHz: 8400 })
  return { ...applyFadeEdges(verb, 0.002, 0.08), bitrate: 88000, targetRmsDb: -12.2, peakDb: -1.0, softDrive: 1.3 }
}

async function sfxLaunch() {
  const buf = createStereo(1.85)
  // Dimensional barrier rupture boom + wide starlight sonic burst + bronze resonance
  addSubPunch(buf, 0, 1.10, 148, 29, 0.92, 2.4, 3.6, 0)
  addFilteredNoiseSweep(buf, 0, 1.55, 5800, 260, 0.85, -0.7, 0.7, 0.62, 181, 0.003, 2.2)
  addFilteredNoiseSweep(buf, 0.02, 1.25, 420, 6200, 1.3, 0.6, -0.6, 0.42, 182, 0.02, 2.8)
  addModalPartials(buf, 0.01, 1.70, 0, 146.83, [
    [1.0, 0.8, 2.2],
    [1.5, 0.6, 2.8],
    [2.0, 0.5, 3.2],
    [3.0, 0.35, 4.4],
  ], 0.34, 0.004)
  const verb = applyReverb(buf.L, buf.R, { wet: 0.24, decay: 0.78, preDelayMs: 18, dampHz: 8600 })
  return { ...applyFadeEdges(verb, 0.001, 0.09), bitrate: 96000, targetRmsDb: -11.6, peakDb: -1.0, softDrive: 1.38 }
}

async function sfxStage() {
  const buf = createStereo(1.70)
  // Monumental bronze star-gate passage + spatial warp sweep
  const dls = await renderDls({
    duration: 1.70,
    sampleRate: SR,
    reverbWet: 14,
    tracks: [
      { channel: 0, program: 14, volume: 1.35, pan: 0, reverb: 0.26 },
      { channel: 1, program: 61, volume: 1.0, pan: 0, reverb: 0.22 },
    ],
    events: [
      { time: 0.00, duration: 1.5, channel: 0, note: 62, velocity: 118 },
      { time: 0.08, duration: 1.4, channel: 0, note: 69, velocity: 114 },
      { time: 0.00, duration: 1.1, channel: 1, note: 50, velocity: 110 },
      { time: 0.00, duration: 1.1, channel: 1, note: 57, velocity: 108 },
    ],
  }, 'sfx-stage')
  mixInto(buf, dls, 0.88)
  addSubPunch(buf, 0, 0.85, 130, 34, 0.76, 2.1, 4.2, 0)
  addFilteredNoiseSweep(buf, 0, 1.45, 220, 4200, 1.1, -0.6, 0.6, 0.44, 191, 0.02, 2.2)
  const verb = applyReverb(buf.L, buf.R, { wet: 0.22, decay: 0.76, preDelayMs: 18, dampHz: 8400 })
  return { ...applyFadeEdges(verb, 0.002, 0.08), bitrate: 96000, targetRmsDb: -12.0, peakDb: -1.0, softDrive: 1.3 }
}

async function sfxDragon() {
  const buf = createStereo(2.60)
  // 1) DLS Taiko + Timpani + Gong impact at coffin breach
  const dls = await renderDls({
    duration: 2.60,
    sampleRate: SR,
    reverbWet: 12,
    tracks: [
      { channel: 0, program: 116, volume: 1.25, pan: 0, reverb: 0.14 },
      { channel: 1, program: 47, volume: 1.15, pan: -0.15, reverb: 0.18 },
      { channel: 2, program: 0, percussion: true, volume: 1.1, pan: 0.15, reverb: 0.16 },
    ],
    events: [
      { time: 0.00, duration: 1.2, channel: 0, note: 33, velocity: 127 },
      { time: 0.00, duration: 1.4, channel: 1, note: 38, velocity: 126 },
      { time: 0.00, duration: 1.8, channel: 2, note: 57, velocity: 122 },
      { time: 0.45, duration: 1.0, channel: 0, note: 35, velocity: 124 },
    ],
  }, 'sfx-dragon')
  mixInto(buf, dls, 0.85)

  // 2) Ancient Dragon Formant Roar (guttural vocal core shaped by dual sweeping formant bandpass filters)
  const rand = makePrng(777)
  const roarLen = Math.floor(2.35 * SR)
  const roarCore = new Float32Array(roarLen)
  let ph = 0
  let growlPh = 0
  for (let i = 0; i < roarLen; i++) {
    const t = i / SR
    const u = i / (roarLen - 1)
    const f = 138 * (48 / 138) ** (u ** 0.72) + 8 * Math.sin(2 * Math.PI * 5.2 * t)
    ph += (2 * Math.PI * f) / SR
    growlPh += (2 * Math.PI * (34 - 12 * u)) / SR
    const growl = 0.65 + 0.35 * Math.sin(growlPh)
    const osc = Math.tanh((2 * ((ph / (2 * Math.PI)) % 1) - 1) * 1.8)
    const breath = rand() * 0.42
    const env = Math.min(1, t / 0.09) * Math.exp(-Math.max(0, t - 0.55) * 1.45) * Math.min(1, (2.35 - t) / 0.15)
    roarCore[i] = (osc * growl * 0.76 + breath) * env
  }
  const fLow = applyBiquad(roarCore, 'bandpass', 360, 2.2)
  const fHigh = applyBiquad(roarCore, 'bandpass', 980, 2.6)
  for (let i = 0; i < roarLen; i++) {
    const v = (fLow[i] * 1.35 + fHigh[i] * 0.95 + roarCore[i] * 0.22) * 0.55
    buf.L[i] += v
    buf.R[i] += v
  }

  // 3) Forged colossal bronze chains clanking across stereo field
  const chains = [
    [0.06, -0.58, 860, 1],
    [0.22, 0.52, 1020, 2],
    [0.41, -0.34, 940, 3],
    [0.64, 0.44, 1140, 4],
    [0.90, -0.20, 780, 5],
  ]
  for (const [st, pan, f, idx] of chains) addChainClank(buf, st, pan, f, 0.40, 700 + idx)

  // 4) Deep coffin sub-rumble
  addSubPunch(buf, 0.00, 1.45, 92, 30, 0.85, 2.3, 2.8, 0)
  addFilteredNoiseSweep(buf, 0.05, 1.95, 1800, 140, 0.9, -0.5, 0.5, 0.46, 709, 0.06, 1.6)
  const verb = applyReverb(buf.L, buf.R, { wet: 0.24, decay: 0.80, preDelayMs: 22, dampHz: 6600 })
  return { ...applyFadeEdges(verb, 0.003, 0.10), bitrate: 96000, targetRmsDb: -11.4, peakDb: -1.0, softDrive: 1.4 }
}

async function sfxWin() {
  const buf = createStereo(2.40)
  // Victory sacred bells + D-major fanfare shimmer + cloud-veil burst
  const dls = await renderDls({
    duration: 2.40,
    sampleRate: SR,
    reverbWet: 16,
    tracks: [
      { channel: 0, program: 14, volume: 1.4, pan: -0.15, reverb: 0.28 },
      { channel: 1, program: 107, volume: 1.25, pan: 0.22, reverb: 0.24 },
      { channel: 2, program: 60, volume: 1.05, pan: 0, reverb: 0.24 },
    ],
    events: [
      { time: 0.00, duration: 2.1, channel: 0, note: 62, velocity: 120 },
      { time: 0.14, duration: 2.0, channel: 0, note: 69, velocity: 118 },
      { time: 0.28, duration: 1.9, channel: 0, note: 74, velocity: 122 },
      { time: 0.00, duration: 1.8, channel: 2, note: 62, velocity: 110 },
      { time: 0.00, duration: 1.8, channel: 2, note: 66, velocity: 108 },
      { time: 0.00, duration: 1.8, channel: 2, note: 69, velocity: 112 },
      ...[62, 66, 69, 74, 78, 81, 86].map((n, i) => ({
        time: 0.05 + i * 0.09,
        duration: 1.4,
        channel: 1,
        note: n,
        velocity: 96 + i * 4,
      })),
    ],
  }, 'sfx-win')
  mixInto(buf, dls, 0.90)
  addSubPunch(buf, 0, 0.95, 118, 36.71, 0.65, 1.8, 3.8, 0)
  addFilteredNoiseSweep(buf, 0, 1.45, 520, 5200, 1.1, -0.5, 0.5, 0.34, 211, 0.03, 2.2)
  const verb = applyReverb(buf.L, buf.R, { wet: 0.26, decay: 0.80, preDelayMs: 22, dampHz: 8800 })
  return { ...applyFadeEdges(verb, 0.002, 0.12), bitrate: 96000, targetRmsDb: -12.4, peakDb: -1.0, softDrive: 1.18 }
}

async function sfxLand() {
  const buf = createStereo(2.65)
  // Real inharmonic bronze temple bell (D3 = 146.83 Hz) + qi-wave shockwave
  const dls = await renderDls({
    duration: 2.65,
    sampleRate: SR,
    reverbWet: 15,
    tracks: [
      { channel: 0, program: 14, volume: 1.35, pan: 0, reverb: 0.26 },
      { channel: 1, program: 47, volume: 1.1, pan: -0.1, reverb: 0.18 },
    ],
    events: [
      { time: 0.00, duration: 2.4, channel: 0, note: 50, velocity: 122 },
      { time: 0.00, duration: 2.4, channel: 0, note: 62, velocity: 112 },
      { time: 0.00, duration: 1.8, channel: 1, note: 38, velocity: 120 },
    ],
  }, 'sfx-land')
  mixInto(buf, dls, 0.72)

  // Multi-partial authentic cast bronze temple bell with beating modes
  const bellRoot = 146.83
  addModalPartials(buf, 0, 2.55, -0.06, bellRoot, [
    [0.50, 0.88, 1.0],
    [1.00, 1.00, 1.3],
    [1.004, 0.55, 1.35],
    [1.19, 0.65, 1.7], // Minor-third hum/tierce
    [1.50, 0.70, 2.1], // Quint
    [2.00, 0.58, 2.6], // Nominal
    [2.92, 0.34, 3.8],
    [4.03, 0.20, 5.2],
    [5.57, 0.12, 7.0],
  ], 0.38, 0.004)
  addSubPunch(buf, 0, 0.90, 96, 36.71, 0.72, 2.0, 4.0, 0)
  // Billowing qi shockwave gusting outward across stereo
  addFilteredNoiseSweep(buf, 0.02, 1.65, 160, 1400, 0.95, -0.75, 0.75, 0.42, 221, 0.03, 2.0)
  addFilteredNoiseSweep(buf, 0.10, 1.55, 1200, 220, 1.0, 0.75, -0.75, 0.34, 222, 0.04, 2.2)
  const verb = applyReverb(buf.L, buf.R, { wet: 0.26, decay: 0.82, preDelayMs: 22, dampHz: 7600 })
  return { ...applyFadeEdges(verb, 0.002, 0.12), bitrate: 96000, targetRmsDb: -12.4, peakDb: -1.0, softDrive: 1.22 }
}

async function sfxDawn() {
  const buf = createStereo(2.60)
  // Expressive stereo dual crane cries + warm mountain dawn breeze + dew koto sparkles
  addCraneCall(buf, 0.06, 0.95, -0.44, 940, [[0.0, 0.52, 1.0], [0.58, 0.38, 0.78]], 401)
  addCraneCall(buf, 0.88, 1.05, 0.46, 1080, [[0.0, 0.40, 0.92], [0.46, 0.48, 1.0]], 402)
  // Morning breeze across alpine clouds
  addFilteredNoiseSweep(buf, 0, 2.50, 260, 920, 0.9, -0.6, 0.6, 0.24, 405, 0.25, 0.9)
  // Delicate D-major morning dew koto harmonics
  const dls = await renderDls({
    duration: 2.55,
    sampleRate: SR,
    reverbWet: 16,
    tracks: [{ channel: 0, program: 107, volume: 1.15, pan: 0.1, reverb: 0.26 }],
    events: [74, 78, 81, 86, 90].map((n, i) => ({
      time: 0.22 + i * 0.22,
      duration: 1.4,
      channel: 0,
      note: n,
      velocity: 78 + i * 3,
    })),
  }, 'sfx-dawn')
  mixInto(buf, dls, 0.68)
  const verb = applyReverb(buf.L, buf.R, { wet: 0.28, decay: 0.82, preDelayMs: 24, dampHz: 8000 })
  return { ...applyFadeEdges(verb, 0.008, 0.15), bitrate: 96000, targetRmsDb: -13.4, peakDb: -1.0, softDrive: 1.08 }
}

async function sfxLoss() {
  const buf = createStereo(2.20)
  // Dying tripod ember chime + solemn muted copper resonance + downward sub sigh
  let phase = 0
  addStereo(buf, 0, 1.45, 0, (t, u) => {
    const f = 146.83 * (42 / 146.83) ** (u ** 0.7)
    phase += (2 * Math.PI * f) / SR
    const env = Math.min(1, t / 0.02) * Math.exp(-t * 2.1)
    return Math.tanh((Math.sin(phase) + 0.35 * Math.sin(phase * 1.5)) * 1.4) * env * 0.36
  })
  addModalPartials(buf, 0.04, 2.05, -0.1, hz(62), [
    [1.0, 0.85, 1.6],
    [1.19, 0.52, 2.2], // dark minor third bell overtone
    [1.50, 0.45, 2.6],
    [2.01, 0.28, 3.6],
  ], 0.32, 0.006)
  addFilteredNoiseSweep(buf, 0, 1.40, 1200, 140, 1.1, 0.2, -0.2, 0.28, 251, 0.03, 2.2)
  const verb = applyReverb(buf.L, buf.R, { wet: 0.26, decay: 0.80, preDelayMs: 22, dampHz: 5400 })
  return { ...applyFadeEdges(verb, 0.003, 0.12), bitrate: 88000, targetRmsDb: -13.0, peakDb: -1.0, softDrive: 1.15 }
}

// ── Exports ──────────────────────────────────────────────────────────────────

export const SFX_RECIPES = {
  'sfx-shot': sfxShot,
  'sfx-hit-wyvern': sfxHitWyvern,
  'sfx-hit-eye': sfxHitEye,
  'sfx-kill-wyvern': sfxKillWyvern,
  'sfx-kill-eye': sfxKillEye,
  'sfx-damage': sfxDamage,
  'sfx-dash': sfxDash,
  'sfx-shield': sfxShield,
  'sfx-block': sfxBlock,
  'sfx-orb': sfxOrb,
  'sfx-ritual': sfxRitual,
  'sfx-ascend': sfxAscend,
  'sfx-launch': sfxLaunch,
  'sfx-ray-warn': sfxRayWarn,
  'sfx-ray-fire': sfxRayFire,
  'sfx-pulsar-warn': sfxPulsarWarn,
  'sfx-pulsar-wave': sfxPulsarWave,
  'sfx-blackhole-warn': sfxBlackholeWarn,
  'sfx-stage': sfxStage,
  'sfx-dragon': sfxDragon,
  'sfx-win': sfxWin,
  'sfx-land': sfxLand,
  'sfx-dawn': sfxDawn,
  'sfx-loss': sfxLoss,
}

export async function buildSfxSample(key) {
  const fn = SFX_RECIPES[key]
  if (!fn) throw new Error(`Unknown SFX sample key: ${key}`)
  return await fn()
}
