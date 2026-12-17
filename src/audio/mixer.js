const clamp = (v, min = 0, max = 1) => Math.max(min, Math.min(max, Number(v) || 0))

function createHallImpulse(ctx) {
  const sr = ctx.sampleRate || 48000
  const length = Math.floor(sr * 1.9)
  const buffer = ctx.createBuffer(2, length, sr)
  const taps = [
    [0.017, 0.42, 0.31], [0.029, 0.28, 0.39],
    [0.043, 0.24, 0.18], [0.061, 0.16, 0.22],
  ]
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c)
    for (const [sec, l, r] of taps) {
      const idx = Math.floor(sr * sec)
      if (idx < length) data[idx] += c === 0 ? l : r
    }
    const tailStart = Math.floor(sr * (0.022 + c * 0.004))
    let low = 0
    for (let i = tailStart; i < length; i++) {
      const env = (1 - (i - tailStart) / (length - tailStart)) ** 2.7
      low = low * 0.64 + (Math.random() * 2 - 1) * 0.36
      data[i] += low * env * 0.28
    }
  }
  return buffer
}

export class AudioMixer {
  constructor(ctx) {
    this.ctx = ctx
    this._duckUntil = 0
    this._duckFloor = 1
    this._lastCutoff = 20000

    this.compressor = ctx.createDynamicsCompressor()
    this.compressor.threshold.value = -12
    this.compressor.knee.value = 8
    this.compressor.ratio.value = 5
    this.compressor.attack.value = 0.003
    this.compressor.release.value = 0.16

    this.limiter = ctx.createWaveShaper()
    this.limiter.curve = Float32Array.from({ length: 1025 }, (_, i) => 0.95 * Math.tanh((i / 512 - 1) * 1.15))
    this.compressor.connect(this.limiter).connect(ctx.destination)

    // Music bus: track -> lowpass filter -> ducking -> volume -> master
    this.musicInput = ctx.createGain()
    this.musicFilter = ctx.createBiquadFilter()
    this.musicFilter.type = 'lowpass'
    this.musicFilter.frequency.value = 20000
    this.musicFilter.Q.value = 0.72
    this.duckGain = ctx.createGain()
    this.duckGain.gain.value = 1
    this.musicGain = ctx.createGain()
    this.musicGain.gain.value = 0
    this.musicInput
      .connect(this.musicFilter)
      .connect(this.duckGain)
      .connect(this.musicGain)
      .connect(this.compressor)

    // Ambience bus: continuous layers -> volume -> master
    this.ambienceInput = ctx.createGain()
    this.ambienceGain = ctx.createGain()
    this.ambienceGain.gain.value = 0
    this.ambienceInput.connect(this.ambienceGain).connect(this.compressor)

    // SFX bus: dry + HPF(240Hz)->hall reverb wet send -> volume -> master
    this.sfxInput = ctx.createGain()
    this.sfxGain = ctx.createGain()
    this.sfxGain.gain.value = 0
    this.sfxDry = ctx.createGain()
    this.sfxDry.gain.value = 1
    this.sfxWetHpf = ctx.createBiquadFilter()
    this.sfxWetHpf.type = 'highpass'
    this.sfxWetHpf.frequency.value = 240
    this.reverb = ctx.createConvolver()
    this.reverb.buffer = createHallImpulse(ctx)
    this.sfxWet = ctx.createGain()
    this.sfxWet.gain.value = 0.18

    this.sfxInput.connect(this.sfxDry).connect(this.sfxGain)
    this.sfxInput.connect(this.sfxWetHpf).connect(this.reverb).connect(this.sfxWet).connect(this.sfxGain)
    this.sfxGain.connect(this.compressor)
  }

  setVolume(music, effects, paused = false, hidden = false) {
    const now = this.ctx.currentTime
    const m = hidden ? 0 : clamp(music) * (paused ? 0.36 : 1)
    const e = hidden ? 0 : clamp(effects)
    const a = hidden || paused ? 0 : e
    this.musicGain.gain.setTargetAtTime(m, now, 0.04)
    this.sfxGain.gain.setTargetAtTime(e, now, 0.025)
    this.ambienceGain.gain.setTargetAtTime(a, now, 0.06)
  }

  setFilterTarget(cutoffHz, tc = 0.18) {
    if (Math.abs(this._lastCutoff - cutoffHz) < 1) return
    this._lastCutoff = cutoffHz
    this.musicFilter.frequency.setTargetAtTime(cutoffHz, this.ctx.currentTime, tc)
  }

  duck(depthDb, holdSec = 0.04, releaseSec = 0.45) {
    if (!depthDb || depthDb >= 0) return
    const now = this.ctx.currentTime
    const target = Math.max(0.25, 10 ** (depthDb / 20))
    if (now < this._duckUntil && target >= this._duckFloor) return
    this._duckFloor = target
    this._duckUntil = now + holdSec + releaseSec * 0.6
    const g = this.duckGain.gain
    if (g.cancelAndHoldAtTime) {
      g.cancelAndHoldAtTime(now)
    } else {
      g.cancelScheduledValues(now)
      g.setValueAtTime(Math.min(1, g.value ?? 1), now)
    }
    g.linearRampToValueAtTime(target, now + 0.015)
    g.setValueAtTime(target, now + 0.015 + holdSec)
    g.linearRampToValueAtTime(1, now + 0.015 + holdSec + releaseSec)
  }

  dispose() {
    for (const node of [
      this.musicInput, this.musicFilter, this.duckGain, this.musicGain,
      this.ambienceInput, this.ambienceGain,
      this.sfxInput, this.sfxDry, this.sfxWetHpf, this.reverb, this.sfxWet, this.sfxGain,
      this.compressor, this.limiter,
    ]) {
      try { node.disconnect() } catch {}
    }
  }
}
