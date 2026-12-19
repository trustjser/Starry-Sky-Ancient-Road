import test from 'node:test'
import assert from 'node:assert/strict'
import { MockAudioContext } from './helpers/mock-audio.js'
import { AUDIO_MANIFEST, BOSS_ASSET_KEYS, AssetBank, decodeBase64, readOfflineBundle } from '../src/audio/assets.js'
import { AudioMixer } from '../src/audio/mixer.js'
import { MusicDirector, resolveTrack } from '../src/audio/music.js'
import { SfxEngine, resolveSfxKey } from '../src/audio/sfx.js'
import { AmbienceEngine } from '../src/audio/ambience.js'
import { Soundscape } from '../src/audio.js'

test('AUDIO_MANIFEST declares exact 11 BGM and 42 SFX entries with unique keys and files', () => {
  assert.equal(AUDIO_MANIFEST.length, 53)
  const bgm = AUDIO_MANIFEST.filter(a => a.kind === 'bgm')
  const sfx = AUDIO_MANIFEST.filter(a => a.kind === 'sfx')
  assert.equal(bgm.length, 11)
  assert.equal(sfx.length, 42)
  assert.equal(new Set(AUDIO_MANIFEST.map(a => a.key)).size, 53)
  assert.equal(new Set(AUDIO_MANIFEST.map(a => a.file)).size, 53)
  assert.equal(BOSS_ASSET_KEYS.length, 20)
  for (const key of BOSS_ASSET_KEYS) {
    assert.ok(AUDIO_MANIFEST.some(a => a.key === key), `missing boss manifest key: ${key}`)
  }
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
  assert.equal(Object.keys(readOfflineBundle(fakeDoc)).length, 53)
  assert.equal(new TextDecoder().decode(new Uint8Array(decodeBase64(bundle['bgm-menu.m4a']))), 'bgm-menu.m4a')

  const ctx = new MockAudioContext({ failDecode: new Set(['sfx-loss.m4a']) })
  const readyKeys = []
  const bank = new AssetBank(ctx, { document: fakeDoc, fetch: () => { throw new Error('should not fetch offline') } })
  await bank.preload(key => readyKeys.push(key))

  assert.ok(bank.get('bgm-menu'))
  assert.equal(bank.get('bgm-menu').tag, 'bgm-menu.m4a')
  assert.equal(bank.get('sfx-loss'), null)
  assert.equal(readyKeys.length, 52)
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
  assert.equal(fetched.length, 53)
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

test('resolveTrack handles boss phase 1, phase 2 rage, fall silence, and priority over stage music', () => {
  assert.deepEqual(
    resolveTrack({ phase: 'flight', stage: 2, boss: { state: 'rise', rage: false } }),
    { key: 'bgm-boss', loop: true }
  )
  assert.deepEqual(
    resolveTrack({ phase: 'flight', stage: 2, boss: { state: 'fight', rage: false } }),
    { key: 'bgm-boss', loop: true }
  )
  assert.deepEqual(
    resolveTrack({ phase: 'flight', stage: 2, boss: { state: 'ignite', rage: true } }),
    { key: 'bgm-boss-rage', loop: true }
  )
  assert.deepEqual(
    resolveTrack({ phase: 'flight', stage: 2, boss: { state: 'fight', rage: true } }),
    { key: 'bgm-boss-rage', loop: true }
  )
  assert.deepEqual(
    resolveTrack({ phase: 'flight', stage: 2, boss: { state: 'fall', rage: true } }),
    { key: null, loop: false }
  )
  // Loss/win still override boss state
  assert.deepEqual(
    resolveTrack({ phase: 'loss', stage: 2, boss: { state: 'fight', rage: true } }),
    { key: 'bgm-loss', loop: true }
  )
})

test('MusicDirector transitions smoothly across bgm-gate -> bgm-boss -> bgm-boss-rage -> fall silence -> bgm-gate', async () => {
  const ctx = new MockAudioContext()
  const mixer = new AudioMixer(ctx)
  const bundle = Object.fromEntries(AUDIO_MANIFEST.map(a => [a.file, Buffer.from(a.file).toString('base64')]))
  const fakeDoc = { getElementById: () => ({ textContent: JSON.stringify(bundle) }) }
  const assets = new AssetBank(ctx, { document: fakeDoc })
  await assets.preload()

  const music = new MusicDirector(ctx, assets, mixer)
  music.sync({ phase: 'flight', stage: 2, boss: null, paused: false })
  assert.equal(music.currentKey, 'bgm-gate')

  music.sync({ phase: 'flight', stage: 2, boss: { state: 'rise', rage: false }, paused: false })
  assert.equal(music.currentKey, 'bgm-boss')
  assert.equal(music.active?.src.buffer.tag, 'bgm-boss.m4a')

  music.sync({ phase: 'flight', stage: 2, boss: { state: 'ignite', rage: true }, paused: false })
  assert.equal(music.currentKey, 'bgm-boss-rage')
  assert.equal(music.active?.src.buffer.tag, 'bgm-boss-rage.m4a')

  const rageSrc = music.active.src
  music.sync({ phase: 'flight', stage: 2, boss: { state: 'fall', rage: true }, paused: false })
  assert.equal(music.currentKey, null)
  assert.equal(music.active, null)
  assert.ok(rageSrc.stopped > ctx.currentTime, 'expected bgm-boss-rage to fade out on boss fall')

  music.sync({ phase: 'flight', stage: 2, boss: null, paused: false })
  assert.equal(music.currentKey, 'bgm-gate')
  assert.equal(music.active?.src.buffer.tag, 'bgm-gate.m4a')

  music.dispose()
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

test('resolveSfxKey maps all 14 bronze sentinel events to 18 dedicated sfx-boss-* keys', () => {
  const s = extra => ({ type: 'sentinel', ...extra })
  assert.equal(resolveSfxKey('summon', s()), 'sfx-boss-summon')
  assert.equal(resolveSfxKey('awaken', s()), 'sfx-boss-awaken')
  assert.equal(resolveSfxKey('ignite', s()), 'sfx-boss-ignite')
  assert.equal(resolveSfxKey('shatter', s()), 'sfx-boss-shatter')
  assert.equal(resolveSfxKey('windup', s({ move: 0 })), 'sfx-boss-wind-sweep')
  assert.equal(resolveSfxKey('windup', s({ move: 1 })), 'sfx-boss-wind-ring')
  assert.equal(resolveSfxKey('windup', s({ move: 2 })), 'sfx-boss-wind-cleave')
  assert.equal(resolveSfxKey('rush', s()), 'sfx-boss-rush')
  assert.equal(resolveSfxKey('melee', s({ move: 0 })), 'sfx-boss-melee-sweep')
  assert.equal(resolveSfxKey('melee', s({ move: 2 })), 'sfx-boss-melee-cleave')
  assert.equal(resolveSfxKey('volley', s({ move: 0 })), 'sfx-boss-volley-slash')
  assert.equal(resolveSfxKey('volley', s({ move: 1 })), 'sfx-boss-volley-ring')
  assert.equal(resolveSfxKey('volley', s({ move: 2 })), 'sfx-boss-volley-slash')
  assert.equal(resolveSfxKey('hit', s()), 'sfx-boss-hit')
  assert.equal(resolveSfxKey('crush', s()), 'sfx-boss-crush')
  assert.equal(resolveSfxKey('parry', s()), 'sfx-boss-parry')
  assert.equal(resolveSfxKey('evade', s()), 'sfx-boss-evade')
  assert.equal(resolveSfxKey('meleeHit', s()), 'sfx-boss-melee-hit')
  assert.equal(resolveSfxKey('meleeBlock', s()), 'sfx-boss-melee-block')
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

test('MusicDirector re-syncs one-shot cutscene tracks after long pause/resume without restarting looping tracks', async () => {
  const ctx = new MockAudioContext()
  const mixer = new AudioMixer(ctx)
  const bundle = Object.fromEntries(AUDIO_MANIFEST.map(a => [a.file, Buffer.from(a.file).toString('base64')]))
  const fakeDoc = { getElementById: () => ({ textContent: JSON.stringify(bundle) }) }
  const assets = new AssetBank(ctx, { document: fakeDoc })
  await assets.preload()

  const music = new MusicDirector(ctx, assets, mixer)

  // Start intro at t = 3.0s
  music.sync({ phase: 'intro', t: 3.0, paused: false })
  assert.equal(music.currentKey, 'bgm-intro')
  assert.equal(ctx.sources.length, 1)
  assert.ok(Math.abs(ctx.sources[0].started.offset - 3.0) < 1e-6)

  // Advance 1.0s to t = 4.0s and pause
  ctx.advance(1.0)
  music.sync({ phase: 'intro', t: 4.0, paused: true })
  assert.equal(ctx.sources.length, 1)

  // Stay paused for 8 seconds while visual timeline t remains at 4.0s, then resume
  ctx.advance(8.0)
  music.sync({ phase: 'intro', t: 4.0, paused: false })
  assert.equal(music.currentKey, 'bgm-intro')
  assert.equal(ctx.sources.length, 2)
  assert.ok(Math.abs(ctx.sources[1].started.offset - 4.0) < 1e-6)

  // Also verify one-shot bgm-arrival re-syncs after a pause
  music.sync({ phase: 'win', arrival: 2.0, paused: false })
  const arrivalCount = ctx.sources.length
  ctx.advance(0.5)
  music.sync({ phase: 'win', arrival: 2.5, paused: true })
  ctx.advance(5.0)
  music.sync({ phase: 'win', arrival: 2.5, paused: false })
  assert.equal(ctx.sources.length, arrivalCount + 1)
  assert.ok(Math.abs(ctx.sources.at(-1).started.offset - 2.5) < 1e-6)

  // Pausing and resuming a looping track (bgm-road) for 8 seconds must NOT restart it
  music.sync({ phase: 'flight', stage: 0, paused: false })
  assert.equal(music.currentKey, 'bgm-road')
  const roadCount = ctx.sources.length
  ctx.advance(1.0)
  music.sync({ phase: 'flight', stage: 0, paused: true })
  ctx.advance(8.0)
  music.sync({ phase: 'flight', stage: 0, paused: false })
  assert.equal(ctx.sources.length, roadCount)

  music.dispose()
})

test('AmbienceEngine pulsar charge LFO is phase-integrated and time-invariant at large ctx.currentTime', () => {
  const sampleTrajectory = startTime => {
    const ctx = new MockAudioContext()
    ctx.currentTime = startTime
    const mixer = new AudioMixer(ctx)
    const amb = new AmbienceEngine(ctx, mixer)
    const values = []
    const dt = 1 / 60
    for (let i = 0; i < 60; i++) {
      const beat = 0.05 + (i / 59) * 0.45
      amb.sync({
        phase: 'flight',
        speed: 28,
        hp: 100,
        dash: 0,
        shield: 0,
        dragon: 0,
        hazard: { type: 'pulsar', beat },
        paused: false,
        hidden: false,
      })
      values.push(amb.pulsarGain.gain.value)
      ctx.advance(dt)
    }
    const lastTarget = amb.pulsarGain.gain.events.at(-1)
    assert.equal(lastTarget.tc, 0.012)

    // Exiting pulsar window resets phase and silences gain
    amb.sync({
      phase: 'flight',
      speed: 28,
      hp: 100,
      dash: 0,
      shield: 0,
      dragon: 0,
      hazard: { type: 'pulsar', beat: 0.65 },
      paused: false,
      hidden: false,
    })
    assert.equal(amb.pulsarGain.gain.value, 0)
    assert.equal(amb._pulsarPhase, 0)
    amb.dispose()
    mixer.dispose()
    return values
  }

  const early = sampleTrajectory(1.0)
  const late = sampleTrajectory(120.0)
  for (let i = 0; i < early.length; i++) {
    assert.ok(Math.abs(early[i] - late[i]) < 1e-12, `time-variance at frame ${i}: ${early[i]} vs ${late[i]}`)
  }

  const min = Math.min(...late)
  const max = Math.max(...late)
  assert.ok(max - min > 0.03, `expected clear pulsing modulation range, got ${min}..${max}`)
})

test('AudioMixer.duck and MusicDirector fade-outs invoke cancelAndHoldAtTime cleanly during active ramps', async () => {
  const ctx = new MockAudioContext()
  const mixer = new AudioMixer(ctx)

  // Initial duck and mid-ramp deeper duck both call cancelAndHoldAtTime
  mixer.duck(-6, 0.05, 0.5)
  const firstHoldIdx = mixer.duckGain.gain.events.findIndex(e => e.op === 'hold')
  assert.ok(firstHoldIdx >= 0)
  assert.equal(mixer.duckGain.gain.events[firstHoldIdx + 1].op, 'linear')

  ctx.advance(0.01)
  mixer.duck(-10, 0.05, 0.5)
  const holds = mixer.duckGain.gain.events.filter(e => e.op === 'hold')
  assert.equal(holds.length, 2)
  assert.ok(Math.abs(holds[1].t - ctx.currentTime) < 1e-9)

  // Fallback path when cancelAndHoldAtTime is unavailable
  const fallbackMixer = new AudioMixer(ctx)
  fallbackMixer.duckGain.gain.cancelAndHoldAtTime = undefined
  fallbackMixer.duck(-6, 0.05, 0.5)
  assert.ok(fallbackMixer.duckGain.gain.events.some(e => e.op === 'cancel'))
  assert.ok(fallbackMixer.duckGain.gain.events.some(e => e.op === 'set'))

  // MusicDirector active & fallback fade-outs invoke cancelAndHoldAtTime
  const emptyAssets = new AssetBank(ctx, { document: null, fetch: null })
  const fbMusic = new MusicDirector(ctx, emptyAssets, mixer)
  fbMusic.sync({ phase: 'menu', paused: false })
  const fbGainParam = fbMusic.fallback.gain.gain
  ctx.advance(0.1)
  fbMusic.sync({ phase: 'flight', stage: 0, paused: false })
  assert.ok(fbGainParam.events.some(e => e.op === 'hold' && Math.abs(e.t - ctx.currentTime) < 1e-9))
  assert.equal(fbGainParam.events.at(-1).op, 'linear')
  assert.equal(fbGainParam.events.at(-1).v, 0)
  fbMusic.dispose()

  const bundle = Object.fromEntries(AUDIO_MANIFEST.map(a => [a.file, Buffer.from(a.file).toString('base64')]))
  const fakeDoc = { getElementById: () => ({ textContent: JSON.stringify(bundle) }) }
  const assets = new AssetBank(ctx, { document: fakeDoc })
  await assets.preload()
  const music = new MusicDirector(ctx, assets, mixer)
  music.sync({ phase: 'flight', stage: 0, paused: false })
  const prevGainParam = music.active.gain.gain
  ctx.advance(0.1)
  music.sync({ phase: 'flight', stage: 1, paused: false })
  assert.ok(prevGainParam.events.some(e => e.op === 'hold' && Math.abs(e.t - ctx.currentTime) < 1e-9))
  assert.equal(prevGainParam.events.at(-1).op, 'linear')
  assert.equal(prevGainParam.events.at(-1).v, 0)

  music.dispose()
  fallbackMixer.dispose()
  mixer.dispose()
})

test('AssetBank invokes globalThis.fetch with global receiver (avoiding browser Illegal invocation)', async () => {
  const prevFetch = globalThis.fetch
  const requested = []
  globalThis.fetch = async function strictWindowFetch(url) {
    if (this !== globalThis) {
      throw new TypeError("Failed to execute 'fetch' on 'Window': Illegal invocation")
    }
    requested.push(url)
    const name = url.split('/').pop()
    return { ok: true, async arrayBuffer() { return new TextEncoder().encode(name).buffer } }
  }
  try {
    const ctx = new MockAudioContext()
    const bank = new AssetBank(ctx, { document: null })
    await bank.preload()
    assert.equal(requested.length, 53)
    assert.equal(bank.get('bgm-menu')?.tag, 'bgm-menu.m4a')
    assert.equal(bank.get('sfx-shot')?.tag, 'sfx-shot.m4a')
  } finally {
    globalThis.fetch = prevFetch
  }
})

test('AssetBank.ensure prioritizes a low-priority track immediately without double-fetching', async () => {
  const requested = []
  const fakeFetch = async url => {
    requested.push(url)
    const name = url.split('/').pop()
    return { ok: true, async arrayBuffer() { return new TextEncoder().encode(name).buffer } }
  }
  const ctx = new MockAudioContext()
  const bank = new AssetBank(ctx, { document: null, fetch: fakeFetch })
  const ready = []
  await bank.ensure('bgm-dragon', key => ready.push(key))
  assert.deepEqual(ready, ['bgm-dragon'])
  assert.equal(bank.get('bgm-dragon')?.tag, 'bgm-dragon.m4a')
  assert.equal(requested.filter(u => u.endsWith('bgm-dragon.m4a')).length, 1)

  await bank.preload()
  assert.equal(requested.filter(u => u.endsWith('bgm-dragon.m4a')).length, 1)
})

test('AssetBank.ensureMany decodes all boss assets in parallel without duplicate fetches', async () => {
  const requested = []
  const fakeFetch = async url => {
    requested.push(url)
    const name = url.split('/').pop()
    return { ok: true, async arrayBuffer() { return new TextEncoder().encode(name).buffer } }
  }
  const ctx = new MockAudioContext()
  const bank = new AssetBank(ctx, { document: null, fetch: fakeFetch })
  const ready = []
  await bank.ensureMany(BOSS_ASSET_KEYS, key => ready.push(key))
  assert.equal(ready.length, 20)
  assert.equal(bank.get('bgm-boss')?.tag, 'bgm-boss.m4a')
  assert.equal(bank.get('bgm-boss-rage')?.tag, 'bgm-boss-rage.m4a')
  assert.equal(bank.get('sfx-boss-parry')?.tag, 'sfx-boss-parry.m4a')
  assert.equal(requested.length, 20)

  await bank.preload()
  assert.equal(requested.length, 53)
})

test('Soundscape.unlock activates music when AudioContext.resume resolves even without onstatechange', async () => {
  const prevAudio = globalThis.AudioContext
  const prevDoc = globalThis.document
  const bundle = Object.fromEntries(AUDIO_MANIFEST.map(a => [a.file, Buffer.from(a.file).toString('base64')]))
  let lastCtx = null
  globalThis.AudioContext = class extends MockAudioContext {
    constructor(opts) {
      super({ ...opts, state: 'suspended' })
      lastCtx = this
    }
    resume() {
      return Promise.resolve().then(() => { this.state = 'running' })
    }
  }
  globalThis.document = { getElementById: id => id === 'offline-audio' ? { textContent: JSON.stringify(bundle) } : null }

  try {
    const sound = new Soundscape()
    sound.unlock()
    await Promise.resolve()
    await sound.assets.preload()
    assert.equal(lastCtx.state, 'running')
    assert.equal(sound.musicDir.currentKey, 'bgm-menu')
    assert.ok(sound.musicDir.active?.src, 'expected real AudioBufferSourceNode playing bgm-menu after resume')
    sound.dispose()
  } finally {
    globalThis.AudioContext = prevAudio
    globalThis.document = prevDoc
  }
})

test('SfxEngine plays baked boss samples with pan sweeps, follow-up rate boost, volley pitch differentiation, and ducking', async () => {
  const ctx = new MockAudioContext()
  const mixer = new AudioMixer(ctx)
  const bundle = Object.fromEntries(AUDIO_MANIFEST.map(a => [a.file, Buffer.from(a.file).toString('base64')]))
  const fakeDoc = { getElementById: () => ({ textContent: JSON.stringify(bundle) }) }
  const assets = new AssetBank(ctx, { document: fakeDoc })
  await assets.preload()
  const sfx = new SfxEngine(ctx, assets, mixer)

  // Melee sweep pans across stereo according to ctx.side (side = 1: left -> right)
  sfx.play('melee', { type: 'sentinel', move: 0, side: 1, x: 0 })
  assert.equal(ctx.sources.at(-1).buffer.tag, 'sfx-boss-melee-sweep.m4a')
  const sweepPan = ctx.nodes.findLast(n => n.kind === 'panner').pan
  assert.ok(sweepPan.events[0].v < 0 && sweepPan.events.at(-1).v > 0)

  ctx.advance(0.5)
  // Follow-up windup plays faster than opener
  sfx.play('windup', { type: 'sentinel', move: 0, follow: false })
  const normalRate = ctx.sources.at(-1).playbackRate.value
  ctx.advance(0.5)
  sfx.play('windup', { type: 'sentinel', move: 0, follow: true })
  const followRate = ctx.sources.at(-1).playbackRate.value
  assert.ok(followRate > normalRate, `expected follow-up rate ${followRate} > ${normalRate}`)

  // Volley cleave plays heavier/lower than volley sweep
  ctx.advance(0.5)
  sfx.play('volley', { type: 'sentinel', move: 0 })
  const sweepVolleyRate = ctx.sources.at(-1).playbackRate.value
  ctx.advance(0.5)
  sfx.play('volley', { type: 'sentinel', move: 2 })
  const cleaveVolleyRate = ctx.sources.at(-1).playbackRate.value
  assert.ok(cleaveVolleyRate < sweepVolleyRate)

  // Parry triggers deep non-stacking ducking
  ctx.advance(0.5)
  sfx.play('parry', { type: 'sentinel', x: 2 })
  assert.equal(ctx.sources.at(-1).buffer.tag, 'sfx-boss-parry.m4a')
  assert.ok(mixer.duckGain.gain.events.some(e => e.op === 'linear' && e.v < 0.6))

  // Contact cues suppress rapid duplicates and share SFX bus
  ctx.advance(0.6)
  sfx.play('damage')
  const duckBefore = mixer.duckGain.gain.events.length
  const srcBefore = ctx.sources.length
  sfx.play('meleeHit', { type: 'sentinel', move: 2, x: -2 })
  assert.equal(ctx.sources.length, srcBefore + 1)
  assert.equal(ctx.sources.at(-1).buffer.tag, 'sfx-boss-melee-hit.m4a')
  assert.equal(mixer.duckGain.gain.events.length, duckBefore)
  sfx.play('meleeHit', { type: 'sentinel', move: 2, x: -2 })
  assert.equal(ctx.sources.length, srcBefore + 1)

  sfx.dispose()
})

test('SfxEngine falls back to bronze sentinel synthesis when boss buffers are not yet decoded', () => {
  const ctx = new MockAudioContext()
  const mixer = new AudioMixer(ctx)
  const sfx = new SfxEngine(ctx, { get: () => null }, mixer)
  const cues = ['summon', 'awaken', 'windup', 'rush', 'melee', 'volley', 'hit', 'crush', 'parry', 'evade', 'ignite', 'shatter', 'meleeHit', 'meleeBlock']
  for (const cue of cues) {
    const before = ctx.oscillators.length
    sfx.play(cue, { type: 'sentinel', x: 3, move: 0, side: 1 })
    assert.ok(ctx.oscillators.length > before, `expected fallback synth oscillators for ${cue}`)
    ctx.advance(1)
  }
  assert.ok(ctx.oscillators.every(o => o.stopped > o.started && o.frequency.value > 0))
  for (const source of [...ctx.oscillators, ...ctx.sources]) {
    let node = source
    while (node && node !== mixer.sfxInput) node = node.connections[0]
    assert.equal(node, mixer.sfxInput)
  }
  sfx.dispose()
})

test('AmbienceEngine modulates bronze boss furnace drone by rage, proximity, stagger vacuum, and silences on fall', () => {
  const ctx = new MockAudioContext()
  const mixer = new AudioMixer(ctx)
  const amb = new AmbienceEngine(ctx, mixer)
  const baseNodes = ctx.nodes.length

  // Phase 1 distant boss
  amb.sync({
    phase: 'flight', speed: 0, hp: 100, dash: 0, shield: 0, dragon: 0,
    paused: false, hidden: false,
    boss: { state: 'fight', rage: false, charge: 0, z: -22, stagger: 0, perfect: 0 },
  })
  const p1Gain = amb.bossGain.gain.value
  const p1Cutoff = amb.bossFilter.frequency.value
  assert.ok(p1Gain > 0.05, `expected active boss furnace gain, got ${p1Gain}`)
  // Arena idle wind is subdued compared to normal flight
  assert.ok(amb.windGain.gain.value < 0.04)

  // Phase 2 rage + close melee proximity swells gain & opens filter
  ctx.advance(0.05)
  amb.sync({
    phase: 'flight', speed: 0, hp: 100, dash: 0, shield: 0, dragon: 0,
    paused: false, hidden: false,
    boss: { state: 'fight', rage: true, charge: 0.9, z: -6, stagger: 0, perfect: 0 },
  })
  assert.ok(amb.bossGain.gain.value > p1Gain)
  assert.ok(amb.bossFilter.frequency.value > p1Cutoff + 50)
  assert.ok(amb.bossNoiseGain.gain.value > 0.06)

  // Stagger creates dramatic acoustic vacuum
  ctx.advance(0.05)
  amb.sync({
    phase: 'flight', speed: 0, hp: 100, dash: 0, shield: 0, dragon: 0,
    paused: false, hidden: false,
    boss: { state: 'fight', rage: true, charge: 0, z: -15, stagger: 1.5, perfect: 0 },
  })
  assert.ok(amb.bossGain.gain.value < p1Gain * 0.5)

  // Fall silences furnace completely, with zero per-frame node allocations
  ctx.advance(0.05)
  amb.sync({
    phase: 'flight', speed: 0, hp: 100, dash: 0, shield: 0, dragon: 0,
    paused: false, hidden: false,
    boss: { state: 'fall', rage: true, charge: 0, z: -22, stagger: 0, perfect: 0 },
  })
  assert.equal(amb.bossGain.gain.value, 0)
  assert.equal(amb.bossNoiseGain.gain.value, 0)
  assert.equal(ctx.nodes.length, baseNodes, 'expected zero per-frame allocations in AmbienceEngine.sync')

  amb.dispose()
  mixer.dispose()
})

test('Soundscape triggers eager boss asset decoding and counter-window focus filter', async () => {
  const prevAudio = globalThis.AudioContext
  const prevDoc = globalThis.document
  const bundle = Object.fromEntries(AUDIO_MANIFEST.map(a => [a.file, Buffer.from(a.file).toString('base64')]))
  globalThis.AudioContext = MockAudioContext
  globalThis.document = { getElementById: id => id === 'offline-audio' ? { textContent: JSON.stringify(bundle) } : null }

  try {
    const sound = new Soundscape()
    sound.unlock()
    let ensuredKeys = null
    const origEnsureMany = sound.assets.ensureMany.bind(sound.assets)
    sound.assets.ensureMany = (keys, cb) => {
      ensuredKeys = keys
      return origEnsureMany(keys, cb)
    }

    sound.sync({
      phase: 'flight', stage: 2, hp: 85, paused: false, hidden: false,
      boss: { state: 'fight', rage: false, stagger: 1.2, perfect: 0, charge: 0, z: -18 },
    })
    assert.deepEqual(ensuredKeys, BOSS_ASSET_KEYS)
    assert.equal(sound.mixer.musicFilter.frequency.value, 2600)

    // Low HP (< 35) overrides counter focus with darker 1800 Hz filter
    sound.sync({ hp: 20 })
    assert.equal(sound.mixer.musicFilter.frequency.value, 1800)

    // Clearing stagger and restoring HP returns to 20000 Hz
    sound.sync({ hp: 85, boss: { state: 'fight', rage: false, stagger: 0, perfect: 0, charge: 0, z: -22 } })
    assert.equal(sound.mixer.musicFilter.frequency.value, 20000)

    sound.dispose()
  } finally {
    globalThis.AudioContext = prevAudio
    globalThis.document = prevDoc
  }
})
