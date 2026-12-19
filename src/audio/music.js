const INTRO_END = 10.5
const ARRIVAL_HANDOFF = 11.6

export function resolveTrack(state = {}) {
  const phase = state.phase || state.mood || 'menu'
  if (phase === 'preview' || (state.dragon > 0 && phase !== 'win' && phase !== 'loss') || state.mood === 'dragon') {
    return { key: 'bgm-dragon', loop: true }
  }
  if (phase === 'intro') {
    if ((state.t || 0) >= INTRO_END) return { key: 'bgm-road', loop: true }
    return { key: 'bgm-intro', loop: false, offset: Math.max(0, state.t || 0) }
  }
  if (phase === 'flight') {
    if (state.boss) {
      if (state.boss.state === 'fall') return { key: null, loop: false }
      if (state.boss.state === 'ignite' || state.boss.rage) return { key: 'bgm-boss-rage', loop: true }
      return { key: 'bgm-boss', loop: true }
    }
    const stage = state.stage || 0
    return { key: stage === 0 ? 'bgm-road' : stage === 1 ? 'bgm-abyss' : 'bgm-gate', loop: true }
  }
  if (phase === 'win') {
    const arrival = state.arrival ?? 0
    if (arrival < ARRIVAL_HANDOFF) return { key: 'bgm-arrival', loop: false, offset: Math.max(0, arrival) }
    return { key: 'bgm-summit', loop: true }
  }
  if (phase === 'loss') return { key: 'bgm-loss', loop: true }
  return { key: 'bgm-menu', loop: true }
}

function fadeTime(fromKey, toKey) {
  if (toKey === null) return 0.85
  if (fromKey === null) return 0.60
  if (toKey === 'bgm-dragon') return 0.35
  if (fromKey === 'bgm-dragon') return 1.0
  if (fromKey === 'bgm-boss' && toKey === 'bgm-boss-rage') return 0.45
  if (toKey === 'bgm-boss') return 0.65
  if (fromKey === 'bgm-intro' && toKey === 'bgm-road') return 0.35
  if (fromKey === 'bgm-arrival' && toKey === 'bgm-summit') return 1.2
  if (['bgm-road', 'bgm-abyss', 'bgm-gate'].includes(fromKey) && ['bgm-road', 'bgm-abyss', 'bgm-gate'].includes(toKey)) {
    return 1.4
  }
  return 0.8
}

export class MusicDirector {
  constructor(ctx, assets, mixer) {
    this.ctx = ctx
    this.assets = assets
    this.mixer = mixer
    this.currentKey = null
    this.active = null
    this.fallback = null
    this.lastState = null
    this._lastArrival = 0
    this._lastIntroT = 0
    this._usingFallback = false
    this._wasPaused = false
  }

  sync(state) {
    if (!state) return
    const prevArrival = this._lastArrival
    const prevIntroT = this._lastIntroT
    this._lastArrival = state.arrival ?? 0
    this._lastIntroT = state.t ?? 0
    const wasPaused = this._wasPaused
    const paused = Boolean(state.paused)
    this._wasPaused = paused
    this.lastState = state

    const target = resolveTrack(state)
    const arrivalRewound = target.key === 'bgm-arrival' && this.currentKey === 'bgm-arrival' && this._lastArrival + 0.5 < prevArrival
    const introRewound = target.key === 'bgm-intro' && this.currentKey === 'bgm-intro' && this._lastIntroT + 0.5 < prevIntroT

    if (target.key !== this.currentKey || arrivalRewound || introRewound) {
      const fade = arrivalRewound || introRewound ? 0.25 : fadeTime(this.currentKey, target.key)
      this._switchTo(target, fade)
    } else if (wasPaused && !paused && this.active && !this.active.loop) {
      const played = (this.ctx.currentTime - this.active.startedAt) + this.active.startedOffset
      if (Math.abs(played - (target.offset ?? 0)) > 0.35) {
        this._switchTo(target, 0.15)
      }
    }
  }

  onAssetReady(key) {
    if (!this.lastState || key !== this.currentKey || !this._usingFallback) return
    const target = resolveTrack(this.lastState)
    if (target.key !== key) return
    this._switchTo(target, 0.5)
  }

  _fadeOutGain(g, now, fade) {
    if (g.cancelAndHoldAtTime) {
      g.cancelAndHoldAtTime(now)
    } else {
      g.cancelScheduledValues(now)
      g.setValueAtTime(Math.max(0.0001, g.value), now)
    }
    g.linearRampToValueAtTime(0, now + fade)
  }

  _stopActive(fade) {
    const prev = this.active
    this.active = null
    if (!prev) return
    const now = this.ctx.currentTime
    this._fadeOutGain(prev.gain.gain, now, fade)
    try { prev.src.stop(now + fade + 0.05) } catch {}
  }

  _stopFallback(fade) {
    const fb = this.fallback
    this.fallback = null
    this._usingFallback = false
    if (!fb) return
    const now = this.ctx.currentTime
    this._fadeOutGain(fb.gain.gain, now, fade)
    for (const osc of fb.oscs) {
      try { osc.stop(now + fade + 0.05) } catch {}
    }
  }

  _startFallback(key, fade) {
    this._stopFallback(0.2)
    const now = this.ctx.currentTime
    const gain = this.ctx.createGain()
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.linearRampToValueAtTime(0.08, now + Math.max(0.2, fade))
    gain.connect(this.mixer.musicInput)
    const freqs = key === 'bgm-summit' || key === 'bgm-arrival'
      ? [146.83, 220.0, 293.66]
      : key === 'bgm-boss' || key === 'bgm-boss-rage'
        ? [73.42, 110.0, 155.56, 220.0]
        : key === 'bgm-abyss'
          ? [73.42, 110.0, 155.56]
          : [73.42, 146.83, 220.0]
    const oscs = freqs.map((f, i) => {
      const osc = this.ctx.createOscillator()
      osc.type = i === 0 ? 'triangle' : 'sine'
      osc.frequency.setValueAtTime(f, now)
      osc.connect(gain)
      osc.start(now)
      return osc
    })
    this.fallback = { gain, oscs }
    this._usingFallback = true
  }

  _switchTo(target, fade) {
    this.currentKey = target.key
    if (!target.key) {
      this._stopFallback(fade)
      this._stopActive(fade)
      return
    }
    const buffer = this.assets.get(target.key)
    if (!buffer) {
      this._stopActive(fade)
      this._startFallback(target.key, fade)
      this.assets.ensure?.(target.key, key => this.onAssetReady(key))
      return
    }
    this._stopFallback(Math.min(0.4, fade))
    this._stopActive(fade)

    const now = this.ctx.currentTime
    const offset = target.offset ? Math.min(target.offset, Math.max(0, buffer.duration - 0.1)) : 0
    const loop = Boolean(target.loop)
    const src = this.ctx.createBufferSource()
    src.buffer = buffer
    src.loop = loop
    const gain = this.ctx.createGain()
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.linearRampToValueAtTime(1, now + Math.max(0.04, fade))
    src.connect(gain).connect(this.mixer.musicInput)
    src.start(now, offset)
    this.active = { src, gain, key: target.key, loop, startedAt: now, startedOffset: offset }
    this._usingFallback = false
  }

  dispose() {
    this._stopActive(0.02)
    this._stopFallback(0.02)
    this.currentKey = null
  }
}
