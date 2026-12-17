# 《星空古路》音频系统重构实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为《星空古路 · 重返北斗》交付高燃动作打击感优先的混合双引擎音频系统：9 条本地烘焙国风史诗 `.m4a` 背景音乐（覆盖全星域演进及 10s/12s/4.5s 精准演出踩点）、24 条高冲击分层 `.m4a` 音效采样、实时动态环境音（风声/黑洞/脉冲星/护盾/低血量心跳）、暂停低通滤暗、BGM 侧链闪避，以及离线单文件 `dist/星空古路.html` 完整内嵌与校验。

**Architecture:** 运行时把 `src/audio.js` 拆分为门面 `Soundscape` 与 5 个聚焦子模块（`assets.js` 资产清单与离线 Base64/HTTP 分级解码、`mixer.js` 总线/混响/滤波/Ducking/限幅、`music.js` 曲目导演与演出同步、`sfx.js` 分层采样/声像/连击变调/合成兜底、`ambience.js` 零 GC 常驻环境音）。开发期通过 `scripts/audio/`（macOS `AVAudioEngine` + `gs_instruments.dls` 离线渲染器与 Node 22 浮点 DSP 工具链 + `afconvert`）生成全部 33 条 `.m4a` 提交至 `public/audio/`，日常运行、测试与打包跨平台零外部依赖。

**Tech Stack:** ES Modules (Node.js 22.23.2 via `/Users/liuyan/.nvm/versions/node/v22.23.2/bin/node`), Web Audio API, Vite 6, `node:test` + `node:assert/strict`, Swift (`AVFoundation` / `AudioToolbox` + `/System/Library/Components/CoreAudio.component/Contents/Resources/gs_instruments.dls`), macOS `afconvert` (AAC `.m4a`).

**Spec:** [docs/superpowers/specs/2026-12-17-audio-overhaul-design.md](../specs/2026-12-17-audio-overhaul-design.md)

## Global Constraints

- 测试与构建统一使用 Node 22：`/Users/liuyan/.nvm/versions/node/v22.23.2/bin/node`（默认 `PATH` 中 `node` 为 v14，不支持 `node --test` 与 Vite 6；执行 npm 脚本时前置 `PATH="/Users/liuyan/.nvm/versions/node/v22.23.2/bin:$PATH"`）。
- 不新增任何第三方 npm 依赖（`package.json` 的 `dependencies` 保持仅 `three`）。
- 全部 33 个音频资产（9 条 BGM + 24 条 SFX）必须位于 `public/audio/*.m4a`，总 raw 大小控制在 3.5–4.5 MB 左右，峰值 `≤ -0.5 dBFS`，无静音空轨。
- `src/hazards.js` 与 `src/voyage.js` 现有事件名称（`warning`、`laser`、`shot`、`hit`、`kill`、`orb`、`damage`、`block`、`dash`、`shield`、`stage`、`dragon`、`ritual`、`ascend`、`launch`、`win`、`land`、`dawn`、`loss`）必须完全保留，全部 36 项既有测试必须零修改通过。
- `dist/星空古路.html` 保持主 `<script type="module">` 与 Vite 构建产物字节级一致；离线音频通过 `<script id="offline-audio" type="application/json">` 注入 `{ "<filename>": "<raw-base64>" }`，由 `scripts/check-offline.mjs` 字节级校验且禁止任何外链。
- 任意音频采样未解码完成或解码失败时必须静默回退到 Web Audio 实时合成，绝不抛未捕获异常或静音卡死。

## File Structure Map

| 文件路径 | 职责 |
| --- | --- |
| `src/audio/assets.js` | 冻结 33 条 `AUDIO_MANIFEST` 清单、`#offline-audio` Raw-Base64 与 `fetch('./audio/...')` 双通道解码、高/低优先级异步预加载与单文件失败隔离 |
| `src/audio/mixer.js` | `AudioMixer`：主压缩+软限幅、`musicBus`（低通滤镜 + Ducking）、`ambienceBus`、`sfxBus`（240Hz 高通湿声 + 1.9s 立体声大厅混响） |
| `src/audio/music.js` | `MusicDirector`：9 条 BGM 选曲、等功率交叉淡化、10s 序章与 12s 降临偏移同步、跳过/重播重同步、暂停保进度、解码前实时铺底兜底 |
| `src/audio/sfx.js` | `SfxEngine`：24 条采样播放与 3 种实时 UI 音、`eye`/`wyvern` 与 `ray`/`pulsar`/`blackHole` 分流、左右声像、连射微调、星辉五声连击、限流/24 路并发上限、Ducking 与完整合成兜底 |
| `src/audio/ambience.js` | `AmbienceEngine`：零 GC 常驻飞行风声、黑洞引力轰鸣、脉冲星充能脉动、母气盾共鸣、低血量（`<35`）双搏心跳与滤暗联动 |
| `src/audio.js` | `Soundscape` 对外门面：生命周期（`unlock`/`setVolume`/`setMood`/`sync`/`play`/`dispose`）与 5 个子模块协调 |
| `src/hazards.js` | 仅 3 行补全：`sim.emit('warning', h)`、`sim.emit('laser', h)`、`sim.emit('warning', sim.hazard)` 透传 `type` 与 `x` |
| `src/main.js` | `resolveEvents()` 透传事件上下文；新增 `syncAudio()` 每帧与关键交互同步纯状态到 `sound.sync(...)` |
| `scripts/audio/render-music.swift` | macOS `AVAudioEngine` + `gs_instruments.dls` 离线多通道 MIDI/CC JSON 渲染至 48kHz 立体声 WAV |
| `scripts/audio/dsp.mjs` | 48kHz 浮点 WAV 读写、尾混响回绕无缝循环、滤波器/共振峰/立体声混响/现代低音/金属共振、限幅归一化、`afconvert` 编码与客观质检 |
| `scripts/audio/scores.mjs` | 全部 9 条高燃国风史诗 BGM 乐谱与混合 DSP 编配定义 |
| `scripts/audio/sfx-recipes.mjs` | 全部 24 条高冲击立体声 SFX 离线 DSP 合成配方 |
| `scripts/audio/build-audio.mjs` | `npm run audio:build` 总入口：并行烘焙 33 条 `.m4a` 至 `public/audio/` 并执行客观质检断言 |
| `scripts/offline.mjs` | 读取 `dist/audio/*.m4a` 注入 `<script id="offline-audio" type="application/json">` 至 `dist/星空古路.html` |
| `scripts/check-offline.mjs` | 字节级校验 `#offline-audio`、清单完整性与零外链 |
| `tests/helpers/mock-audio.js` | 确定性 Mock `AudioContext` 测试替身（记录节点、滤波目标、增益、播放偏移、声像、播放率、起停） |
| `tests/audio.test.js` | 覆盖 `assets`/`mixer`/`music`/`sfx`/`ambience`/`Soundscape` 的完整自动化单元测试 |
| `README.md` | 更新部署目录（新增 `audio`）与本地音频烘焙说明 |

---

### Task 1: Runtime Audio Assets Manifest & Mixer Foundation

**Files:**
- Create: `tests/helpers/mock-audio.js`
- Create: `src/audio/assets.js`
- Create: `src/audio/mixer.js`
- Create: `tests/audio.test.js`

**Interfaces:**
- Consumes: Web Audio API (`AudioContext`, `decodeAudioData`, `createGain`, `createBiquadFilter`, `createConvolver`, `createDynamicsCompressor`, `createWaveShaper`, `createBuffer`).
- Produces:
  - `src/audio/assets.js`:
    - `export const AUDIO_MANIFEST` — frozen array of 33 `{ key, file, kind: 'bgm' | 'sfx', priority: 'high' | 'low' }`
    - `export const AUDIO_FILES` — frozen array of 33 filenames
    - `export function decodeBase64(b64): ArrayBuffer`
    - `export function readOfflineBundle(doc = globalThis.document): Record<string, string>`
    - `export class AssetBank { constructor(ctx, options = {}); preload(onReady); get(key); get isReady(); dispose() }`
  - `src/audio/mixer.js`:
    - `export class AudioMixer { constructor(ctx); musicInput; ambienceInput; sfxInput; musicFilter; duckGain; setVolume(music, effects, paused, hidden); setFilterTarget(cutoffHz, tc); duck(depthDb, holdSec, releaseSec); dispose() }`

- [ ] **Step 1: Create deterministic Mock `AudioContext` helper**

Create `tests/helpers/mock-audio.js`:

```js
export class MockParam {
  constructor(initial = 0) {
    this.value = initial
    this.events = []
  }
  setValueAtTime(v, t) {
    this.value = v
    this.events.push({ op: 'set', v, t })
  }
  linearRampToValueAtTime(v, t) {
    this.value = v
    this.events.push({ op: 'linear', v, t })
  }
  exponentialRampToValueAtTime(v, t) {
    this.value = v
    this.events.push({ op: 'exp', v, t })
  }
  setTargetAtTime(v, t, tc) {
    this.value = v
    this.events.push({ op: 'target', v, t, tc })
  }
  setValueCurveAtTime(values, t, dur) {
    this.value = values[values.length - 1]
    this.events.push({ op: 'curve', len: values.length, t, dur })
  }
  cancelScheduledValues(t) {
    this.events.push({ op: 'cancel', t })
  }
}

class MockNode {
  constructor(kind) {
    this.kind = kind
    this.connections = []
    this.disconnected = false
  }
  connect(dest) {
    this.connections.push(dest)
    return dest
  }
  disconnect() {
    this.disconnected = true
  }
}

export class MockAudioBuffer {
  constructor(channels, length, sampleRate) {
    this.numberOfChannels = channels
    this.length = length
    this.sampleRate = sampleRate
    this.duration = length / sampleRate
    this._data = Array.from({ length: channels }, () => new Float32Array(length))
  }
  getChannelData(c) {
    return this._data[c]
  }
}

export class MockAudioContext {
  constructor({ sampleRate = 48000, state = 'running', decodeDelayMs = 0, failDecode = new Set() } = {}) {
    this.sampleRate = sampleRate
    this.state = state
    this.currentTime = 1.0
    this.destination = new MockNode('destination')
    this.onstatechange = null
    this.closed = false
    this.nodes = []
    this.sources = []
    this.oscillators = []
    this.decodedBuffers = []
    this._decodeDelayMs = decodeDelayMs
    this._failDecode = failDecode
  }

  advance(sec) {
    this.currentTime += sec
  }

  resume() {
    this.state = 'running'
    if (this.onstatechange) this.onstatechange()
    return Promise.resolve()
  }

  close() {
    this.closed = true
    this.state = 'closed'
    return Promise.resolve()
  }

  createBuffer(channels, length, sampleRate) {
    return new MockAudioBuffer(channels, length, sampleRate)
  }

  createGain() {
    const n = Object.assign(new MockNode('gain'), { gain: new MockParam(1) })
    this.nodes.push(n)
    return n
  }

  createBiquadFilter() {
    const n = Object.assign(new MockNode('biquad'), {
      type: 'lowpass',
      frequency: new MockParam(350),
      Q: new MockParam(1),
      gain: new MockParam(0),
    })
    this.nodes.push(n)
    return n
  }

  createConvolver() {
    const n = Object.assign(new MockNode('convolver'), { buffer: null })
    this.nodes.push(n)
    return n
  }

  createDynamicsCompressor() {
    const n = Object.assign(new MockNode('compressor'), {
      threshold: new MockParam(-24),
      knee: new MockParam(30),
      ratio: new MockParam(12),
      attack: new MockParam(0.003),
      release: new MockParam(0.25),
    })
    this.nodes.push(n)
    return n
  }

  createWaveShaper() {
    const n = Object.assign(new MockNode('shaper'), { curve: null })
    this.nodes.push(n)
    return n
  }

  createStereoPanner() {
    const n = Object.assign(new MockNode('panner'), { pan: new MockParam(0) })
    this.nodes.push(n)
    return n
  }

  createPeriodicWave(real, imag) {
    return { real, imag }
  }

  createOscillator() {
    const n = Object.assign(new MockNode('osc'), {
      type: 'sine',
      frequency: new MockParam(440),
      detune: new MockParam(0),
      started: null,
      stopped: null,
      setPeriodicWave(w) { this.periodicWave = w },
      start(t = 0) { this.started = t },
      stop(t = 0) { this.stopped = t },
    })
    this.oscillators.push(n)
    this.nodes.push(n)
    return n
  }

  createBufferSource() {
    const n = Object.assign(new MockNode('bufferSource'), {
      buffer: null,
      loop: false,
      playbackRate: new MockParam(1),
      started: null,
      stopped: null,
      onended: null,
      start(t = 0, offset = 0, duration) {
        this.started = { t, offset, duration }
      },
      stop(t = 0) {
        this.stopped = t
      },
    })
    this.sources.push(n)
    this.nodes.push(n)
    return n
  }

  async decodeAudioData(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer)
    const tag = new TextDecoder().decode(bytes)
    if (this._decodeDelayMs > 0) {
      await new Promise(r => setTimeout(r, this._decodeDelayMs))
    }
    if (this._failDecode.has(tag)) throw new Error('decode failed: ' + tag)
    const duration = tag.includes('bgm-intro') ? 11.5
      : tag.includes('bgm-arrival') ? 13.5
      : tag.includes('bgm-') ? 20
      : 0.8
    const buf = new MockAudioBuffer(2, Math.floor(this.sampleRate * duration), this.sampleRate)
    buf.tag = tag
    this.decodedBuffers.push(buf)
    return buf
  }
}
```

- [ ] **Step 2: Write failing unit tests for `AssetBank` and `AudioMixer`**

Create `tests/audio.test.js`:

```js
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
```

- [ ] **Step 3: Run test to verify it fails**

Run: `/Users/liuyan/.nvm/versions/node/v22.23.2/bin/node --test tests/audio.test.js`
Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `src/audio/assets.js`.

- [ ] **Step 4: Implement `src/audio/assets.js`**

Create `src/audio/assets.js`:

```js
export const AUDIO_MANIFEST = Object.freeze([
  // BGM (9 tracks)
  { key: 'bgm-menu', file: 'bgm-menu.m4a', kind: 'bgm', priority: 'high' },
  { key: 'bgm-intro', file: 'bgm-intro.m4a', kind: 'bgm', priority: 'high' },
  { key: 'bgm-road', file: 'bgm-road.m4a', kind: 'bgm', priority: 'high' },
  { key: 'bgm-abyss', file: 'bgm-abyss.m4a', kind: 'bgm', priority: 'low' },
  { key: 'bgm-gate', file: 'bgm-gate.m4a', kind: 'bgm', priority: 'low' },
  { key: 'bgm-dragon', file: 'bgm-dragon.m4a', kind: 'bgm', priority: 'low' },
  { key: 'bgm-arrival', file: 'bgm-arrival.m4a', kind: 'bgm', priority: 'low' },
  { key: 'bgm-summit', file: 'bgm-summit.m4a', kind: 'bgm', priority: 'low' },
  { key: 'bgm-loss', file: 'bgm-loss.m4a', kind: 'bgm', priority: 'low' },

  // SFX (24 samples)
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
].map(entry => Object.freeze(entry)))

export const AUDIO_FILES = Object.freeze(AUDIO_MANIFEST.map(a => a.file))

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
  constructor(ctx, { document = globalThis.document, fetch = globalThis.fetch, baseUrl = './audio/' } = {}) {
    this.ctx = ctx
    this.doc = document
    this.fetchFn = fetch
    this.baseUrl = baseUrl
    this.buffers = new Map()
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
    const res = await this.fetchFn(this.baseUrl + file)
    if (!res?.ok) return null
    return res.arrayBuffer()
  }

  async _decodeOne(entry, onReady) {
    if (this.disposed || this.buffers.has(entry.key)) return
    try {
      const raw = await this._loadRaw(entry.file)
      if (!raw || this.disposed) return
      const buffer = await this.ctx.decodeAudioData(raw.slice(0))
      if (this.disposed) return
      this.buffers.set(entry.key, buffer)
      onReady?.(entry.key, buffer)
    } catch {
      // Isolated per-file fallback: caller falls back to procedural Web Audio synth.
    }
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
  }
}
```

- [ ] **Step 5: Implement `src/audio/mixer.js`**

Create `src/audio/mixer.js`:

```js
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
    g.cancelScheduledValues(now)
    g.setValueAtTime(Math.min(1, g.value || 1), now)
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
```

- [ ] **Step 6: Run tests to verify they pass**

Run: `/Users/liuyan/.nvm/versions/node/v22.23.2/bin/node --test tests/audio.test.js`
Expected: PASS (4/4 tests green).

- [ ] **Step 7: Commit**

```bash
git add tests/helpers/mock-audio.js tests/audio.test.js src/audio/assets.js src/audio/mixer.js
git commit -m "feat(audio): add asset manifest bank and master mixer bus"
```

---

### Task 2: Score Director (`src/audio/music.js`)

**Files:**
- Create: `src/audio/music.js`
- Modify: `tests/audio.test.js`

**Interfaces:**
- Consumes: `AssetBank.get(key)` from `src/audio/assets.js`, `AudioMixer.musicInput` from `src/audio/mixer.js`.
- Produces:
  - `src/audio/music.js`:
    - `export function resolveTrack(state): { key: string, loop: boolean, offset?: number }`
    - `export class MusicDirector { constructor(ctx, assets, mixer); currentKey; sync(state); onAssetReady(key); dispose() }`

- [ ] **Step 1: Add failing unit tests for `MusicDirector` to `tests/audio.test.js`**

Append to `tests/audio.test.js`:

```js
import { MusicDirector, resolveTrack } from '../src/audio/music.js'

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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `/Users/liuyan/.nvm/versions/node/v22.23.2/bin/node --test tests/audio.test.js`
Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `src/audio/music.js`.

- [ ] **Step 3: Implement `src/audio/music.js`**

Create `src/audio/music.js`:

```js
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
  if (toKey === 'bgm-dragon') return 0.35
  if (fromKey === 'bgm-dragon') return 1.0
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
  }

  sync(state) {
    if (!state) return
    const prevArrival = this._lastArrival
    const prevIntroT = this._lastIntroT
    this._lastArrival = state.arrival ?? 0
    this._lastIntroT = state.t ?? 0
    this.lastState = state

    const target = resolveTrack(state)
    const arrivalRewound = target.key === 'bgm-arrival' && this.currentKey === 'bgm-arrival' && this._lastArrival + 0.5 < prevArrival
    const introRewound = target.key === 'bgm-intro' && this.currentKey === 'bgm-intro' && this._lastIntroT + 0.5 < prevIntroT

    if (target.key !== this.currentKey || arrivalRewound || introRewound) {
      const fade = arrivalRewound || introRewound ? 0.25 : fadeTime(this.currentKey, target.key)
      this._switchTo(target, fade)
    }
  }

  onAssetReady(key) {
    if (!this.lastState || key !== this.currentKey || !this._usingFallback) return
    const target = resolveTrack(this.lastState)
    if (target.key !== key) return
    this._switchTo(target, 0.5)
  }

  _stopActive(fade) {
    const prev = this.active
    this.active = null
    if (!prev) return
    const now = this.ctx.currentTime
    prev.gain.gain.cancelScheduledValues(now)
    prev.gain.gain.setValueAtTime(Math.max(0.0001, prev.gain.gain.value), now)
    prev.gain.gain.linearRampToValueAtTime(0, now + fade)
    try { prev.src.stop(now + fade + 0.05) } catch {}
  }

  _stopFallback(fade) {
    const fb = this.fallback
    this.fallback = null
    this._usingFallback = false
    if (!fb) return
    const now = this.ctx.currentTime
    fb.gain.gain.cancelScheduledValues(now)
    fb.gain.gain.setValueAtTime(Math.max(0.0001, fb.gain.gain.value), now)
    fb.gain.gain.linearRampToValueAtTime(0, now + fade)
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
    const buffer = this.assets.get(target.key)
    if (!buffer) {
      this._stopActive(fade)
      this._startFallback(target.key, fade)
      return
    }
    this._stopFallback(Math.min(0.4, fade))
    this._stopActive(fade)

    const now = this.ctx.currentTime
    const offset = target.offset ? Math.min(target.offset, Math.max(0, buffer.duration - 0.1)) : 0
    const src = this.ctx.createBufferSource()
    src.buffer = buffer
    src.loop = Boolean(target.loop)
    const gain = this.ctx.createGain()
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.linearRampToValueAtTime(1, now + Math.max(0.04, fade))
    src.connect(gain).connect(this.mixer.musicInput)
    src.start(now, offset)
    this.active = { src, gain, key: target.key }
    this._usingFallback = false
  }

  dispose() {
    this._stopActive(0.02)
    this._stopFallback(0.02)
    this.currentKey = null
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `/Users/liuyan/.nvm/versions/node/v22.23.2/bin/node --test tests/audio.test.js`
Expected: PASS (7/7 tests green).

- [ ] **Step 5: Commit**

```bash
git add src/audio/music.js tests/audio.test.js
git commit -m "feat(audio): add score director with crossfades and cutscene sync"
```

---

### Task 3: Layered SFX Engine (`src/audio/sfx.js`)

**Files:**
- Create: `src/audio/sfx.js`
- Modify: `tests/audio.test.js`

**Interfaces:**
- Consumes: `AssetBank.get(key)` from `src/audio/assets.js`, `AudioMixer` (`sfxInput`, `duck(...)`) from `src/audio/mixer.js`.
- Produces:
  - `src/audio/sfx.js`:
    - `export function resolveSfxKey(event, ctx = {}): string | null`
    - `export class SfxEngine { constructor(ctx, assets, mixer); play(event, ctx = {}); dispose() }`

- [ ] **Step 1: Add failing unit tests for `SfxEngine` to `tests/audio.test.js`**

Append to `tests/audio.test.js`:

```js
import { SfxEngine, resolveSfxKey } from '../src/audio/sfx.js'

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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `/Users/liuyan/.nvm/versions/node/v22.23.2/bin/node --test tests/audio.test.js`
Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `src/audio/sfx.js`.

- [ ] **Step 3: Implement `src/audio/sfx.js`**

Create `src/audio/sfx.js`:

```js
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
  'sfx-shot': 0.72,
  'sfx-hit-wyvern': 0.84,
  'sfx-hit-eye': 0.82,
  'sfx-kill-wyvern': 0.96,
  'sfx-kill-eye': 0.94,
  'sfx-damage': 1.0,
  'sfx-dash': 0.92,
  'sfx-shield': 0.88,
  'sfx-block': 0.88,
  'sfx-orb': 0.82,
  'sfx-ray-warn': 0.86,
  'sfx-ray-fire': 1.0,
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

    const key = resolveSfxKey(event, ctx)
    if (!key) return

    const duck = DUCK[key]
    if (duck) this.mixer.duck(duck[0], duck[1], duck[2])

    let pan = typeof ctx.x === 'number' ? clamp(ctx.x / 6, -0.75, 0.75) : 0
    let rate = 1
    if (event === 'shot') {
      this.shotParity *= -1
      pan = clamp(pan + this.shotParity * 0.14, -0.75, 0.75)
      rate = 0.94 + Math.random() * 0.12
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
      case 'dragon':
        this._tone(t, 2.2, 0.32, 130, 42, 'sawtooth', 0.08)
        this._noiseBurst(t, 2.1, 0.28, 280, 2200, 0.25)
        [38, 50, 57, 62, 69, 74].forEach((n, i) => this._tone(t + i * 0.09, 1.8, 0.12, hz(n), hz(n), 'triangle', 0.01))
        break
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
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `/Users/liuyan/.nvm/versions/node/v22.23.2/bin/node --test tests/audio.test.js`
Expected: PASS (9/9 tests green).

- [ ] **Step 5: Commit**

```bash
git add src/audio/sfx.js tests/audio.test.js
git commit -m "feat(audio): add layered SFX engine with spatial pan, orb combo, and fallbacks"
```

---

### Task 4: Real-Time Ambience Engine (`src/audio/ambience.js`) & `Soundscape` Facade (`src/audio.js`)

**Files:**
- Create: `src/audio/ambience.js`
- Modify: `src/audio.js` (replace monolithic implementation with modular facade)
- Modify: `tests/audio.test.js`

**Interfaces:**
- Consumes: `AssetBank`, `AudioMixer`, `MusicDirector`, `SfxEngine`.
- Produces:
  - `src/audio/ambience.js`:
    - `export class AmbienceEngine { constructor(ctx, mixer); sync(state); dispose() }`
  - `src/audio.js`:
    - `export class Soundscape { music; effects; mood; unlock(); setVolume(music, effects); setMood(mood); sync(state); play(event, ctx = {}); dispose() }`

- [ ] **Step 1: Add failing unit tests for `AmbienceEngine` and `Soundscape` facade to `tests/audio.test.js`**

Append to `tests/audio.test.js`:

```js
import { Soundscape } from '../src/audio.js'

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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `/Users/liuyan/.nvm/versions/node/v22.23.2/bin/node --test tests/audio.test.js`
Expected: FAIL (`sound.sync is not a function`).

- [ ] **Step 3: Implement `src/audio/ambience.js`**

Create `src/audio/ambience.js`:

```js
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
    this._sources = []

    const now = ctx.currentTime

    // 1. Continuous flight wind
    const windSrc = ctx.createBufferSource()
    windSrc.buffer = createPinkNoise(ctx)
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
    const flying = (state.phase === 'flight' || state.phase === 'preview') && !state.paused && !state.hidden

    // 1. Flight wind
    if (flying) {
      const norm = clamp(((state.speed || 26) - 24) / 45, 0, 1)
      const windLevel = 0.055 + norm * 0.12 + (state.dash > 0 ? 0.08 : 0) + (state.dragon > 0 ? 0.06 : 0)
      const freq = 320 + norm * 1050 + (state.dash > 0 ? 380 : 0)
      this.windGain.gain.setTargetAtTime(windLevel, now, 0.08)
      this.windFilter.frequency.setTargetAtTime(freq, now, 0.08)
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
      const pulseMod = 0.65 + 0.35 * Math.sin(now * (25 + charge * 75))
      this.pulsarOsc.frequency.setTargetAtTime(freq, now, 0.03)
      this.pulsarFilter.frequency.setTargetAtTime(freq * 1.8, now, 0.03)
      this.pulsarGain.gain.setTargetAtTime((0.03 + 0.09 * charge) * pulseMod, now, 0.03)
    } else {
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
  }

  dispose() {
    for (const src of this._sources) {
      try { src.stop() } catch {}
      try { src.disconnect() } catch {}
    }
    this._sources.length = 0
  }
}
```

- [ ] **Step 4: Replace `src/audio.js` with `Soundscape` facade**

Overwrite `src/audio.js`:

```js
import { AssetBank } from './audio/assets.js'
import { AudioMixer } from './audio/mixer.js'
import { MusicDirector } from './audio/music.js'
import { SfxEngine } from './audio/sfx.js'
import { AmbienceEngine } from './audio/ambience.js'

const clamp = v => Math.max(0, Math.min(1, Number(v) || 0))

export class Soundscape {
  music = 0.65
  effects = 0.8
  mood = 'menu'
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
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {})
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
    this.mixer.setVolume(this.music, this.effects, s.paused, s.hidden)
    const lowHp = s.phase === 'flight' && !s.paused && s.hp > 0 && s.hp < 35
    const cutoff = s.paused ? 550 : lowHp ? 1800 : 20000
    this.mixer.setFilterTarget(cutoff, s.paused ? 0.14 : 0.22)
    if (this.ctx.state === 'running') {
      this.musicDir.sync(s)
      this.ambience.sync(s)
    }
  }

  play(event, ctx = {}) {
    if (!this.ctx || !this.sfx || !this.effects || this.state.hidden) return
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {})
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
    this.ctx = this.mixer = this.assets = this.musicDir = this.sfx = this.ambience = null
  }
}
```

- [ ] **Step 5: Run full unit test suite**

Run: `/Users/liuyan/.nvm/versions/node/v22.23.2/bin/node --test`
Expected: PASS (all 46 tests — 36 existing + 10 new audio tests green).

- [ ] **Step 6: Commit**

```bash
git add src/audio/ambience.js src/audio.js tests/audio.test.js
git commit -m "feat(audio): add real-time ambience engine and modular Soundscape facade"
```

---

### Task 5: Game Event & State Integration (`src/hazards.js`, `src/main.js`)

**Files:**
- Modify: `src/hazards.js:46-56,81-91`
- Modify: `src/main.js:106-112,154-168,197-233,336-341,437-460`
- Modify: `tests/hazards.test.js`

**Interfaces:**
- Consumes: `Soundscape.sync(state)` and `Soundscape.play(event, ctx)` from `src/audio.js`.
- Produces: enriched `warning` / `laser` events carrying `type` (`'pulsar' | 'blackHole'`) and `x`; per-frame and lifecycle state sync from `src/main.js`.

- [ ] **Step 1: Add failing test verifying hazard events include `type` and spatial `x`**

Append to `tests/hazards.test.js`:

```js
test('hazard warning and laser events carry hazard type and spatial x for differentiated spatial audio', () => {
  const pulsarGame = start(345)
  const pulsarWarn = pulsarGame.events.find(e => e.name === 'warning')
  assert.equal(pulsarWarn.type, 'pulsar')
  assert.ok(Number.isFinite(pulsarWarn.x) && pulsarWarn.x !== 0)
  until(pulsarGame, () => count(pulsarGame, 'laser') === 1)
  const pulsarWave = pulsarGame.events.find(e => e.name === 'laser')
  assert.equal(pulsarWave.type, 'pulsar')
  assert.ok(Number.isFinite(pulsarWave.x))

  const holeGame = start(1100)
  const holeWarn = holeGame.events.find(e => e.name === 'warning')
  assert.equal(holeWarn.type, 'blackHole')
  assert.ok(Number.isFinite(holeWarn.x) && holeWarn.x !== 0)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `/Users/liuyan/.nvm/versions/node/v22.23.2/bin/node --test tests/hazards.test.js`
Expected: FAIL (`pulsarWarn.type` is `undefined`, expected `'pulsar'`).

- [ ] **Step 3: Update `src/hazards.js` (3 lines)**

In `src/hazards.js`:
- Line 50: change `sim.emit('warning')` to `sim.emit('warning', h)`
- Line 53: change `if (h.radius < 0) sim.emit('laser')` to `if (h.radius < 0) sim.emit('laser', h)`
- Line 88: change `if (next.type === 'blackHole') sim.emit('warning')` to `if (next.type === 'blackHole') sim.emit('warning', sim.hazard)`

- [ ] **Step 4: Update `src/main.js` to pass rich event context and call `sound.sync(...)`**

In `src/main.js`:
- Replace `mood()` (lines 106–110):

```js
function syncAudio(){
  const paused = !!game && !!activePanel && game.phase!=='loss'
  const current = !game?'menu': paused?'paused':
    game.dragon||game.phase==='preview'?'dragon':game.phase
  sound.sync({
    mood: current,
    phase: game?game.phase:'menu',
    stage: game?game.stage:0,
    speed: game?game.speed:0,
    dash: game?game.dash:0,
    shield: game?game.shield:0,
    dragon: game?game.dragon:0,
    hp: game?game.hp:100,
    hazard: game?game.hazard:null,
    paused,
    hidden: document.hidden,
    t: game?game.t:0,
    arrival: game?game.arrival:0,
    x: game?game.x:0,
    y: game?game.y:0,
  })
}
const mood = syncAudio
```

- Update `visibilitychange` (lines 165–167):

```js
document.addEventListener('visibilitychange',()=>{
  if(document.hidden) { clearInput();pause() }
  syncAudio()
})
```

- Update `resolveEvents()` (line 199):

```js
    sound.play(e.name, { x: e.x, y: e.y, type: e.type, stage: game.stage })
```

- Update `$('skipArrival')` and `$('replay')` (lines 338–339):

```js
$('skipArrival').onclick=()=>{game.skipArrival();syncAudio()}
$('replay').onclick=()=>{game.replayArrival();syncAudio()}
```

- In `loop()` after `flight.draw(...)` in both `preview` and main branches, call `syncAudio()` (note: `resolveEvents()` already calls `mood()` = `syncAudio()`, and adding `syncAudio()` in the `win`/`menu` idle branch ensures smooth filter/ambience updates every frame).

- [ ] **Step 5: Run full test suite**

Run: `/Users/liuyan/.nvm/versions/node/v22.23.2/bin/node --test`
Expected: PASS (all 47 tests green).

- [ ] **Step 6: Commit**

```bash
git add src/hazards.js src/main.js tests/hazards.test.js
git commit -m "feat(audio): wire hazard subtypes, spatial event context, and per-frame state sync"
```

---

### Task 6: Offline Audio Baking Pipeline — CoreAudio Renderer & DSP Core

**Files:**
- Create: `scripts/audio/render-music.swift`
- Create: `scripts/audio/dsp.mjs`

**Interfaces:**
- Consumes: macOS `/System/Library/Components/CoreAudio.component/Contents/Resources/gs_instruments.dls`, `/usr/bin/swift`, `/usr/bin/afconvert`.
- Produces:
  - `scripts/audio/render-music.swift`: CLI taking `<score.json> <output.wav>` and rendering multi-channel DLS instruments at 48kHz stereo float32 WAV via `AVAudioEngine` manual rendering.
  - `scripts/audio/dsp.mjs`:
    - `export const SR = 48000`
    - `export function createStereo(seconds): { L: Float32Array, R: Float32Array }`
    - `export function readWav(path): Promise<{ L: Float32Array, R: Float32Array, sampleRate: number }>`
    - `export function writeWav(path, L, R, sampleRate = SR): Promise<void>`
    - `export function renderDls(scoreObj, tmpPrefix): Promise<{ L: Float32Array, R: Float32Array }>`
    - `export function wrapLoop(L, R, loopSec): { L: Float32Array, R: Float32Array }`
    - `export function applyBiquad(buf, type, freq, Q = 0.707, gainDb = 0): Float32Array`
    - `export function applyReverb(L, R, { wet, decay, preDelayMs, dampHz }): { L: Float32Array, R: Float32Array }`
    - `export function masterAndNormalize(L, R, { targetRmsDb, peakDb, softDrive }): { L: Float32Array, R: Float32Array }`
    - `export function encodeM4a(wavPath, m4aPath, bitrate = 96000): Promise<void>`
    - `export function measureAudio(L, R, isLoop): { duration, peakDb, rmsDb, seamDelta }`

- [ ] **Step 1: Write `scripts/audio/render-music.swift`**

Create `scripts/audio/render-music.swift`:

```swift
import Foundation
import AVFoundation
import AudioToolbox

struct TrackSpec: Codable {
    let channel: Int
    let program: Int
    let percussion: Bool?
    let volume: Float?
    let pan: Float?
    let reverb: Float?
}

struct EventSpec: Codable {
    let time: Double
    let duration: Double
    let channel: Int
    let note: Int
    let velocity: Int
    let bend: Double?
}

struct ScoreSpec: Codable {
    let duration: Double
    let sampleRate: Double?
    let reverbWet: Float?
    let tracks: [TrackSpec]
    let events: [EventSpec]
}

guard CommandLine.arguments.count == 3 else {
    fputs("Usage: swift render-music.swift <score.json> <out.wav>\n", stderr)
    exit(1)
}

let scoreURL = URL(fileURLWithPath: CommandLine.arguments[1])
let outURL = URL(fileURLWithPath: CommandLine.arguments[2])
let scoreData = try Data(contentsOf: scoreURL)
let score = try JSONDecoder().decode(ScoreSpec.self, from: scoreData)

let sr = score.sampleRate ?? 48000.0
let dlsURL = URL(fileURLWithPath: "/System/Library/Components/CoreAudio.component/Contents/Resources/gs_instruments.dls")

let engine = AVAudioEngine()
let reverb = AVAudioUnitReverb()
reverb.loadFactoryPreset(.largeHall2)
reverb.wetDryMix = score.reverbWet ?? 24.0
engine.attach(reverb)

let format = AVAudioFormat(standardFormatWithSampleRate: sr, channels: 2)!
engine.connect(reverb, to: engine.mainMixerNode, format: format)

var samplers: [Int: AVAudioUnitSampler] = [:]
for tr in score.tracks {
    let sampler = AVAudioUnitSampler()
    engine.attach(sampler)
    engine.connect(sampler, to: reverb, format: format)
    let bankMSB: UInt8 = (tr.percussion ?? false)
        ? UInt8(kAUSampler_DefaultPercussionBankMSB)
        : UInt8(kAUSampler_DefaultMelodicBankMSB)
    try sampler.loadSoundBankInstrument(
        at: dlsURL,
        program: UInt8(max(0, min(127, tr.program))),
        bankMSB: bankMSB,
        bankLSB: UInt8(kAUSampler_DefaultBankLSB)
    )
    sampler.overallGain = 20.0 * log10(max(0.01, tr.volume ?? 1.0))
    sampler.stereoPan = max(-1.0, min(1.0, tr.pan ?? 0.0))
    samplers[tr.channel] = sampler
}

let blockFrames: AVAudioFrameCount = 128
try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: blockFrames)
try engine.start()

struct ScheduledAction {
    let frame: Int64
    let kind: Int // 0=noteOn, 1=noteOff, 2=bend
    let channel: Int
    let a: UInt8
    let b: UInt8
    let bendVal: UInt16
}

var actions: [ScheduledAction] = []
actions.reserveCapacity(score.events.count * 2)
for ev in score.events {
    let startFrame = max(0, Int64((ev.time * sr).rounded()))
    let endFrame = max(startFrame + 64, Int64(((ev.time + ev.duration) * sr).rounded()))
    let note = UInt8(max(0, min(127, ev.note)))
    let vel = UInt8(max(1, min(127, ev.velocity)))
    if let bendSemi = ev.bend {
        let clamped = max(-2.0, min(2.0, bendSemi))
        let bendInt = UInt16(max(0, min(16383, Int(8192.0 + clamped * 4096.0))))
        actions.append(ScheduledAction(frame: max(0, startFrame - 1), kind: 2, channel: ev.channel, a: 0, b: 0, bendVal: bendInt))
        actions.append(ScheduledAction(frame: endFrame, kind: 2, channel: ev.channel, a: 0, b: 0, bendVal: 8192))
    }
    actions.append(ScheduledAction(frame: startFrame, kind: 0, channel: ev.channel, a: note, b: vel, bendVal: 8192))
    actions.append(ScheduledAction(frame: endFrame, kind: 1, channel: ev.channel, a: note, b: 0, bendVal: 8192))
}
actions.sort { $0.frame < $1.frame }

let totalFrames = Int64((score.duration * sr).rounded())
let outSettings: [String: Any] = [
    AVFormatIDKey: kAudioFormatLinearPCM,
    AVSampleRateKey: sr,
    AVNumberOfChannelsKey: 2,
    AVLinearPCMBitDepthKey: 32,
    AVLinearPCMIsFloatKey: true,
    AVLinearPCMIsBigEndianKey: false,
    AVLinearPCMIsNonInterleaved: false
]
let outFile = try AVAudioFile(forWriting: outURL, settings: outSettings, commonFormat: .pcmFormatFloat32, interleaved: false)
let renderBuf = AVAudioPCMBuffer(pcmFormat: engine.manualRenderingFormat, frameCapacity: blockFrames)!

var cursor: Int64 = 0
var actionIdx = 0

while cursor < totalFrames {
    let nextEnd = min(totalFrames, cursor + Int64(blockFrames))
    while actionIdx < actions.count && actions[actionIdx].frame < nextEnd {
        let act = actions[actionIdx]
        if let sampler = samplers[act.channel] {
            if act.kind == 0 {
                sampler.startNote(act.a, withVelocity: act.b, onChannel: 0)
            } else if act.kind == 1 {
                sampler.stopNote(act.a, onChannel: 0)
            } else {
                sampler.sendPitchBend(act.bendVal, onChannel: 0)
            }
        }
        actionIdx += 1
    }
    let framesToRender = AVAudioFrameCount(nextEnd - cursor)
    let status = try engine.renderOffline(framesToRender, to: renderBuf)
    if status == .success {
        try outFile.write(from: renderBuf)
    } else if status == .error {
        fputs("Manual render error\n", stderr)
        exit(2)
    }
    cursor = nextEnd
}
engine.stop()
```

- [ ] **Step 2: Write `scripts/audio/dsp.mjs`**

Create `scripts/audio/dsp.mjs` with full float32 WAV I/O, CoreAudio Swift runner (pre-compiled once per run to `/tmp/star-road-render-music` for instant execution!), seamless tail wrap-around looping, biquad filters, formant resonator, stereo FDN reverb, sub-bass/saw/FM synths, soft-clip mastering/RMS normalization, `afconvert` `.m4a` export, and objective QC measurement.

```js
import { execFile as execFileCb } from 'node:child_process'
import { promisify } from 'node:util'
import { readFile, writeFile, unlink, stat } from 'node:fs/promises'
import { resolve } from 'node:path'

const execFile = promisify(execFileCb)
export const SR = 48000
export const hz = midi => 440 * 2 ** ((midi - 69) / 12)
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x))

const SWIFT_SRC = resolve('scripts/audio/render-music.swift')
const SWIFT_BIN = '/tmp/star-road-render-music'
let compiled = false

export async function ensureSwiftRenderer() {
  if (compiled) return SWIFT_BIN
  await execFile('swiftc', ['-O', SWIFT_SRC, '-o', SWIFT_BIN], { maxBuffer: 10 * 1024 * 1024 })
  compiled = true
  return SWIFT_BIN
}

export function createStereo(seconds) {
  const n = Math.max(1, Math.round(seconds * SR))
  return { L: new Float32Array(n), R: new Float32Array(n) }
}

export async function readWav(path) {
  const buf = await readFile(path)
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  let offset = 12
  let channels = 2, sampleRate = SR, bitDepth = 32, audioFormat = 3
  let dataOffset = 0, dataSize = 0
  while (offset + 8 <= buf.byteLength) {
    const id = buf.toString('ascii', offset, offset + 4)
    const size = view.getUint32(offset + 4, true)
    if (id === 'fmt ') {
      audioFormat = view.getUint16(offset + 8, true)
      channels = view.getUint16(offset + 10, true)
      sampleRate = view.getUint32(offset + 12, true)
      bitDepth = view.getUint16(offset + 22, true)
    } else if (id === 'data') {
      dataOffset = offset + 8
      dataSize = size
      break
    }
    offset += 8 + size + (size % 2)
  }
  const bytesPerSample = bitDepth / 8
  const frames = Math.floor(dataSize / (channels * bytesPerSample))
  const L = new Float32Array(frames)
  const R = new Float32Array(frames)
  for (let i = 0; i < frames; i++) {
    const base = dataOffset + i * channels * bytesPerSample
    const readSample = off => {
      if (audioFormat === 3 && bitDepth === 32) return view.getFloat32(off, true)
      if (audioFormat === 1 && bitDepth === 16) return view.getInt16(off, true) / 32768
      return 0
    }
    L[i] = readSample(base)
    R[i] = channels > 1 ? readSample(base + bytesPerSample) : L[i]
  }
  return { L, R, sampleRate }
}

export async function writeWav(path, L, R, sampleRate = SR) {
  const frames = L.length
  const dataBytes = frames * 2 * 4
  const buf = Buffer.alloc(44 + dataBytes)
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  buf.write('RIFF', 0)
  view.setUint32(4, 36 + dataBytes, true)
  buf.write('WAVE', 8)
  buf.write('fmt ', 12)
  view.setUint32(16, 16, true)
  view.setUint16(20, 3, true) // IEEE float
  view.setUint16(22, 2, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 8, true)
  view.setUint16(32, 8, true)
  view.setUint16(34, 32, true)
  buf.write('data', 36)
  view.setUint32(40, dataBytes, true)
  let o = 44
  for (let i = 0; i < frames; i++) {
    view.setFloat32(o, clamp(L[i], -1, 1), true); o += 4
    view.setFloat32(o, clamp(R[i], -1, 1), true); o += 4
  }
  await writeFile(path, buf)
}

export async function renderDls(scoreObj, tag) {
  const bin = await ensureSwiftRenderer()
  const jsonPath = `/tmp/star-road-${tag}.json`
  const wavPath = `/tmp/star-road-${tag}.wav`
  await writeFile(jsonPath, JSON.stringify(scoreObj))
  await execFile(bin, [jsonPath, wavPath], { maxBuffer: 10 * 1024 * 1024 })
  const audio = await readWav(wavPath)
  await Promise.all([unlink(jsonPath).catch(() => {}), unlink(wavPath).catch(() => {})])
  return audio
}

export function mixInto(dst, src, gain = 1) {
  const n = Math.min(dst.L.length, src.L.length)
  for (let i = 0; i < n; i++) {
    dst.L[i] += src.L[i] * gain
    dst.R[i] += src.R[i] * gain
  }
}

export function wrapLoop(L, R, loopSec) {
  const n = Math.round(loopSec * SR)
  const outL = new Float32Array(n)
  const outR = new Float32Array(n)
  for (let i = 0; i < L.length; i++) {
    outL[i % n] += L[i]
    outR[i % n] += R[i]
  }
  // Micro 8ms cross-seam smoothing guarantees zero click
  const seam = Math.min(384, Math.floor(n / 16))
  for (let i = 0; i < seam; i++) {
    const t = i / seam
    const k = 0.5 - 0.5 * Math.cos(Math.PI * t)
    const endIdx = n - seam + i
    const avgL = outL[i] * k + outL[endIdx] * (1 - k)
    const avgR = outR[i] * k + outR[endIdx] * (1 - k)
    outL[i] = outL[i] * (0.5 + 0.5 * k) + avgL * (0.5 - 0.5 * k)
    outR[i] = outR[i] * (0.5 + 0.5 * k) + avgR * (0.5 - 0.5 * k)
  }
  return { L: outL, R: outR }
}

export function applyBiquad(input, type, freq, Q = 0.707, gainDb = 0) {
  const out = new Float32Array(input.length)
  const w0 = 2 * Math.PI * clamp(freq, 20, SR * 0.46) / SR
  const cos = Math.cos(w0), sin = Math.sin(w0)
  const alpha = sin / (2 * Math.max(0.1, Q))
  const A = 10 ** (gainDb / 40)
  let b0, b1, b2, a0, a1, a2
  if (type === 'lowpass') {
    b0 = (1 - cos) / 2; b1 = 1 - cos; b2 = (1 - cos) / 2
    a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha
  } else if (type === 'highpass') {
    b0 = (1 + cos) / 2; b1 = -(1 + cos); b2 = (1 + cos) / 2
    a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha
  } else if (type === 'bandpass') {
    b0 = alpha; b1 = 0; b2 = -alpha
    a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha
  } else if (type === 'lowshelf') {
    const sq = 2 * Math.sqrt(A) * alpha
    b0 = A * ((A + 1) - (A - 1) * cos + sq)
    b1 = 2 * A * ((A - 1) - (A + 1) * cos)
    b2 = A * ((A + 1) - (A - 1) * cos - sq)
    a0 = (A + 1) + (A - 1) * cos + sq
    a1 = -2 * ((A - 1) + (A + 1) * cos)
    a2 = (A + 1) + (A - 1) * cos - sq
  } else { // highshelf
    const sq = 2 * Math.sqrt(A) * alpha
    b0 = A * ((A + 1) + (A - 1) * cos + sq)
    b1 = -2 * A * ((A - 1) + (A + 1) * cos)
    b2 = A * ((A + 1) + (A - 1) * cos - sq)
    a0 = (A + 1) - (A - 1) * cos + sq
    a1 = 2 * ((A - 1) - (A + 1) * cos)
    a2 = (A + 1) - (A - 1) * cos - sq
  }
  b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0
  for (let i = 0; i < input.length; i++) {
    const x = input[i]
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
    out[i] = y
    x2 = x1; x1 = x; y2 = y1; y1 = y
  }
  return out
}

export function applyReverb(L, R, { wet = 0.24, decay = 0.78, preDelayMs = 18 } = {}) {
  const n = L.length
  const pre = Math.floor((preDelayMs / 1000) * SR)
  const delaysL = [1557, 1617, 1491, 1422].map(d => Math.round(d * SR / 44100))
  const delaysR = [1580, 1640, 1514, 1445].map(d => Math.round(d * SR / 44100))
  const runBank = (src, delays) => {
    const sum = new Float32Array(n)
    for (const d of delays) {
      const buf = new Float32Array(d)
      let idx = 0, lp = 0
      for (let i = 0; i < n; i++) {
        const inp = i >= pre ? src[i - pre] : 0
        const delayed = buf[idx]
        lp = delayed * 0.68 + lp * 0.32
        buf[idx] = inp + lp * decay
        sum[i] += delayed * 0.25
        idx = (idx + 1) % d
      }
    }
    return applyBiquad(sum, 'highpass', 180, 0.707)
  }
  const wetL = runBank(L, delaysL)
  const wetR = runBank(R, delaysR)
  const outL = new Float32Array(n)
  const outR = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    outL[i] = L[i] + wetL[i] * wet
    outR[i] = R[i] + wetR[i] * wet
  }
  return { L: outL, R: outR }
}

export function addStereo(dst, startSec, durSec, pan, fn) {
  const s = Math.max(0, Math.floor(startSec * SR))
  const e = Math.min(dst.L.length, Math.floor((startSec + durSec) * SR))
  const lg = Math.cos((pan + 1) * Math.PI * 0.25)
  const rg = Math.sin((pan + 1) * Math.PI * 0.25)
  for (let i = s; i < e; i++) {
    const t = (i - s) / SR
    const u = (i - s) / Math.max(1, e - s)
    const v = fn(t, u, i - s)
    dst.L[i] += v * lg
    dst.R[i] += v * rg
  }
}

export function makePrng(seed = 1337) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return (s / 0xffffffff) * 2 - 1
  }
}

export function masterAndNormalize(L, R, { targetRmsDb = -13.5, peakDb = -1.0, softDrive = 1.2 } = {}) {
  const n = L.length
  // Remove DC + tighten sub-28Hz rumble
  let mL = applyBiquad(L, 'highpass', 28, 0.707)
  let mR = applyBiquad(R, 'highpass', 28, 0.707)
  // Subtle punchy low-shelf & crisp air
  mL = applyBiquad(mL, 'lowshelf', 95, 0.707, 1.8)
  mR = applyBiquad(mR, 'lowshelf', 95, 0.707, 1.8)
  mL = applyBiquad(mL, 'highshelf', 6500, 0.707, 1.4)
  mR = applyBiquad(mR, 'highshelf', 6500, 0.707, 1.4)

  let sumSq = 0
  for (let i = 0; i < n; i++) sumSq += mL[i] * mL[i] + mR[i] * mR[i]
  const curRms = Math.sqrt(sumSq / (2 * n)) || 1e-6
  const targetRms = 10 ** (targetRmsDb / 20)
  const gain = clamp(targetRms / curRms, 0.2, 8.0)

  const ceiling = 10 ** (peakDb / 20)
  const outL = new Float32Array(n)
  const outR = new Float32Array(n)
  let peak = 0
  for (let i = 0; i < n; i++) {
    outL[i] = Math.tanh(mL[i] * gain * softDrive) / Math.tanh(softDrive)
    outR[i] = Math.tanh(mR[i] * gain * softDrive) / Math.tanh(softDrive)
    peak = Math.max(peak, Math.abs(outL[i]), Math.abs(outR[i]))
  }
  const scale = peak > ceiling ? ceiling / peak : 1
  for (let i = 0; i < n; i++) {
    outL[i] *= scale
    outR[i] *= scale
  }
  return { L: outL, R: outR }
}

export async function encodeM4a(wavPath, m4aPath, bitrate = 96000) {
  await execFile('afconvert', [
    '-f', 'm4af',
    '-d', 'aac',
    '-b', String(bitrate),
    '-q', '127',
    '-s', '2',
    wavPath,
    m4aPath,
  ])
  const info = await stat(m4aPath)
  return info.size
}

export function measureAudio(L, R, isLoop = false) {
  const n = L.length
  let peak = 0, sumSq = 0
  for (let i = 0; i < n; i++) {
    const aL = Math.abs(L[i]), aR = Math.abs(R[i])
    if (aL > peak) peak = aL
    if (aR > peak) peak = aR
    sumSq += L[i] * L[i] + R[i] * R[i]
  }
  const rms = Math.sqrt(sumSq / (2 * n))
  const seamDelta = isLoop
    ? Math.max(Math.abs(L[0] - L[n - 1]), Math.abs(R[0] - R[n - 1]))
    : 0
  return {
    duration: n / SR,
    peakDb: 20 * Math.log10(Math.max(1e-9, peak)),
    rmsDb: 20 * Math.log10(Math.max(1e-9, rms)),
    seamDelta,
  }
}
```

- [ ] **Step 3: Run smoke verification of Swift CoreAudio renderer + DSP + `afconvert`**

Run:
```bash
/Users/liuyan/.nvm/versions/node/v22.23.2/bin/node -e "
import { renderDls, masterAndNormalize, writeWav, encodeM4a, measureAudio } from './scripts/audio/dsp.mjs';
import { unlink } from 'node:fs/promises';
const audio = await renderDls({
  duration: 1.5, reverbWet: 25,
  tracks: [{ channel: 0, program: 116, volume: 1.0, pan: 0 }, { channel: 1, program: 107, volume: 0.9, pan: 0.2 }],
  events: [
    { time: 0.0, duration: 0.8, channel: 0, note: 45, velocity: 115 },
    { time: 0.1, duration: 1.0, channel: 1, note: 62, velocity: 105 }
  ]
}, 'smoke');
const m = masterAndNormalize(audio.L, audio.R, { targetRmsDb: -14, peakDb: -1 });
const stats = measureAudio(m.L, m.R, false);
console.log(stats);
if (stats.peakDb > -0.5 || stats.rmsDb < -30) process.exit(1);
await writeWav('/tmp/smoke.wav', m.L, m.R);
const bytes = await encodeM4a('/tmp/smoke.wav', '/tmp/smoke.m4a', 96000);
console.log('m4a bytes:', bytes);
await Promise.all([unlink('/tmp/smoke.wav'), unlink('/tmp/smoke.m4a')]);
"
```
Expected: Compiles Swift renderer, renders Taiko + Koto via Apple DLS, outputs finite non-silent RMS & peak ≤ -0.5 dBFS, encodes valid `.m4a`.

- [ ] **Step 4: Commit**

```bash
git add scripts/audio/render-music.swift scripts/audio/dsp.mjs
git commit -m "feat(audio): add offline CoreAudio DLS renderer and Node DSP mastering core"
```

---

### Task 7: Compose & Bake All 9 BGM Tracks + 24 High-Impact SFX

**Files:**
- Create: `scripts/audio/scores.mjs`
- Create: `scripts/audio/sfx-recipes.mjs`
- Create: `scripts/audio/build-audio.mjs`
- Modify: `package.json`
- Create: `public/audio/*.m4a` (33 files)

**Interfaces:**
- Consumes: `scripts/audio/dsp.mjs` and `AUDIO_MANIFEST` from `src/audio/assets.js`.
- Produces:
  - `scripts/audio/scores.mjs`: `export async function buildBgmTrack(key): Promise<{ L: Float32Array, R: Float32Array, loop: boolean, bitrate: number, expectedSec: number, targetRmsDb: number, peakDb?: number, softDrive?: number }>`
  - `scripts/audio/sfx-recipes.mjs`: `export async function buildSfxSample(key): Promise<{ L: Float32Array, R: Float32Array, bitrate: number, targetRmsDb: number, peakDb?: number, softDrive?: number }>`
  - `public/audio/*.m4a`: all 33 mastered `.m4a` files matching `AUDIO_MANIFEST` verbatim, plus `npm run audio:build` script with built-in QC assertions.

- [ ] **Step 1: Write `scripts/audio/scores.mjs` (all 9 multi-section D-key cinematic BGM tracks)**

Create `scripts/audio/scores.mjs` containing complete, rich, multi-bar high-energy Chinese xianxia × cosmic compositions for all 9 tracks:
- Uses Apple DLS instruments (`116` Taiko, `47` Timpani, `107` Koto/Guzheng, `106` Shamisen/Pipa, `77` Shakuhachi, `14` Tubular Bells, `48` Strings Ensemble, `44` Tremolo Strings, `60` French Horn, `61` Brass Section, `52` Choir Aahs, `38` Synth Bass, percussion ch `10` crash/gong/snare/tom)
- Layers custom Node DSP modern driving Sub-Bass 8th/16th pulses, punchy sub-kick reinforcements, cinematic risers/booms, and bronze gong/shimmer overtones
- Exact bar counts & durations matching spec:
  - `bgm-menu.m4a`: 12 bars @ 80 BPM = `36.00s` seamless loop (96 kbps)
  - `bgm-intro.m4a`: `11.50s` exact cue timeline (`0–2.7s` bronze hum & guqin harmonics, `2.7–6.5s` 5-stele rising bells + taiko rolls + guzheng sweep, `6.5–10.0s` horns/strings/war-drums crescendo, `10.0s` massive timpani+gong hit) (96 kbps)
  - `bgm-road.m4a`: 20 bars @ 120 BPM = `40.00s` seamless loop (112 kbps)
  - `bgm-abyss.m4a`: 18 bars @ 108 BPM = `40.00s` seamless loop, D Phrygian dark heavy bass/tremolo/brass (112 kbps)
  - `bgm-gate.m4a`: 20 bars @ 132 BPM = `36.36s` seamless loop, 16th-note driving bass + double taiko + choir + triumphant brass climax (112 kbps)
  - `bgm-dragon.m4a`: 12 bars @ 160 BPM = `18.00s` seamless loop, bars 1–3 = exact `4.50s` half-time dragon-reveal brass/choir/taiko thunder, bars 4–12 = full-speed 160 BPM double-taiko & pipa blitz (112 kbps)
  - `bgm-arrival.m4a`: `13.50s` exact cue timeline (`0–5.0s` descending epic strings/choir, `5.0s` deep temple bell + timpani resolution into luminous D major, `8.0–12.0s` dawn guzheng cascades & warm strings leading smoothly into `bgm-summit`) (96 kbps)
  - `bgm-summit.m4a`: 10 bars @ 75 BPM = `32.00s` seamless loop, luminous D major pentatonic guzheng/shakuhachi/strings (96 kbps)
  - `bgm-loss.m4a`: 6 bars @ 72 BPM = `20.00s` seamless loop, solemn D minor cello/shakuhachi/bell (96 kbps)

Each exported builder in `scripts/audio/scores.mjs` returns `{ L, R, loop, bitrate, expectedSec, targetRmsDb }`.

- [ ] **Step 2: Write `scripts/audio/sfx-recipes.mjs` (all 24 high-impact layered SFX)**

Create `scripts/audio/sfx-recipes.mjs` exporting `SFX_RECIPES` keyed by all 24 `sfx-*` keys in `AUDIO_MANIFEST`, each returning `{ L, R, bitrate, targetRmsDb, peakDb }` rendered at 48kHz stereo using:
- Layered metallic transient + filtered sword-air slash (`sfx-shot`)
- Heavy punchy meat/bone vs crystalline shatter impacts (`sfx-hit-wyvern`, `sfx-hit-eye`, `sfx-kill-wyvern`, `sfx-kill-eye`)
- Bronze tripod impact + qi crack (`sfx-damage`)
- Supersonic sub-snap + stereo starlight warp (`sfx-dash`)
- Bronze resonance + crystalline rune lock (`sfx-shield`)
- Bell-wall deflection + energy sparks (`sfx-block`)
- Pure jade chime + guzheng harmonic sparkle (`sfx-orb`)
- Sharp dual-pulse laser lock vs blazing plasma thunder (`sfx-ray-warn`, `sfx-ray-fire`)
- Icy blue electromagnetic pulse vs expanding EMP shockwave boom (`sfx-pulsar-warn`, `sfx-pulsar-wave`)
- Sub-bass gravitational collapse groan (`sfx-blackhole-warn`)
- 5-stele rune surge + molten gold (`sfx-ritual`), war-drum spiral ascent (`sfx-ascend`), dimensional rift boom (`sfx-launch`), monumental star-gate resonance (`sfx-stage`)
- Multi-layered ancient dragon formant roar + forged bronze chains clanking + colossal coffin sub-rumble (`sfx-dragon`)
- Victory bell fanfare (`sfx-win`), real inharmonic bronze temple bell + qi shockwave (`sfx-land`), stereo dual resonant crane cries + mountain morning breeze (`sfx-dawn`), dying tripod ember chime (`sfx-loss`).

- [ ] **Step 3: Write `scripts/audio/build-audio.mjs` and add `audio:build` to `package.json`**

Create `scripts/audio/build-audio.mjs`:

```js
import { mkdir, unlink } from 'node:fs/promises'
import { resolve } from 'node:path'
import { strict as assert } from 'node:assert'
import { AUDIO_MANIFEST } from '../../src/audio/assets.js'
import { writeWav, encodeM4a, masterAndNormalize, measureAudio } from './dsp.mjs'
import { buildBgmTrack } from './scores.mjs'
import { buildSfxSample } from './sfx-recipes.mjs'

const outDir = resolve('public/audio')
await mkdir(outDir, { recursive: true })

let totalBytes = 0
for (const entry of AUDIO_MANIFEST) {
  const result = entry.kind === 'bgm'
    ? await buildBgmTrack(entry.key)
    : await buildSfxSample(entry.key)

  const mastered = masterAndNormalize(result.L, result.R, {
    targetRmsDb: result.targetRmsDb ?? (entry.kind === 'bgm' ? -13.8 : -12.0),
    peakDb: result.peakDb ?? -1.0,
    softDrive: result.softDrive ?? (entry.kind === 'bgm' ? 1.15 : 1.35),
  })
  const stats = measureAudio(mastered.L, mastered.R, Boolean(result.loop))
  assert.ok(stats.peakDb <= -0.5, `${entry.file} clipped: ${stats.peakDb.toFixed(2)} dBFS`)
  assert.ok(stats.rmsDb > -32, `${entry.file} too quiet: ${stats.rmsDb.toFixed(2)} dBFS`)
  if (result.expectedSec) {
    assert.ok(
      Math.abs(stats.duration - result.expectedSec) < 0.05,
      `${entry.file} duration ${stats.duration.toFixed(2)}s != ${result.expectedSec}s`
    )
  }
  if (result.loop) {
    assert.ok(stats.seamDelta < 0.12, `${entry.file} loop seam jump ${stats.seamDelta.toFixed(4)}`)
  }

  const wavPath = `/tmp/star-road-final-${entry.key}.wav`
  const m4aPath = resolve(outDir, entry.file)
  await writeWav(wavPath, mastered.L, mastered.R)
  const size = await encodeM4a(wavPath, m4aPath, result.bitrate ?? (entry.kind === 'bgm' ? 96000 : 80000))
  await unlink(wavPath).catch(() => {})
  totalBytes += size
  console.log(
    `${entry.file.padEnd(24)} ${stats.duration.toFixed(2).padStart(6)}s  ` +
    `RMS ${stats.rmsDb.toFixed(1).padStart(5)} dB  Peak ${stats.peakDb.toFixed(1).padStart(5)} dB  ` +
    `${(size / 1024).toFixed(1).padStart(6)} KB`
  )
}

const totalMb = totalBytes / (1024 * 1024)
console.log(`\nBuilt ${AUDIO_MANIFEST.length} audio assets: ${totalMb.toFixed(2)} MB total`)
assert.ok(totalMb < 5.5, `Audio assets exceeded budget: ${totalMb.toFixed(2)} MB`)
```

Add `"audio:build": "node scripts/audio/build-audio.mjs"` to `package.json` `scripts`.

- [ ] **Step 4: Run `audio:build` and verify all 33 assets pass QC**

Run: `PATH="/Users/liuyan/.nvm/versions/node/v22.23.2/bin:$PATH" npm run audio:build`
Expected: Renders all 9 BGM + 24 SFX, prints duration/RMS/Peak/KB table, passes all assertions, total size ~3.5–4.5 MB.

- [ ] **Step 5: Commit**

```bash
git add package.json scripts/audio/ public/audio/
git commit -m "feat(audio): compose and bake 9 BGM tracks and 24 high-impact SFX samples"
```

---

### Task 8: Offline Single-File Bundler, Verification & Documentation

**Files:**
- Modify: `scripts/offline.mjs`
- Modify: `scripts/check-offline.mjs`
- Modify: `README.md`

**Interfaces:**
- Consumes: `dist/audio/*.m4a` copied by Vite from `public/audio/`, `AUDIO_FILES` from `src/audio/assets.js`.
- Produces: self-contained `dist/星空古路.html` with embedded `<script id="offline-audio" type="application/json">` verified byte-for-byte by `scripts/check-offline.mjs`.

- [ ] **Step 1: Update `scripts/offline.mjs` to embed `dist/audio/*.m4a`**

Modify `scripts/offline.mjs`:

```js
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

// Keep Vite's regular build intact. Also make a self-contained copy for file://
// so that local play never needs a server or a network request.
const dir = resolve('dist')
const html = await readFile(resolve(dir,'index.html'),'utf8')
const jsTag = html.match(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/)
const cssTag = html.match(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/)
if (!jsTag || !cssTag) throw Error('Missing built entry point')
const contents = tag=>readFile(resolve(dir,tag[1]),'utf8')
const js = await contents(jsTag)
const css = await contents(cssTag)
let bundle=html.replace(jsTag[0],()=>'<script type="module">'+js.replace(/<\/script/gi,'<\\/script')+'</script>')
  .replace(cssTag[0],()=>'<style>'+css+'</style>')
for(const [,path] of html.matchAll(/src="(\.\/art\/[^"]+\.png)"/g)){
  const png=await readFile(resolve(dir,path))
  bundle=bundle.replace('src="'+path+'"',()=> 'src="data:image/png;base64,'+png.toString('base64')+'"')
}
const audioDir = resolve(dir, 'audio')
const audioFiles = (await readdir(audioDir)).filter(f => f.endsWith('.m4a')).sort()
const audioMap = {}
for (const file of audioFiles) {
  const data = await readFile(resolve(audioDir, file))
  audioMap[file] = data.toString('base64')
}
const audioTag = '<script id="offline-audio" type="application/json">' + JSON.stringify(audioMap) + '</script>'
bundle = bundle.replace('</body>', () => audioTag + '</body>')
await writeFile(resolve(dir,'星空古路.html'),bundle)
console.log('Offline game: dist/星空古路.html (' + audioFiles.length + ' audio files embedded)')
```

- [ ] **Step 2: Update `scripts/check-offline.mjs` to verify embedded audio byte-for-byte**

Modify `scripts/check-offline.mjs`:

```js
// Check the distributable itself. No browser, network or WebGL context is needed.
import { strict as assert } from 'node:assert'
import { readdir, readFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { AUDIO_FILES } from '../src/audio/assets.js'

const dir=resolve('dist')
const read=path=>readFile(resolve(dir,path),'utf8')
const html=await read('星空古路.html')
const entry=await read('index.html')
const [script]=html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)
assert.ok(script,'Offline script is missing')
const syntax=spawnSync(process.execPath,['--input-type=module','--check'],{input:script[1],encoding:'utf8'})
assert.equal(syntax.status,0,syntax.stderr)
const scriptPath=entry.match(/<script[^>]*src="([^"]+)"/)[1]
assert.equal(script[1],(await read(scriptPath)).replace(/<\/script/gi,'<\\/script'))
const [style]=html.matchAll(/<style>([\s\S]*?)<\/style>/g)
const stylePath=entry.match(/<link rel="stylesheet"[^>]*href="([^"]+)"/)[1]
assert.ok(style && style[1]===await read(stylePath),'Built stylesheet did not round-trip')
for(const [,url] of style[1].matchAll(/url\(["']?([^"')]+)/g))assert.ok(url.startsWith('data:'),url)

const audioMatch = html.match(/<script id="offline-audio" type="application\/json">([\s\S]*?)<\/script>/)
assert.ok(audioMatch, 'Embedded offline audio bundle is missing')
const embeddedAudio = JSON.parse(audioMatch[1])
const diskAudio = (await readdir(resolve(dir, 'audio'))).filter(f => f.endsWith('.m4a')).sort()
const expectedAudio = [...AUDIO_FILES].sort()
assert.deepEqual(diskAudio, expectedAudio, 'Built dist/audio files do not match AUDIO_MANIFEST')
assert.deepEqual(Object.keys(embeddedAudio).sort(), expectedAudio, 'Embedded audio keys do not match AUDIO_MANIFEST')
for (const file of expectedAudio) {
  const expectedBytes = await readFile(resolve(dir, 'audio', file))
  const actualBytes = Buffer.from(embeddedAudio[file], 'base64')
  assert.ok(actualBytes.equals(expectedBytes), 'Embedded audio mismatch for ' + file)
}

const documentOnly=html.replace(script[0],'').replace(style[0],'').replace(audioMatch[0],'')
for(const [,url] of documentOnly.matchAll(/(?:src|href)="([^"]+)"/g)){
  assert.ok(url.startsWith('data:')||url.startsWith('#'),'External reference '+url.slice(0,90))
}
const imgSources=text=>[...text.matchAll(/<img\s[^>]*src="([^"]+)"/g)].map(m=>m[1])
const expected=imgSources(entry)
const actual=imgSources(documentOnly)
assert.equal(expected.length,7)
assert.equal(actual.length,expected.length)
for(const [i,src] of actual.entries()){
  const file=await readFile(resolve(dir,expected[i]))
  assert.ok(src==='data:image/png;base64,'+file.toString('base64'),'Missing image '+expected[i])
}
console.log('Verified embedded game module, styles, '+actual.length+' images, '+expectedAudio.length+' audio files and local-only asset references.')
```

- [ ] **Step 3: Update `README.md` deployment & audio pipeline note**

In `README.md`:
- Update line 61: `部署网站时只需发布 \`index.html\`、\`assets\`、\`art\` 和 \`audio\`。`
- Update line 52 & 63 to mention `public/audio/` 烘焙配乐/音效与 `src/audio/` 混合音频引擎（如需在 macOS 重新烘焙音频，可运行 `npm run audio:build`）。

- [ ] **Step 4: Run full test suite AND full offline production build**

Run:
```bash
PATH="/Users/liuyan/.nvm/versions/node/v22.23.2/bin:$PATH" npm test
PATH="/Users/liuyan/.nvm/versions/node/v22.23.2/bin:$PATH" npm run build
```
Expected:
- All 47+ unit tests pass (`npm test` exit 0).
- Vite builds cleanly, `scripts/offline.mjs` embeds all 33 audio files, `scripts/check-offline.mjs` prints `Verified embedded game module, styles, 7 images, 33 audio files and local-only asset references.` (exit 0).

- [ ] **Step 5: Commit**

```bash
git add scripts/offline.mjs scripts/check-offline.mjs README.md
git commit -m "build(audio): embed and verify offline audio bundle in single-file build"
```
