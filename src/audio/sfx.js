const clamp = (v, min, max) => Math.max(min, Math.min(max, v))
const hz = n => 440 * 2 ** ((n - 69) / 12)

const GAP = {
  hover: 0.08,
  click: 0.04,
  shot: 0.065,
  hit: 0.06,
  kill: 0.08,
  orb: 0.055,
  block: 0.10,
  damage: 0.20,
}

const GAIN = {
  'sfx-shot': 0.48,
  'sfx-hit-wyvern': 0.84,
  'sfx-hit-eye': 0.82,
  'sfx-kill-wyvern': 0.96,
  'sfx-kill-eye': 0.94,
  'sfx-damage': 1.0,
  'sfx-dash': 0.80,
  'sfx-shield': 0.88,
  'sfx-block': 0.88,
  'sfx-orb': 0.82,
  'sfx-ray-warn': 0.74,
  'sfx-ray-fire': 0.86,
  'sfx-pulsar-warn': 0.86,
  'sfx-pulsar-wave': 1.0,
  'sfx-blackhole-warn': 0.95,
  'sfx-ritual': 0.90,
  'sfx-ascend': 0.95,
  'sfx-launch': 1.0,
  'sfx-stage': 0.98,
  'sfx-dragon': 1.05,
  'sfx-win': 0.96,
  'sfx-land': 1.0,
  'sfx-dawn': 0.92,
  'sfx-loss': 0.92,
}

const DUCK = {
  'sfx-kill-wyvern': [-2.0, 0.03, 0.30],
  'sfx-kill-eye': [-2.0, 0.03, 0.30],
  'sfx-damage': [-5.0, 0.06, 0.55],
  'sfx-dash': [-2.5, 0.03, 0.35],
  'sfx-shield': [-2.0, 0.04, 0.35],
  'sfx-block': [-1.5, 0.02, 0.25],
  'sfx-ray-fire': [-4.5, 0.06, 0.55],
  'sfx-pulsar-wave': [-4.5, 0.06, 0.60],
  'sfx-blackhole-warn': [-3.5, 0.06, 0.60],
  'sfx-ritual': [-2.0, 0.05, 0.50],
  'sfx-ascend': [-2.5, 0.05, 0.50],
  'sfx-launch': [-4.0, 0.08, 0.65],
  'sfx-stage': [-4.0, 0.08, 0.65],
  'sfx-dragon': [-6.0, 0.14, 0.85],
  'sfx-win': [-4.0, 0.08, 0.70],
  'sfx-land': [-4.0, 0.10, 0.75],
  'sfx-dawn': [-2.0, 0.05, 0.50],
  'sfx-loss': [-3.0, 0.06, 0.60],
}

const ORB_LADDER = [0, 2, 5, 7, 9, 12]
const MAX_POLYPHONY = 24

export function resolveSfxKey(event, ctx = {}) {
  switch (event) {
    case 'hover':
    case 'click':
    case 'start':
      return null
    case 'hit':
      return ctx.type === 'eye' ? 'sfx-hit-eye' : 'sfx-hit-wyvern'
    case 'kill':
      return ctx.type === 'eye' ? 'sfx-kill-eye' : 'sfx-kill-wyvern'
    case 'warning':
      if (ctx.type === 'pulsar') return 'sfx-pulsar-warn'
      if (ctx.type === 'blackHole') return 'sfx-blackhole-warn'
      return 'sfx-ray-warn'
    case 'laser':
      return ctx.type === 'pulsar' ? 'sfx-pulsar-wave' : 'sfx-ray-fire'
    default: {
      const key = 'sfx-' + event
      return Object.hasOwn(GAIN, key) ? key : null
    }
  }
}

export class SfxEngine {
  constructor(ctx, assets, mixer) {
    this.ctx = ctx
    this.assets = assets
    this.mixer = mixer
    this.last = new Map()
    this.activeCount = 0
    this.shotParity = 1
    this.orbStep = 0
    this.lastOrbAt = -10
    this.noise = this._createNoise()
  }

  _createNoise() {
    const sr = this.ctx.sampleRate || 48000
    const buf = this.ctx.createBuffer(1, sr, sr)
    const ch = buf.getChannelData(0)
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1
    return buf
  }

  play(event, ctx = {}) {
    const now = this.ctx.currentTime + 0.004
    const minGap = GAP[event] ?? 0.045
    if (now - (this.last.get(event) ?? -10) < minGap) return
    this.last.set(event, now)

    if (event === 'hover' || event === 'click' || event === 'start') {
      this._playUi(event, now)
      return
    }

    if (ctx.type === 'sentinel') {
      const pan = clamp(ctx.x / 8, -.6, .6)
      if (event === 'windup') {
        this._noiseBurst(now,.83,.13,190,2100,.49,pan)
        this._tone(now,.86,.13,47,108,'triangle',.38,pan)
        return
      }
      if (event === 'laser') {
        this._noiseBurst(now,.56,.46,3600,115,.018,pan)
        this._tone(now,.58,.38,133,31,'sine',.005,pan)
        return
      }
      if (['hit','parry','crush'].includes(event)) {
        const hard = event !== 'hit'
        this._tone(now,hard?.46:.21,hard?.39:.2,158,39,'sine',.002,pan)
        this._noiseBurst(now,.13,.26,3900,480,.001,pan)
        for (const f of [731,1154,1931]) {
          const pitch = event === 'parry' ? f*1.41 : f
          this._tone(now,hard?.78:.19,hard?.096:.044,pitch,pitch*.97,'sine',.001,pan)
        }
        return
      }
    }

    const key = resolveSfxKey(event, ctx)
    if (!key) return

    const duck = DUCK[key]
    if (duck) this.mixer.duck(duck[0], duck[1], duck[2])

    let pan = typeof ctx.x === 'number' ? clamp(ctx.x / 6, -0.75, 0.75) : 0
    let rate = 1
    if (event === 'shot') {
      this.shotParity *= -1
      pan = clamp(pan + this.shotParity * 0.14, -0.75, 0.75)
      rate = 0.96 + Math.random() * 0.08
    } else if (event === 'hit') {
      rate = 0.95 + Math.random() * 0.10
    } else if (event === 'orb') {
      if (now - this.lastOrbAt > 1.6) this.orbStep = 0
      const semi = ORB_LADDER[Math.min(this.orbStep, ORB_LADDER.length - 1)]
      rate = 2 ** (semi / 12)
      this.orbStep++
      this.lastOrbAt = now
    }

    const buffer = this.assets.get(key)
    if (buffer) {
      if (this.activeCount >= MAX_POLYPHONY) return
      const src = this.ctx.createBufferSource()
      src.buffer = buffer
      src.playbackRate.setValueAtTime(rate, now)
      const gain = this.ctx.createGain()
      gain.gain.setValueAtTime(GAIN[key] ?? 0.9, now)
      src.connect(gain)
      this._route(gain, pan)
      this.activeCount++
      src.onended = () => { this.activeCount = Math.max(0, this.activeCount - 1) }
      src.start(now)
    } else {
      this._fallbackSynth(event, now, pan, rate)
    }
  }

  _route(node, pan) {
    if (pan && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner()
      p.pan.setValueAtTime(pan, this.ctx.currentTime)
      node.connect(p).connect(this.mixer.sfxInput)
    } else {
      node.connect(this.mixer.sfxInput)
    }
  }

  _tone(t, dur, amp, f0, f1 = f0, type = 'sine', attack = 0.004, pan = 0) {
    const osc = this.ctx.createOscillator()
    osc.type = type
    osc.frequency.setValueAtTime(f0, t)
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur)
    const env = this.ctx.createGain()
    env.gain.setValueAtTime(0.0001, t)
    env.gain.linearRampToValueAtTime(amp, t + attack)
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    osc.connect(env)
    this._route(env, pan)
    osc.start(t)
    osc.stop(t + dur + 0.02)
  }

  _noiseBurst(t, dur, amp, f0, f1, attack = 0.004, pan = 0) {
    const src = this.ctx.createBufferSource()
    src.buffer = this.noise
    src.loop = true
    const filter = this.ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.Q.value = 1.1
    filter.frequency.setValueAtTime(f0, t)
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur)
    const env = this.ctx.createGain()
    env.gain.setValueAtTime(0.0001, t)
    env.gain.linearRampToValueAtTime(amp, t + attack)
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(filter).connect(env)
    this._route(env, pan)
    src.start(t)
    src.stop(t + dur + 0.02)
  }

  _playUi(event, t) {
    if (event === 'hover') {
      this._tone(t, 0.14, 0.05, 1174.7, 1318.5, 'sine', 0.003)
      this._tone(t, 0.09, 0.02, 2349.3, 2349.3, 'sine', 0.002)
    } else if (event === 'click') {
      this._tone(t, 0.24, 0.11, hz(74), hz(74), 'triangle', 0.002, -0.1)
      this._tone(t + 0.028, 0.30, 0.08, hz(81), hz(81), 'sine', 0.003, 0.12)
    } else if (event === 'start') {
      this._tone(t, 0.55, 0.28, 110, 42, 'sine', 0.004)
      const notes = [50, 57, 62, 69, 74, 81]
      notes.forEach((n, i) => {
        this._tone(t + i * 0.058, 1.4, 0.12, hz(n), hz(n), 'triangle', 0.004, (i - 2.5) * 0.16)
      })
    }
  }

  _fallbackSynth(event, t, pan, rate) {
    switch (event) {
      case 'shot':
        this._noiseBurst(t, 0.18, 0.16, 3600 * rate, 650, 0.003, pan)
        this._tone(t, 0.16, 0.14, 1480 * rate, 380, 'sawtooth', 0.002, pan)
        break
      case 'hit':
        this._noiseBurst(t, 0.12, 0.18, 2800 * rate, 300, 0.002, pan)
        this._tone(t, 0.11, 0.18, 240 * rate, 65, 'triangle', 0.002, pan)
        break
      case 'kill':
        this._tone(t, 0.45, 0.28, 120, 34, 'sine', 0.003, pan)
        this._noiseBurst(t, 0.48, 0.26, 1800, 140, 0.004, pan)
        this._tone(t + 0.04, 0.42, 0.09, hz(74), hz(81), 'triangle', 0.005, pan)
        break
      case 'orb':
        this._tone(t, 0.45, 0.14, hz(81) * rate, hz(81) * rate, 'sine', 0.003, pan)
        this._tone(t + 0.04, 0.55, 0.11, hz(86) * rate, hz(86) * rate, 'triangle', 0.003, pan)
        break
      case 'dash':
        this._tone(t, 0.25, 0.22, 160, 48, 'sine', 0.003)
        this._noiseBurst(t, 0.65, 0.26, 480, 5200, 0.04, -0.3)
        this._noiseBurst(t + 0.09, 0.55, 0.22, 4800, 420, 0.04, 0.35)
        break
      case 'shield':
        [62, 69, 74, 81].forEach((n, i) => this._tone(t + i * 0.04, 1.1, 0.1, hz(n), hz(n), 'triangle', 0.006))
        break
      case 'block':
        this._tone(t, 0.38, 0.2, 1240, 620, 'triangle', 0.002, pan)
        this._noiseBurst(t, 0.22, 0.2, 2600, 700, 0.002, pan)
        break
      case 'warning':
        this._tone(t, 0.24, 0.14, 740, 660, 'sawtooth', 0.004, pan)
        this._tone(t + 0.22, 0.26, 0.14, 880, 740, 'sawtooth', 0.004, pan)
        break
      case 'laser':
        this._tone(t, 0.65, 0.28, 220, 46, 'sawtooth', 0.005, pan)
        this._noiseBurst(t, 0.85, 0.32, 4200, 180, 0.01, pan)
        break
      case 'dragon': {
        this._tone(t, 2.2, 0.32, 130, 42, 'sawtooth', 0.08)
        this._noiseBurst(t, 2.1, 0.28, 280, 2200, 0.25)
        const notes = [38, 50, 57, 62, 69, 74]
        notes.forEach((n, i) => this._tone(t + i * 0.09, 1.8, 0.12, hz(n), hz(n), 'triangle', 0.01))
        break
      }
      case 'damage':
        this._tone(t, 0.55, 0.32, 150, 38, 'sawtooth', 0.003)
        this._noiseBurst(t, 0.45, 0.28, 1200, 120, 0.003)
        break
      default:
        this._tone(t, 0.9, 0.24, 146.83, 73.42, 'triangle', 0.01, pan)
        this._noiseBurst(t, 0.9, 0.18, 900, 260, 0.03, pan)
    }
  }

  dispose() {
    this.last.clear()
    this.activeCount = 0
  }
}
