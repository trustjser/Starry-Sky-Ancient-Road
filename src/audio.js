// Eight bars in D pentatonic. Each line is one bass note and four open strings.
const strings = [
  [38, 50, 53, 57, 62], [36, 48, 55, 60, 67],
  [41, 48, 53, 57, 65], [43, 50, 55, 57, 62],
  [38, 50, 57, 62, 65], [41, 53, 57, 60, 65],
  [36, 48, 55, 60, 67], [38, 50, 53, 57, 62],
]
const picking = [
  [1, 0, 3, 4, 0, 2, 3, 0], [1, 0, 2, 0, 4, 0, 3, 2],
  [1, 3, 4, 0, 0, 3, 2, 0], [1, 0, 3, 2, 4, 0, 0, 0],
]
// [onset, MIDI note, length], with onset and length in eighth notes.
const melody = [
  [[2, 69, 2.7], [5, 72, .9], [6, 74, 3.8]],
  [[3, 72, 1.3], [5, 67, 2.5]],
  [[1, 65, 2.8], [4, 67, .9], [5, 69, 3.6]],
  [[3, 67, 2.6], [6, 62, 1.6]],
  [[0, 69, 1.9], [2, 74, 3.4], [6, 77, 1], [7, 79, 1]],
  [[0, 81, 3.6], [4, 79, .9], [5, 77, 2.9]],
  [[1, 72, 1.7], [3, 69, .96], [4, 67, 2.8]],
  [[0, 62, 5.8]],
]
const modes = { menu: 70, paused: 62, intro: 64, flight: 91, dragon: 112, win: 78, loss: 59 }
const gap = { hover: .09, shot: .08, hit: .085, kill: .1, orb: .07, block: .11, damage: .2 }
const hz = n => 440 * 2 ** ((n - 69) / 12)
const clamp = v => Math.max(0, Math.min(1, Number(v) || 0))

// A shared stereo impulse with a brief pre-delay and a soft, diffuse tail.
function impulse(ctx) {
  const buffer = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 2.65), ctx.sampleRate)
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c)
    const start = Math.floor(ctx.sampleRate * (.027 + c * .003))
    let low = 0
    for (let i = start; i < data.length; i++) {
      low = low * .58 + Math.random() * .84 - .42
      data[i] = low * (1 - i / data.length) ** 3
    }
  }
  return buffer
}

export class Soundscape {
  music = .65
  effects = .8
  mood = 'menu'
  step = 0
  last = new Map()

  // Called on a gesture. A suspended context (e.g. after a phone call) can
  // be resumed by the next gesture without layering another score over it.
  unlock() {
    const Audio = globalThis.AudioContext || globalThis.webkitAudioContext
    if (!Audio) return
    if (!this.ctx) {
      try {
        this.ctx = new Audio({ latencyHint: 'interactive' })
        this.setup()
      } catch {
        this.dispose()
        return
      }
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {})
    this.schedule()
  }

  setup() {
    const ctx = this.ctx
    const compressor = ctx.createDynamicsCompressor()
    compressor.threshold.value = -15
    compressor.knee.value = 9
    compressor.ratio.value = 6
    compressor.attack.value = .004
    compressor.release.value = .19
    const limit = ctx.createWaveShaper()
    limit.curve = Float32Array.from({ length: 1025 }, (_, i) => .94 * Math.tanh((i / 512 - 1) * 1.15))
    compressor.connect(limit).connect(ctx.destination)

    const room = impulse(ctx)
    const bus = mix => {
      const input = ctx.createGain(), level = ctx.createGain()
      const reverb = ctx.createConvolver(), wet = ctx.createGain()
      reverb.buffer = room
      wet.gain.value = mix
      // Level after the tail means muting either slider is immediate.
      input.connect(reverb).connect(wet).connect(level)
      input.connect(level)
      level.gain.value = 0
      level.connect(compressor)
      return { input, level: level.gain }
    }
    this.score = bus(.43)
    this.fx = bus(.21)
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const noise = this.noise.getChannelData(0)
    for (let i = 0; i < noise.length; i++) noise[i] = Math.random() * 2 - 1
    const wave = partials => ctx.createPeriodicWave(new Float32Array(partials.length), new Float32Array(partials))
    this.waves = {
      silk: wave([0, 1, .62, .29, .12, .08, .121, .07, .03, .059]),
      wind: wave([0, 1, .27, .088, .057, .021]),
      haze: wave([0, 1, .15, .16, .045, .024]),
    }
    this.next = ctx.currentTime + .015
    this.setVolume(this.music, this.effects)
    ctx.onstatechange = () => this.schedule()
  }

  setVolume(music, effects) {
    this.music = clamp(music)
    this.effects = clamp(effects)
    if (!this.ctx) return
    const now = this.ctx.currentTime
    this.score.level.setTargetAtTime(this.music * (this.mood === 'paused' ? .34 : 1), now, .035)
    this.fx.level.setTargetAtTime(this.effects, now, .02)
    this.schedule()
  }

  setMood(mood) {
    if (!Object.hasOwn(modes, mood) || this.mood === mood) return
    this.mood = mood
    if (mood === 'win' || mood === 'loss' || mood === 'menu') {
      this.step = mood === 'win' ? 16 : 0
      this.next = (this.ctx?.currentTime || 0) + .15
    }
    this.setVolume(this.music, this.effects)
  }

  schedule() {
    clearTimeout(this.timer)
    if (this.ctx?.state !== 'running' || !this.music) return
    const now = this.ctx.currentTime
    // Schedule on the audio clock. Drop missed beats after a background tab
    // resumes instead of firing them all in one frame.
    this.next = Math.max(now + .012, this.next)
    while (this.next < now + .22) {
      const beat = 30 / modes[this.mood]
      this.compose(this.next, beat)
      this.step = (this.step + 1) % 128
      this.next += beat
    }
    this.timer = setTimeout(() => this.schedule(), 90)
  }

  dispose() {
    clearTimeout(this.timer)
    if (!this.ctx) return
    this.ctx.onstatechange = null
    this.ctx.close().catch(() => {})
    this.ctx = this.score = this.fx = this.noise = this.waves = null
    this.last.clear()
  }

  // Finite source lifetimes keep the graph small even during sustained fire.
  voice(bus, src, t, length, power, attack, pan, sustain = false, filter = null) {
    const ctx = this.ctx, env = ctx.createGain()
    env.gain.setValueAtTime(0, t)
    env.gain.linearRampToValueAtTime(power, t + attack)
    if (sustain) env.gain.linearRampToValueAtTime(power * .8, t + length * .68)
    env.gain.exponentialRampToValueAtTime(.00001, t + length)
    if (filter) src.connect(filter).connect(env)
    else src.connect(env)
    if (pan && ctx.createStereoPanner) {
      const stereo = ctx.createStereoPanner()
      stereo.pan.value = pan
      env.connect(stereo).connect(bus.input)
    } else env.connect(bus.input)
    src.start(t)
    src.stop(t + length + .012)
  }

  tone(bus, t, length, power, from, to = from, type = 'sine', attack = .006, pan = 0) {
    const osc = this.ctx.createOscillator()
    if (this.waves[type]) osc.setPeriodicWave(this.waves[type])
    else osc.type = type
    osc.frequency.setValueAtTime(from, t)
    osc.frequency.exponentialRampToValueAtTime(to, t + length)
    this.voice(bus, osc, t, length, power, attack, pan, type === 'haze' || type === 'wind')
    return osc
  }

  air(bus, t, length, power, from, to, attack = .02, pan = 0) {
    const src = this.ctx.createBufferSource(), filter = this.ctx.createBiquadFilter()
    src.buffer = this.noise
    src.loop = true
    filter.type = 'bandpass'
    filter.Q.value = .84
    filter.frequency.setValueAtTime(from, t)
    filter.frequency.exponentialRampToValueAtTime(to, t + length)
    this.voice(bus, src, t, length, power, attack, pan, false, filter)
  }

  pluck(bus, t, midi, power, length, pan) {
    const f = hz(midi)
    const string = this.tone(bus, t, length, power, f, f, 'silk', .005, pan)
    string.detune.setValueAtTime(19, t)
    string.detune.linearRampToValueAtTime(0, t + .055)
    if (length > 1.4) {
      string.detune.linearRampToValueAtTime(0, t + .21)
      string.detune.linearRampToValueAtTime(52, t + .34)
      string.detune.linearRampToValueAtTime(0, t + .6)
    }
    this.tone(bus, t, length * .53, power * .26, f * 2.006, f * 2, 'sine', .004, pan)
  }

  drum(bus, t, power) {
    this.tone(bus, t, .74, power, 92, 37)
    this.tone(bus, t, .135, power * .52, 188, 53)
    this.air(bus, t, .27, power * .67, 850, 170, .005)
  }

  compose(t, beat) {
    const bar = Math.floor(this.step / 8) % 8, slot = this.step % 8
    const rush = this.mood === 'dragon', flying = this.mood === 'flight' || rush
    const quiet = this.mood === 'loss' || this.mood === 'paused'
    const chord = strings[bar], bus = this.score
    if (!slot) {
      for (const i of [0, 2, 3]) {
        const f = hz(chord[i])
        this.tone(bus, t, 12 * beat, i ? .048 : .087, f, f * 1.002, 'haze', 2 * beat, (i - 2) * .19)
        this.tone(bus, t + .031, 11 * beat, .029, f * .995, f, 'haze', 2 * beat, .35)
      }
      this.air(bus, t, 10 * beat, .024, 620, 2100, beat * 3, -.41)
    }
    if (quiet) return
    if (flying && (!slot || slot === 4 || slot === 7 || (rush && slot % 2))) {
      this.drum(bus, t, (!slot ? .19 : slot === 4 ? .119 : .068) * (rush ? 1.3 : 1))
    }
    const index = picking[(bar + (this.step >= 64 ? 2 : 0)) % 4][slot]
    if (index) this.pluck(bus, t, chord[index], slot ? .094 : .14, slot === 4 ? 1.9 : 1.28, slot % 3 ? -.28 : .26)
    if (rush) this.pluck(bus, t + beat * .46, chord[4 - slot % 3] + 12, .068, .86, .42)
    const note = melody[bar].find(n => n[0] === slot)
    if (!note) return
    const f = hz(note[1]), length = note[2] * beat
    const flute = this.tone(bus, t, length, .066, f, f, 'wind', .083, .18)
    const breath = Float32Array.from({ length: 90 }, (_, i) => {
      const at = i * length / 89
      return -83 * Math.exp(-31 * at) + 13 * Math.sin(31 * at) * Math.min(1, at * 4)
    })
    flute.detune.setValueCurveAtTime(breath, t, length)
    this.air(bus, t, length, .028, 2700, 1460, .086, .18)
  }

  play(event) {
    if (!this.ctx || !this.effects) return
    const t = this.ctx.currentTime + .008
    if (t - (this.last.get(event) ?? -1) < (gap[event] ?? .046)) return
    this.last.set(event, t)
    const bus = this.fx
    const tone = (...args) => this.tone(bus, t, ...args)
    const air = (...args) => this.air(bus, t, ...args)
    const chord = (notes, stagger, power, length) => notes.forEach((n, i) =>
      this.pluck(bus, t + i * stagger, n, power, length, i % 2 ? -.2 : .2))
    switch (event) {
      case 'hover': tone(.21, .034, 880, 990); break
      case 'click': chord([74, 81], .045, .071, .48); break
      case 'start': chord([50, 57, 62, 69, 72, 74], .082, .144, 2.4); break
      case 'ritual':
        chord([50, 53, 57, 62, 69], .46, .11, 2.95)
        air(3.75, .14, 183, 1670, 2.2)
        break
      case 'ascend':
        this.drum(bus, t, .235)
        tone(3.35, .12, 73, 146, 'haze', 1.25)
        air(3.28, .22, 160, 2700, 2.48)
        break
      case 'land':
        this.drum(bus, t, .16)
        // Inharmonic partials give the mountain bell a bronze shimmer.
        for (const [i,f] of [146.83, 295.5, 351, 432, 597.2, 819.4, 1189].entries())
          tone(5.2-i*.41, .13/(1+.76*i), f*1.009, f, 'sine', .008)
        break
      case 'dawn':
        chord([62, 69, 74, 79, 81], .28, .087, 3.7)
        this.air(bus, t, 3.8, .11, 1300, 370, .62, -.51)
        break
      case 'launch':
        this.drum(bus, t, .21)
        air(1.76, .27, 270, 4600, .56)
        tone(1.87, .104, 73, 292, 'haze', .48)
        break
      case 'shot':
        air(.22, .092, 2500, 400, .009)
        tone(.187, .061, 923 + Math.random() * 130, 294, 'triangle')
        break
      case 'hit':
        air(.155, .14, 3300, 330, .004)
        tone(.104, .079, 290, 93)
        break
      case 'kill':
        air(.72, .26, 916, 95)
        this.drum(bus, t, .188)
        chord([74, 81], .081, .057, .67)
        break
      case 'damage':
        this.drum(bus, t, .25)
        air(.65, .286, 1100, 116)
        tone(.54, .13, 147, 43, 'silk')
        break
      case 'orb': chord([81, 86], .083, .114, .76); break
      case 'dash':
        air(.78, .24, 510, 5600, .143, -.36)
        this.air(bus, t + .12, .72, .24, 5300, 390, .09, .42)
        tone(.59, .091, 138, 880, 'wind', .053)
        break
      case 'shield':
        air(.82, .164, 334, 2050, .18)
        chord([62, 69, 77, 81, 86], .051, .105, 1.52)
        break
      case 'block':
        tone(.56, .089, 1080, 557)
        air(.33, .2, 1730, 590)
        break
      case 'warning':
        for (let i = 0; i < 2; i++) this.tone(bus, t + i * .242, .35, .09, 587, 558, 'triangle')
        break
      case 'laser':
        air(.884, .39, 3890, 164, .04)
        tone(.627, .159, 269, 58, 'silk')
        break
      case 'dragon':
        air(2.58, .325, 200, 1840, .61)
        tone(2.84, .18, 106, 35, 'silk', .32)
        chord([38, 50, 57, 62, 69, 74, 81], .134, .152, 2.18)
        break
      case 'win':
        this.drum(bus, t, .184)
        chord([50, 57, 62, 65, 69, 72, 74, 81, 86], .127, .158, 3)
        break
      case 'loss': chord([62, 57, 53, 50, 38], .32, .146, 2.96); break
    }
  }
}
