import test from 'node:test'
import assert from 'node:assert/strict'
import { MockAudioContext } from './helpers/mock-audio.js'
import { AUDIO_MANIFEST, AssetBank, decodeBase64, readOfflineBundle } from '../src/audio/assets.js'
import { AudioMixer } from '../src/audio/mixer.js'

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
