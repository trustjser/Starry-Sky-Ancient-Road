const clamp = (v, min = 0, max = 1) => Math.max(min, Math.min(max, v))

function createPinkNoise(ctx) {
  const sr = ctx.sampleRate || 48000
  const buf = ctx.createBuffer(2, sr * 2, sr)
  for (let c = 0; c < 2; c++) {
    const out = buf.getChannelData(c)
    let b0 = 0, b1 = 0, b2 = 0
    for (let i = 0; i < out.length; i++) {
      const white = Math.random() * 2 - 1
      b0 = 0.99765 * b0 + white * 0.099046
      b1 = 0.96300 * b1 + white * 0.2965164
      b2 = 0.57000 * b2 + white * 1.0526913
      out[i] = (b0 + b1 + b2 + white * 0.1848) * 0.16
    }
  }
  return buf
}

export class AmbienceEngine {
  constructor(ctx, mixer) {
    this.ctx = ctx
    this.mixer = mixer
    this.nextBeatAt = 0
    this._lastSyncAt = null
    this._pulsarPhase = 0
    this._sources = []

    const now = ctx.currentTime

    // 1. Continuous flight wind
    const pinkNoise = createPinkNoise(ctx)
    const windSrc = ctx.createBufferSource()
    windSrc.buffer = pinkNoise
    windSrc.loop = true
    this.windFilter = ctx.createBiquadFilter()
    this.windFilter.type = 'bandpass'
    this.windFilter.frequency.value = 340
    this.windFilter.Q.value = 0.85
    this.windGain = ctx.createGain()
    this.windGain.gain.value = 0
    windSrc.connect(this.windFilter).connect(this.windGain).connect(mixer.ambienceInput)
    windSrc.start(now)
    this._sources.push(windSrc)

    // 2. Black hole gravity sub-rumble
    this.bhOsc1 = ctx.createOscillator()
    this.bhOsc2 = ctx.createOscillator()
    this.bhOsc1.type = 'sawtooth'
    this.bhOsc2.type = 'triangle'
    this.bhOsc1.frequency.value = 46
    this.bhOsc2.frequency.value = 69.2
    this.bhFilter = ctx.createBiquadFilter()
    this.bhFilter.type = 'lowpass'
    this.bhFilter.frequency.value = 135
    this.bhGain = ctx.createGain()
    this.bhGain.gain.value = 0
    this.bhOsc1.connect(this.bhFilter)
    this.bhOsc2.connect(this.bhFilter)
    this.bhFilter.connect(this.bhGain).connect(mixer.ambienceInput)
    this.bhOsc1.start(now)
    this.bhOsc2.start(now)
    this._sources.push(this.bhOsc1, this.bhOsc2)

    // 3. Pulsar magnetic charge sweep
    this.pulsarOsc = ctx.createOscillator()
    this.pulsarOsc.type = 'sawtooth'
    this.pulsarOsc.frequency.value = 240
    this.pulsarFilter = ctx.createBiquadFilter()
    this.pulsarFilter.type = 'bandpass'
    this.pulsarFilter.frequency.value = 480
    this.pulsarFilter.Q.value = 4.5
    this.pulsarGain = ctx.createGain()
    this.pulsarGain.gain.value = 0
    this.pulsarOsc.connect(this.pulsarFilter).connect(this.pulsarGain).connect(mixer.ambienceInput)
    this.pulsarOsc.start(now)
    this._sources.push(this.pulsarOsc)

    // 4. Bronze shield hum
    this.shieldGain = ctx.createGain()
    this.shieldGain.gain.value = 0
    this.shieldGain.connect(mixer.ambienceInput)
    for (const [f, type] of [[146.83, 'sine'], [220.25, 'triangle'], [293.66, 'sine']]) {
      const osc = ctx.createOscillator()
      osc.type = type
      osc.frequency.value = f
      osc.connect(this.shieldGain)
      osc.start(now)
      this._sources.push(osc)
    }

    // 5. Boss Sentinel bronze furnace & pressure layer
    this.bossOsc1 = ctx.createOscillator()
    this.bossOsc2 = ctx.createOscillator()
    this.bossOsc1.type = 'sawtooth'
    this.bossOsc2.type = 'triangle'
    this.bossOsc1.frequency.value = 36.71 // D1
    this.bossOsc2.frequency.value = 55.0 // A1
    this.bossFilter = ctx.createBiquadFilter()
    this.bossFilter.type = 'lowpass'
    this.bossFilter.frequency.value = 115
    this.bossFilter.Q.value = 1.6
    this.bossGain = ctx.createGain()
    this.bossGain.gain.value = 0
    this.bossOsc1.connect(this.bossFilter)
    this.bossOsc2.connect(this.bossFilter)
    this.bossFilter.connect(this.bossGain).connect(mixer.ambienceInput)
    this.bossOsc1.start(now)
    this.bossOsc2.start(now)
    this._sources.push(this.bossOsc1, this.bossOsc2)

    const bossNoiseSrc = ctx.createBufferSource()
    bossNoiseSrc.buffer = pinkNoise
    bossNoiseSrc.loop = true
    this.bossNoiseFilter = ctx.createBiquadFilter()
    this.bossNoiseFilter.type = 'bandpass'
    this.bossNoiseFilter.frequency.value = 260
    this.bossNoiseFilter.Q.value = 2.6
    this.bossNoiseGain = ctx.createGain()
    this.bossNoiseGain.gain.value = 0
    bossNoiseSrc.connect(this.bossNoiseFilter).connect(this.bossNoiseGain).connect(mixer.ambienceInput)
    bossNoiseSrc.start(now)
    this._sources.push(bossNoiseSrc)
  }

  _heartbeat(now, intensity) {
    const pulse = (offset, f0, f1, amp) => {
      const osc = this.ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(f0, now + offset)
      osc.frequency.exponentialRampToValueAtTime(f1, now + offset + 0.14)
      const env = this.ctx.createGain()
      env.gain.setValueAtTime(0.0001, now + offset)
      env.gain.linearRampToValueAtTime(amp, now + offset + 0.018)
      env.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.19)
      osc.connect(env).connect(this.mixer.ambienceInput)
      osc.start(now + offset)
      osc.stop(now + offset + 0.21)
    }
    pulse(0, 62, 34, 0.26 * intensity)
    pulse(0.17, 50, 30, 0.19 * intensity)
  }

  sync(state = {}) {
    const now = this.ctx.currentTime
    const dt = this._lastSyncAt == null ? 0 : clamp(now - this._lastSyncAt, 0, 0.1)
    this._lastSyncAt = now
    const flying = (state.phase === 'flight' || state.phase === 'preview') && !state.paused && !state.hidden

    // 1. Flight wind
    if (flying) {
      if (state.boss && (state.speed || 0) < 1) {
        const dashBoost = state.dash > 0 ? 0.06 : 0
        this.windGain.gain.setTargetAtTime(0.024 + dashBoost, now, 0.10)
        this.windFilter.frequency.setTargetAtTime(280 + (state.dash > 0 ? 420 : 0), now, 0.10)
      } else {
        const norm = clamp(((state.speed || 26) - 24) / 45, 0, 1)
        const windLevel = 0.055 + norm * 0.12 + (state.dash > 0 ? 0.08 : 0) + (state.dragon > 0 ? 0.06 : 0)
        const freq = 320 + norm * 1050 + (state.dash > 0 ? 380 : 0)
        this.windGain.gain.setTargetAtTime(windLevel, now, 0.08)
        this.windFilter.frequency.setTargetAtTime(freq, now, 0.08)
      }
    } else {
      this.windGain.gain.setTargetAtTime(0, now, 0.12)
    }

    // 2. Black hole rumble
    const h = flying ? state.hazard : null
    if (h?.type === 'blackHole') {
      const p = clamp(h.progress ?? 0, 0, 1)
      const envelope = clamp(p / 0.22, 0, 1) * clamp((1 - p) / 0.14, 0, 1)
      const dist = Math.hypot((h.x || 0) - (state.x || 0), (h.y || 0) - (state.y || 0))
      const proximity = 0.45 + 0.55 / (1 + dist * 0.25)
      const dashCut = state.dash > 0 ? 0.2 : 1
      this.bhGain.gain.setTargetAtTime(0.26 * envelope * proximity * dashCut, now, 0.07)
      this.bhFilter.frequency.setTargetAtTime(95 + proximity * 65, now, 0.08)
    } else {
      this.bhGain.gain.setTargetAtTime(0, now, 0.10)
    }

    // 3. Pulsar magnetic charge sweep (beat 0..0.55)
    if (h?.type === 'pulsar' && (h.beat ?? 1) < 0.55) {
      const charge = clamp((h.beat || 0) / 0.55, 0, 1)
      const freq = 240 + charge * 680
      this._pulsarPhase += dt * (25 + charge * 75)
      const pulseMod = 0.65 + 0.35 * Math.sin(this._pulsarPhase)
      this.pulsarOsc.frequency.setTargetAtTime(freq, now, 0.03)
      this.pulsarFilter.frequency.setTargetAtTime(freq * 1.8, now, 0.03)
      this.pulsarGain.gain.setTargetAtTime((0.03 + 0.09 * charge) * pulseMod, now, 0.012)
    } else {
      this._pulsarPhase = 0
      this.pulsarGain.gain.setTargetAtTime(0, now, 0.03)
    }

    // 4. Shield bronze hum
    if (flying && state.shield > 0) {
      const fadeOut = clamp(state.shield / 0.5, 0, 1)
      this.shieldGain.gain.setTargetAtTime(0.055 * fadeOut, now, 0.06)
    } else {
      this.shieldGain.gain.setTargetAtTime(0, now, 0.08)
    }

    // 5. Low HP heartbeat (< 35 during active flight)
    if (state.phase === 'flight' && !state.paused && !state.hidden && state.hp > 0 && state.hp < 35) {
      if (now >= this.nextBeatAt) {
        const urgency = clamp((35 - state.hp) / 30, 0.25, 1)
        const interval = 0.54 + 0.30 * clamp((state.hp - 5) / 29, 0, 1)
        this._heartbeat(now, 0.55 + urgency * 0.55)
        this.nextBeatAt = now + interval
      }
    }

    // 6. Boss Sentinel furnace & proximity pressure
    const b = flying ? state.boss : null
    if (b && b.state !== 'fall') {
      const rage = b.rage || b.state === 'ignite'
      const counter = (b.stagger || 0) > 0 || (b.perfect || 0) > 0
      const prox = clamp(((b.z ?? -22) + 22) / 18, 0, 1)
      const charge = clamp(b.charge || 0, 0, 1)
      const focusScale = counter ? 0.25 : 1
      const subGain = ((rage ? 0.12 : 0.08) + prox * 0.075 + charge * 0.03) * focusScale
      const cutoff = counter ? 75 : (rage ? 155 : 115) + prox * 85 + charge * 45
      const noiseGain = ((rage ? 0.065 : 0.032) + prox * 0.055 + charge * 0.025) * focusScale
      const noiseFreq = (rage ? 340 : 250) + prox * 440 + charge * 180
      this.bossOsc2.frequency.setTargetAtTime(rage ? 55.55 : 55.0, now, 0.12)
      this.bossFilter.frequency.setTargetAtTime(cutoff, now, 0.08)
      this.bossGain.gain.setTargetAtTime(subGain, now, 0.08)
      this.bossNoiseFilter.frequency.setTargetAtTime(noiseFreq, now, 0.08)
      this.bossNoiseGain.gain.setTargetAtTime(noiseGain, now, 0.08)
    } else {
      this.bossGain.gain.setTargetAtTime(0, now, 0.14)
      this.bossNoiseGain.gain.setTargetAtTime(0, now, 0.14)
    }
  }

  dispose() {
    for (const src of this._sources) {
      try { src.stop() } catch {}
      try { src.disconnect() } catch {}
    }
    this._sources.length = 0
  }
}
