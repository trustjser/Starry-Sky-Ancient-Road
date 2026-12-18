import {
  SR,
  hz,
  clamp,
  createStereo,
  renderDls,
  mixInto,
  wrapLoop,
  applyReverb,
  applyBiquad,
  addStereo,
  makePrng,
} from './dsp.mjs'

// ── Track Palette Factory ────────────────────────────────────────────────────

const DEFAULT_CHANNELS = {
  taiko: 0,
  timpani: 1,
  perc: 2,
  bass: 3,
  koto: 4,
  shamisen: 5,
  shakuhachi: 6,
  bells: 7,
  strings: 8,
  tremolo: 9,
  horn: 10,
  brass: 11,
  choir: 12,
  cello: 13,
  harp: 14,
}

function makeTracks(overrides = {}) {
  const defs = {
    taiko: { channel: 0, program: 116, volume: 1.05, pan: 0.0, reverb: 0.05 },
    timpani: { channel: 1, program: 47, volume: 1.0, pan: -0.14, reverb: 0.12 },
    perc: { channel: 2, program: 0, percussion: true, volume: 0.95, pan: 0.0, reverb: 0.08 },
    bass: { channel: 3, program: 38, volume: 0.72, pan: 0.0, reverb: 0 },
    koto: { channel: 4, program: 107, volume: 1.25, pan: -0.34, reverb: 0.18 },
    shamisen: { channel: 5, program: 106, volume: 1.22, pan: 0.34, reverb: 0.15 },
    shakuhachi: { channel: 6, program: 77, volume: 0.96, pan: 0.08, reverb: 0.24 },
    bells: { channel: 7, program: 14, volume: 1.42, pan: -0.22, reverb: 0.28 },
    strings: { channel: 8, program: 48, volume: 0.95, pan: -0.12, reverb: 0.24 },
    tremolo: { channel: 9, program: 44, volume: 0.92, pan: 0.18, reverb: 0.22 },
    horn: { channel: 10, program: 60, volume: 0.96, pan: -0.18, reverb: 0.22 },
    brass: { channel: 11, program: 61, volume: 1.18, pan: 0.16, reverb: 0.20 },
    choir: { channel: 12, program: 52, volume: 0.88, pan: 0.0, reverb: 0.28 },
    cello: { channel: 13, program: 42, volume: 1.02, pan: -0.26, reverb: 0.20 },
    harp: { channel: 14, program: 46, volume: 1.12, pan: 0.28, reverb: 0.22 },
  }
  const tracks = []
  for (const [name, spec] of Object.entries(defs)) {
    const ov = overrides[name]
    if (ov === false) continue
    tracks.push(ov ? { ...spec, ...ov } : spec)
  }
  return tracks
}

// ── Score Sequencer Helpers ──────────────────────────────────────────────────

class ScoreBuilder {
  constructor(bpm, totalSec) {
    this.bpm = bpm
    this.beatSec = 60 / bpm
    this.barSec = this.beatSec * 4
    this.totalSec = totalSec
    this.events = []
  }

  tBeat(beat) {
    return beat * this.beatSec
  }

  tBar(bar, beatOffset = 0) {
    return (bar * 4 + beatOffset) * this.beatSec
  }

  note(chName, time, dur, note, vel = 96, bend) {
    if (time < -1e-4 || time >= this.totalSec) return
    const ev = {
      time: Math.max(0, time),
      duration: Math.max(0.03, dur),
      channel: DEFAULT_CHANNELS[chName],
      note: clamp(Math.round(note), 12, 115),
      velocity: clamp(Math.round(vel), 1, 127),
    }
    if (bend !== undefined && bend !== 0) ev.bend = clamp(bend, -2, 2)
    this.events.push(ev)
  }

  noteBeat(chName, beat, durBeats, note, vel = 96, bend) {
    this.note(chName, beat * this.beatSec, durBeats * this.beatSec, note, vel, bend)
  }

  chordBeat(chName, beat, durBeats, notes, vel = 82) {
    for (const n of notes) this.noteBeat(chName, beat, durBeats, n, vel)
  }

  melody(chName, startBeat, steps, baseVel = 96) {
    let cursor = startBeat
    for (const step of steps) {
      const [midi, beats, velScale = 1, bend] = step
      if (midi != null) {
        this.noteBeat(chName, cursor, beats * 0.94, midi, baseVel * velScale, bend)
      }
      cursor += beats
    }
  }

  ostinato(chName, startBeat, totalBeats, stepBeats, pattern, vels) {
    const count = Math.round(totalBeats / stepBeats)
    for (let i = 0; i < count; i++) {
      const n = pattern[i % pattern.length]
      if (n == null) continue
      const vel = Array.isArray(vels) ? vels[i % vels.length] : vels
      this.noteBeat(chName, startBeat + i * stepBeats, stepBeats * 0.85, n, vel)
    }
  }

  arpeggio(chName, startTime, stepSec, notes, velStart = 88, velEnd = 104, dur = 0.75) {
    for (let i = 0; i < notes.length; i++) {
      const u = notes.length > 1 ? i / (notes.length - 1) : 0
      const vel = velStart + (velEnd - velStart) * u
      this.note(chName, startTime + i * stepSec, dur, notes[i], vel)
    }
  }
}

// ── Node DSP Synthesis Layers (Sub-Bass, Kicks, Risers, Gongs, Glue) ─────────

function addSubNote(dst, startSec, durSec, freqHz, gain = 0.24, drive = 1.6, cutoffHz = 220, pan = 0) {
  const atk = 0.008
  const rel = Math.min(0.05, durSec * 0.35)
  addStereo(dst, startSec, durSec, pan, t => {
    const env = Math.min(1, t / atk) * Math.min(1, Math.max(0, (durSec - t) / rel))
    const ph = 2 * Math.PI * freqHz * t
    const f0 = Math.sin(ph)
    const f2 = Math.sin(ph * 2) * 0.42
    const f3 = Math.sin(ph * 3) * 0.16
    const harmonic = clamp((cutoffHz - 100) / 700, 0, 1)
    const raw = f0 + (f2 + f3) * (0.3 + 0.7 * harmonic)
    const shaped = Math.tanh(raw * drive) / Math.tanh(drive)
    return shaped * env * gain
  })
}

function addSubPulsePattern(dst, startBeat, bars, beatSec, stepBeats, rootsMidi, gain = 0.26, drive = 2.0, cutoffHz = 280, accentEvery = 4) {
  const stepsPerBar = Math.round(4 / stepBeats)
  for (let b = 0; b < bars; b++) {
    const midi = rootsMidi[b % rootsMidi.length]
    const fBase = hz(midi)
    for (let s = 0; s < stepsPerBar; s++) {
      const idx = b * stepsPerBar + s
      const st = (startBeat + idx * stepBeats) * beatSec
      const isOct = s % 4 === 2 && stepBeats <= 0.25
      const accent = s % accentEvery === 0 ? 1.0 : 0.76
      const dur = stepBeats * beatSec * 0.86
      addSubNote(dst, st, dur, isOct ? fBase * 2 : fBase, gain * accent, drive, cutoffHz)
    }
  }
}

function addSubKick(dst, startSec, gain = 0.44, fStart = 128, fEnd = 40, dur = 0.22) {
  addStereo(dst, startSec, dur, 0, t => {
    const env = Math.exp(-t * 14) * Math.min(1, t / 0.0025)
    const ph = 2 * Math.PI * (fEnd * t + ((fStart - fEnd) / 36) * (1 - Math.exp(-t * 36)))
    const click = Math.exp(-t * 220) * 0.35 * Math.sin(2 * Math.PI * 1900 * t)
    return (Math.tanh(Math.sin(ph) * 1.45) * env + click) * gain
  })
}

function addSubBoom(dst, startSec, gain = 0.56, dur = 1.65, fStart = 96, fEnd = 34) {
  const rand = makePrng(Math.round(startSec * 1000) + 91)
  addStereo(dst, startSec, dur, 0, t => {
    const ph = 2 * Math.PI * (fEnd * t + ((fStart - fEnd) / 12) * (1 - Math.exp(-t * 12)))
    const sub = Math.sin(ph) * Math.exp(-t * 2.2)
    const grit = rand() * Math.exp(-t * 11) * 0.22
    const env = Math.min(1, t / 0.004)
    return Math.tanh((sub + grit) * 1.4) * env * gain
  })
}

function addBronzeGong(dst, startSec, rootHz = 73.42, gain = 0.28, dur = 3.2) {
  const partials = [
    [1.0, 1.0, 1.1],
    [1.47, 0.72, 1.4],
    [2.09, 0.55, 1.9],
    [2.86, 0.42, 2.5],
    [3.91, 0.30, 3.2],
    [5.18, 0.20, 4.1],
    [6.74, 0.14, 5.2],
  ]
  const rand = makePrng(Math.round(rootHz * 10) + 77)
  addStereo(dst, startSec, dur, 0, (t, u) => {
    const atk = Math.min(1, t / 0.014)
    const bloom = 0.65 + 0.35 * Math.sin(Math.min(Math.PI, t * 2.4))
    let s = 0
    for (let i = 0; i < partials.length; i++) {
      const [ratio, amp, damp] = partials[i]
      s += Math.sin(2 * Math.PI * rootHz * ratio * t + i * 0.4) * amp * Math.exp(-t * damp)
    }
    const wash = rand() * Math.exp(-t * 1.8) * 0.08 * (1 - u)
    return (s * 0.42 * bloom + wash) * atk * gain
  })
}

function addRiser(dst, startSec, durSec, f0 = 110, f1 = 1320, gain = 0.26) {
  const rand = makePrng(5150)
  const tmp = createStereo(durSec)
  let ph = 0
  addStereo(tmp, 0, durSec, 0, (t, u) => {
    const sweep = f0 * (f1 / f0) ** (u * u)
    ph += (2 * Math.PI * sweep) / SR
    const tone = Math.sin(ph * 0.5) * 0.45 + Math.sin(ph) * 0.3
    const air = rand() * 0.55
    const env = (u ** 1.8) * Math.min(1, (1 - u) * 35)
    return (tone * 0.4 + air * 0.6) * env * gain
  })
  const bpL = applyBiquad(tmp.L, 'bandpass', (f0 + f1) * 0.45, 0.9)
  const bpR = applyBiquad(tmp.R, 'bandpass', (f0 + f1) * 0.48, 0.9)
  const s = Math.max(0, Math.floor(startSec * SR))
  const n = Math.min(dst.L.length - s, bpL.length)
  for (let i = 0; i < n; i++) {
    dst.L[s + i] += bpL[i]
    dst.R[s + i] += bpR[i]
  }
}

function addBronzeDrone(dst, startSec, durSec, baseHz = 73.42, gain = 0.14) {
  const fade = Math.min(0.45, durSec * 0.2)
  let ph = 0
  addStereo(dst, startSec, durSec, 0, t => {
    const env = Math.min(1, t / fade) * Math.min(1, Math.max(0, (durSec - t) / fade))
    const mod = 1 + 0.002 * Math.sin(2 * Math.PI * 1.4 * t)
    ph += (2 * Math.PI * baseHz * mod) / SR
    const s =
      Math.sin(ph) * 0.55 +
      Math.sin(2 * Math.PI * baseHz * 1.997 * t) * 0.28 +
      Math.sin(2 * Math.PI * baseHz * 2.76 * t) * 0.14 +
      Math.sin(2 * Math.PI * baseHz * 4.02 * t) * 0.06
    return s * env * gain
  })
}

function glueCompress(L, R, { thresholdDb = -10, ratio = 2.6, attackMs = 8, releaseMs = 140, makeupDb = 2.0 } = {}) {
  const n = L.length
  const thresh = 10 ** (thresholdDb / 20)
  const atk = Math.exp(-1 / (SR * (attackMs / 1000)))
  const rel = Math.exp(-1 / (SR * (releaseMs / 1000)))
  const makeup = 10 ** (makeupDb / 20)
  let env = 0
  const outL = new Float32Array(n)
  const outR = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const peak = Math.max(Math.abs(L[i]), Math.abs(R[i]))
    env = peak > env ? atk * env + (1 - atk) * peak : rel * env + (1 - rel) * peak
    let g = 1
    if (env > thresh) {
      const overDb = 20 * Math.log10(env / thresh)
      const reducedDb = overDb / ratio
      g = 10 ** ((reducedDb - overDb) / 20)
    }
    outL[i] = L[i] * g * makeup
    outR[i] = R[i] * g * makeup
  }
  return { L: outL, R: outR }
}

async function renderLayered({
  score,
  tracks,
  reverbWet = 8,
  dspFn,
  tailVerb = { wet: 0.16, decay: 0.72, preDelayMs: 18, dampHz: 7800 },
  glue = {},
  loopSec = null,
  tmpPrefix,
}) {
  const duration = loopSec ? loopSec + 3.8 : score.totalSec
  const dls = await renderDls(
    {
      duration,
      sampleRate: SR,
      reverbWet,
      tracks,
      events: score.events,
    },
    tmpPrefix
  )
  const buf = createStereo(duration)
  mixInto(buf, dls, 1.0)
  if (dspFn) dspFn(buf)
  const reverbed = tailVerb ? applyReverb(buf.L, buf.R, tailVerb) : buf
  const glued = glueCompress(reverbed.L, reverbed.R, glue)
  if (loopSec) return wrapLoop(glued.L, glued.R, loopSec)
  return glued
}

// ── 1. bgm-menu (36.00s loop, 12 bars @ 80 BPM) ──────────────────────────────

async function composeMenu() {
  const loopSec = 36.0 // 12 bars @ 80 BPM = 48 beats * 0.75s
  const sb = new ScoreBuilder(80, loopSec)
  const chords = [
    [50, 57, 62, 65], // Dm
    [46, 53, 58, 62], // Bb
    [48, 55, 60, 64], // C
    [50, 57, 62, 65], // Dm
    [50, 57, 62, 65], // Dm
    [43, 50, 55, 58], // Gm
    [46, 53, 58, 62], // Bb
    [45, 52, 57, 60], // Am
    [46, 53, 58, 62], // Bb
    [48, 55, 60, 64], // C
    [43, 50, 55, 58], // Gm
    [45, 52, 57, 61], // A (dramatic dominant pull back to Dm)
  ]

  for (let b = 0; b < 12; b++) {
    const ch = chords[b]
    sb.noteBeat('cello', b * 4, 3.9, ch[0] - 12, b < 4 ? 72 : 84)
    if (b >= 4) sb.chordBeat('strings', b * 4, 3.9, ch, b >= 8 ? 84 : 70)
    if (b >= 8) sb.chordBeat('choir', b * 4, 3.85, [ch[1], ch[2], ch[3]], 66)

    // Koto sparse starry plucks across all 12 bars
    const kotoPtn = b % 2 === 0
      ? [62, 69, 74, 72, 69, 65, 69, 74]
      : [65, 72, 74, 77, 74, 72, 69, 67]
    for (let i = 0; i < 8; i++) {
      if (b < 4 && (i === 3 || i === 7)) continue
      sb.noteBeat('koto', b * 4 + i * 0.5, 1.1, kotoPtn[i], b < 4 ? 74 : 88)
    }

    // Ancient bells on key section pivots
    if (b === 0 || b === 4 || b === 8) {
      sb.noteBeat('bells', b * 4, 3.2, 62, 76)
      sb.noteBeat('bells', b * 4 + 2, 2.5, 69, 66)
    }
    if (b === 11) {
      sb.noteBeat('bells', b * 4 + 2, 2.5, 74, 78)
    }

    // B-section (bars 8..11) deep Taiko heartbeat build
    if (b >= 8) {
      const hits = [0, 1.5, 2.0, 3.5]
      for (const h of hits) sb.noteBeat('taiko', b * 4 + h, 0.7, 38, h === 0 ? 96 : 78)
      if (b === 11) {
        sb.noteBeat('taiko', b * 4 + 3.0, 0.4, 42, 86)
        sb.noteBeat('taiko', b * 4 + 3.75, 0.4, 45, 92)
      }
    }
  }

  // Expressive Shakuhachi phrases (bars 2..4 & 5..7)
  sb.melody('shakuhachi', 8, [
    [69, 1.5, 0.9, -0.2], [72, 0.5, 0.85], [74, 2.0, 1.0],
    [72, 1.0, 0.9], [69, 1.0, 0.85], [65, 2.0, 0.82, -0.15],
    [null, 0.5], [67, 1.5, 0.88], [69, 2.0, 0.95],
  ], 86)
  sb.melody('shakuhachi', 20, [
    [74, 1.5, 0.95, -0.22], [77, 0.5, 0.9], [81, 2.0, 1.0],
    [79, 1.0, 0.92], [77, 1.0, 0.88], [74, 2.0, 0.92],
    [72, 1.5, 0.88], [69, 0.5, 0.85], [67, 1.5, 0.84], [69, 0.5, 0.82],
  ], 92)

  // Noble French Horn theme in bars 8..11
  sb.melody('horn', 32, [
    [62, 1.5, 0.92], [65, 0.5, 0.88], [67, 2.0, 0.96],
    [69, 1.5, 0.98], [72, 0.5, 0.94], [74, 2.0, 1.04],
    [72, 1.5, 0.96], [69, 1.0, 0.90], [67, 1.5, 0.88],
    [69, 3.5, 0.98],
  ], 92)

  const tracks = makeTracks({ bass: false, shamisen: false, brass: false, tremolo: false })
  const { L, R } = await renderLayered({
    score: sb,
    tracks,
    reverbWet: 12,
    loopSec,
    tmpPrefix: 'menu',
    dspFn: buf => {
      addBronzeDrone(buf, 0, loopSec, 73.42, 0.11)
      addBronzeGong(buf, 0.02, 73.42, 0.16, 3.2)
      addBronzeGong(buf, sb.tBar(8), 73.42, 0.20, 3.2)
      for (let b = 8; b < 12; b++) {
        addSubPulsePattern(buf, b * 4, 1, sb.beatSec, 0.5, [26], 0.16, 1.4, 180, 2)
      }
    },
    tailVerb: { wet: 0.22, decay: 0.78, preDelayMs: 22, dampHz: 6800 },
    glue: { thresholdDb: -11, ratio: 2.2, makeupDb: 2.5 },
  })
  return { L, R, loop: true, bitrate: 96000, expectedSec: 36.0, targetRmsDb: -14.5, peakDb: -1.0, softDrive: 1.06 }
}

// ── 2. bgm-intro (11.50s one-shot aligned to INTRO = 10.0s) ──────────────────

async function composeIntro() {
  const totalSec = 11.50
  const sb = new ScoreBuilder(104, totalSec)

  // 0.00–2.70s: Bronze tripod awakening + guqin harmonics
  sb.arpeggio('harp', 0.15, 0.42, [50, 57, 62, 65, 69, 74], 76, 92, 1.6)
  sb.note('cello', 0.05, 2.75, 38, 86)
  sb.note('shakuhachi', 0.7, 1.9, 69, 82, -0.25)

  // 2.70–6.50s: 5 rising stele bells + accelerating Taiko roll + Koto/Shamisen cascade
  const steleTimes = [2.70, 3.45, 4.18, 4.88, 5.58]
  const steleNotes = [62, 65, 67, 69, 74] // D F G A D5
  for (let i = 0; i < steleTimes.length; i++) {
    const st = steleTimes[i]
    sb.note('bells', st, 2.2, steleNotes[i], 96 + i * 7)
    sb.note('koto', st + 0.02, 1.3, steleNotes[i], 102 + i * 5)
    sb.arpeggio('shamisen', st + 0.12, 0.09, [steleNotes[i] - 12, steleNotes[i], steleNotes[i] + 7], 84, 102, 0.45)
  }
  // Accelerating Taiko roll from 2.70s -> 6.50s
  let rollT = 2.70
  let step = 0.28
  while (rollT < 6.45) {
    const u = (rollT - 2.70) / 3.80
    sb.note('taiko', rollT, 0.25, 38 + Math.round(u * 7), 66 + u * 54)
    rollT += step
    step = Math.max(0.085, step * 0.915)
  }

  // 6.50–10.00s: Ascend — Horns, Brass, Strings, Choir & War-Drums surging to 10.0s
  const ascendChords = [
    [6.50, 1.15, [46, 53, 58, 62]], // Bb
    [7.65, 1.15, [48, 55, 60, 64]], // C
    [8.80, 1.20, [45, 52, 57, 64]], // A/E tension
  ]
  for (const [t0, dur, ch] of ascendChords) {
    for (const n of ch) {
      sb.note('strings', t0, dur + 0.15, n, 108)
      sb.note('tremolo', t0, dur + 0.15, n + 12, 102)
    }
    sb.note('horn', t0, dur, ch[1] + 12, 114)
    sb.note('brass', t0, dur, ch[2], 112)
    sb.note('choir', t0, dur + 0.15, ch[3], 104)
  }
  // Urgent ascending horn & brass fanfare motif
  sb.note('horn', 6.50, 0.55, 62, 112)
  sb.note('horn', 7.05, 0.60, 65, 115)
  sb.note('horn', 7.65, 0.55, 67, 118)
  sb.note('horn', 8.20, 0.60, 69, 120)
  sb.note('horn', 8.80, 0.55, 72, 122)
  sb.note('horn', 9.35, 0.62, 73, 125)

  // Urgent 16th-ish war drums & snare crescendo 6.50..9.95
  for (let i = 0; i < 16; i++) {
    const t = 6.50 + i * (3.42 / 16)
    const u = i / 15
    sb.note('taiko', t, 0.28, i % 2 === 0 ? 36 : 43, 94 + u * 30)
    sb.note('perc', t, 0.15, i % 4 === 0 ? 36 : 38, 82 + u * 38)
  }
  // Reverse cymbal swell into 10.00s
  sb.note('bells', 8.80, 1.15, 74, 92)

  // 10.000s EXACT: Launch impact! Timpani + Taiko + Brass + Gong + Koto power sweep
  sb.note('timpani', 10.00, 1.4, 38, 127)
  sb.note('taiko', 10.00, 1.3, 35, 127)
  sb.note('perc', 10.00, 1.4, 57, 124) // Crash 2
  sb.note('perc', 10.00, 1.4, 52, 118) // China
  for (const n of [50, 57, 62, 69, 74]) {
    sb.note('brass', 10.00, 1.45, n, 122)
    sb.note('strings', 10.00, 1.45, n, 112)
  }
  sb.note('choir', 10.00, 1.45, 74, 116)
  sb.arpeggio('koto', 10.00, 0.045, [50, 57, 62, 65, 69, 74, 81, 86], 112, 124, 1.1)

  const tracks = makeTracks({ bass: false })
  const { L, R } = await renderLayered({
    score: sb,
    tracks,
    reverbWet: 10,
    tmpPrefix: 'intro',
    dspFn: buf => {
      addBronzeDrone(buf, 0, 3.2, 73.42, 0.16)
      addBronzeGong(buf, 0.02, 73.42, 0.24, 2.8)
      for (let i = 0; i < steleTimes.length; i++) {
        addBronzeGong(buf, steleTimes[i], hz(steleNotes[i]) * 0.5, 0.12, 1.2)
      }
      // Driving sub-bass ramp 6.50..9.95
      for (let i = 0; i < 14; i++) {
        const t = 6.50 + i * 0.25
        addSubNote(buf, t, 0.22, hz(i < 5 ? 34 : i < 10 ? 36 : 33), 0.22 + i * 0.008, 2.1, 340)
        if (i % 2 === 0) addSubKick(buf, t, 0.36)
      }
      addRiser(buf, 6.45, 3.55, 115, 2100, 0.34)
      addSubBoom(buf, 10.00, 0.68, 1.48, 115, 36)
      addBronzeGong(buf, 10.00, 73.42, 0.36, 1.48)
    },
    tailVerb: { wet: 0.18, decay: 0.72, preDelayMs: 18, dampHz: 8000 },
    glue: { thresholdDb: -12, ratio: 3.0, makeupDb: 4.5 },
  })
  return { L, R, loop: false, bitrate: 96000, expectedSec: 11.5, targetRmsDb: -13.6, peakDb: -0.9, softDrive: 1.05 }
}

// ── 3. bgm-road (40.00s loop, 20 bars @ 120 BPM) ─────────────────────────────

async function composeRoad() {
  const loopSec = 40.0 // 20 bars @ 120 BPM = 80 beats * 0.50s
  const sb = new ScoreBuilder(120, loopSec)
  // 20 bars: [0..3 intro drive] [4..11 verse A] [12..19 chorus B]
  const roots = [38, 38, 34, 36, 38, 34, 36, 33, 38, 34, 31, 33, 38, 34, 36, 38, 34, 36, 31, 33]
  const chords = roots.map(r => {
    if (r === 38) return [50, 57, 62, 65] // Dm
    if (r === 34) return [46, 53, 58, 62] // Bb
    if (r === 36) return [48, 55, 60, 64] // C
    if (r === 31) return [43, 50, 55, 58] // Gm
    return [45, 52, 57, 60] // Am
  })

  for (let b = 0; b < 20; b++) {
    const ch = chords[b]
    const r = roots[b]
    const beat0 = b * 4

    // Tight 8th-note driving synth bass reinforcement
    sb.ostinato('bass', beat0, 4, 0.5, [r, r, r + 12, r, r, r + 7, r, r + 12], [108, 86, 98, 86, 104, 88, 94, 100])

    // Taiko + Perc energetic driving groove
    sb.noteBeat('taiko', beat0, 0.45, 36, 118)
    sb.noteBeat('taiko', beat0 + 1.0, 0.4, 42, 92)
    sb.noteBeat('taiko', beat0 + 1.5, 0.35, 38, 102)
    sb.noteBeat('taiko', beat0 + 2.0, 0.45, 36, 114)
    sb.noteBeat('taiko', beat0 + 3.0, 0.4, 42, 98)
    if (b % 4 === 3) {
      // Heroic tom/taiko fill every 4 bars
      sb.noteBeat('taiko', beat0 + 3.25, 0.22, 43, 102)
      sb.noteBeat('taiko', beat0 + 3.50, 0.22, 45, 110)
      sb.noteBeat('taiko', beat0 + 3.75, 0.22, 48, 118)
      sb.noteBeat('perc', beat0 + 3.5, 0.22, 45, 105)
      sb.noteBeat('perc', beat0 + 3.75, 0.22, 41, 114)
    } else {
      sb.noteBeat('taiko', beat0 + 3.5, 0.35, 45, 96)
    }

    sb.noteBeat('perc', beat0, 0.25, 36, 110)
    sb.noteBeat('perc', beat0 + 1.0, 0.25, 38, 104)
    sb.noteBeat('perc', beat0 + 2.0, 0.25, 36, 108)
    sb.noteBeat('perc', beat0 + 3.0, 0.25, 38, 108)
    if (b === 0 || b === 4 || b === 12 || b === 16) {
      sb.noteBeat('perc', beat0, 1.8, 49, 110)
    }

    // Syncopated Pipa/Shamisen + Koto interlocking riff
    const ptn = [ch[2], ch[3], ch[2], ch[1], ch[2], ch[3], ch[2] + 5, ch[3]]
    sb.ostinato('shamisen', beat0, 4, 0.5, ptn, [104, 82, 96, 80, 102, 84, 98, 86])
    if (b >= 4) {
      const kotoPtn = [ch[2] + 12, null, ch[3] + 12, ch[2] + 12, null, ch[1] + 12, ch[2] + 12, ch[3] + 12]
      sb.ostinato('koto', beat0, 4, 0.5, kotoPtn, [104, 80, 96, 92, 80, 94, 100, 92])
    }

    // Strings & Tremolo energy build
    if (b >= 4) sb.chordBeat('strings', beat0, 3.88, ch, b >= 12 ? 96 : 78)
    if (b >= 12) sb.chordBeat('tremolo', beat0, 3.88, ch.map(n => n + 12), 86)
    if (b === 12 || b === 16) sb.noteBeat('bells', beat0, 2.5, 74, 98)
  }

  // Verse A (bars 4..11): Soaring Shakuhachi heroic theme
  sb.melody('shakuhachi', 16, [
    [74, 1.5, 1.0, -0.18], [77, 0.5, 0.94], [79, 1.0, 0.96], [81, 1.0, 1.0],
    [79, 1.5, 0.95], [77, 0.5, 0.90], [74, 2.0, 0.96],
    [72, 1.0, 0.92], [74, 1.0, 0.96], [77, 1.0, 0.98], [79, 1.0, 1.0],
    [81, 3.5, 1.05], [null, 0.5],
    [86, 1.5, 1.05, -0.15], [84, 0.5, 0.96], [81, 1.0, 0.98], [79, 1.0, 0.96],
    [77, 1.5, 0.95], [74, 0.5, 0.90], [72, 2.0, 0.92],
    [69, 1.0, 0.90], [72, 1.0, 0.94], [74, 1.5, 0.98], [72, 0.5, 0.92],
    [69, 3.5, 0.94],
  ], 100)

  // Chorus B (bars 12..19): French Horns + Brass blazing unison/octave anthem!
  const chorusLead = [
    [62, 1.5, 1.02], [65, 0.5, 0.96], [69, 1.5, 1.05], [67, 0.5, 0.98],
    [65, 1.0, 0.96], [67, 1.0, 0.98], [69, 2.0, 1.04],
    [72, 1.5, 1.04], [69, 0.5, 0.98], [67, 1.0, 0.96], [65, 1.0, 0.95],
    [69, 3.5, 1.08], [null, 0.5],
    [74, 1.5, 1.08], [72, 0.5, 1.00], [69, 1.5, 1.04], [67, 0.5, 0.98],
    [69, 1.0, 1.00], [72, 1.0, 1.04], [74, 2.0, 1.10],
    [77, 1.5, 1.08], [76, 0.5, 1.02], [74, 1.0, 1.05], [72, 1.0, 1.00],
    [69, 3.5, 1.06],
  ]
  sb.melody('horn', 48, chorusLead, 106)
  sb.melody('brass', 48, chorusLead.map(([m, d, v]) => [m == null ? null : m, d, v * 0.96]), 102)

  const tracks = makeTracks({ choir: false, cello: false, harp: false })
  const { L, R } = await renderLayered({
    score: sb,
    tracks,
    reverbWet: 8,
    loopSec,
    tmpPrefix: 'road',
    dspFn: buf => {
      addSubPulsePattern(buf, 0, 20, sb.beatSec, 0.5, roots.map(r => r - 12), 0.25, 1.9, 260, 2)
      for (let b = 0; b < 20; b++) {
        addSubKick(buf, sb.tBar(b, 0), 0.42)
        addSubKick(buf, sb.tBar(b, 2), 0.40)
        if (b >= 12) addSubKick(buf, sb.tBar(b, 3.5), 0.32)
      }
      addBronzeGong(buf, sb.tBar(12), 73.42, 0.26, 3.0)
      addRiser(buf, sb.tBar(11, 2), 1.0, 180, 1600, 0.20)
    },
    tailVerb: { wet: 0.16, decay: 0.70, preDelayMs: 16, dampHz: 8200 },
    glue: { thresholdDb: -10, ratio: 2.8, makeupDb: 2.8 },
  })
  return { L, R, loop: true, bitrate: 112000, expectedSec: 40.0, targetRmsDb: -13.2, peakDb: -1.0, softDrive: 1.12 }
}

// ── 4. bgm-abyss (40.00s loop, 18 bars @ 108 BPM, D Phrygian!) ───────────────

async function composeAbyss() {
  const loopSec = 40.0 // 18 bars @ 108 BPM = 72 beats * (60/108) = 40.000s EXACT
  const sb = new ScoreBuilder(108, loopSec)
  // D Phrygian roots: D2(38), Eb2(39!), C2(36), Bb1(34), A1(33)
  const roots = [38, 39, 38, 36, 38, 39, 34, 33, 38, 39, 36, 34, 38, 39, 31, 33, 39, 33]
  const chords = roots.map(r => {
    if (r === 38) return [50, 57, 62, 65] // Dm
    if (r === 39) return [51, 55, 58, 63] // Eb (Phrygian bII!)
    if (r === 36) return [48, 55, 60, 63] // Cm
    if (r === 34) return [46, 53, 58, 62] // Bb
    if (r === 31) return [43, 50, 55, 58] // Gm
    return [45, 51, 57, 61] // A7b5/b9 tension
  })

  for (let b = 0; b < 18; b++) {
    const beat0 = b * 4
    const r = roots[b]
    const ch = chords[b]

    // Heavy distorted bass offbeats & chugs
    sb.ostinato('bass', beat0, 4, 0.5, [r, r, r + 1, r, r, r + 7, r, r + 12], [116, 94, 110, 92, 114, 96, 108, 100])

    // Offbeat war drums: brutal syncopated Taiko + heavy snare on 3 + tom stabs
    sb.noteBeat('taiko', beat0, 0.5, 34, 124)
    sb.noteBeat('taiko', beat0 + 1.5, 0.45, 38, 116)
    sb.noteBeat('taiko', beat0 + 2.5, 0.45, 34, 120)
    sb.noteBeat('taiko', beat0 + 3.5, 0.35, 42, 110)
    sb.noteBeat('perc', beat0, 0.3, 36, 114)
    sb.noteBeat('perc', beat0 + 2.0, 0.3, 38, 118)
    if (b % 3 === 2) {
      sb.noteBeat('perc', beat0 + 3.0, 0.2, 45, 108)
      sb.noteBeat('perc', beat0 + 3.33, 0.2, 41, 114)
      sb.noteBeat('perc', beat0 + 3.66, 0.2, 52, 116)
    }

    // Fast dark Pipa 16th-note Phrygian ostinato (D-Eb-F-G-A-Eb-D-C)
    const phrygPtn = [ch[0] + 12, ch[1] + 12, ch[2] + 12, ch[3] + 12, ch[2] + 12, ch[1] + 12]
    for (let s = 0; s < 16; s++) {
      if (b < 2 && s % 2 === 1) continue
      const n = phrygPtn[s % phrygPtn.length]
      sb.noteBeat('shamisen', beat0 + s * 0.25, 0.22, n, s % 4 === 0 ? 112 : 84)
    }

    // Tremolo strings & dark low brass pads
    sb.chordBeat('tremolo', beat0, 3.88, ch, b >= 12 ? 102 : 84)
    if (b % 2 === 0) sb.noteBeat('brass', beat0, 3.8, r, 110)
    if (b >= 12) sb.chordBeat('choir', beat0, 3.88, [ch[0], ch[1], ch[3]], 96)
    if (b === 0 || b === 8 || b === 12) sb.noteBeat('bells', beat0, 2.8, r === 39 ? 63 : 62, 106)
  }

  // Eerie Phrygian horn & brass theme (bars 4..11)
  sb.melody('horn', 16, [
    [62, 1.5, 1.0], [63, 1.5, 1.08], [62, 1.0, 0.95],
    [60, 1.5, 0.96], [58, 1.5, 0.98], [57, 1.0, 0.94],
    [62, 1.5, 1.02], [65, 1.0, 1.05], [63, 1.5, 1.08],
    [62, 3.5, 1.0], [null, 0.5],
    [69, 1.5, 1.04], [70, 1.5, 1.08], [69, 1.0, 1.0],
    [67, 1.5, 0.98], [63, 1.5, 1.08], [62, 1.0, 0.96],
    [63, 2.0, 1.08], [61, 2.0, 1.04],
    [62, 3.5, 1.0],
  ], 102)

  // Bars 12..17 crushing full-brass & shakuhachi abyss climax
  sb.melody('brass', 48, [
    [50, 2.0, 1.12], [51, 2.0, 1.18],
    [50, 2.0, 1.10], [48, 2.0, 1.08],
    [50, 1.5, 1.14], [53, 1.5, 1.16], [51, 1.0, 1.12],
    [50, 2.0, 1.12], [45, 2.0, 1.15],
    [51, 2.0, 1.18], [53, 1.0, 1.14], [55, 1.0, 1.16],
    [57, 3.5, 1.20],
  ], 108)
  sb.melody('shakuhachi', 52, [
    [74, 2.0, 0.95, -0.35], [75, 2.0, 1.05, -0.25],
    [74, 2.0, 0.98], [72, 2.0, 0.92, -0.3],
    [75, 2.0, 1.06, -0.2], [74, 1.5, 0.96], [69, 2.5, 0.92, -0.35],
  ], 96)

  const tracks = makeTracks({ koto: false, cello: false, harp: false })
  const { L, R } = await renderLayered({
    score: sb,
    tracks,
    reverbWet: 9,
    loopSec,
    tmpPrefix: 'abyss',
    dspFn: buf => {
      // Heavy gritty distorted sub-bass pulse
      addSubPulsePattern(buf, 0, 18, sb.beatSec, 0.5, roots.map(r => r - 12), 0.28, 3.1, 460, 2)
      for (let b = 0; b < 18; b++) {
        addSubKick(buf, sb.tBar(b, 0), 0.48, 118, 36, 0.26)
        addSubKick(buf, sb.tBar(b, 1.5), 0.40, 108, 36, 0.22)
        addSubKick(buf, sb.tBar(b, 2.5), 0.44, 112, 36, 0.24)
      }
      addBronzeGong(buf, sb.tBar(0), 73.42, 0.30, 3.2)
      addBronzeGong(buf, sb.tBar(12), 77.78, 0.32, 3.2) // Eb gong clash!
      addRiser(buf, sb.tBar(11, 1.5), 1.35, 95, 1100, 0.24)
    },
    tailVerb: { wet: 0.18, decay: 0.74, preDelayMs: 20, dampHz: 7000 },
    glue: { thresholdDb: -10, ratio: 3.0, makeupDb: 2.6 },
  })
  return { L, R, loop: true, bitrate: 112000, expectedSec: 40.0, targetRmsDb: -13.5, peakDb: -1.0, softDrive: 1.12 }
}

// ── 5. bgm-gate (36.36s loop, 20 bars @ 132 BPM) ─────────────────────────────

async function composeGate() {
  const loopSec = (20 * 4 * 60) / 132 // 36.363636s
  const sb = new ScoreBuilder(132, loopSec)
  // 20 bars: D minor escalating into F / Bb / C heroic climax
  const roots = [38, 38, 34, 36, 38, 34, 36, 33, 41, 36, 38, 34, 36, 41, 34, 36, 38, 34, 36, 33]
  const chords = roots.map(r => {
    if (r === 38) return [50, 57, 62, 65] // Dm
    if (r === 34) return [46, 53, 58, 62] // Bb
    if (r === 36) return [48, 55, 60, 64] // C
    if (r === 41) return [53, 57, 60, 65] // F major triumph lift!
    return [45, 52, 57, 61] // A major drive
  })

  for (let b = 0; b < 20; b++) {
    const beat0 = b * 4
    const r = roots[b]
    const ch = chords[b]

    // Relentless 16th-note driving synth bass + double war-drum battery
    for (let s = 0; s < 16; s++) {
      const n = s % 4 === 2 ? r + 12 : r
      sb.noteBeat('bass', beat0 + s * 0.25, 0.20, n, s % 4 === 0 ? 116 : s % 2 === 0 ? 96 : 82)
      if (s % 2 === 0) {
        sb.noteBeat('taiko', beat0 + s * 0.25, 0.25, s % 4 === 0 ? 35 : 42, s % 4 === 0 ? 122 : 94)
      }
    }
    sb.noteBeat('perc', beat0, 0.2, 36, 118)
    sb.noteBeat('perc', beat0 + 1.0, 0.2, 38, 116)
    sb.noteBeat('perc', beat0 + 2.0, 0.2, 36, 116)
    sb.noteBeat('perc', beat0 + 3.0, 0.2, 38, 118)
    sb.noteBeat('perc', beat0 + 3.5, 0.18, 36, 108)
    if (b % 2 === 0) sb.noteBeat('perc', beat0, 1.6, 49, 108)
    if (b === 12 || b === 16 || b === 19) sb.noteBeat('perc', beat0, 2.0, 57, 120)

    // Blazing Pipa + Koto 16th-note interlocking cascades
    const arps = [ch[0] + 12, ch[1] + 12, ch[2] + 12, ch[3] + 12]
    for (let s = 0; s < 16; s++) {
      sb.noteBeat('shamisen', beat0 + s * 0.25, 0.22, arps[s % 4], s % 4 === 0 ? 112 : 86)
      if (s % 2 === 0) sb.noteBeat('koto', beat0 + s * 0.25, 0.4, arps[(s / 2) % 4] + 12, 104)
    }

    sb.chordBeat('strings', beat0, 3.88, ch, 98)
    sb.chordBeat('tremolo', beat0, 3.88, ch.map(n => n + 12), b >= 8 ? 96 : 78)
    sb.chordBeat('choir', beat0, 3.88, [ch[1], ch[2], ch[3]], b >= 12 ? 104 : 84)
    if (b % 2 === 0) {
      sb.noteBeat('bells', beat0, 1.8, ch[2] + 12, 108)
      sb.noteBeat('bells', beat0 + 2.0, 1.6, ch[3] + 12, 104)
    }
  }

  // Heroic battle theme in Horns & Brass (bars 4..19)
  const theme = [
    [69, 1.0, 1.05], [72, 1.0, 1.05], [74, 1.5, 1.12], [72, 0.5, 1.0],
    [70, 1.0, 1.04], [69, 1.0, 1.02], [67, 2.0, 1.06],
    [65, 1.0, 1.02], [67, 1.0, 1.04], [69, 1.5, 1.10], [72, 0.5, 1.02],
    [76, 3.5, 1.14], [null, 0.5],
    // F major heroic lift! (bars 8..11)
    [77, 1.5, 1.14], [76, 0.5, 1.04], [72, 1.5, 1.08], [69, 0.5, 1.02],
    [72, 1.0, 1.06], [74, 1.0, 1.08], [76, 2.0, 1.14],
    [74, 1.5, 1.12], [72, 0.5, 1.04], [69, 1.0, 1.05], [67, 1.0, 1.02],
    [70, 3.5, 1.12], [null, 0.5],
    // Full gate climax (bars 12..19)
    [72, 1.5, 1.12], [74, 0.5, 1.06], [77, 1.5, 1.16], [76, 0.5, 1.06],
    [74, 1.0, 1.08], [72, 1.0, 1.06], [74, 2.0, 1.14],
    [77, 1.5, 1.16], [79, 0.5, 1.10], [81, 2.0, 1.20],
    [79, 1.0, 1.12], [77, 1.0, 1.10], [76, 2.0, 1.14],
    [74, 1.5, 1.18], [72, 0.5, 1.08], [69, 1.0, 1.06], [72, 1.0, 1.08],
    [74, 2.0, 1.20], [77, 2.0, 1.18],
    [76, 1.5, 1.14], [74, 0.5, 1.08], [72, 1.0, 1.06], [69, 1.0, 1.06],
    [69, 3.5, 1.16],
  ]
  sb.melody('horn', 16, theme, 106)
  sb.melody('brass', 16, theme.map(([m, d, v]) => [m == null ? null : m - 12, d, v]), 108)

  const tracks = makeTracks({ shakuhachi: false, cello: false, harp: false })
  const { L, R } = await renderLayered({
    score: sb,
    tracks,
    reverbWet: 8,
    loopSec,
    tmpPrefix: 'gate',
    dspFn: buf => {
      // Relentless 16th-note Sub-Bass engine!
      addSubPulsePattern(buf, 0, 20, sb.beatSec, 0.25, roots.map(r => r - 12), 0.24, 2.2, 340, 4)
      for (let b = 0; b < 20; b++) {
        for (let beat = 0; beat < 4; beat++) {
          addSubKick(buf, sb.tBar(b, beat), 0.42)
        }
        addSubKick(buf, sb.tBar(b, 3.5), 0.36)
      }
      addBronzeGong(buf, sb.tBar(0), 73.42, 0.28, 3.0)
      addBronzeGong(buf, sb.tBar(12), 87.31, 0.28, 3.0)
      addBronzeGong(buf, sb.tBar(16), 73.42, 0.30, 3.0)
    },
    tailVerb: { wet: 0.15, decay: 0.68, preDelayMs: 14, dampHz: 8500 },
    glue: { thresholdDb: -10, ratio: 3.0, makeupDb: 2.5 },
  })
  return { L, R, loop: true, bitrate: 112000, expectedSec: 36.36, targetRmsDb: -13.4, peakDb: -1.0, softDrive: 1.12 }
}

// ── 6. bgm-dragon (18.00s loop, 12 bars @ 160 BPM; bars 1–3 = EXACT 4.50s!) ───

async function composeDragon() {
  const loopSec = 18.0 // 12 bars @ 160 BPM: 1 bar = 1.50s, bars 1-3 = 4.50s EXACT
  const sb = new ScoreBuilder(160, loopSec)

  // Bars 0..2 (0.00s..4.50s): HALF-TIME REVEAL THUNDER
  const revealChords = [
    [0, 4, [50, 57, 62, 65]], // Bar 0: Dm
    [4, 4, [46, 53, 58, 62]], // Bar 1: Bb/D
    [8, 4, [45, 52, 57, 61]], // Bar 2: A tension
  ]
  for (const [b0, len, ch] of revealChords) {
    sb.chordBeat('brass', b0, len - 0.08, ch, 124)
    sb.chordBeat('brass', b0, len - 0.08, [38, 45], 124)
    sb.chordBeat('horn', b0, len - 0.08, [ch[1], ch[2], ch[3]], 120)
    sb.chordBeat('choir', b0, len - 0.08, [ch[1], ch[2], ch[3] + 12], 116)
    sb.chordBeat('strings', b0, len - 0.08, ch, 112)
  }
  // Colossal half-time Taiko & Timpani hits in bars 0..2 + surging roll into bar 3 (4.50s)
  const revealDrums = [0, 1.5, 3.0, 4.0, 5.5, 7.0, 8.0, 9.5, 10.5, 11.0, 11.25, 11.5, 11.75]
  for (const bt of revealDrums) {
    sb.noteBeat('taiko', bt, 0.55, 33, 126)
    sb.noteBeat('timpani', bt, 0.65, 38, 122)
    sb.noteBeat('perc', bt, 0.4, bt === 0 || bt === 4 || bt === 8 ? 57 : 36, 122)
  }
  sb.noteBeat('bells', 0, 2.2, 62, 118)
  sb.noteBeat('bells', 4, 2.2, 65, 118)
  sb.noteBeat('bells', 8, 2.2, 69, 122)

  // Bars 3..11 (4.50s..18.00s): 160 BPM DOUBLE-TAIKO & PIPA BLITZ!
  const blitzRoots = [38, 34, 36, 38, 34, 36, 31, 33, 38] // 9 bars (bars 3..11)
  const blitzChords = blitzRoots.map(r => {
    if (r === 38) return [50, 57, 62, 65]
    if (r === 34) return [46, 53, 58, 62]
    if (r === 36) return [48, 55, 60, 64]
    if (r === 31) return [43, 50, 55, 58]
    return [45, 52, 57, 61]
  })
  for (let i = 0; i < 9; i++) {
    const b = i + 3
    const beat0 = b * 4
    const r = blitzRoots[i]
    const ch = blitzChords[i]

    // 16th-note double-taiko & synth bass blitz
    for (let s = 0; s < 16; s++) {
      sb.noteBeat('bass', beat0 + s * 0.25, 0.20, s % 4 === 2 ? r + 12 : r, s % 4 === 0 ? 120 : 94)
      if (s % 2 === 0) sb.noteBeat('taiko', beat0 + s * 0.25, 0.22, s % 4 === 0 ? 34 : 41, s % 4 === 0 ? 125 : 98)
      // Relentless shredding Pipa 16ths!
      const pNotes = [ch[0] + 12, ch[2] + 12, ch[3] + 12, ch[2] + 12]
      sb.noteBeat('shamisen', beat0 + s * 0.25, 0.21, pNotes[s % 4], s % 4 === 0 ? 116 : 90)
      if (s % 2 === 0) sb.noteBeat('koto', beat0 + s * 0.25, 0.35, pNotes[(s / 2) % 4] + 12, 108)
    }

    sb.noteBeat('perc', beat0, 0.2, 36, 122)
    sb.noteBeat('perc', beat0 + 1, 0.2, 38, 120)
    sb.noteBeat('perc', beat0 + 2, 0.2, 36, 122)
    sb.noteBeat('perc', beat0 + 3, 0.2, 38, 122)
    if (i === 0 || i === 4 || i === 8) sb.noteBeat('perc', beat0, 1.5, 57, 124)
    if (i === 8) {
      sb.noteBeat('perc', beat0 + 3.25, 0.18, 45, 114)
      sb.noteBeat('perc', beat0 + 3.5, 0.18, 41, 120)
      sb.noteBeat('perc', beat0 + 3.75, 0.18, 52, 122)
    }

    sb.chordBeat('tremolo', beat0, 3.88, ch.map(n => n + 12), 102)
    sb.chordBeat('choir', beat0, 3.88, [ch[1], ch[2], ch[3]], 104)
  }

  // Dragon war-horn & brass blitz melody across bars 3..11 (beats 12..47)
  const dragonLead = [
    [62, 1.5, 1.12], [69, 0.5, 1.06], [70, 1.0, 1.14], [69, 1.0, 1.08],
    [67, 1.5, 1.06], [65, 0.5, 1.04], [67, 1.0, 1.08], [69, 1.0, 1.10],
    [72, 1.5, 1.14], [74, 0.5, 1.10], [72, 1.0, 1.12], [69, 1.0, 1.08],
    [74, 3.5, 1.20], [null, 0.5],
    [77, 1.5, 1.18], [76, 0.5, 1.12], [74, 1.0, 1.14], [72, 1.0, 1.10],
    [70, 1.5, 1.12], [69, 0.5, 1.08], [67, 1.0, 1.10], [65, 1.0, 1.08],
    [69, 2.0, 1.16], [70, 1.0, 1.14], [72, 1.0, 1.16],
    [73, 2.0, 1.18], [76, 2.0, 1.20],
    [74, 3.5, 1.22],
  ]
  sb.melody('brass', 12, dragonLead, 110)
  sb.melody('horn', 12, dragonLead.map(([m, d, v]) => [m == null ? null : m + 12, d, v * 0.96]), 104)

  const tracks = makeTracks({ shakuhachi: false, cello: false, harp: false })
  const { L, R } = await renderLayered({
    score: sb,
    tracks,
    reverbWet: 8,
    loopSec,
    tmpPrefix: 'dragon',
    dspFn: buf => {
      // Reveal colossal sub booms at 0s, 1.5s, 3.0s + soaring riser 2.8s -> 4.50s
      addSubBoom(buf, 0.00, 0.60, 1.45, 96, 35)
      addSubBoom(buf, 1.50, 0.54, 1.35, 92, 35)
      addSubBoom(buf, 3.00, 0.56, 1.30, 92, 35)
      addBronzeGong(buf, 0.02, 73.42, 0.34, 3.2)
      addRiser(buf, 2.80, 1.70, 120, 2200, 0.36)

      // 4.500s DROP!
      addSubBoom(buf, 4.50, 0.65, 1.2, 115, 36)
      addBronzeGong(buf, 4.50, 73.42, 0.36, 3.0)
      addSubPulsePattern(buf, 12, 9, sb.beatSec, 0.25, blitzRoots.map(r => r - 12), 0.27, 2.4, 380, 4)
      for (let b = 3; b < 12; b++) {
        for (let bt = 0; bt < 4; bt++) addSubKick(buf, sb.tBar(b, bt), 0.44)
        addSubKick(buf, sb.tBar(b, 3.5), 0.36)
      }
    },
    tailVerb: { wet: 0.16, decay: 0.68, preDelayMs: 14, dampHz: 8600 },
    glue: { thresholdDb: -10, ratio: 3.2, makeupDb: 2.4 },
  })
  return { L, R, loop: true, bitrate: 112000, expectedSec: 18.0, targetRmsDb: -13.5, peakDb: -1.0, softDrive: 1.10 }
}

// ── 7. bgm-arrival (13.50s one-shot: LANDING=5.0s, dawn=8.0s, handoff=11.6s) ─

async function composeArrival() {
  const totalSec = 13.50
  const sb = new ScoreBuilder(84, totalSec)

  // 0.00–5.00s: Majestic descending Strings & Choir through celestial veil (Dm -> Bb -> C -> Asus4)
  const desc = [
    [0.00, 1.65, [50, 57, 62, 65], 74],
    [1.65, 1.65, [46, 53, 58, 62], 72],
    [3.30, 1.70, [48, 55, 60, 64], 76],
  ]
  for (const [t0, dur, ch, lead] of desc) {
    for (const n of ch) sb.note('strings', t0, dur + 0.2, n, 102)
    sb.note('choir', t0, dur + 0.2, ch[2], 102)
    sb.note('choir', t0, dur + 0.2, ch[3], 98)
    sb.note('horn', t0, dur, lead, 106)
    sb.arpeggio('harp', t0 + 0.1, 0.18, [ch[0] + 12, ch[1] + 12, ch[2] + 12, ch[3] + 12], 82, 98, 1.4)
  }
  // Timpani roll 3.80 -> 4.95 into LANDING
  for (let i = 0; i < 9; i++) {
    sb.note('timpani', 3.80 + i * 0.13, 0.3, 38, 72 + i * 6)
  }

  // 5.000s EXACT (LANDING): Deep Temple Bell + Timpani + Luminous D MAJOR Resolution! (F#!)
  sb.note('bells', 5.00, 4.2, 62, 122)
  sb.note('bells', 5.00, 4.2, 74, 114)
  sb.note('timpani', 5.00, 2.5, 38, 124)
  sb.note('perc', 5.00, 2.5, 57, 102) // Gentle luminous crash wash

  const dMajChords = [
    [5.00, 3.00, [50, 57, 62, 66]], // D major (F#4 = 66!)
    [8.00, 2.60, [43, 50, 55, 59]], // G major (dawn sunrise!)
    [10.60, 2.85, [50, 57, 62, 66]], // D major radiant resolve handing smoothly to bgm-summit
  ]
  for (const [t0, dur, ch] of dMajChords) {
    for (const n of ch) sb.note('strings', t0, dur + 0.2, n, 100)
    sb.note('choir', t0, dur + 0.2, ch[2], 92)
    sb.note('choir', t0, dur + 0.2, ch[3], 94)
  }
  // Noble French Horn triumph into calm
  sb.note('horn', 5.00, 1.5, 69, 108)
  sb.note('horn', 6.50, 1.5, 74, 104)
  sb.note('horn', 8.00, 2.4, 71, 96) // B4
  sb.note('horn', 10.60, 2.7, 69, 88) // A4

  // 8.00–12.50s (dawn): Sparkling D-major Koto cascades & serene Shakuhachi dawn call
  sb.arpeggio('koto', 5.45, 0.22, [62, 66, 69, 74, 78, 81], 88, 102, 1.6)
  sb.arpeggio('koto', 8.00, 0.16, [55, 62, 67, 71, 74, 79, 83, 86], 90, 110, 1.8)
  sb.arpeggio('koto', 9.60, 0.18, [62, 66, 69, 74, 78, 81, 86], 88, 106, 1.8)
  sb.arpeggio('harp', 11.10, 0.20, [62, 66, 69, 74, 78, 81], 84, 96, 2.0)

  sb.note('shakuhachi', 8.20, 1.8, 74, 90, -0.18)
  sb.note('shakuhachi', 10.10, 1.4, 78, 86) // F#5
  sb.note('shakuhachi', 11.60, 1.75, 74, 82)

  const tracks = makeTracks({ bass: false, taiko: false, shamisen: false, brass: false, tremolo: false })
  const { L, R } = await renderLayered({
    score: sb,
    tracks,
    reverbWet: 14,
    tmpPrefix: 'arrival',
    dspFn: buf => {
      addRiser(buf, 3.30, 1.70, 140, 1800, 0.24)
      addSubBoom(buf, 5.00, 0.56, 2.4, 92, 36.71) // D1 sub landing!
      addBronzeGong(buf, 5.00, 73.42, 0.34, 3.6)
      // Gentle warm D-major sub pedal 5.0..13.5s
      addSubNote(buf, 5.00, 3.00, 73.42, 0.18, 1.2, 140)
      addSubNote(buf, 8.00, 2.60, 98.00, 0.16, 1.2, 140)
      addSubNote(buf, 10.60, 2.85, 73.42, 0.15, 1.2, 140)
    },
    tailVerb: { wet: 0.24, decay: 0.80, preDelayMs: 22, dampHz: 7400 },
    glue: { thresholdDb: -12, ratio: 2.5, makeupDb: 3.4 },
  })
  return { L, R, loop: false, bitrate: 96000, expectedSec: 13.5, targetRmsDb: -13.6, peakDb: -1.0, softDrive: 1.06 }
}

// ── 8. bgm-summit (32.00s loop, 10 bars @ 75 BPM, D Major Pentatonic) ───────

async function composeSummit() {
  const loopSec = 32.0 // 10 bars @ 75 BPM = 40 beats * 0.80s
  const sb = new ScoreBuilder(75, loopSec)
  // D Major Pentatonic (D E F# A B) cloud-sea chords
  const chords = [
    [50, 57, 62, 66], // D
    [43, 50, 55, 59], // G
    [47, 54, 59, 62], // Bm
    [45, 52, 57, 64], // Asus2
    [50, 57, 62, 66], // D
    [43, 50, 55, 59], // G
    [45, 52, 57, 61], // A
    [47, 54, 59, 66], // Bm7
    [43, 50, 55, 62], // Gsus2
    [45, 52, 57, 64], // A7sus4 -> resolves home to bar 0 D
  ]

  for (let b = 0; b < 10; b++) {
    const ch = chords[b]
    sb.noteBeat('cello', b * 4, 3.9, ch[0] - 12, 74)
    sb.chordBeat('strings', b * 4, 3.9, ch, 84)
    sb.chordBeat('choir', b * 4, 3.9, [ch[1], ch[2], ch[3]], 66)

    // Flowing D-major Koto & Harp cloud ripples
    const kNotes = [ch[0] + 12, ch[1] + 12, ch[2] + 12, ch[3] + 12, ch[2] + 12, ch[1] + 12, ch[2] + 12, ch[3] + 12]
    for (let i = 0; i < 8; i++) {
      sb.noteBeat('koto', b * 4 + i * 0.5, 1.35, kNotes[i], 82 + (i % 2) * 10)
    }
    if (b % 2 === 0) {
      sb.arpeggio('harp', sb.tBar(b, 0), 0.16, [ch[0], ch[1], ch[2], ch[3], ch[2] + 12], 74, 92, 1.8)
    }
    if (b === 0 || b === 4 || b === 8) {
      sb.noteBeat('bells', b * 4, 3.4, 74, 80)
      sb.noteBeat('bells', b * 4 + 2, 2.8, 81, 72)
    }
  }

  // Serene luminous Shakuhachi D-major pentatonic melody
  sb.melody('shakuhachi', 2, [
    [69, 1.0, 0.88], [71, 1.0, 0.92],
    [74, 2.0, 0.96, -0.15], [78, 1.5, 0.98], [76, 0.5, 0.90],
    [74, 2.0, 0.94], [71, 1.0, 0.88], [69, 1.0, 0.86],
    [66, 2.0, 0.86, -0.12], [69, 2.0, 0.90],
    [null, 2.0], [74, 1.0, 0.92], [78, 1.0, 0.96],
    [81, 2.5, 1.0, -0.15], [78, 1.5, 0.94],
    [76, 1.5, 0.90], [74, 0.5, 0.88], [71, 2.0, 0.88],
    [74, 2.0, 0.92], [76, 2.0, 0.94],
    [78, 3.0, 0.96], [76, 1.0, 0.88],
    [74, 3.5, 0.90],
  ], 88)

  // Warm distant French Horn counter-phrases in bars 4..7
  sb.melody('horn', 16, [
    [62, 2.0, 0.88], [66, 2.0, 0.92],
    [67, 2.0, 0.94], [69, 2.0, 0.96],
    [71, 2.0, 0.94], [69, 2.0, 0.90],
    [64, 3.5, 0.88],
  ], 82)

  const tracks = makeTracks({ taiko: false, timpani: false, perc: false, bass: false, shamisen: false, brass: false, tremolo: false })
  const { L, R } = await renderLayered({
    score: sb,
    tracks,
    reverbWet: 15,
    loopSec,
    tmpPrefix: 'summit',
    dspFn: buf => {
      for (let b = 0; b < 10; b++) {
        addSubNote(buf, sb.tBar(b, 0), 3.1, hz(chords[b][0] - 12), 0.14, 1.15, 140)
      }
    },
    tailVerb: { wet: 0.25, decay: 0.82, preDelayMs: 24, dampHz: 7200 },
    glue: { thresholdDb: -11, ratio: 2.0, makeupDb: 2.8 },
  })
  return { L, R, loop: true, bitrate: 96000, expectedSec: 32.0, targetRmsDb: -15.6, peakDb: -1.0, softDrive: 1.04 }
}

// ── 9. bgm-loss (20.00s loop, 6 bars @ 72 BPM) ───────────────────────────────

async function composeLoss() {
  const loopSec = 20.0 // 6 bars @ 72 BPM = 24 beats * 0.83333s
  const sb = new ScoreBuilder(72, loopSec)
  const chords = [
    [50, 57, 62, 65], // Dm
    [46, 53, 58, 62], // Bb/D
    [43, 50, 55, 58], // Gm
    [45, 52, 57, 60], // Am
    [46, 53, 58, 62], // Bb
    [45, 52, 57, 61], // A (solemn suspended return)
  ]

  for (let b = 0; b < 6; b++) {
    const ch = chords[b]
    sb.noteBeat('cello', b * 4, 3.92, ch[0] - 12, 86)
    sb.chordBeat('strings', b * 4, 3.92, ch, 84)
    sb.chordBeat('choir', b * 4, 3.85, [ch[1], ch[2]], 64)
    if (b === 0 || b === 3) {
      sb.noteBeat('bells', b * 4, 3.5, 62, 78)
    }
    if (b % 2 === 0) {
      sb.noteBeat('koto', b * 4 + 0.5, 1.8, ch[2], 74)
      sb.noteBeat('koto', b * 4 + 2.5, 1.8, ch[1], 68)
    }
  }

  // Solemn Shakuhachi lament (fits strictly inside 24 beats = 20.00s)
  sb.melody('shakuhachi', 1, [
    [69, 2.0, 0.92, -0.22], [67, 1.0, 0.86],
    [65, 2.5, 0.88, -0.18], [64, 1.5, 0.82],
    [62, 3.5, 0.86], [null, 1.5],
    [72, 1.5, 0.90, -0.20], [69, 1.5, 0.86], [67, 1.0, 0.84],
    [65, 2.0, 0.86], [64, 1.5, 0.80, -0.25],
    [62, 3.0, 0.84],
  ], 86)

  const tracks = makeTracks({ taiko: false, timpani: false, perc: false, bass: false, shamisen: false, horn: false, brass: false, tremolo: false, harp: false })
  const { L, R } = await renderLayered({
    score: sb,
    tracks,
    reverbWet: 15,
    loopSec,
    tmpPrefix: 'loss',
    dspFn: buf => {
      addBronzeDrone(buf, 0, loopSec, 73.42, 0.12)
      addBronzeGong(buf, 0.04, 73.42, 0.22, 3.5)
      addBronzeGong(buf, sb.tBar(3), 73.42, 0.16, 3.2)
    },
    tailVerb: { wet: 0.24, decay: 0.80, preDelayMs: 24, dampHz: 6200 },
    glue: { thresholdDb: -11, ratio: 2.2, makeupDb: 2.6 },
  })
  return { L, R, loop: true, bitrate: 96000, expectedSec: 20.0, targetRmsDb: -15.3, peakDb: -1.0, softDrive: 1.04 }
}

// ── 10. bgm-boss (30.00s loop, 12 bars @ 96 BPM, Phase 1: 天门守将) ───────────

async function composeBoss() {
  const loopSec = 30.0 // 12 bars @ 96 BPM = 48 beats * 0.625s
  const sb = new ScoreBuilder(96, loopSec)
  // D Phrygian monumental progression (D - Eb - C - D / D - Bb - Eb - A5)
  const roots = [38, 38, 39, 36, 38, 38, 34, 39, 38, 39, 34, 33]
  const chords = [
    [50, 57, 62, 65], // Dm
    [50, 57, 62, 65], // Dm
    [51, 58, 63, 67], // Eb (Phrygian bII dread)
    [48, 55, 60, 63], // Cm
    [50, 57, 62, 65], // Dm
    [50, 57, 62, 65], // Dm
    [46, 53, 58, 62], // Bb
    [51, 58, 63, 67], // Eb
    [50, 57, 62, 65], // Dm
    [51, 58, 63, 67], // Eb
    [46, 53, 58, 62], // Bb
    [45, 52, 57, 61], // A (dominant tension back to Dm)
  ]

  for (let b = 0; b < 12; b++) {
    const ch = chords[b]
    const root = roots[b]
    const heavy = b >= 6

    // Monumental low cello & dark choir pillars
    sb.noteBeat('cello', b * 4, 3.88, root, heavy ? 112 : 98)
    sb.noteBeat('cello', b * 4, 3.88, root + 7, heavy ? 96 : 84)
    sb.chordBeat('strings', b * 4, 3.88, ch, heavy ? 104 : 88)
    sb.chordBeat('choir', b * 4, 3.85, [ch[0], ch[1], ch[2]], heavy ? 106 : 90)
    if (heavy) {
      sb.chordBeat('tremolo', b * 4, 3.85, [ch[1] + 12, ch[2] + 12], 92)
    }

    // Colossal Sentinel war march (Taiko + Timpani + Metallic Percussion)
    sb.noteBeat('taiko', b * 4 + 0.0, 0.75, 45, 122)
    sb.noteBeat('timpani', b * 4 + 0.0, 0.90, root, 120)
    sb.noteBeat('taiko', b * 4 + 1.5, 0.55, 43, 100)
    sb.noteBeat('taiko', b * 4 + 2.0, 0.75, 45, 114)
    sb.noteBeat('timpani', b * 4 + 2.0, 0.80, root + 7, 108)
    sb.noteBeat('taiko', b * 4 + 3.0, 0.55, 48, 104)
    sb.noteBeat('taiko', b * 4 + 3.5, 0.45, 45, 110)

    sb.noteBeat('perc', b * 4 + 0.0, 0.4, 36, 116)
    sb.noteBeat('perc', b * 4 + 2.0, 0.4, 38, heavy ? 108 : 94)
    if (b % 2 === 0) sb.noteBeat('perc', b * 4 + 0.0, 1.4, 49, heavy ? 104 : 88)
    if (heavy) {
      for (let s = 0; s < 8; s++) {
        sb.noteBeat('perc', b * 4 + s * 0.5, 0.18, s % 2 === 0 ? 42 : 44, 72 + (s % 4 === 0 ? 20 : 0))
      }
    }

    // Bronze temple bells anchoring phrase boundaries
    if (b === 0 || b === 4 || b === 8) {
      sb.noteBeat('bells', b * 4, 3.6, 50, 120)
      sb.noteBeat('bells', b * 4, 3.2, 62, 108)
    }
    if (b === 2 || b === 7 || b === 9) {
      sb.noteBeat('bells', b * 4, 2.8, 51, 106) // Eb bronze dread bell
    }

    // Sharp armored Koto & Shamisen rhythmic blade-ostinato
    const r = ch[0] + 12
    const p5 = ch[1] + 12
    const m2 = root === 39 ? r + 2 : r + 1
    const ost = heavy
      ? [r, p5, r, m2, r, p5, ch[2] + 12, p5]
      : [r, null, p5, r, null, p5, r, p5]
    for (let i = 0; i < 8; i++) {
      if (ost[i] == null) continue
      sb.noteBeat('koto', b * 4 + i * 0.5, 0.42, ost[i], (heavy ? 102 : 86) + (i % 4 === 0 ? 12 : 0))
      if (heavy && i % 2 === 0) {
        sb.noteBeat('shamisen', b * 4 + i * 0.5, 0.36, ost[i] - 12, 96)
      }
    }
  }

  // Bar 11 timpani + taiko turnaround fill
  for (let i = 0; i < 8; i++) {
    sb.noteBeat('timpani', 44 + i * 0.5, 0.42, i % 2 === 0 ? 33 : 38, 86 + i * 5)
    sb.noteBeat('taiko', 46 + i * 0.25, 0.24, 45 + (i % 2) * 3, 96 + i * 4)
  }

  // Sentinel Signature Brass/Horn Theme (A: bars 0..5 Horn, B: bars 6..11 Brass + Horn octave)
  const themeA = [
    [62, 1.5, 1.0], [69, 1.5, 1.05], [70, 1.0, 1.0],
    [69, 2.0, 1.04], [67, 1.0, 0.94], [65, 1.0, 0.92],
    [63, 2.5, 1.06], [62, 1.5, 0.96],
    [60, 2.0, 0.94], [63, 1.0, 0.98], [62, 1.0, 0.96],
    [62, 1.5, 1.02], [69, 1.5, 1.08], [74, 1.0, 1.10],
    [70, 1.5, 1.02], [69, 1.5, 1.0], [65, 1.0, 0.94],
  ]
  sb.melody('horn', 0, themeA, 104)

  const themeB = [
    [70, 1.5, 1.06], [69, 1.0, 1.0], [65, 1.5, 0.98],
    [63, 2.0, 1.08], [62, 1.0, 1.0], [63, 1.0, 1.04],
    [62, 1.5, 1.08], [69, 1.5, 1.10], [74, 1.0, 1.12],
    [75, 2.0, 1.12], [74, 1.0, 1.06], [70, 1.0, 1.02],
    [69, 2.0, 1.08], [67, 1.0, 1.0], [65, 1.0, 0.98],
    [64, 2.5, 1.06], [61, 1.5, 1.04],
  ]
  sb.melody('brass', 24, themeB, 110)
  sb.melody('horn', 24, themeB.map(([m, d, v]) => [m == null ? null : m - 12, d, v * 0.95]), 102)

  // Haunting cold Shakuhachi counter-phrases in bars 4..5 and 10..11
  sb.melody('shakuhachi', 16, [
    [74, 2.0, 0.92, -0.22], [75, 1.0, 0.96], [74, 1.0, 0.90],
    [70, 2.0, 0.92, -0.18], [69, 2.0, 0.88],
  ], 92)

  const tracks = makeTracks({ harp: false, bass: { volume: 0.80 } })
  const { L, R } = await renderLayered({
    score: sb,
    tracks,
    reverbWet: 10,
    loopSec,
    tmpPrefix: 'boss',
    dspFn: buf => {
      // Deep molten bronze foundation drone + controlled 8th sub pulse in B section
      addBronzeDrone(buf, 0, loopSec, 73.42, 0.14)
      for (let b = 0; b < 6; b++) {
        addSubNote(buf, sb.tBar(b, 0), sb.barSec * 0.94, hz(roots[b] - 12), 0.24, 1.7, 175)
      }
      addSubPulsePattern(buf, 24, 6, sb.beatSec, 0.5, roots.slice(6).map(r => r - 12), 0.25, 2.0, 240, 4)

      // Colossal bronze gongs + sub booms on major downbeats
      addBronzeGong(buf, 0.00, 73.42, 0.34, 3.6)
      addSubBoom(buf, 0.00, 0.54, 1.65, 92, 34)
      addBronzeGong(buf, sb.tBar(6), 73.42, 0.36, 3.4)
      addSubBoom(buf, sb.tBar(6), 0.56, 1.55, 96, 35)
      addBronzeGong(buf, sb.tBar(8), 73.42, 0.26, 3.0)

      for (let b = 0; b < 12; b++) {
        addSubKick(buf, sb.tBar(b, 0), 0.44, 118, 38, 0.24)
        addSubKick(buf, sb.tBar(b, 2), 0.38, 114, 38, 0.22)
        if (b >= 6) addSubKick(buf, sb.tBar(b, 3.5), 0.32, 120, 40, 0.18)
      }
      addRiser(buf, sb.tBar(11, 1.5), sb.beatSec * 2.5, 110, 1550, 0.26)
    },
    tailVerb: { wet: 0.20, decay: 0.76, preDelayMs: 20, dampHz: 7200 },
    glue: { thresholdDb: -11, ratio: 2.8, makeupDb: 2.5 },
  })
  return { L, R, loop: true, bitrate: 96000, expectedSec: 30.0, targetRmsDb: -13.4, peakDb: -1.0, softDrive: 1.12 }
}

// ── 11. bgm-boss-rage (30.00s loop, 18 bars @ 144 BPM, Phase 2: 焚天怒相) ──────

async function composeBossRage() {
  const loopSec = 30.0 // 18 bars @ 144 BPM = 72 beats * (60/144)s
  const sb = new ScoreBuilder(144, loopSec)
  // 18-bar furnace escalation in D Phrygian / Harmonic Minor
  const roots = [
    38, 38, 39, 36, 38, 33, // A: Furnace Unsealed (bars 0..5)
    34, 36, 38, 39, 34, 33, // B: Relentless Pursuit (bars 6..11)
    38, 39, 34, 36, 39, 33, // C: Sky-Burning Climax (bars 12..17)
  ]
  const chordFor = r => {
    if (r === 39) return [51, 58, 63, 67] // Eb
    if (r === 36) return [48, 55, 60, 63] // Cm
    if (r === 34) return [46, 53, 58, 62] // Bb
    if (r === 33) return [45, 52, 57, 61] // A
    return [50, 57, 62, 65] // Dm
  }

  for (let b = 0; b < 18; b++) {
    const root = roots[b]
    const ch = chordFor(root)
    const climax = b >= 12

    sb.chordBeat('strings', b * 4, 3.88, ch, climax ? 112 : 102)
    sb.chordBeat('tremolo', b * 4, 3.88, [ch[1] + 12, ch[2] + 12, ch[3] + 12], climax ? 108 : 96)
    sb.chordBeat('choir', b * 4, 3.85, [ch[0], ch[1], ch[2], ch[3]], climax ? 116 : 102)
    sb.noteBeat('cello', b * 4, 3.85, root, 114)

    // Blistering 144 BPM Double-Time Taiko & War Percussion
    for (let bt = 0; bt < 4; bt++) {
      sb.noteBeat('taiko', b * 4 + bt, 0.45, bt % 2 === 0 ? 45 : 48, bt === 0 ? 124 : 108)
      sb.noteBeat('perc', b * 4 + bt, 0.28, bt % 2 === 0 ? 36 : 38, bt === 0 ? 120 : 112)
      sb.noteBeat('perc', b * 4 + bt + 0.5, 0.22, bt % 2 === 0 ? 42 : 36, 98)
    }
    sb.noteBeat('taiko', b * 4 + 3.5, 0.35, 45, 118)
    sb.noteBeat('timpani', b * 4 + 0.0, 0.65, root, 122)
    sb.noteBeat('timpani', b * 4 + 2.5, 0.55, root + 7, 110)
    if (b % 3 === 0) sb.noteBeat('perc', b * 4, 1.2, 49, 112)
    if (b % 6 === 0) {
      sb.noteBeat('bells', b * 4, 3.2, 62, 122)
      sb.noteBeat('bells', b * 4, 3.0, 74, 112)
    }

    // Relentless 8th-note Shamisen + Koto fury arpeggio
    const fury = [ch[0] + 12, ch[1] + 12, ch[2] + 12, ch[3] + 12, ch[2] + 12, ch[1] + 12, ch[3] + 12, ch[2] + 12]
    for (let i = 0; i < 8; i++) {
      sb.noteBeat('shamisen', b * 4 + i * 0.5, 0.38, fury[i], 106 + (i % 2) * 10)
      sb.noteBeat('koto', b * 4 + i * 0.5, 0.44, fury[(i + 2) % 8] + (climax ? 12 : 0), 102 + (i % 4 === 0 ? 14 : 0))
    }
  }

  // Bar 17 volcanic percussion turnaround
  for (let i = 0; i < 8; i++) {
    sb.noteBeat('taiko', 68 + i * 0.5, 0.32, 45 + (i % 3) * 2, 102 + i * 3)
    sb.noteBeat('timpani', 68 + i * 0.5, 0.36, i % 2 === 0 ? 33 : 38, 100 + i * 3)
  }

  // Reprise Sentinel Motif at 1.5x fury (Brass lead + Horn harmony)
  const rageLead = [
    // Bars 0..5 (24 beats)
    [74, 1.5, 1.12], [69, 0.5, 1.02], [70, 1.0, 1.06], [69, 1.0, 1.04],
    [67, 1.5, 1.02], [65, 0.5, 0.98], [63, 2.0, 1.08],
    [63, 1.5, 1.08], [62, 0.5, 1.02], [60, 1.0, 1.00], [63, 1.0, 1.04],
    [62, 2.0, 1.06], [65, 1.0, 1.02], [69, 1.0, 1.08],
    [74, 2.0, 1.14], [75, 1.0, 1.12], [74, 1.0, 1.08],
    [73, 2.5, 1.10], [69, 1.5, 1.04],
    // Bars 6..11 (24 beats)
    [70, 1.5, 1.08], [74, 1.5, 1.12], [72, 1.0, 1.06],
    [72, 1.5, 1.08], [75, 1.5, 1.12], [74, 1.0, 1.08],
    [74, 1.5, 1.14], [77, 1.5, 1.16], [76, 1.0, 1.10],
    [75, 2.0, 1.14], [74, 1.0, 1.08], [70, 1.0, 1.06],
    [70, 1.5, 1.08], [69, 1.5, 1.06], [67, 1.0, 1.02],
    [69, 2.5, 1.12], [64, 1.5, 1.06],
    // Bars 12..17 (24 beats: Apex)
    [74, 1.5, 1.16], [81, 1.5, 1.18], [82, 1.0, 1.16],
    [81, 1.5, 1.16], [79, 1.0, 1.12], [77, 1.5, 1.10],
    [75, 2.0, 1.16], [74, 1.0, 1.12], [70, 1.0, 1.08],
    [72, 2.0, 1.12], [74, 1.0, 1.12], [75, 1.0, 1.14],
    [75, 2.0, 1.16], [79, 1.0, 1.16], [77, 1.0, 1.12],
    [76, 2.5, 1.16], [73, 1.5, 1.12],
  ]
  sb.melody('brass', 0, rageLead, 114)
  sb.melody('horn', 0, rageLead.map(([m, d, v]) => [m == null ? null : m - 12, d, v * 0.96]), 108)

  const tracks = makeTracks({ harp: false, shakuhachi: false, bass: { volume: 0.85 } })
  const { L, R } = await renderLayered({
    score: sb,
    tracks,
    reverbWet: 8,
    loopSec,
    tmpPrefix: 'boss-rage',
    dspFn: buf => {
      // Relentless 16th-note molten sub-bass engine
      addSubPulsePattern(buf, 0, 18, sb.beatSec, 0.25, roots.map(r => r - 12), 0.26, 2.35, 360, 4)

      // Colossal gongs & booms at every 6-bar apex
      for (const bar of [0, 6, 12]) {
        addBronzeGong(buf, sb.tBar(bar), 73.42, 0.36, 3.0)
        addSubBoom(buf, sb.tBar(bar), 0.60, 1.35, 112, 35)
      }

      for (let b = 0; b < 18; b++) {
        for (let bt = 0; bt < 4; bt++) addSubKick(buf, sb.tBar(b, bt), 0.44, 132, 40, 0.20)
        addSubKick(buf, sb.tBar(b, 3.5), 0.36, 128, 42, 0.17)
      }
      addRiser(buf, sb.tBar(17, 1.0), sb.beatSec * 3.0, 140, 2200, 0.32)
    },
    tailVerb: { wet: 0.16, decay: 0.68, preDelayMs: 14, dampHz: 8400 },
    glue: { thresholdDb: -10, ratio: 3.2, makeupDb: 2.4 },
  })
  return { L, R, loop: true, bitrate: 96000, expectedSec: 30.0, targetRmsDb: -13.2, peakDb: -1.0, softDrive: 1.14 }
}

// ── Public Dispatch ──────────────────────────────────────────────────────────

const BUILDERS = {
  'bgm-menu': composeMenu,
  'bgm-intro': composeIntro,
  'bgm-road': composeRoad,
  'bgm-abyss': composeAbyss,
  'bgm-gate': composeGate,
  'bgm-boss': composeBoss,
  'bgm-boss-rage': composeBossRage,
  'bgm-dragon': composeDragon,
  'bgm-arrival': composeArrival,
  'bgm-summit': composeSummit,
  'bgm-loss': composeLoss,
}

export async function buildBgmTrack(key) {
  const fn = BUILDERS[key]
  if (!fn) throw new Error(`Unknown BGM track key: ${key}`)
  return await fn()
}
