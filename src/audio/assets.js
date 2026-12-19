export const AUDIO_MANIFEST = Object.freeze([
  // BGM (11 tracks)
  { key: 'bgm-menu', file: 'bgm-menu.m4a', kind: 'bgm', priority: 'high' },
  { key: 'bgm-intro', file: 'bgm-intro.m4a', kind: 'bgm', priority: 'high' },
  { key: 'bgm-road', file: 'bgm-road.m4a', kind: 'bgm', priority: 'high' },
  { key: 'bgm-abyss', file: 'bgm-abyss.m4a', kind: 'bgm', priority: 'low' },
  { key: 'bgm-gate', file: 'bgm-gate.m4a', kind: 'bgm', priority: 'low' },
  { key: 'bgm-boss', file: 'bgm-boss.m4a', kind: 'bgm', priority: 'low' },
  { key: 'bgm-boss-rage', file: 'bgm-boss-rage.m4a', kind: 'bgm', priority: 'low' },
  { key: 'bgm-dragon', file: 'bgm-dragon.m4a', kind: 'bgm', priority: 'low' },
  { key: 'bgm-arrival', file: 'bgm-arrival.m4a', kind: 'bgm', priority: 'low' },
  { key: 'bgm-summit', file: 'bgm-summit.m4a', kind: 'bgm', priority: 'low' },
  { key: 'bgm-loss', file: 'bgm-loss.m4a', kind: 'bgm', priority: 'low' },

  // SFX (42 samples: 24 general + 18 boss)
  { key: 'sfx-shot', file: 'sfx-shot.m4a', kind: 'sfx', priority: 'high' },
  { key: 'sfx-hit-wyvern', file: 'sfx-hit-wyvern.m4a', kind: 'sfx', priority: 'high' },
  { key: 'sfx-hit-eye', file: 'sfx-hit-eye.m4a', kind: 'sfx', priority: 'high' },
  { key: 'sfx-kill-wyvern', file: 'sfx-kill-wyvern.m4a', kind: 'sfx', priority: 'high' },
  { key: 'sfx-kill-eye', file: 'sfx-kill-eye.m4a', kind: 'sfx', priority: 'high' },
  { key: 'sfx-damage', file: 'sfx-damage.m4a', kind: 'sfx', priority: 'high' },
  { key: 'sfx-dash', file: 'sfx-dash.m4a', kind: 'sfx', priority: 'high' },
  { key: 'sfx-shield', file: 'sfx-shield.m4a', kind: 'sfx', priority: 'high' },
  { key: 'sfx-block', file: 'sfx-block.m4a', kind: 'sfx', priority: 'high' },
  { key: 'sfx-orb', file: 'sfx-orb.m4a', kind: 'sfx', priority: 'high' },
  { key: 'sfx-ritual', file: 'sfx-ritual.m4a', kind: 'sfx', priority: 'high' },
  { key: 'sfx-ascend', file: 'sfx-ascend.m4a', kind: 'sfx', priority: 'high' },
  { key: 'sfx-launch', file: 'sfx-launch.m4a', kind: 'sfx', priority: 'high' },
  { key: 'sfx-ray-warn', file: 'sfx-ray-warn.m4a', kind: 'sfx', priority: 'high' },
  { key: 'sfx-ray-fire', file: 'sfx-ray-fire.m4a', kind: 'sfx', priority: 'high' },
  { key: 'sfx-pulsar-warn', file: 'sfx-pulsar-warn.m4a', kind: 'sfx', priority: 'low' },
  { key: 'sfx-pulsar-wave', file: 'sfx-pulsar-wave.m4a', kind: 'sfx', priority: 'low' },
  { key: 'sfx-blackhole-warn', file: 'sfx-blackhole-warn.m4a', kind: 'sfx', priority: 'low' },
  { key: 'sfx-stage', file: 'sfx-stage.m4a', kind: 'sfx', priority: 'low' },
  { key: 'sfx-dragon', file: 'sfx-dragon.m4a', kind: 'sfx', priority: 'low' },
  { key: 'sfx-win', file: 'sfx-win.m4a', kind: 'sfx', priority: 'low' },
  { key: 'sfx-land', file: 'sfx-land.m4a', kind: 'sfx', priority: 'low' },
  { key: 'sfx-dawn', file: 'sfx-dawn.m4a', kind: 'sfx', priority: 'low' },
  { key: 'sfx-loss', file: 'sfx-loss.m4a', kind: 'sfx', priority: 'low' },

  // Boss Sentinel SFX (18 samples)
  { key: 'sfx-boss-summon', file: 'sfx-boss-summon.m4a', kind: 'sfx', priority: 'low' },
  { key: 'sfx-boss-awaken', file: 'sfx-boss-awaken.m4a', kind: 'sfx', priority: 'low' },
  { key: 'sfx-boss-ignite', file: 'sfx-boss-ignite.m4a', kind: 'sfx', priority: 'low' },
  { key: 'sfx-boss-shatter', file: 'sfx-boss-shatter.m4a', kind: 'sfx', priority: 'low' },
  { key: 'sfx-boss-wind-sweep', file: 'sfx-boss-wind-sweep.m4a', kind: 'sfx', priority: 'low' },
  { key: 'sfx-boss-wind-ring', file: 'sfx-boss-wind-ring.m4a', kind: 'sfx', priority: 'low' },
  { key: 'sfx-boss-wind-cleave', file: 'sfx-boss-wind-cleave.m4a', kind: 'sfx', priority: 'low' },
  { key: 'sfx-boss-rush', file: 'sfx-boss-rush.m4a', kind: 'sfx', priority: 'low' },
  { key: 'sfx-boss-melee-sweep', file: 'sfx-boss-melee-sweep.m4a', kind: 'sfx', priority: 'low' },
  { key: 'sfx-boss-melee-cleave', file: 'sfx-boss-melee-cleave.m4a', kind: 'sfx', priority: 'low' },
  { key: 'sfx-boss-volley-slash', file: 'sfx-boss-volley-slash.m4a', kind: 'sfx', priority: 'low' },
  { key: 'sfx-boss-volley-ring', file: 'sfx-boss-volley-ring.m4a', kind: 'sfx', priority: 'low' },
  { key: 'sfx-boss-hit', file: 'sfx-boss-hit.m4a', kind: 'sfx', priority: 'low' },
  { key: 'sfx-boss-crush', file: 'sfx-boss-crush.m4a', kind: 'sfx', priority: 'low' },
  { key: 'sfx-boss-parry', file: 'sfx-boss-parry.m4a', kind: 'sfx', priority: 'low' },
  { key: 'sfx-boss-evade', file: 'sfx-boss-evade.m4a', kind: 'sfx', priority: 'low' },
  { key: 'sfx-boss-melee-hit', file: 'sfx-boss-melee-hit.m4a', kind: 'sfx', priority: 'low' },
  { key: 'sfx-boss-melee-block', file: 'sfx-boss-melee-block.m4a', kind: 'sfx', priority: 'low' },
].map(entry => Object.freeze(entry)))

export const AUDIO_FILES = Object.freeze(AUDIO_MANIFEST.map(a => a.file))
export const BOSS_ASSET_KEYS = Object.freeze(
  AUDIO_MANIFEST.filter(a => a.key.startsWith('bgm-boss') || a.key.startsWith('sfx-boss-')).map(a => a.key)
)

export function decodeBase64(b64) {
  const clean = b64.includes(',') ? b64.slice(b64.indexOf(',') + 1) : b64
  const binary = globalThis.atob(clean)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes.buffer
}

export function readOfflineBundle(doc = globalThis.document) {
  const el = doc?.getElementById?.('offline-audio')
  if (!el?.textContent) return null
  try {
    const parsed = JSON.parse(el.textContent)
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

export class AssetBank {
  constructor(ctx, { document = globalThis.document, fetch, baseUrl = './audio/' } = {}) {
    this.ctx = ctx
    this.doc = document
    const rawFetch = fetch === undefined ? globalThis.fetch : fetch
    this.fetchFn = rawFetch
      ? (rawFetch === globalThis.fetch ? (...args) => globalThis.fetch(...args) : rawFetch)
      : null
    this.baseUrl = baseUrl
    this.buffers = new Map()
    this.errors = new Map()
    this._inflight = new Map()
    this._callbacks = new Map()
    this.disposed = false
    this._offline = undefined
    this._promise = null
  }

  get(key) {
    return this.buffers.get(key) ?? null
  }

  get isReady() {
    return this.buffers.size > 0
  }

  async _loadRaw(file) {
    if (this._offline === undefined) this._offline = readOfflineBundle(this.doc)
    if (this._offline && Object.hasOwn(this._offline, file)) {
      return decodeBase64(this._offline[file])
    }
    if (!this.fetchFn) return null
    const fetchFn = this.fetchFn
    const res = await fetchFn(this.baseUrl + file)
    if (!res?.ok) return null
    return res.arrayBuffer()
  }

  _notifyReady(key, buffer) {
    const cbs = this._callbacks.get(key)
    if (!cbs) return
    this._callbacks.delete(key)
    for (const cb of cbs) cb(key, buffer)
  }

  _decodeOne(entry, onReady) {
    if (this.disposed) return Promise.resolve()
    const cached = this.buffers.get(entry.key)
    if (cached) {
      onReady?.(entry.key, cached)
      return Promise.resolve()
    }
    if (onReady) {
      let cbs = this._callbacks.get(entry.key)
      if (!cbs) {
        cbs = new Set()
        this._callbacks.set(entry.key, cbs)
      }
      cbs.add(onReady)
    }
    const existing = this._inflight.get(entry.key)
    if (existing) return existing
    const task = (async () => {
      try {
        const raw = await this._loadRaw(entry.file)
        if (!raw || this.disposed) return
        const buffer = await this.ctx.decodeAudioData(raw.slice(0))
        if (this.disposed) return
        this.buffers.set(entry.key, buffer)
        this._notifyReady(entry.key, buffer)
      } catch (err) {
        this.errors.set(entry.key, err)
      } finally {
        this._inflight.delete(entry.key)
        this._callbacks.delete(entry.key)
      }
    })()
    this._inflight.set(entry.key, task)
    return task
  }

  ensure(key, onReady) {
    const entry = AUDIO_MANIFEST.find(a => a.key === key)
    if (!entry) return Promise.resolve()
    return this._decodeOne(entry, onReady)
  }

  ensureMany(keys, onReady) {
    if (this.disposed || !keys?.length) return Promise.resolve()
    return Promise.all(keys.map(key => this.ensure(key, onReady))).then(() => {})
  }

  preload(onReady) {
    if (this._promise) return this._promise
    const high = AUDIO_MANIFEST.filter(a => a.priority === 'high')
    const low = AUDIO_MANIFEST.filter(a => a.priority === 'low')
    this._promise = (async () => {
      await Promise.all(high.map(entry => this._decodeOne(entry, onReady)))
      if (this.disposed) return
      await Promise.all(low.map(entry => this._decodeOne(entry, onReady)))
    })()
    return this._promise
  }

  dispose() {
    this.disposed = true
    this.buffers.clear()
    this.errors.clear()
    this._inflight.clear()
    this._callbacks.clear()
  }
}
