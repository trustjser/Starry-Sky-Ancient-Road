import test from 'node:test'
import assert from 'node:assert/strict'
import { MockAudioContext } from './helpers/mock-audio.js'
import { AUDIO_MANIFEST, AssetBank, decodeBase64, readOfflineBundle } from '../src/audio/assets.js'
import { AudioMixer } from '../src/audio/mixer.js'
import { MusicDirector, resolveTrack } from '../src/audio/music.js'
import { SfxEngine, resolveSfxKey } from '../src/audio/sfx.js'
import { Soundscape } from '../src/audio.js'

test('AUDIO_MANIFEST declares exact 9 BGM and 24 SFX entries with unique keys and files', () => {
  assert.equal(AUDIO_MANIFEST.length, 33)
  const bgm = AUDIO_MANIFEST.filter(a => a.kind === 'bgm')
  const sfx = AUDIO_MANIFEST.filter(a => a.kind === 'sfx')
  assert.equal(bgm.length, 9)
  assert.equal(sfx.length, 24)
  assert.equal(new Set(AUDIO_MANIFEST.map(a => a.key)).size, 33)
  assert.equal(new Set(AUDIO_MANIFEST.map(a => a.file)).size, 33)
  for (const item of AUDIO_MANIFEST) {
    assert.ok(item.file.endsWith('.m4a'), item.file)
    assert.ok(item.priority === 'high' || item.priority === 'low', item.key)
  }
})

test('AssetBank decodes offline JSON bundle with priority ordering and isolates per-file decode failures', async () => {
  const bundle = {}
  for (const { file } of AUDIO_MANIFEST) {
    bundle[file] = Buffer.from(file, 'utf8').toString('base64')
  }
  const fakeDoc = {
    getElementById(id) {
      return id === 'offline-audio' ? { textContent: JSON.stringify(bundle) } : null
    },
  }
  assert.equal(Object.keys(readOfflineBundle(fakeDoc)).length, 33)
  assert.equal(new TextDecoder().decode(new Uint8Array(decodeBase64(bundle['bgm-menu.m4a']))), 'bgm-menu.m4a')

  const ctx = new MockAudioContext({ failDecode: new Set(['sfx-loss.m4a']) })
  const readyKeys = []
  const bank = new AssetBank(ctx, { document: fakeDoc, fetch: () => { throw new Error('should not fetch offline') } })
  await bank.preload(key => readyKeys.push(key))

  assert.ok(bank.get('bgm-menu'))
  assert.equal(bank.get('bgm-menu').tag, 'bgm-menu.m4a')
  assert.equal(bank.get('sfx-loss'), null)
  assert.equal(readyKeys.length, 32)
  const highCount = AUDIO_MANIFEST.filter(a => a.priority === 'high').length
  const firstHighBatch = readyKeys.slice(0, highCount)
  for (const key of firstHighBatch) {
    const entry = AUDIO_MANIFEST.find(a => a.key === key)
    assert.equal(entry.priority, 'high', `expected high priority before low, got ${key}`)
  }
})

test('AssetBank falls back to fetch when offline bundle is absent', async () => {
  const fetched = []
  const fakeFetch = async url => {
    fetched.push(url)
    const name = url.split('/').pop()
    return { ok: true, async arrayBuffer() { return new TextEncoder().encode(name).buffer } }
  }
  const ctx = new MockAudioContext()
  const bank = new AssetBank(ctx, { document: null, fetch: fakeFetch })
  await bank.preload()
  assert.equal(fetched.length, 33)
  assert.ok(fetched.includes('./audio/bgm-road.m4a'))
  assert.equal(bank.get('bgm-road').tag, 'bgm-road.m4a')
})

test('AudioMixer routes buses, sweeps pause lowpass, applies non-stacking ducking, and mutes when hidden', () => {
  const ctx = new MockAudioContext()
  const mixer = new AudioMixer(ctx)

  mixer.setVolume(0.6, 0.8, false, false)
  assert.ok(Math.abs(mixer.musicGain.gain.value - 0.6) < 1e-6)
  assert.ok(Math.abs(mixer.sfxGain.gain.value - 0.8) < 1e-6)
  assert.ok(Math.abs(mixer.ambienceGain.gain.value - 0.8) < 1e-6)

  mixer.setVolume(0.6, 0.8, true, false)
  assert.ok(Math.abs(mixer.musicGain.gain.value - 0.6 * 0.36) < 1e-6)
  assert.equal(mixer.ambienceGain.gain.value, 0)

  mixer.setVolume(0.6, 0.8, false, true)
  assert.equal(mixer.musicGain.gain.value, 0)
  assert.equal(mixer.sfxGain.gain.value, 0)

  mixer.setFilterTarget(550, 0.18)
  assert.equal(mixer.musicFilter.frequency.value, 550)

  mixer.duck(-6, 0.05, 0.5)
  const deepTarget = mixer.duckGain.gain.events.find(e => e.op === 'linear').v
  assert.ok(deepTarget < 0.55 && deepTarget > 0.45)

  // A shallower duck immediately after must not raise the floor above the deeper duck
  const beforeLen = mixer.duckGain.gain.events.length
  mixer.duck(-2, 0.05, 0.3)
  assert.equal(mixer.duckGain.gain.events.length, beforeLen)

  mixer.dispose()
})

test('resolveTrack maps all 9 BGM tracks and arrival handoff accurately', () => {
  assert.deepEqual(resolveTrack({ phase: 'menu' }), { key: 'bgm-menu', loop: true })
  assert.deepEqual(resolveTrack({ phase: 'intro', t: 3.2 }), { key: 'bgm-intro', loop: false, offset: 3.2 })
  assert.deepEqual(resolveTrack({ phase: 'flight', stage: 0 }), { key: 'bgm-road', loop: true })
  assert.deepEqual(resolveTrack({ phase: 'flight', stage: 1 }), { key: 'bgm-abyss', loop: true })
  assert.deepEqual(resolveTrack({ phase: 'flight', stage: 2 }), { key: 'bgm-gate', loop: true })
  assert.deepEqual(resolveTrack({ phase: 'flight', stage: 1, dragon: 5 }), { key: 'bgm-dragon', loop: true })
  assert.deepEqual(resolveTrack({ phase: 'preview', dragon: 6 }), { key: 'bgm-dragon', loop: true })
  assert.deepEqual(resolveTrack({ phase: 'win', arrival: 4.0 }), { key: 'bgm-arrival', loop: false, offset: 4.0 })
  assert.deepEqual(resolveTrack({ phase: 'win', arrival: 11.7 }), { key: 'bgm-summit', loop: true })
  assert.deepEqual(resolveTrack({ phase: 'loss' }), { key: 'bgm-loss', loop: true })
})

test('MusicDirector syncs intro/arrival offsets, handles skipArrival/replayArrival, and preserves playback on pause', async () => {
  const ctx = new MockAudioContext()
  const mixer = new AudioMixer(ctx)
  const bundle = Object.fromEntries(AUDIO_MANIFEST.map(a => [a.file, Buffer.from(a.file).toString('base64')]))
  const fakeDoc = { getElementById: () => ({ textContent: JSON.stringify(bundle) }) }
  const assets = new AssetBank(ctx, { document: fakeDoc })
  await assets.preload()

  const music = new MusicDirector(ctx, assets, mixer)
  // Late unlock mid-intro starts at offset 4.2s
  music.sync({ phase: 'intro', t: 4.2, paused: false })
  assert.equal(music.currentKey, 'bgm-intro')
  const introSrc = ctx.sources.at(-1)
  assert.equal(introSrc.loop, false)
  assert.ok(Math.abs(introSrc.started.offset - 4.2) < 1e-6)

  // Pause and resume must NOT restart the track
  const beforeCount = ctx.sources.length
  music.sync({ phase: 'intro', t: 4.2, paused: true })
  music.sync({ phase: 'intro', t: 4.2, paused: false })
  assert.equal(ctx.sources.length, beforeCount)

  // Stage transitions crossfade cleanly
  music.sync({ phase: 'flight', stage: 0, paused: false })
  assert.equal(music.currentKey, 'bgm-road')
  music.sync({ phase: 'flight', stage: 1, paused: false })
  assert.equal(music.currentKey, 'bgm-abyss')

  // Arrival -> skipArrival -> replayArrival
  music.sync({ phase: 'win', arrival: 0.2, paused: false })
  assert.equal(music.currentKey, 'bgm-arrival')
  music.sync({ phase: 'win', arrival: 12, paused: false })
  assert.equal(music.currentKey, 'bgm-summit')
  // Replay jumps arrival back to 0 -> restarts bgm-arrival from offset 0
  music.sync({ phase: 'win', arrival: 0, paused: false })
  assert.equal(music.currentKey, 'bgm-arrival')
  assert.equal(ctx.sources.at(-1).started.offset, 0)

  music.dispose()
})

test('MusicDirector plays procedural fallback pad before decode completes and switches seamlessly once ready', () => {
  const ctx = new MockAudioContext()
  const mixer = new AudioMixer(ctx)
  const assets = new AssetBank(ctx, { document: null, fetch: null })
  const music = new MusicDirector(ctx, assets, mixer)

  music.sync({ phase: 'menu', paused: false })
  assert.equal(music.currentKey, 'bgm-menu')
  assert.ok(ctx.oscillators.length >= 2, 'expected fallback oscillators when buffer is absent')

  // Simulate asset finishing decode
  const buf = ctx.createBuffer(2, 48000 * 10, 48000)
  assets.buffers.set('bgm-menu', buf)
  music.onAssetReady('bgm-menu')
  assert.equal(ctx.sources.length, 1)
  assert.equal(ctx.sources[0].buffer, buf)

  music.dispose()
})

test('resolveSfxKey distinguishes enemies, hazards, and stage traversal without renaming events', () => {
  assert.equal(resolveSfxKey('hit', { type: 'wyvern' }), 'sfx-hit-wyvern')
  assert.equal(resolveSfxKey('hit', { type: 'eye' }), 'sfx-hit-eye')
  assert.equal(resolveSfxKey('kill', { type: 'wyvern' }), 'sfx-kill-wyvern')
  assert.equal(resolveSfxKey('kill', { type: 'eye' }), 'sfx-kill-eye')
  assert.equal(resolveSfxKey('warning', {}), 'sfx-ray-warn')
  assert.equal(resolveSfxKey('warning', { type: 'pulsar' }), 'sfx-pulsar-warn')
  assert.equal(resolveSfxKey('warning', { type: 'blackHole' }), 'sfx-blackhole-warn')
  assert.equal(resolveSfxKey('laser', {}), 'sfx-ray-fire')
  assert.equal(resolveSfxKey('laser', { type: 'pulsar' }), 'sfx-pulsar-wave')
  assert.equal(resolveSfxKey('stage', { stage: 1 }), 'sfx-stage')
  assert.equal(resolveSfxKey('dragon', {}), 'sfx-dragon')
  assert.equal(resolveSfxKey('hover', {}), null)
})

test('SfxEngine applies stereo panning, orb pentatonic ladder with timeout reset, cooldowns, ducking, and fallback synth', async () => {
  const ctx = new MockAudioContext()
  const mixer = new AudioMixer(ctx)
  const bundle = Object.fromEntries(AUDIO_MANIFEST.map(a => [a.file, Buffer.from(a.file).toString('base64')]))
  const fakeDoc = { getElementById: () => ({ textContent: JSON.stringify(bundle) }) }
  const assets = new AssetBank(ctx, { document: fakeDoc })
  await assets.preload()

  const sfx = new SfxEngine(ctx, assets, mixer)

  // Spatial panning for enemy kill on right edge (x = 6 -> pan = 0.75) + ducking
  sfx.play('kill', { x: 6, type: 'eye' })
  assert.equal(ctx.sources.at(-1).buffer.tag, 'sfx-kill-eye.m4a')
  const panner = ctx.nodes.findLast(n => n.kind === 'panner')
  assert.ok(Math.abs(panner.pan.value - 0.75) < 1e-6)
  assert.ok(mixer.duckGain.gain.events.some(e => e.op === 'linear' && e.v < 0.9))

  // Cooldown throttles rapid duplicate hit inside 60ms
  const beforeHit = ctx.sources.length
  sfx.play('hit', { x: -3, type: 'wyvern' })
  sfx.play('hit', { x: -3, type: 'wyvern' })
  assert.equal(ctx.sources.length, beforeHit + 1)

  // Orb pentatonic combo ladder escalates pitch within 1.6s and resets after >1.6s
  const rates = []
  for (let i = 0; i < 3; i++) {
    ctx.advance(0.2)
    sfx.play('orb', { x: 0 })
    rates.push(ctx.sources.at(-1).playbackRate.value)
  }
  assert.ok(rates[1] > rates[0] && rates[2] > rates[1], `expected rising orb pitch: ${rates}`)
  ctx.advance(2.0)
  sfx.play('orb', { x: 0 })
  assert.ok(Math.abs(ctx.sources.at(-1).playbackRate.value - 1) < 1e-6)

  // Real-time UI sounds always synthesize oscillators
  const oscBefore = ctx.oscillators.length
  sfx.play('hover')
  sfx.play('click')
  sfx.play('start')
  assert.ok(ctx.oscillators.length > oscBefore + 4)

  // Fallback synth works when assets are empty
  const emptyAssets = new AssetBank(ctx, { document: null, fetch: null })
  const fallbackSfx = new SfxEngine(ctx, emptyAssets, mixer)
  const oscPreFallback = ctx.oscillators.length
  ctx.advance(0.5)
  fallbackSfx.play('dragon')
  assert.ok(ctx.oscillators.length > oscPreFallback)

  sfx.dispose()
  fallbackSfx.dispose()
})

test('Soundscape sync drives pause filter, low-HP heartbeat/darkening, black-hole rumble, pulsar charge, and dash escape', async () => {
  const prevAudio = globalThis.AudioContext
  const prevDoc = globalThis.document
  const bundle = Object.fromEntries(AUDIO_MANIFEST.map(a => [a.file, Buffer.from(a.file).toString('base64')]))
  let lastCtx = null
  globalThis.AudioContext = class extends MockAudioContext {
    constructor(opts) { super(opts); lastCtx = this }
  }
  globalThis.document = { getElementById: id => id === 'offline-audio' ? { textContent: JSON.stringify(bundle) } : null }

  try {
    const sound = new Soundscape()
    sound.unlock()
    assert.ok(lastCtx)
    await sound.assets.preload()

    // Normal flight: filter open at 20000Hz, wind audible
    sound.sync({ phase: 'flight', stage: 0, speed: 29, hp: 100, dash: 0, shield: 0, dragon: 0, hazard: null, paused: false, hidden: false, t: 12, arrival: 0 })
    assert.equal(sound.mixer.musicFilter.frequency.value, 20000)
    assert.ok(sound.ambience.windGain.gain.value > 0.01)

    // Pause darkens filter to 550Hz and silences ambience
    sound.sync({ phase: 'flight', stage: 0, speed: 29, hp: 100, dash: 0, shield: 0, dragon: 0, hazard: null, paused: true, hidden: false, t: 12, arrival: 0 })
    assert.equal(sound.mixer.musicFilter.frequency.value, 550)
    assert.equal(sound.mixer.ambienceGain.gain.value, 0)

    // Low HP (< 35) darkens music to 1800Hz and triggers heartbeat thumps
    const oscBeforeHb = lastCtx.oscillators.length
    lastCtx.advance(1.0)
    sound.sync({ phase: 'flight', stage: 1, speed: 32, hp: 20, dash: 0, shield: 0, dragon: 0, hazard: null, paused: false, hidden: false, t: 40, arrival: 0 })
    assert.equal(sound.mixer.musicFilter.frequency.value, 1800)
    assert.ok(lastCtx.oscillators.length >= oscBeforeHb + 2, 'expected lub-dub heartbeat oscillators')

    // Healing back to >= 35 restores filter to 20000Hz
    sound.sync({ phase: 'flight', stage: 1, speed: 32, hp: 40, dash: 0, shield: 0, dragon: 0, hazard: null, paused: false, hidden: false, t: 41, arrival: 0 })
    assert.equal(sound.mixer.musicFilter.frequency.value, 20000)

    // Black hole rumble rises, then dash slashes it by 80%
    sound.sync({ phase: 'flight', stage: 1, speed: 29, hp: 80, dash: 0, shield: 0, dragon: 0, hazard: { type: 'blackHole', progress: 0.5, x: 1, y: 0 }, x: 0, y: 0, paused: false, hidden: false })
    const bhPull = sound.ambience.bhGain.gain.value
    assert.ok(bhPull > 0.08)
    sound.sync({ phase: 'flight', stage: 1, speed: 69, hp: 80, dash: 1.0, shield: 0, dragon: 0, hazard: { type: 'blackHole', progress: 0.5, x: 1, y: 0 }, x: 0, y: 0, paused: false, hidden: false })
    assert.ok(sound.ambience.bhGain.gain.value < bhPull * 0.35)

    // Pulsar charge sweeps up then silences after beat >= 0.55
    sound.sync({ phase: 'flight', stage: 0, speed: 26, hp: 90, dash: 0, shield: 0, dragon: 0, hazard: { type: 'pulsar', beat: 0.45 }, paused: false, hidden: false })
    assert.ok(sound.ambience.pulsarGain.gain.value > 0.04)
    assert.ok(sound.ambience.pulsarOsc.frequency.value > 600)
    sound.sync({ phase: 'flight', stage: 0, speed: 26, hp: 90, dash: 0, shield: 0, dragon: 0, hazard: { type: 'pulsar', beat: 0.65 }, paused: false, hidden: false })
    assert.equal(sound.ambience.pulsarGain.gain.value, 0)

    // Shield hum activates while shield > 0
    sound.sync({ phase: 'flight', stage: 0, speed: 26, hp: 90, dash: 0, shield: 2.5, dragon: 0, hazard: null, paused: false, hidden: false })
    assert.ok(sound.ambience.shieldGain.gain.value > 0.03)

    sound.dispose()
    assert.equal(lastCtx.closed, true)
  } finally {
    globalThis.AudioContext = prevAudio
    globalThis.document = prevDoc
  }
})
