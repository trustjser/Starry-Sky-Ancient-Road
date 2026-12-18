import { AssetBank, BOSS_ASSET_KEYS } from './audio/assets.js'
import { AudioMixer } from './audio/mixer.js'
import { MusicDirector } from './audio/music.js'
import { SfxEngine } from './audio/sfx.js'
import { AmbienceEngine } from './audio/ambience.js'

const clamp = v => Math.max(0, Math.min(1, Number(v) || 0))

export class Soundscape {
  music = 0.65
  effects = 0.8
  mood = 'menu'
  _bossAssetsEnsured = false
  state = {
    mood: 'menu',
    phase: 'menu',
    stage: 0,
    speed: 0,
    dash: 0,
    shield: 0,
    dragon: 0,
    hp: 100,
    hazard: null,
    boss: null,
    paused: false,
    hidden: false,
    t: 0,
    arrival: 0,
    x: 0,
    y: 0,
  }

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
    if (this.ctx.state !== 'running') this.ctx.resume().then(() => this._applyState()).catch(() => {})
    this._applyState()
  }

  setup() {
    this.mixer = new AudioMixer(this.ctx)
    this.assets = new AssetBank(this.ctx)
    this.musicDir = new MusicDirector(this.ctx, this.assets, this.mixer)
    this.sfx = new SfxEngine(this.ctx, this.assets, this.mixer)
    this.ambience = new AmbienceEngine(this.ctx, this.mixer)
    this.assets.preload(key => this.musicDir?.onAssetReady(key))
    this.ctx.onstatechange = () => this._applyState()
    this._applyState()
  }

  setVolume(music, effects) {
    this.music = clamp(music)
    this.effects = clamp(effects)
    if (!this.mixer) return
    this.mixer.setVolume(this.music, this.effects, this.state.paused, this.state.hidden)
  }

  setMood(mood) {
    if (!mood) return
    this.mood = mood
    const paused = mood === 'paused'
    const phase = paused ? this.state.phase : mood
    this.sync({ ...this.state, mood, phase, paused })
  }

  sync(nextState = {}) {
    this.state = { ...this.state, ...nextState }
    if (nextState.mood) this.mood = nextState.mood
    else if (nextState.paused) this.mood = 'paused'
    else if (nextState.dragon > 0 || nextState.phase === 'preview') this.mood = 'dragon'
    else if (nextState.phase) this.mood = nextState.phase
    this.state.mood = this.mood
    this._applyState()
  }

  _applyState() {
    if (!this.ctx || !this.mixer) return
    const s = this.state
    if (s.boss && !this._bossAssetsEnsured) {
      this._bossAssetsEnsured = true
      this.assets?.ensureMany?.(BOSS_ASSET_KEYS, key => this.musicDir?.onAssetReady(key))
    }
    this.mixer.setVolume(this.music, this.effects, s.paused, s.hidden)
    const lowHp = s.phase === 'flight' && !s.paused && s.hp > 0 && s.hp < 35
    const counterFocus = s.phase === 'flight' && !s.paused && Boolean(s.boss && ((s.boss.stagger || 0) > 0 || (s.boss.perfect || 0) > 0))
    const cutoff = s.paused ? 550 : lowHp ? 1800 : counterFocus ? 2600 : 20000
    this.mixer.setFilterTarget(cutoff, s.paused ? 0.14 : counterFocus ? 0.08 : 0.22)
    if (this.ctx.state === 'running') {
      this.musicDir.sync(s)
      this.ambience.sync(s)
    }
  }

  play(event, ctx = {}) {
    if (!this.ctx || !this.sfx || !this.effects || this.state.hidden) return
    if (this.ctx.state !== 'running') this.ctx.resume().then(() => this._applyState()).catch(() => {})
    this.sfx.play(event, ctx)
  }

  dispose() {
    if (!this.ctx) return
    this.ctx.onstatechange = null
    this.musicDir?.dispose()
    this.ambience?.dispose()
    this.sfx?.dispose()
    this.assets?.dispose()
    this.mixer?.dispose()
    this.ctx.close().catch(() => {})
    this._bossAssetsEnsured = false
    this.ctx = this.mixer = this.assets = this.musicDir = this.sfx = this.ambience = null
  }
}
