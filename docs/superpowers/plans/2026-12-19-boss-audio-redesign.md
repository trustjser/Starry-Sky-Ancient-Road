# BOSS 战音频（BGM / SFX / 环境音）重构实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为「镇路太古战傀」（Bronze Sentinel）BOSS 战打造双阶段太古青铜史诗专属 BGM（一阶段 96 BPM 压迫战行 / 二阶段 144 BPM 焚天爆发）、18 条离线烘焙高精度 `.m4a` 专属动作音效及实时炉心压迫环境音，完整接入运行时混音与离线单文件打包校验。

**Architecture:** 沿用项目既有的混合双引擎音频管线——在 `scripts/audio/` 中通过 macOS CoreAudio DLS（`render-music.swift`）+ Node 离线 DSP（`dsp.mjs`）烘焙 `bgm-boss.m4a`、`bgm-boss-rage.m4a` 与 18 条 `sfx-boss-*.m4a`；在运行时由 `AssetBank` 管理 53 条资产（含 `ensureMany` BOSS 优先解码）、`MusicDirector` 按 `state.boss` 驱动阶段切歌与击破留白、`SfxEngine` 播放烘焙采样并做方向声像扫过/追击变速/无缓冲实时兜底、`AmbienceEngine` 维持零 GC 炉心压迫层、`Soundscape` 与 `src/main.js` 传递纯数据 BOSS 快照与原始语义事件名。

**Tech Stack:** Node 22 ESM, `node:test`, Web Audio API, macOS `AVAudioEngine` (`gs_instruments.dls` via `swiftc`), `afconvert` (AAC `.m4a`), Vite 6, `scripts/offline.mjs`, `scripts/check-offline.mjs`.

**Spec:** 直接依据用户确认的需求目标编制（太古青铜史诗双阶段独立 BGM + 全量离线烘焙 `.m4a` BOSS 音效 + BOSS 实时炉心压迫环境音），并遵循既有 [2026-12-17-audio-overhaul-design.md](../specs/2026-12-17-audio-overhaul-design.md) 的工程约束。

## Global Constraints

- 全部音频锚定 **D 调国风五声 / D 弗里吉亚**体系，与游戏其余 9 条 BGM 调性一致。
- 音频烘焙质检（`scripts/audio/build-audio.mjs`）：所有 `.m4a` 真峰值 `<= -0.5 dBFS`，非静音（`RMS > -32 dBFS`），所有 BGM `RMS ∈ [-15.0, -12.0] dBFS`，循环轨首尾跳变 `seamDelta < 0.12`，全部 53 条 `public/audio/*.m4a` 总大小 `< 5.5 MB`（预计约 `4.5–4.8 MB`）。
- 跨平台运行解耦：`public/audio/*.m4a` 随仓库提交；日常 `npm run dev`、`npm test`、`npm run build` 均不依赖 Swift 或 macOS。
- `AmbienceEngine` 保持零每帧分配（全部常驻节点在 `constructor` 中一次性创建，`sync()` 仅调用 `AudioParam.setTargetAtTime`）。
- 离线单文件 `dist/星空古路.html` 必须通过 `scripts/check-offline.mjs` 字节级校验，零外部资源引用。

---

## 文件职责地图

| 文件 | 变更类型 | 职责 |
| --- | --- | --- |
| `src/audio/assets.js` | 修改 | 扩充 `AUDIO_MANIFEST` 至 53 项（11 BGM + 42 SFX），导出 `BOSS_ASSET_KEYS` 与 `AssetBank.ensureMany()` |
| `scripts/audio/build-audio.mjs` | 修改 | 支持可选 `--only=<prefix>` 增量调试参数，保留默认全量构建与 5.5 MB 总预算断言 |
| `scripts/audio/scores.mjs` | 修改 | 新增 `composeBoss()`（96 BPM, 30.00s）与 `composeBossRage()`（144 BPM, 30.00s）并注册至 `BUILDERS` |
| `scripts/audio/sfx-recipes.mjs` | 修改 | 新增 18 条 `sfx-boss-*` 离线烘焙配方并注册至 `SFX_RECIPES` |
| `public/audio/bgm-boss*.m4a` & `sfx-boss-*.m4a` | 新增 | 由 `npm run audio:build` 生成的 20 条 BOSS 专属 `.m4a` 音频资产 |
| `src/audio/music.js` | 修改 | `resolveTrack()` 感知 `state.boss`（一阶/二阶/击破留白），`_switchTo()` 支持 `key: null` 静音淡出，补充 BOSS 切歌淡化与兜底和弦 |
| `src/audio/sfx.js` | 修改 | `resolveSfxKey()` 映射全部 14 个 BOSS 语义事件至 18 个 `sfx-boss-*` 键；支持近战声像扫过、追击变速、招式变调、闪避与 `_sentinelFallback` 实时兜底 |
| `src/audio/ambience.js` | 修改 | 新增常驻 BOSS 炉心次低频与金属压迫噪声层，随阶段、蓄力、近身距离（`boss.z`）与破势/瞬闪动态调制 |
| `src/audio.js` | 修改 | 默认状态增加 `boss: null`；首次进入 BOSS 战时调用 `assets.ensureMany(BOSS_ASSET_KEYS)`；破势/瞬闪期间触发 `2600 Hz` 聚焦滤镜 |
| `src/main.js` | 修改 | `syncAudio()` 传递纯数据 `boss` 快照；`resolveEvents()` 移除 `summon`/`awaken`/`volley`/`ignite`/`shatter` 的旧事件别名映射 |
| `tests/audio.test.js` | 修改 | 更新 53 资产清单断言，补充 BOSS BGM 状态机、18 条 BOSS 采样与声像扫过、兜底合成、BOSS 炉心环境音与聚焦滤镜测试 |

---

### Task 1: 扩充音频清单与 BOSS 资产优先解码（`src/audio/assets.js`）

**Files:**
- Modify: `src/audio/assets.js:1-41` and `src/audio/assets.js:142-158`
- Test: `tests/audio.test.js:11-68` and `tests/audio.test.js:469-509`

**Interfaces:**
- Consumes: 现有 `AssetBank._decodeOne(entry, onReady)`、`AssetBank.ensure(key, onReady)`
- Produces:
  - `AUDIO_MANIFEST`: 冻结数组，共 53 项（11 `bgm` + 42 `sfx`）
  - `BOSS_ASSET_KEYS`: 冻结数组，包含全部 20 个 BOSS 资产键（`bgm-boss`, `bgm-boss-rage`, 18 个 `sfx-boss-*`）
  - `AssetBank.prototype.ensureMany(keys, onReady)`: 并行优先解码指定键列表并返回 `Promise<void>`

- [ ] **Step 1: 编写失败测试（清单数量、`BOSS_ASSET_KEYS` 与 `AssetBank.ensureMany`）**

修改 `tests/audio.test.js` 中原有 33 资产计数断言，并新增 `AssetBank.ensureMany` 测试：

1. 将 `tests/audio.test.js:4` 的 import 改为：
```js
import { AUDIO_MANIFEST, BOSS_ASSET_KEYS, AssetBank, decodeBase64, readOfflineBundle } from '../src/audio/assets.js'
```

2. 将 `tests/audio.test.js:11-23` 替换为：
```js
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
```

3. 更新 `tests/audio.test.js` 中 4 处旧计数：
   - 第 35 行：`assert.equal(Object.keys(readOfflineBundle(fakeDoc)).length, 53)`
   - 第 46 行：`assert.equal(readyKeys.length, 52)`
   - 第 65 行：`assert.equal(fetched.length, 53)`
   - 第 484 行：`assert.equal(requested.length, 53)`

4. 在 `tests/audio.test.js` 第 509 行后追加 `ensureMany` 单元测试：
```js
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
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node --test tests/audio.test.js`
Expected: FAIL（`BOSS_ASSET_KEYS` 未导出，且 `AUDIO_MANIFEST.length` 为 33 而非 53）

- [ ] **Step 3: 更新 `src/audio/assets.js`**

在 `src/audio/assets.js` 中扩充 `AUDIO_MANIFEST`、导出 `BOSS_ASSET_KEYS`，并在 `AssetBank` 新增 `ensureMany`：

```js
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
```

在 `AssetBank.ensure()` 之后新增 `ensureMany()`：
```js
  ensureMany(keys, onReady) {
    if (this.disposed || !keys?.length) return Promise.resolve()
    return Promise.all(keys.map(key => this.ensure(key, onReady))).then(() => {})
  }
```

- [ ] **Step 4: 运行测试确认通过**

Run: `node --test tests/audio.test.js`
Expected: PASS（全部用例通过）

- [ ] **Step 5: 提交**

```bash
git add src/audio/assets.js tests/audio.test.js
git commit -m "feat(audio): declare boss BGM/SFX manifest entries and AssetBank.ensureMany"
```

---

### Task 2: 编配并接入双阶段太古青铜史诗 BOSS BGM（`scripts/audio/scores.mjs` & `build-audio.mjs`）

**Files:**
- Modify: `scripts/audio/scores.mjs:1145-1163`（在其前新增 `composeBoss`、`composeBossRage` 并注册）
- Modify: `scripts/audio/build-audio.mjs:13-64`（支持 `--only=<prefix>` 增量渲染）

**Interfaces:**
- Consumes: `ScoreBuilder`, `makeTracks`, `renderLayered`, `addSubNote`, `addSubPulsePattern`, `addSubKick`, `addSubBoom`, `addBronzeGong`, `addBronzeDrone`, `addRiser`, `hz`（均位于 `scripts/audio/scores.mjs`）
- Produces:
  - `buildBgmTrack('bgm-boss')` → `{ L, R, loop: true, bitrate: 96000, expectedSec: 30.0, targetRmsDb: -13.4, peakDb: -1.0, softDrive: 1.12 }`
  - `buildBgmTrack('bgm-boss-rage')` → `{ L, R, loop: true, bitrate: 96000, expectedSec: 30.0, targetRmsDb: -13.2, peakDb: -1.0, softDrive: 1.14 }`

**曲目设计规格：**
- **`bgm-boss.m4a`（一阶段「天门守将」）**：**96 BPM，12 小节 = 48 拍 = 精确 30.00s**无缝循环。D 弗里吉亚暗调（`D Eb F G A Bb C`）。A 段（0–5 小节）以低沉大提琴、青铜洪钟、沉重太鼓/定音鼓战阵步点与庄严低音人声合唱确立巨傀威压，圆号奏出战傀 4 音核心动机（`D4-A4-Bb4-A4 / G4-F4-Eb4-D4`）；B 段（6–11 小节）叠入铜管齐鸣、震音弦乐紧张铺底与琵琶/古筝十六分冷冽甲胄切分，第 11 小节以定音鼓滚奏与反扫拉升无缝回环。
- **`bgm-boss-rage.m4a`（二阶段「焚天怒相」）**：**144 BPM（精确 1.5 倍速节拍调制），18 小节 = 72 拍 = 精确 30.00s**无缝循环。同源战傀核心动机在更高音区狂暴重现：全程十六分失真熔炉次低频脉动 + 双踩战鼓与密集铜锣切分 + 琵琶/古筝极速疾奏 + 圆号/铜管/合唱高潮齐吼，A 段（0–5 小节）炉心爆发，B 段（6–11 小节）高音弦乐与琵琶交错追杀，C 段（12–17 小节）全体合奏冲顶并借大锣与太鼓加花精准回环。

- [ ] **Step 1: 为 `scripts/audio/build-audio.mjs` 添加可选 `--only=<prefix>` 参数支持**

将 `scripts/audio/build-audio.mjs:13-64` 替换为：

```js
const onlyArg = process.argv.find(a => a.startsWith('--only='))
const onlyPrefix = onlyArg ? onlyArg.slice('--only='.length) : null
const targets = onlyPrefix
  ? AUDIO_MANIFEST.filter(e => e.key.startsWith(onlyPrefix) || e.key === onlyPrefix)
  : AUDIO_MANIFEST
assert.ok(targets.length > 0, `No AUDIO_MANIFEST entries matched --only=${onlyPrefix}`)

let totalBytes = 0
for (const entry of targets) {
  const result = entry.kind === 'bgm'
    ? await buildBgmTrack(entry.key)
    : await buildSfxSample(entry.key)

  const mastered = masterAndNormalize(result.L, result.R, {
    targetRmsDb: result.targetRmsDb ?? (entry.kind === 'bgm' ? -13.5 : -12.0),
    peakDb: result.peakDb ?? -1.0,
    softDrive: result.softDrive ?? (entry.kind === 'bgm' ? 1.12 : 1.3),
    loop: Boolean(result.loop),
  })
  const stats = measureAudio(mastered.L, mastered.R, Boolean(result.loop))
  assert.ok(stats.peakDb <= -0.5, `${entry.file} clipped: ${stats.peakDb.toFixed(2)} dBFS`)
  assert.ok(stats.rmsDb > -32, `${entry.file} too quiet: ${stats.rmsDb.toFixed(2)} dBFS`)
  if (entry.kind === 'bgm') {
    assert.ok(
      stats.rmsDb >= -15.0 && stats.rmsDb <= -12.0,
      `${entry.file} BGM RMS out of target range [-15, -12]: ${stats.rmsDb.toFixed(2)} dBFS`
    )
  }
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
  let size
  try {
    await writeWav(wavPath, mastered.L, mastered.R)
    size = await encodeM4a(wavPath, m4aPath, result.bitrate ?? (entry.kind === 'bgm' ? 96000 : 80000))
  } finally {
    await unlink(wavPath).catch(() => {})
  }
  totalBytes += size
  const seamInfo = result.loop ? `  seam ${stats.seamDelta.toFixed(4)}` : ''
  console.log(
    `${entry.file.padEnd(24)} ${stats.duration.toFixed(2).padStart(6)}s  ` +
    `RMS ${stats.rmsDb.toFixed(1).padStart(5)} dB  Peak ${stats.peakDb.toFixed(1).padStart(5)} dB  ` +
    `${(size / 1024).toFixed(1).padStart(6)} KB${seamInfo}`
  )
}

const totalMb = totalBytes / (1024 * 1024)
console.log(`\nBuilt ${targets.length} audio assets: ${totalMb.toFixed(2)} MB total`)
if (!onlyPrefix) {
  assert.ok(totalMb < 5.5, `Audio assets exceeded budget: ${totalMb.toFixed(2)} MB`)
}
```

- [ ] **Step 2: 在 `scripts/audio/scores.mjs` 中编写 `composeBoss()` 与 `composeBossRage()` 并注册**

在 `scripts/audio/scores.mjs` 第 1145 行 `// ── Public Dispatch` 之前插入以下完整编曲代码，并更新 `BUILDERS`：

```js
// ── 10. bgm-boss (30.00s loop, 12 bars @ 96 BPM, Phase 1: 天门守将) ───────────

async function composeBoss() {
  const loopSec = 30.0 // 12 bars @ 96 BPM = 48 beats * 0.625s
  const sb = new ScoreBuilder(96, loopSec)
  // D Phrygian monumental progression (D - Eb - C - D / D - Bb - Eb - A5)
  const roots = [38, 38, 39, 36, 38, 38, 34, 39, 38, 39, 34, 33]
  const chords = [
    [50, 57, 62, 65], // Dm
    [50, 57, 62, 65], // Dm
    [51, 58, 63, 67], // Eb (Phrygian bII dread)
    [48, 55, 60, 63], // Cm
    [50, 57, 62, 65], // Dm
    [50, 57, 62, 65], // Dm
    [46, 53, 58, 62], // Bb
    [51, 58, 63, 67], // Eb
    [50, 57, 62, 65], // Dm
    [51, 58, 63, 67], // Eb
    [46, 53, 58, 62], // Bb
    [45, 52, 57, 61], // A (dominant tension back to Dm)
  ]

  for (let b = 0; b < 12; b++) {
    const ch = chords[b]
    const root = roots[b]
    const heavy = b >= 6

    // Monumental low cello & dark choir pillars
    sb.noteBeat('cello', b * 4, 3.88, root, heavy ? 112 : 98)
    sb.noteBeat('cello', b * 4, 3.88, root + 7, heavy ? 96 : 84)
    sb.chordBeat('strings', b * 4, 3.88, ch, heavy ? 104 : 88)
    sb.chordBeat('choir', b * 4, 3.85, [ch[0], ch[1], ch[2]], heavy ? 106 : 90)
    if (heavy) {
      sb.chordBeat('tremolo', b * 4, 3.85, [ch[1] + 12, ch[2] + 12], 92)
    }

    // Colossal Sentinel war march (Taiko + Timpani + Metallic Percussion)
    sb.noteBeat('taiko', b * 4 + 0.0, 0.75, 45, 122)
    sb.noteBeat('timpani', b * 4 + 0.0, 0.90, root, 120)
    sb.noteBeat('taiko', b * 4 + 1.5, 0.55, 43, 100)
    sb.noteBeat('taiko', b * 4 + 2.0, 0.75, 45, 114)
    sb.noteBeat('timpani', b * 4 + 2.0, 0.80, root + 7, 108)
    sb.noteBeat('taiko', b * 4 + 3.0, 0.55, 48, 104)
    sb.noteBeat('taiko', b * 4 + 3.5, 0.45, 45, 110)

    sb.noteBeat('perc', b * 4 + 0.0, 0.4, 36, 116)
    sb.noteBeat('perc', b * 4 + 2.0, 0.4, 38, heavy ? 108 : 94)
    if (b % 2 === 0) sb.noteBeat('perc', b * 4 + 0.0, 1.4, 49, heavy ? 104 : 88)
    if (heavy) {
      for (let s = 0; s < 8; s++) {
        sb.noteBeat('perc', b * 4 + s * 0.5, 0.18, s % 2 === 0 ? 42 : 44, 72 + (s % 4 === 0 ? 20 : 0))
      }
    }

    // Bronze temple bells anchoring phrase boundaries
    if (b === 0 || b === 4 || b === 8) {
      sb.noteBeat('bells', b * 4, 3.6, 50, 120)
      sb.noteBeat('bells', b * 4, 3.2, 62, 108)
    }
    if (b === 2 || b === 7 || b === 9) {
      sb.noteBeat('bells', b * 4, 2.8, 51, 106) // Eb bronze dread bell
    }

    // Sharp armored Koto & Shamisen rhythmic blade-ostinato
    const r = ch[0] + 12
    const p5 = ch[1] + 12
    const m2 = root === 39 ? r + 2 : r + 1
    const ost = heavy
      ? [r, p5, r, m2, r, p5, ch[2] + 12, p5]
      : [r, null, p5, r, null, p5, r, p5]
    for (let i = 0; i < 8; i++) {
      if (ost[i] == null) continue
      sb.noteBeat('koto', b * 4 + i * 0.5, 0.42, ost[i], (heavy ? 102 : 86) + (i % 4 === 0 ? 12 : 0))
      if (heavy && i % 2 === 0) {
        sb.noteBeat('shamisen', b * 4 + i * 0.5, 0.36, ost[i] - 12, 96)
      }
    }
  }

  // Bar 11 timpani + taiko turnaround fill
  for (let i = 0; i < 8; i++) {
    sb.noteBeat('timpani', 44 + i * 0.5, 0.42, i % 2 === 0 ? 33 : 38, 86 + i * 5)
    sb.noteBeat('taiko', 46 + i * 0.25, 0.24, 45 + (i % 2) * 3, 96 + i * 4)
  }

  // Sentinel Signature Brass/Horn Theme (A: bars 0..5 Horn, B: bars 6..11 Brass + Horn octave)
  const themeA = [
    [62, 1.5, 1.0], [69, 1.5, 1.05], [70, 1.0, 1.0],
    [69, 2.0, 1.04], [67, 1.0, 0.94], [65, 1.0, 0.92],
    [63, 2.5, 1.06], [62, 1.5, 0.96],
    [60, 2.0, 0.94], [63, 1.0, 0.98], [62, 1.0, 0.96],
    [62, 1.5, 1.02], [69, 1.5, 1.08], [74, 1.0, 1.10],
    [70, 1.5, 1.02], [69, 1.5, 1.0], [65, 1.0, 0.94],
  ]
  sb.melody('horn', 0, themeA, 104)

  const themeB = [
    [70, 1.5, 1.06], [69, 1.0, 1.0], [65, 1.5, 0.98],
    [63, 2.0, 1.08], [62, 1.0, 1.0], [63, 1.0, 1.04],
    [62, 1.5, 1.08], [69, 1.5, 1.10], [74, 1.0, 1.12],
    [75, 2.0, 1.12], [74, 1.0, 1.06], [70, 1.0, 1.02],
    [69, 2.0, 1.08], [67, 1.0, 1.0], [65, 1.0, 0.98],
    [64, 2.5, 1.06], [61, 1.5, 1.04],
  ]
  sb.melody('brass', 24, themeB, 110)
  sb.melody('horn', 24, themeB.map(([m, d, v]) => [m == null ? null : m - 12, d, v * 0.95]), 102)

  // Haunting cold Shakuhachi counter-phrases in bars 4..5 and 10..11
  sb.melody('shakuhachi', 16, [
    [74, 2.0, 0.92, -0.22], [75, 1.0, 0.96], [74, 1.0, 0.90],
    [70, 2.0, 0.92, -0.18], [69, 2.0, 0.88],
  ], 92)

  const tracks = makeTracks({ harp: false, bass: { volume: 0.80 } })
  const { L, R } = await renderLayered({
    score: sb,
    tracks,
    reverbWet: 10,
    loopSec,
    tmpPrefix: 'boss',
    dspFn: buf => {
      // Deep molten bronze foundation drone + controlled 8th sub pulse in B section
      addBronzeDrone(buf, 0, loopSec, 73.42, 0.14)
      for (let b = 0; b < 6; b++) {
        addSubNote(buf, sb.tBar(b, 0), sb.barSec * 0.94, hz(roots[b] - 12), 0.24, 1.7, 175)
      }
      addSubPulsePattern(buf, 24, 6, sb.beatSec, 0.5, roots.slice(6).map(r => r - 12), 0.25, 2.0, 240, 4)

      // Colossal bronze gongs + sub booms on major downbeats
      addBronzeGong(buf, 0.00, 73.42, 0.34, 3.6)
      addSubBoom(buf, 0.00, 0.54, 1.65, 92, 34)
      addBronzeGong(buf, sb.tBar(6), 73.42, 0.36, 3.4)
      addSubBoom(buf, sb.tBar(6), 0.56, 1.55, 96, 35)
      addBronzeGong(buf, sb.tBar(8), 73.42, 0.26, 3.0)

      for (let b = 0; b < 12; b++) {
        addSubKick(buf, sb.tBar(b, 0), 0.44, 118, 38, 0.24)
        addSubKick(buf, sb.tBar(b, 2), 0.38, 114, 38, 0.22)
        if (b >= 6) addSubKick(buf, sb.tBar(b, 3.5), 0.32, 120, 40, 0.18)
      }
      addRiser(buf, sb.tBar(11, 1.5), sb.beatSec * 2.5, 110, 1550, 0.26)
    },
    tailVerb: { wet: 0.20, decay: 0.76, preDelayMs: 20, dampHz: 7200 },
    glue: { thresholdDb: -11, ratio: 2.8, makeupDb: 2.5 },
  })
  return { L, R, loop: true, bitrate: 96000, expectedSec: 30.0, targetRmsDb: -13.4, peakDb: -1.0, softDrive: 1.12 }
}

// ── 11. bgm-boss-rage (30.00s loop, 18 bars @ 144 BPM, Phase 2: 焚天怒相) ──────

async function composeBossRage() {
  const loopSec = 30.0 // 18 bars @ 144 BPM = 72 beats * (60/144)s
  const sb = new ScoreBuilder(144, loopSec)
  // 18-bar furnace escalation in D Phrygian / Harmonic Minor
  const roots = [
    38, 38, 39, 36, 38, 33, // A: Furnace Unsealed (bars 0..5)
    34, 36, 38, 39, 34, 33, // B: Relentless Pursuit (bars 6..11)
    38, 39, 34, 36, 39, 33, // C: Sky-Burning Climax (bars 12..17)
  ]
  const chordFor = r => {
    if (r === 39) return [51, 58, 63, 67] // Eb
    if (r === 36) return [48, 55, 60, 63] // Cm
    if (r === 34) return [46, 53, 58, 62] // Bb
    if (r === 33) return [45, 52, 57, 61] // A
    return [50, 57, 62, 65] // Dm
  }

  for (let b = 0; b < 18; b++) {
    const root = roots[b]
    const ch = chordFor(root)
    const climax = b >= 12

    sb.chordBeat('strings', b * 4, 3.88, ch, climax ? 112 : 102)
    sb.chordBeat('tremolo', b * 4, 3.88, [ch[1] + 12, ch[2] + 12, ch[3] + 12], climax ? 108 : 96)
    sb.chordBeat('choir', b * 4, 3.85, [ch[0], ch[1], ch[2], ch[3]], climax ? 116 : 102)
    sb.noteBeat('cello', b * 4, 3.85, root, 114)

    // Blistering 144 BPM Double-Time Taiko & War Percussion
    for (let bt = 0; bt < 4; bt++) {
      sb.noteBeat('taiko', b * 4 + bt, 0.45, bt % 2 === 0 ? 45 : 48, bt === 0 ? 124 : 108)
      sb.noteBeat('perc', b * 4 + bt, 0.28, bt % 2 === 0 ? 36 : 38, bt === 0 ? 120 : 112)
      sb.noteBeat('perc', b * 4 + bt + 0.5, 0.22, bt % 2 === 0 ? 42 : 36, 98)
    }
    sb.noteBeat('taiko', b * 4 + 3.5, 0.35, 45, 118)
    sb.noteBeat('timpani', b * 4 + 0.0, 0.65, root, 122)
    sb.noteBeat('timpani', b * 4 + 2.5, 0.55, root + 7, 110)
    if (b % 3 === 0) sb.noteBeat('perc', b * 4, 1.2, 49, 112)
    if (b % 6 === 0) {
      sb.noteBeat('bells', b * 4, 3.2, 62, 122)
      sb.noteBeat('bells', b * 4, 3.0, 74, 112)
    }

    // Relentless 8th-note Shamisen + Koto fury arpeggio
    const fury = [ch[0] + 12, ch[1] + 12, ch[2] + 12, ch[3] + 12, ch[2] + 12, ch[1] + 12, ch[3] + 12, ch[2] + 12]
    for (let i = 0; i < 8; i++) {
      sb.noteBeat('shamisen', b * 4 + i * 0.5, 0.38, fury[i], 106 + (i % 2) * 10)
      sb.noteBeat('koto', b * 4 + i * 0.5, 0.44, fury[(i + 2) % 8] + (climax ? 12 : 0), 102 + (i % 4 === 0 ? 14 : 0))
    }
  }

  // Bar 17 volcanic percussion turnaround
  for (let i = 0; i < 8; i++) {
    sb.noteBeat('taiko', 68 + i * 0.5, 0.32, 45 + (i % 3) * 2, 102 + i * 3)
    sb.noteBeat('timpani', 68 + i * 0.5, 0.36, i % 2 === 0 ? 33 : 38, 100 + i * 3)
  }

  // Reprise Sentinel Motif at 1.5x fury (Brass lead + Horn harmony)
  const rageLead = [
    // Bars 0..5 (24 beats)
    [74, 1.5, 1.12], [69, 0.5, 1.02], [70, 1.0, 1.06], [69, 1.0, 1.04],
    [67, 1.5, 1.02], [65, 0.5, 0.98], [63, 2.0, 1.08],
    [63, 1.5, 1.08], [62, 0.5, 1.02], [60, 1.0, 1.00], [63, 1.0, 1.04],
    [62, 2.0, 1.06], [65, 1.0, 1.02], [69, 1.0, 1.08],
    [74, 2.0, 1.14], [75, 1.0, 1.12], [74, 1.0, 1.08],
    [73, 2.5, 1.10], [69, 1.5, 1.04],
    // Bars 6..11 (24 beats)
    [70, 1.5, 1.08], [74, 1.5, 1.12], [72, 1.0, 1.06],
    [72, 1.5, 1.08], [75, 1.5, 1.12], [74, 1.0, 1.08],
    [74, 1.5, 1.14], [77, 1.5, 1.16], [76, 1.0, 1.10],
    [75, 2.0, 1.14], [74, 1.0, 1.08], [70, 1.0, 1.06],
    [70, 1.5, 1.08], [69, 1.5, 1.06], [67, 1.0, 1.02],
    [69, 2.5, 1.12], [64, 1.5, 1.06],
    // Bars 12..17 (24 beats: Apex)
    [74, 1.5, 1.16], [81, 1.5, 1.18], [82, 1.0, 1.16],
    [81, 1.5, 1.16], [79, 1.0, 1.12], [77, 1.5, 1.10],
    [75, 2.0, 1.16], [74, 1.0, 1.12], [70, 1.0, 1.08],
    [72, 2.0, 1.12], [74, 1.0, 1.12], [75, 1.0, 1.14],
    [75, 2.0, 1.16], [79, 1.0, 1.16], [77, 1.0, 1.12],
    [76, 2.5, 1.16], [73, 1.5, 1.12],
  ]
  sb.melody('brass', 0, rageLead, 114)
  sb.melody('horn', 0, rageLead.map(([m, d, v]) => [m == null ? null : m - 12, d, v * 0.96]), 108)

  const tracks = makeTracks({ harp: false, shakuhachi: false, bass: { volume: 0.85 } })
  const { L, R } = await renderLayered({
    score: sb,
    tracks,
    reverbWet: 8,
    loopSec,
    tmpPrefix: 'boss-rage',
    dspFn: buf => {
      // Relentless 16th-note molten sub-bass engine
      addSubPulsePattern(buf, 0, 18, sb.beatSec, 0.25, roots.map(r => r - 12), 0.26, 2.35, 360, 4)

      // Colossal gongs & booms at every 6-bar apex
      for (const bar of [0, 6, 12]) {
        addBronzeGong(buf, sb.tBar(bar), 73.42, 0.36, 3.0)
        addSubBoom(buf, sb.tBar(bar), 0.60, 1.35, 112, 35)
      }

      for (let b = 0; b < 18; b++) {
        for (let bt = 0; bt < 4; bt++) addSubKick(buf, sb.tBar(b, bt), 0.44, 132, 40, 0.20)
        addSubKick(buf, sb.tBar(b, 3.5), 0.36, 128, 42, 0.17)
      }
      addRiser(buf, sb.tBar(17, 1.0), sb.beatSec * 3.0, 140, 2200, 0.32)
    },
    tailVerb: { wet: 0.16, decay: 0.68, preDelayMs: 14, dampHz: 8400 },
    glue: { thresholdDb: -10, ratio: 3.2, makeupDb: 2.4 },
  })
  return { L, R, loop: true, bitrate: 96000, expectedSec: 30.0, targetRmsDb: -13.2, peakDb: -1.0, softDrive: 1.14 }
}
```

并在 `BUILDERS` 中注册：
```js
const BUILDERS = {
  'bgm-menu': composeMenu,
  'bgm-intro': composeIntro,
  'bgm-road': composeRoad,
  'bgm-abyss': composeAbyss,
  'bgm-gate': composeGate,
  'bgm-boss': composeBoss,
  'bgm-boss-rage': composeBossRage,
  'bgm-dragon': composeDragon,
  'bgm-arrival': composeArrival,
  'bgm-summit': composeSummit,
  'bgm-loss': composeLoss,
}
```

- [ ] **Step 3: 试烘焙两条 BOSS BGM 并核对客观质检**

Run: `node scripts/audio/build-audio.mjs --only=bgm-boss`
Expected: PASS，输出 `bgm-boss.m4a` 与 `bgm-boss-rage.m4a`，均为 `30.00s`、`RMS ∈ [-15.0, -12.0] dB`、`Peak <= -0.5 dB`、`seam < 0.12`，单轨约 `350–380 KB`。

- [ ] **Step 4: 提交**

```bash
git add scripts/audio/build-audio.mjs scripts/audio/scores.mjs public/audio/bgm-boss.m4a public/audio/bgm-boss-rage.m4a
git commit -m "feat(audio): compose dual-phase bronze sentinel boss BGM tracks"
```

---

### Task 3: 编写并全量烘焙 18 条 BOSS 专属高精度音效（`scripts/audio/sfx-recipes.mjs`）

**Files:**
- Modify: `scripts/audio/sfx-recipes.mjs:787-820`（在其前新增 18 个 `sfxBoss*` 配方函数并注册至 `SFX_RECIPES`）
- Create: `public/audio/sfx-boss-*.m4a`（18 个文件，由 `npm run audio:build` 生成）

**Interfaces:**
- Consumes: `SR`, `hz`, `clamp`, `createStereo`, `addStereo`, `applyBiquad`, `applyReverb`, `mixInto`, `renderDls`, `makePrng`, `applyFadeEdges`, `addFilteredNoiseSweep`, `addSubPunch`, `addModalPartials`, `addChainClank`（均位于 `scripts/audio/sfx-recipes.mjs`）
- Produces: 18 个注册在 `SFX_RECIPES` 中的配方键与对应的 `public/audio/sfx-boss-*.m4a`

**18 条 BOSS 音效声学清单：**
1. `sfx-boss-summon`（2.85s）：地脉次低频震裂 + 巨型青铜锁链/甲胄锁合（4 次跨声场铿锵）+ 青铜古钟低鸣（D2 73.42Hz 非谐模态）+ 暗沉圆号/定音鼓压场。
2. `sfx-boss-awaken`（1.25s）：炉心能量锁定上冲 + 青铜长戟出鞘锐利金鸣 + 战鼓重锤开战定音。
3. `sfx-boss-ignite`（1.95s）：炉心封印爆裂 + 炽焰共振峰咆哮 + 高压青铜洪钟炸鸣 + 铜管上扬冲入二阶段。
4. `sfx-boss-shatter`（2.45s）：炉心深层内爆 + 跨立体声青铜甲片崩碎连锁（6 组高Q非谐碎片）+ 古钟余韵消散。
5. `sfx-boss-wind-sweep`（0.85s）：横扫/横斩蓄力——中高频青铜刃拉弓蓄风（D4 293.66Hz 模态起音 + 横向气流上扬），辨识「上下避开」。
6. `sfx-boss-wind-ring`（1.00s）：星葬蓄力——清越编钟/星辰高泛音聚阵（D5 587.33Hz + A5 + D6 悬停共鸣），辨识「留在阵心」。
7. `sfx-boss-wind-cleave`（1.05s）：重劈/落戈蓄力——低沉重力压迫 + 巨戟高举青铜沉吟（D3 146.83Hz 低模态下沉），辨识「左右避开」。
8. `sfx-boss-rush`（0.50s）：近战突进——重甲蹬空次低频推射 + 高速压缩气流多普勒逼近。
9. `sfx-boss-melee-sweep`（0.52s）：近战横扫——锋利青铜弧刃破空撕裂 + 金属刃鸣（运行时由 `StereoPannerNode` 按 `side` 左右横扫）。
10. `sfx-boss-melee-cleave`（0.68s）：近战重劈——泰山压顶式下劈风爆 + 深沉次低频气浪 + 重戟破空尖啸。
11. `sfx-boss-volley-slash`（0.65s）：远程刃浪（横斩/落戈/十字断）——炽烈青铜炎刃离弦破空 + 锐利金属尾韵（运行时 `CLEAVE` 降速 0.84x 更沉雄）。
12. `sfx-boss-volley-ring`（0.82s）：远程星葬阵释放——星钟爆鸣 + 环形星刃四散闪烁。
13. `sfx-boss-hit`（0.28s）：剑气普通命中战傀——紧实短促的青铜甲壳叩击（不拖尾、连续射击不糊）。
14. `sfx-boss-crush`（0.58s）：破势/瞬闪 2× 重击或阶段斩杀——破甲次低频重锤 + 青铜裂纹高频迸溅 + 深钟震荡。
15. `sfx-boss-parry`（1.35s）：完美弹反（`破势`）——全战最具爽感的听觉高潮：高 Q 金铁正面对撞瞬态 + D5/A5/D6 澄澈金钟长鸣 + 震散来袭弹幕的深次低频冲击波。
16. `sfx-boss-evade`（0.68s）：完美瞬闪（`瞬闪`）——时空微滞低频抽吸 + 玉磬星芒清脆双音，明示双倍反击窗口开启。
17. `sfx-boss-melee-hit`（0.58s）：战傀近战重创叠加层——厚重青铜钝击闷震与甲骨冲击（叠于 `sfx-damage` 下层）。
18. `sfx-boss-melee-block`（0.48s）：普通母气盾格挡近战叠加层——沉闷青铜摩擦硬抗与低频受压（与 `sfx-boss-parry` 的清越金鸣形成鲜明反差）。

- [ ] **Step 1: 在 `scripts/audio/sfx-recipes.mjs` 中编写全部 18 个 BOSS 音效配方并注册**

在 `scripts/audio/sfx-recipes.mjs` 第 787 行 `// ── Exports` 之前插入以下完整代码，并更新 `SFX_RECIPES`：

```js
// ── Boss Sentinel SFX Recipes (18 samples) ───────────────────────────────────

const BRONZE_BELL_MODES = [
  [0.50, 0.82, 1.3],
  [1.00, 1.00, 1.6],
  [1.006, 0.52, 1.65],
  [1.19, 0.62, 2.2],
  [1.50, 0.68, 2.7],
  [2.01, 0.50, 3.4],
  [2.76, 0.34, 4.6],
  [4.04, 0.20, 6.2],
]

async function sfxBossSummon() {
  const buf = createStereo(2.85)
  const dls = await renderDls({
    duration: 2.85,
    sampleRate: SR,
    reverbWet: 16,
    tracks: [
      { channel: 0, program: 14, volume: 1.45, pan: 0, reverb: 0.28 },
      { channel: 1, program: 47, volume: 1.20, pan: -0.15, reverb: 0.16 },
      { channel: 2, program: 60, volume: 1.15, pan: 0.12, reverb: 0.24 },
      { channel: 3, program: 116, volume: 1.15, pan: 0, reverb: 0.12 },
    ],
    events: [
      { time: 0.00, duration: 2.6, channel: 0, note: 50, velocity: 124 },
      { time: 0.04, duration: 2.5, channel: 0, note: 62, velocity: 112 },
      { time: 0.00, duration: 1.6, channel: 1, note: 38, velocity: 124 },
      { time: 0.02, duration: 1.1, channel: 3, note: 45, velocity: 122 },
      { time: 0.28, duration: 2.3, channel: 2, note: 50, velocity: 116 },
      { time: 0.34, duration: 2.2, channel: 2, note: 57, velocity: 110 },
      { time: 0.95, duration: 1.6, channel: 2, note: 51, velocity: 108 },
    ],
  }, 'sfx-boss-summon')
  mixInto(buf, dls, 0.78)
  addSubPunch(buf, 0.00, 1.55, 108, 32, 0.85, 2.2, 2.6, 0)
  addModalPartials(buf, 0.01, 2.75, 0, 73.42, BRONZE_BELL_MODES, 0.42, 0.006)
  addChainClank(buf, 0.24, -0.55, 760, 0.36, 901)
  addChainClank(buf, 0.58, 0.52, 640, 0.38, 902)
  addChainClank(buf, 1.02, -0.35, 820, 0.34, 903)
  addChainClank(buf, 1.48, 0.30, 560, 0.42, 904)
  addFilteredNoiseSweep(buf, 0.05, 2.20, 140, 1180, 1.0, -0.5, 0.5, 0.34, 905, 0.14, 1.4)
  const verb = applyReverb(buf.L, buf.R, { wet: 0.28, decay: 0.82, preDelayMs: 22, dampHz: 6800 })
  return { ...applyFadeEdges(verb, 0.003, 0.14), bitrate: 88000, targetRmsDb: -11.6, peakDb: -1.0, softDrive: 1.32 }
}

async function sfxBossAwaken() {
  const buf = createStereo(1.25)
  const dls = await renderDls({
    duration: 1.25,
    sampleRate: SR,
    reverbWet: 12,
    tracks: [
      { channel: 0, program: 116, volume: 1.25, pan: 0, reverb: 0.10 },
      { channel: 1, program: 61, volume: 1.10, pan: 0.08, reverb: 0.20 },
    ],
    events: [
      { time: 0.00, duration: 0.85, channel: 0, note: 45, velocity: 126 },
      { time: 0.06, duration: 0.95, channel: 1, note: 62, velocity: 114 },
      { time: 0.06, duration: 0.95, channel: 1, note: 69, velocity: 110 },
    ],
  }, 'sfx-boss-awaken')
  mixInto(buf, dls, 0.78)
  addSubPunch(buf, 0.00, 0.65, 138, 38, 0.78, 2.0, 5.8, 0)
  // Halberd unsheathe metallic draw ring
  addModalPartials(buf, 0.02, 1.05, 0.12, 440, [
    [1.0, 0.78, 4.2], [1.49, 0.64, 5.0], [2.37, 0.55, 6.2], [3.62, 0.40, 7.8], [5.14, 0.25, 9.5],
  ], 0.30, 0.002)
  addFilteredNoiseSweep(buf, 0.00, 0.55, 680, 4800, 1.6, -0.45, 0.45, 0.38, 911, 0.008, 4.8)
  const verb = applyReverb(buf.L, buf.R, { wet: 0.22, decay: 0.72, preDelayMs: 16, dampHz: 8000 })
  return { ...applyFadeEdges(verb, 0.002, 0.08), bitrate: 80000, targetRmsDb: -11.8, peakDb: -1.0, softDrive: 1.30 }
}

async function sfxBossIgnite() {
  const buf = createStereo(1.95)
  const dls = await renderDls({
    duration: 1.95,
    sampleRate: SR,
    reverbWet: 14,
    tracks: [
      { channel: 0, program: 14, volume: 1.4, pan: -0.1, reverb: 0.24 },
      { channel: 1, program: 61, volume: 1.25, pan: 0.1, reverb: 0.22 },
      { channel: 2, program: 52, volume: 1.15, pan: 0, reverb: 0.26 },
      { channel: 3, program: 116, volume: 1.25, pan: 0, reverb: 0.10 },
    ],
    events: [
      { time: 0.00, duration: 1.8, channel: 0, note: 50, velocity: 126 },
      { time: 0.00, duration: 1.0, channel: 3, note: 45, velocity: 126 },
      { time: 0.16, duration: 1.65, channel: 1, note: 62, velocity: 120 },
      { time: 0.16, duration: 1.65, channel: 1, note: 69, velocity: 118 },
      { time: 0.16, duration: 1.65, channel: 1, note: 75, velocity: 114 },
      { time: 0.22, duration: 1.6, channel: 2, note: 62, velocity: 118 },
      { time: 0.22, duration: 1.6, channel: 2, note: 69, velocity: 116 },
    ],
  }, 'sfx-boss-ignite')
  mixInto(buf, dls, 0.80)
  // Molten furnace seal crack + roaring fire surge
  addSubPunch(buf, 0.00, 1.25, 132, 30, 0.90, 2.5, 3.2, 0)
  addModalPartials(buf, 0.00, 1.85, 0, 110, BRONZE_BELL_MODES, 0.36, 0.003)
  addChainClank(buf, 0.02, -0.48, 1080, 0.44, 921)
  addChainClank(buf, 0.10, 0.48, 1340, 0.40, 922)
  addFilteredNoiseSweep(buf, 0.00, 1.65, 220, 3400, 1.1, -0.65, 0.65, 0.50, 923, 0.03, 1.8)
  addFilteredNoiseSweep(buf, 0.18, 1.55, 2800, 240, 0.95, 0.55, -0.55, 0.38, 924, 0.05, 2.1)
  const verb = applyReverb(buf.L, buf.R, { wet: 0.24, decay: 0.78, preDelayMs: 18, dampHz: 7800 })
  return { ...applyFadeEdges(verb, 0.002, 0.10), bitrate: 88000, targetRmsDb: -11.2, peakDb: -1.0, softDrive: 1.42 }
}

async function sfxBossShatter() {
  const buf = createStereo(2.45)
  const dls = await renderDls({
    duration: 2.45,
    sampleRate: SR,
    reverbWet: 18,
    tracks: [
      { channel: 0, program: 14, volume: 1.45, pan: 0, reverb: 0.30 },
      { channel: 1, program: 47, volume: 1.20, pan: 0, reverb: 0.18 },
    ],
    events: [
      { time: 0.00, duration: 2.3, channel: 0, note: 50, velocity: 126 },
      { time: 0.00, duration: 2.3, channel: 0, note: 62, velocity: 118 },
      { time: 0.00, duration: 1.6, channel: 1, note: 38, velocity: 126 },
      { time: 0.32, duration: 1.4, channel: 1, note: 33, velocity: 112 },
    ],
  }, 'sfx-boss-shatter')
  mixInto(buf, dls, 0.76)
  // Core implosion -> colossal bronze collapse & cascading armor shards
  addSubPunch(buf, 0.00, 1.45, 118, 26, 0.92, 2.4, 2.6, 0)
  addModalPartials(buf, 0.02, 2.35, 0, 61.74, BRONZE_BELL_MODES, 0.40, 0.005)
  const shards = [
    [0.04, -0.68, 980, 1],
    [0.14, 0.62, 1280, 2],
    [0.27, -0.44, 740, 3],
    [0.42, 0.50, 1520, 4],
    [0.61, -0.32, 620, 5],
    [0.86, 0.26, 860, 6],
  ]
  for (const [st, pan, f, idx] of shards) addChainClank(buf, st, pan, f, 0.42, 930 + idx)
  addFilteredNoiseSweep(buf, 0.00, 1.95, 4200, 110, 0.9, -0.6, 0.6, 0.48, 939, 0.008, 1.8)
  const verb = applyReverb(buf.L, buf.R, { wet: 0.30, decay: 0.84, preDelayMs: 24, dampHz: 6800 })
  return { ...applyFadeEdges(verb, 0.002, 0.14), bitrate: 88000, targetRmsDb: -11.4, peakDb: -1.0, softDrive: 1.38 }
}

async function sfxBossWindSweep() {
  const buf = createStereo(0.85)
  // Horizontal halberd draw telegraph (mid-high D4 293.66Hz bronze tension -> dodge up/down)
  addModalPartials(buf, 0.00, 0.78, 0, 293.66, [
    [1.0, 0.82, 3.2], [1.49, 0.65, 3.8], [2.21, 0.48, 4.8], [3.34, 0.32, 6.2],
  ], 0.34, 0.06)
  addFilteredNoiseSweep(buf, 0.00, 0.80, 280, 2800, 1.6, -0.55, 0.55, 0.42, 941, 0.34, 1.8)
  let ph = 0
  addStereo(buf, 0.00, 0.78, 0, (t, u) => {
    const f = 146.83 * (293.66 / 146.83) ** (u ** 1.15)
    ph += (2 * Math.PI * f) / SR
    const env = Math.min(1, u / 0.55) * Math.min(1, (1 - u) * 8)
    return Math.tanh(Math.sin(ph) * 1.45) * env * 0.24
  })
  const verb = applyReverb(buf.L, buf.R, { wet: 0.18, decay: 0.64, preDelayMs: 14, dampHz: 7800 })
  return { ...applyFadeEdges(verb, 0.004, 0.05), bitrate: 80000, targetRmsDb: -12.6, peakDb: -1.0, softDrive: 1.20 }
}

async function sfxBossWindRing() {
  const buf = createStereo(1.00)
  // Astral Star-Ring constellation telegraph (bright D5 587.33Hz bells -> stay center)
  const dls = await renderDls({
    duration: 1.00,
    sampleRate: SR,
    reverbWet: 16,
    tracks: [
      { channel: 0, program: 14, volume: 1.35, pan: -0.22, reverb: 0.26 },
      { channel: 1, program: 107, volume: 1.15, pan: 0.25, reverb: 0.24 },
    ],
    events: [
      { time: 0.00, duration: 0.92, channel: 0, note: 74, velocity: 112 },
      { time: 0.12, duration: 0.82, channel: 0, note: 81, velocity: 108 },
      { time: 0.04, duration: 0.75, channel: 1, note: 74, velocity: 96 },
      { time: 0.18, duration: 0.70, channel: 1, note: 81, velocity: 102 },
      { time: 0.32, duration: 0.62, channel: 1, note: 86, velocity: 108 },
    ],
  }, 'sfx-boss-wind-ring')
  mixInto(buf, dls, 0.82)
  addModalPartials(buf, 0.02, 0.94, 0, 587.33, [
    [1.0, 0.72, 2.8], [1.50, 0.60, 3.2], [2.00, 0.45, 4.0], [2.98, 0.28, 5.2],
  ], 0.26, 0.04)
  addFilteredNoiseSweep(buf, 0.00, 0.95, 900, 5800, 2.2, 0.45, -0.45, 0.28, 942, 0.35, 1.4)
  const verb = applyReverb(buf.L, buf.R, { wet: 0.24, decay: 0.74, preDelayMs: 18, dampHz: 9000 })
  return { ...applyFadeEdges(verb, 0.004, 0.06), bitrate: 80000, targetRmsDb: -12.6, peakDb: -1.0, softDrive: 1.15 }
}

async function sfxBossWindCleave() {
  const buf = createStereo(1.05)
  // Heavy overhead halberd hoist telegraph (deep D3 146.83Hz dread groan -> dodge left/right)
  const dls = await renderDls({
    duration: 1.05,
    sampleRate: SR,
    reverbWet: 12,
    tracks: [
      { channel: 0, program: 60, volume: 1.15, pan: 0, reverb: 0.20 },
      { channel: 1, program: 47, volume: 1.10, pan: -0.1, reverb: 0.14 },
    ],
    events: [
      { time: 0.00, duration: 0.95, channel: 0, note: 50, velocity: 112 },
      { time: 0.00, duration: 0.95, channel: 0, note: 51, velocity: 98 },
      { time: 0.04, duration: 0.65, channel: 1, note: 38, velocity: 108 },
    ],
  }, 'sfx-boss-wind-cleave')
  mixInto(buf, dls, 0.72)
  addModalPartials(buf, 0.00, 0.98, 0, 146.83, [
    [0.50, 0.76, 2.0], [1.00, 0.90, 2.6], [1.46, 0.56, 3.6], [2.42, 0.34, 4.8],
  ], 0.36, 0.08)
  addFilteredNoiseSweep(buf, 0.00, 1.00, 120, 1450, 1.3, 0, 0, 0.42, 943, 0.48, 1.5)
  addChainClank(buf, 0.10, -0.22, 540, 0.26, 944)
  const verb = applyReverb(buf.L, buf.R, { wet: 0.22, decay: 0.72, preDelayMs: 18, dampHz: 6200 })
  return { ...applyFadeEdges(verb, 0.004, 0.06), bitrate: 80000, targetRmsDb: -12.2, peakDb: -1.0, softDrive: 1.28 }
}

async function sfxBossRush() {
  const buf = createStereo(0.50)
  // Explosive stomp push-off + Doppler air compression rushing inward
  addSubPunch(buf, 0.00, 0.26, 128, 38, 0.74, 2.1, 11.5, 0)
  addFilteredNoiseSweep(buf, 0.00, 0.18, 1150, 160, 1.1, 0, 0, 0.42, 951, 0.005, 9.5)
  addFilteredNoiseSweep(buf, 0.03, 0.45, 220, 2600, 1.25, -0.35, 0.35, 0.52, 952, 0.18, 2.4)
  addChainClank(buf, 0.02, 0.12, 680, 0.26, 953)
  const verb = applyReverb(buf.L, buf.R, { wet: 0.14, decay: 0.55, preDelayMs: 10, dampHz: 7600 })
  return { ...applyFadeEdges(verb, 0.002, 0.04), bitrate: 80000, targetRmsDb: -12.0, peakDb: -1.0, softDrive: 1.32 }
}

async function sfxBossMeleeSweep() {
  const buf = createStereo(0.52)
  // Razor bronze halberd horizontal slash tearing air (runtime StereoPanner sweeps by ctx.side)
  addFilteredNoiseSweep(buf, 0.00, 0.36, 2600, 280, 1.25, -0.25, 0.25, 0.58, 961, 0.012, 5.2)
  addFilteredNoiseSweep(buf, 0.04, 0.42, 4200, 420, 1.55, 0.2, -0.2, 0.44, 962, 0.010, 4.6)
  addSubPunch(buf, 0.02, 0.28, 165, 48, 0.52, 1.8, 10.0, 0)
  // Singing bronze blade edge resonance
  addModalPartials(buf, 0.01, 0.46, 0, 520, [
    [1.0, 0.62, 7.5], [1.62, 0.55, 8.8], [2.74, 0.42, 11.0], [4.18, 0.28, 14.0],
  ], 0.26, 0.004)
  const verb = applyReverb(buf.L, buf.R, { wet: 0.16, decay: 0.60, preDelayMs: 12, dampHz: 8400 })
  return { ...applyFadeEdges(verb, 0.002, 0.04), bitrate: 80000, targetRmsDb: -11.6, peakDb: -1.0, softDrive: 1.34 }
}

async function sfxBossMeleeCleave() {
  const buf = createStereo(0.68)
  // Titanic vertical guillotine halberd cleave with deep sub shockwave
  addSubPunch(buf, 0.02, 0.56, 142, 30, 0.86, 2.3, 4.8, 0)
  addFilteredNoiseSweep(buf, 0.00, 0.44, 3100, 160, 1.05, -0.35, 0.35, 0.62, 965, 0.016, 4.2)
  addFilteredNoiseSweep(buf, 0.05, 0.56, 680, 82, 0.9, 0.35, -0.35, 0.54, 966, 0.014, 3.6)
  addModalPartials(buf, 0.03, 0.58, 0, 220, [
    [1.0, 0.72, 5.2], [1.48, 0.58, 6.4], [2.52, 0.42, 8.5], [3.84, 0.26, 11.0],
  ], 0.30, 0.005)
  const verb = applyReverb(buf.L, buf.R, { wet: 0.20, decay: 0.68, preDelayMs: 14, dampHz: 7200 })
  return { ...applyFadeEdges(verb, 0.002, 0.05), bitrate: 80000, targetRmsDb: -11.4, peakDb: -1.0, softDrive: 1.38 }
}

async function sfxBossVolleySlash() {
  const buf = createStereo(0.65)
  // Fiery bronze blade-wave crescent discharge (runtime pitch shifts CLEAVE lower)
  addSubPunch(buf, 0.00, 0.48, 156, 36, 0.76, 2.2, 6.0, 0)
  addFilteredNoiseSweep(buf, 0.00, 0.48, 4400, 320, 1.2, -0.55, 0.55, 0.56, 971, 0.008, 4.0)
  addFilteredNoiseSweep(buf, 0.06, 0.52, 2600, 180, 1.0, 0.55, -0.55, 0.44, 972, 0.010, 4.4)
  addModalPartials(buf, 0.00, 0.56, 0, 330, [
    [1.0, 0.68, 5.8], [1.56, 0.54, 7.2], [2.68, 0.40, 9.0], [4.12, 0.24, 12.0],
  ], 0.28, 0.003)
  const verb = applyReverb(buf.L, buf.R, { wet: 0.20, decay: 0.66, preDelayMs: 14, dampHz: 8200 })
  return { ...applyFadeEdges(verb, 0.002, 0.05), bitrate: 80000, targetRmsDb: -11.6, peakDb: -1.0, softDrive: 1.36 }
}

async function sfxBossVolleyRing() {
  const buf = createStereo(0.82)
  // Star-ring celestial detonation + expanding astral blade ring
  const dls = await renderDls({
    duration: 0.82,
    sampleRate: SR,
    reverbWet: 16,
    tracks: [{ channel: 0, program: 14, volume: 1.35, pan: 0, reverb: 0.26 }],
    events: [
      { time: 0.00, duration: 0.75, channel: 0, note: 62, velocity: 118 },
      { time: 0.03, duration: 0.72, channel: 0, note: 74, velocity: 114 },
    ],
  }, 'sfx-boss-volley-ring')
  mixInto(buf, dls, 0.75)
  addSubPunch(buf, 0.00, 0.48, 132, 42, 0.70, 2.0, 6.2, 0)
  addModalPartials(buf, 0.00, 0.76, 0, 493.88, [
    [1.0, 0.76, 3.6], [1.50, 0.62, 4.2], [2.25, 0.48, 5.6], [3.52, 0.30, 7.5],
  ], 0.30, 0.002)
  addFilteredNoiseSweep(buf, 0.00, 0.68, 1100, 6200, 1.5, -0.65, 0.65, 0.42, 975, 0.014, 3.2)
  const verb = applyReverb(buf.L, buf.R, { wet: 0.24, decay: 0.74, preDelayMs: 16, dampHz: 9200 })
  return { ...applyFadeEdges(verb, 0.002, 0.06), bitrate: 80000, targetRmsDb: -11.8, peakDb: -1.0, softDrive: 1.28 }
}

async function sfxBossHit() {
  const buf = createStereo(0.28)
  // Crisp, short bronze armor plate impact (fast decay so rapid sword fire stays punchy)
  addSubPunch(buf, 0.00, 0.14, 210, 68, 0.56, 1.8, 22, 0)
  addModalPartials(buf, 0.00, 0.24, 0, 392, [
    [1.0, 0.80, 15], [1.52, 0.68, 19], [2.68, 0.52, 24], [4.22, 0.32, 30],
  ], 0.34, 0.001)
  addFilteredNoiseSweep(buf, 0.00, 0.09, 5200, 900, 1.4, -0.2, 0.2, 0.42, 981, 0.001, 24)
  const verb = applyReverb(buf.L, buf.R, { wet: 0.10, decay: 0.45, preDelayMs: 8, dampHz: 8400 })
  return { ...applyFadeEdges(verb, 0.001, 0.025), bitrate: 80000, targetRmsDb: -12.2, peakDb: -1.0, softDrive: 1.32 }
}

async function sfxBossCrush() {
  const buf = createStereo(0.58)
  // Heavy 2x counter strike cracking bronze armor: sub slam + resonant bronze fracture + spark burst
  addSubPunch(buf, 0.00, 0.44, 185, 34, 0.86, 2.4, 7.2, 0)
  addModalPartials(buf, 0.00, 0.52, 0, 220, [
    [1.0, 0.88, 5.4], [1.47, 0.72, 6.8], [2.61, 0.55, 8.8], [4.15, 0.38, 11.5], [5.82, 0.24, 15.0],
  ], 0.38, 0.0015)
  addChainClank(buf, 0.01, -0.28, 1120, 0.36, 984)
  addFilteredNoiseSweep(buf, 0.00, 0.24, 6200, 480, 1.2, -0.4, 0.4, 0.52, 985, 0.001, 11.0)
  const verb = applyReverb(buf.L, buf.R, { wet: 0.18, decay: 0.64, preDelayMs: 12, dampHz: 8400 })
  return { ...applyFadeEdges(verb, 0.001, 0.045), bitrate: 80000, targetRmsDb: -11.4, peakDb: -1.0, softDrive: 1.40 }
}

async function sfxBossParry() {
  const buf = createStereo(1.35)
  // Signature Sekiro/Bronze-Bell Perfect Parry: brilliant steel-bronze clash + radiant D5/A5/D6 ring + shockwave
  const dls = await renderDls({
    duration: 1.35,
    sampleRate: SR,
    reverbWet: 16,
    tracks: [{ channel: 0, program: 14, volume: 1.45, pan: 0, reverb: 0.28 }],
    events: [
      { time: 0.00, duration: 1.28, channel: 0, note: 74, velocity: 127 },
      { time: 0.015, duration: 1.22, channel: 0, note: 81, velocity: 122 },
      { time: 0.03, duration: 1.15, channel: 0, note: 86, velocity: 116 },
    ],
  }, 'sfx-boss-parry')
  mixInto(buf, dls, 0.72)
  // Razor-sharp metallic impact transient + radiant harmonic clang
  addSubPunch(buf, 0.00, 0.52, 168, 34, 0.84, 2.3, 6.4, 0)
  addModalPartials(buf, 0.00, 1.25, -0.18, 784, [
    [1.0, 0.90, 2.6], [1.498, 0.78, 3.0], [2.002, 0.66, 3.8], [2.76, 0.48, 5.2], [4.02, 0.34, 7.2],
  ], 0.38, 0.0008)
  addModalPartials(buf, 0.025, 1.15, 0.22, 293.66, [
    [1.0, 0.76, 2.2], [1.50, 0.62, 2.8], [2.00, 0.46, 3.5],
  ], 0.32, 0.002)
  addFilteredNoiseSweep(buf, 0.00, 0.22, 7400, 1100, 1.5, -0.5, 0.5, 0.56, 988, 0.001, 14)
  const verb = applyReverb(buf.L, buf.R, { wet: 0.26, decay: 0.78, preDelayMs: 16, dampHz: 9600 })
  return { ...applyFadeEdges(verb, 0.001, 0.09), bitrate: 88000, targetRmsDb: -11.2, peakDb: -1.0, softDrive: 1.36 }
}

async function sfxBossEvade() {
  const buf = createStereo(0.68)
  // Perfect Dash Evade: time-dilation phase swoosh + translucent jade/star chime signaling 2x counter
  addFilteredNoiseSweep(buf, 0.00, 0.36, 3200, 190, 1.3, -0.6, 0.6, 0.48, 991, 0.008, 5.8)
  addSubPunch(buf, 0.00, 0.28, 178, 62, 0.52, 1.5, 9.5, 0)
  // Jade twin-chime shimmer (A5 -> D6)
  addModalPartials(buf, 0.04, 0.58, -0.22, 880, [
    [1.0, 0.82, 4.2], [2.0, 0.42, 6.0], [3.0, 0.20, 8.2],
  ], 0.24, 0.004)
  addModalPartials(buf, 0.11, 0.54, 0.24, 1174.66, [
    [1.0, 0.85, 3.8], [2.0, 0.40, 5.5], [3.0, 0.18, 7.6],
  ], 0.26, 0.004)
  const verb = applyReverb(buf.L, buf.R, { wet: 0.22, decay: 0.70, preDelayMs: 14, dampHz: 9400 })
  return { ...applyFadeEdges(verb, 0.002, 0.06), bitrate: 80000, targetRmsDb: -12.4, peakDb: -1.0, softDrive: 1.18 }
}

async function sfxBossMeleeHit() {
  const buf = createStereo(0.58)
  // Brutal heavy bronze blunt impact layered beneath sfx-damage
  addSubPunch(buf, 0.00, 0.50, 112, 28, 0.90, 2.4, 4.6, 0)
  addFilteredNoiseSweep(buf, 0.01, 0.26, 1100, 130, 0.95, -0.3, 0.3, 0.52, 994, 0.002, 9.0)
  addModalPartials(buf, 0.00, 0.38, 0, 110, [
    [1.0, 0.80, 7.2], [1.43, 0.58, 9.5], [2.18, 0.35, 13.0],
  ], 0.32, 0.002)
  const verb = applyReverb(buf.L, buf.R, { wet: 0.16, decay: 0.58, preDelayMs: 12, dampHz: 5200 })
  return { ...applyFadeEdges(verb, 0.001, 0.04), bitrate: 80000, targetRmsDb: -11.4, peakDb: -1.0, softDrive: 1.42 }
}

async function sfxBossMeleeBlock() {
  const buf = createStereo(0.48)
  // Dull, heavy bronze-on-bronze skid & pressure thud (clearly distinct from radiant sfx-boss-parry)
  addSubPunch(buf, 0.00, 0.28, 135, 48, 0.66, 2.0, 9.5, 0)
  addModalPartials(buf, 0.00, 0.42, 0, 146.83, [
    [1.0, 0.82, 6.2], [1.38, 0.65, 7.8], [2.14, 0.44, 10.2], [3.11, 0.24, 14.0],
  ], 0.34, 0.002)
  addFilteredNoiseSweep(buf, 0.00, 0.22, 1650, 320, 1.15, -0.25, 0.25, 0.48, 997, 0.002, 10.5)
  const verb = applyReverb(buf.L, buf.R, { wet: 0.16, decay: 0.58, preDelayMs: 12, dampHz: 6000 })
  return { ...applyFadeEdges(verb, 0.001, 0.04), bitrate: 80000, targetRmsDb: -12.0, peakDb: -1.0, softDrive: 1.32 }
}
```

在 `SFX_RECIPES` 中追加这 18 项：
```js
  'sfx-boss-summon': sfxBossSummon,
  'sfx-boss-awaken': sfxBossAwaken,
  'sfx-boss-ignite': sfxBossIgnite,
  'sfx-boss-shatter': sfxBossShatter,
  'sfx-boss-wind-sweep': sfxBossWindSweep,
  'sfx-boss-wind-ring': sfxBossWindRing,
  'sfx-boss-wind-cleave': sfxBossWindCleave,
  'sfx-boss-rush': sfxBossRush,
  'sfx-boss-melee-sweep': sfxBossMeleeSweep,
  'sfx-boss-melee-cleave': sfxBossMeleeCleave,
  'sfx-boss-volley-slash': sfxBossVolleySlash,
  'sfx-boss-volley-ring': sfxBossVolleyRing,
  'sfx-boss-hit': sfxBossHit,
  'sfx-boss-crush': sfxBossCrush,
  'sfx-boss-parry': sfxBossParry,
  'sfx-boss-evade': sfxBossEvade,
  'sfx-boss-melee-hit': sfxBossMeleeHit,
  'sfx-boss-melee-block': sfxBossMeleeBlock,
```

- [ ] **Step 2: 运行全量音频烘焙与客观质检**

Run: `npm run audio:build`
Expected: PASS，成功烘焙 53 个 `.m4a` 文件至 `public/audio/`，全部通过峰值/RMS/时长/循环接缝检查，且总大小 `< 5.5 MB`（约 `4.5–4.8 MB`）。

- [ ] **Step 3: 提交**

```bash
git add scripts/audio/sfx-recipes.mjs public/audio/sfx-boss-*.m4a
git commit -m "feat(audio): craft and bake 18 bronze sentinel boss SFX samples"
```

---

### Task 4: 实现 `MusicDirector` 的 BOSS 双阶段切歌与击破留白（`src/audio/music.js`）

**Files:**
- Modify: `src/audio/music.js:4-35`, `src/audio/music.js:116-165`
- Test: `tests/audio.test.js:102-175`

**Interfaces:**
- Consumes: `state.boss` 形状为 `{ state: 'rise' | 'fight' | 'ignite' | 'fall', rage: boolean } | null`
- Produces:
  - `resolveTrack(state)`:
    - `phase === 'flight'` 且存在 `state.boss` 时：
      - `boss.state === 'fall'` → `{ key: null, loop: false }`
      - `boss.state === 'ignite' || boss.rage` → `{ key: 'bgm-boss-rage', loop: true }`
      - 其余（`rise` / `fight && !rage`）→ `{ key: 'bgm-boss', loop: true }`
  - `MusicDirector.sync(state)`: 当 `target.key === null` 时平滑淡出停止当前音轨与兜底振荡器，不启动新音轨。

- [ ] **Step 1: 编写失败测试（BOSS 选曲规则、二阶段切换、`fall` 静音淡出与恢复）**

在 `tests/audio.test.js` 第 113 行（`resolveTrack` 测试）之后新增测试：

```js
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
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node --test tests/audio.test.js`
Expected: FAIL（`resolveTrack` 返回 `bgm-gate` 而非 `bgm-boss` / `bgm-boss-rage` / `null`）

- [ ] **Step 3: 更新 `src/audio/music.js`**

1. 修改 `resolveTrack(state = {})`（第 13–16 行）：
```js
  if (phase === 'flight') {
    if (state.boss) {
      if (state.boss.state === 'fall') return { key: null, loop: false }
      if (state.boss.state === 'ignite' || state.boss.rage) return { key: 'bgm-boss-rage', loop: true }
      return { key: 'bgm-boss', loop: true }
    }
    const stage = state.stage || 0
    return { key: stage === 0 ? 'bgm-road' : stage === 1 ? 'bgm-abyss' : 'bgm-gate', loop: true }
  }
```

2. 修改 `fadeTime(fromKey, toKey)`（第 26–35 行）：
```js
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
```

3. 在 `_startFallback(key, fade)`（第 123–127 行）补充 BOSS 兜底音程：
```js
    const freqs = key === 'bgm-summit' || key === 'bgm-arrival'
      ? [146.83, 220.0, 293.66]
      : key === 'bgm-boss' || key === 'bgm-boss-rage'
        ? [73.42, 110.0, 155.56, 220.0]
        : key === 'bgm-abyss'
          ? [73.42, 110.0, 155.56]
          : [73.42, 146.83, 220.0]
```

4. 在 `_switchTo(target, fade)` 开头处理 `target.key === null`（第 140–149 行）：
```js
  _switchTo(target, fade) {
    this.currentKey = target.key
    if (!target.key) {
      this._stopFallback(fade)
      this._stopActive(fade)
      return
    }
    const buffer = this.assets.get(target.key)
```

- [ ] **Step 4: 运行测试确认通过**

Run: `node --test tests/audio.test.js`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add src/audio/music.js tests/audio.test.js
git commit -m "feat(audio): add dual-phase boss BGM state machine and fall silence in MusicDirector"
```

---

### Task 5: 重构 `SfxEngine` 支持 18 条 BOSS 烘焙采样、声像扫过、招式调制与兜底合成（`src/audio/sfx.js`）

**Files:**
- Modify: `src/audio/sfx.js:4-172` and `src/audio/sfx.js:207-311`
- Test: `tests/audio.test.js:176-243` and `tests/audio.test.js:542-622`

**Interfaces:**
- Consumes: `AssetBank.get('sfx-boss-*')`, `AudioMixer.sfxInput`, `AudioMixer.duck(db, hold, release)`
- Produces:
  - `resolveSfxKey(event, ctx)`: 针对 `ctx.type === 'sentinel'` 将全部 14 个原始语义事件（`summon`, `awaken`, `ignite`, `shatter`, `windup`, `rush`, `melee`, `meleeHit`, `meleeBlock`, `volley`, `hit`, `crush`, `parry`, `evade`）精准映射至 18 个 `sfx-boss-*` 键。
  - `SfxEngine.play(event, ctx)`:
    - 优先播放 `assets.get(key)` 烘焙缓冲，对 `melee` 横扫应用 `StereoPannerNode` 左右动态扫过（`-side * 0.65 → +side * 0.65`），对 `follow` 追击应用加速与音量收紧，对 `volley` 重劈降速加深、对 `hit` 随机微变调。
    - 缓冲尚未解码时回退至 `_sentinelFallback(event, ctx, now, pan)` 保证零静默。

- [ ] **Step 1: 编写失败测试（`resolveSfxKey` 18 键映射 + 烘焙采样声像扫过/变速/闪避 + 兜底合成）**

1. 在 `tests/audio.test.js` 第 189 行后追加 BOSS `resolveSfxKey` 完整映射测试：
```js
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
```

2. 将 `tests/audio.test.js:542-622` 的旧纯合成 BOSS 测试替换为同时覆盖「烘焙采样主路径」与「无缓冲兜底合成路径」的测试：

```js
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
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node --test tests/audio.test.js`
Expected: FAIL（`resolveSfxKey` 尚不识别 `sentinel` 事件，且旧 `_sentinel()` 拦截了烘焙缓冲播放）

- [ ] **Step 3: 更新 `src/audio/sfx.js`**

1. 更新 `GAP`、`GAIN`、`DUCK`（第 4–62 行），加入 18 条 `sfx-boss-*` 增益、闪避与冷却参数：
```js
const GAP = {
  hover: 0.08,
  click: 0.04,
  shot: 0.065,
  hit: 0.06,
  kill: 0.08,
  orb: 0.055,
  block: 0.10,
  damage: 0.20,
  meleeHit: 0.18,
  meleeBlock: 0.14,
  crush: 0.07,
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
  // Boss Sentinel SFX (18 samples)
  'sfx-boss-summon': 1.05,
  'sfx-boss-awaken': 0.96,
  'sfx-boss-ignite': 1.06,
  'sfx-boss-shatter': 1.08,
  'sfx-boss-wind-sweep': 0.86,
  'sfx-boss-wind-ring': 0.88,
  'sfx-boss-wind-cleave': 0.92,
  'sfx-boss-rush': 0.94,
  'sfx-boss-melee-sweep': 0.96,
  'sfx-boss-melee-cleave': 1.02,
  'sfx-boss-volley-slash': 0.94,
  'sfx-boss-volley-ring': 0.96,
  'sfx-boss-hit': 0.78,
  'sfx-boss-crush': 0.98,
  'sfx-boss-parry': 1.08,
  'sfx-boss-evade': 0.94,
  'sfx-boss-melee-hit': 0.92,
  'sfx-boss-melee-block': 0.88,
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
  // Boss Sentinel ducking
  'sfx-boss-summon': [-5.5, 0.12, 0.85],
  'sfx-boss-awaken': [-3.5, 0.05, 0.45],
  'sfx-boss-ignite': [-6.0, 0.14, 0.85],
  'sfx-boss-shatter': [-6.0, 0.16, 0.95],
  'sfx-boss-rush': [-2.2, 0.02, 0.34],
  'sfx-boss-melee-sweep': [-2.8, 0.02, 0.28],
  'sfx-boss-melee-cleave': [-4.0, 0.03, 0.42],
  'sfx-boss-volley-slash': [-3.0, 0.02, 0.34],
  'sfx-boss-volley-ring': [-3.2, 0.03, 0.40],
  'sfx-boss-crush': [-2.8, 0.02, 0.30],
  'sfx-boss-parry': [-5.5, 0.06, 0.52],
  'sfx-boss-evade': [-2.5, 0.02, 0.28],
  'sfx-boss-melee-hit': [-5.0, 0.06, 0.55],
  'sfx-boss-melee-block': [-2.2, 0.02, 0.28],
}
```

2. 更新 `resolveSfxKey(event, ctx = {})`（第 66–87 行）：
```js
export function resolveSfxKey(event, ctx = {}) {
  if (ctx.type === 'sentinel') {
    switch (event) {
      case 'summon': return 'sfx-boss-summon'
      case 'awaken': return 'sfx-boss-awaken'
      case 'ignite': return 'sfx-boss-ignite'
      case 'shatter': return 'sfx-boss-shatter'
      case 'windup':
        return ctx.move === 1 ? 'sfx-boss-wind-ring' : ctx.move === 2 ? 'sfx-boss-wind-cleave' : 'sfx-boss-wind-sweep'
      case 'rush': return 'sfx-boss-rush'
      case 'melee':
        return ctx.move === 2 ? 'sfx-boss-melee-cleave' : 'sfx-boss-melee-sweep'
      case 'volley':
        return ctx.move === 1 ? 'sfx-boss-volley-ring' : 'sfx-boss-volley-slash'
      case 'hit': return 'sfx-boss-hit'
      case 'crush': return 'sfx-boss-crush'
      case 'parry': return 'sfx-boss-parry'
      case 'evade': return 'sfx-boss-evade'
      case 'meleeHit': return 'sfx-boss-melee-hit'
      case 'meleeBlock': return 'sfx-boss-melee-block'
      default: return null
    }
  }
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
```

3. 更新 `SfxEngine.play()` 和 `_route()`（第 110–171 行）——移除对 `_sentinel` 的前置短路，改为统一走烘焙样本 + 动态声像扫过/变速调制，并在无缓冲时走 `_sentinelFallback`：
```js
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

    const isSentinel = ctx.type === 'sentinel'
    let pan = typeof ctx.x === 'number'
      ? clamp(ctx.x / (isSentinel ? 8 : 6), isSentinel ? -0.6 : -0.75, isSentinel ? 0.6 : 0.75)
      : 0
    let panSweep = null
    let rate = 1
    let gainScale = 1

    if (isSentinel) {
      const side = ctx.side < 0 ? -1 : 1
      if (event === 'windup') {
        if (ctx.follow) {
          rate = 1.24
          pan = clamp(-side * 0.42, -0.65, 0.65)
          gainScale = 0.88
        }
      } else if (event === 'rush') {
        rate = ctx.follow ? 1.24 : 1.0
        pan = clamp(-side * 0.34, -0.65, 0.65)
        gainScale = ctx.follow ? 0.86 : 1.0
      } else if (event === 'melee') {
        if (ctx.move !== 2) {
          panSweep = { from: -side * 0.65, to: side * 0.65, dur: 0.34 }
        }
        if (ctx.follow) {
          rate = 1.12
          gainScale = 0.86
        }
      } else if (event === 'volley') {
        if (ctx.move === 2) rate = 0.84
        else if (ctx.move === 0) rate = 1.04
        if (ctx.follow) rate *= 1.08
      } else if (event === 'hit') {
        rate = 0.94 + Math.random() * 0.14
      } else if (event === 'crush') {
        rate = 0.96 + Math.random() * 0.08
      }
    } else if (event === 'shot') {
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
      gain.gain.setValueAtTime((GAIN[key] ?? 0.9) * gainScale, now)
      src.connect(gain)
      this._route(gain, pan, panSweep, now)
      this.activeCount++
      src.onended = () => { this.activeCount = Math.max(0, this.activeCount - 1) }
      src.start(now)
    } else if (isSentinel) {
      this._sentinelFallback(event, ctx, now, pan)
    } else {
      this._fallbackSynth(event, now, pan, rate)
    }
  }

  _route(node, pan, panSweep = null, now = this.ctx.currentTime) {
    if (panSweep && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner()
      p.pan.setValueAtTime(clamp(panSweep.from, -1, 1), now)
      p.pan.linearRampToValueAtTime(clamp(panSweep.to, -1, 1), now + panSweep.dur)
      node.connect(p).connect(this.mixer.sfxInput)
    } else if (pan && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner()
      p.pan.setValueAtTime(pan, now)
      node.connect(p).connect(this.mixer.sfxInput)
    } else {
      node.connect(this.mixer.sfxInput)
    }
  }
```

4. 将 `_sentinel(event, ctx, t)` 重命名为 `_sentinelFallback(event, ctx, t, pan)` 并对齐全部 14 个新语义事件名（保留青铜模态兜底，但去掉重复 `this.mixer.duck()` 调用因为 `play()` 已统一触发 `DUCK[key]`）：
```js
  _sentinelFallback(event, ctx, t, pan) {
    const ring = ctx.move === 1, heavy = ctx.move === 2
    const side = ctx.side < 0 ? 1 : -1
    switch (event) {
      case 'summon':
      case 'awaken':
      case 'ignite':
      case 'shatter': {
        const collapse = event === 'shatter'
        const base = collapse ? 61 : event === 'ignite' ? 87 : event === 'awaken' ? 146 : 110
        this._bronze(t, base, .19, event === 'awaken' ? 1.1 : 2.2, pan)
        this._noiseBurst(t, event === 'awaken' ? .55 : 1.5, .25, collapse ? 3500 : 240, collapse ? 90 : 1250, .04, pan)
        this._tone(t + .02, 1.1, .36, 113, 31, 'sine', .01)
        break
      }
      case 'windup': {
        const length = ctx.follow ? .38 : heavy ? 1.0 : .78
        this._noiseBurst(t, length, .16, 150, 2280, length * .6, pan)
        this._tone(t, length, .12, heavy ? 39 : 54, ring ? 186 : 104, 'triangle', length * .4, pan)
        this._bronze(t, ring ? 587 : heavy ? 146 : 293, .054, length, pan)
        break
      }
      case 'rush': {
        const length = ctx.follow ? .24 : .43
        this._tone(t, length, .16, 114, 44, 'triangle', .006, pan)
        this._noiseBurst(t, length, .30, 190, 1790, length * .6, side * .34)
        break
      }
      case 'melee': {
        if (heavy) {
          this._noiseBurst(t, .34, .34, 2450, 180, .02, pan)
          this._tone(t + .03, .45, .20, 132, 35, 'sine', .015, pan)
        } else {
          this._noiseBurst(t, .22, .30, 1650, 370, .02, side * .65)
          this._noiseBurst(t + .05, .24, .26, 2150, 226, .014, -side * .65)
          this._tone(t + .02, .25, .13, 146, 57, 'triangle', .015, pan)
        }
        break
      }
      case 'meleeHit':
        this._tone(t + .02, heavy ? .50 : .34, .20, 92, 32, 'sine', .008, pan)
        this._noiseBurst(t + .03, .19, .19, 870, 142, .002, pan)
        break
      case 'meleeBlock':
        this._bronze(t + .01, heavy ? 118 : 156, .072, .42, pan)
        this._noiseBurst(t, .16, .20, 1370, 320, .003, pan)
        break
      case 'volley':
        if (ring) {
          this._bronze(t, 494, .10, .85, pan)
          this._noiseBurst(t, .58, .20, 1060, 6200, .06, -pan)
        } else {
          this._noiseBurst(t, .38, .30, heavy ? 2500 : 4200, heavy ? 64 : 420, .012, pan)
        }
        this._tone(t, .44, .26, 138, 42, 'sine', .006, pan)
        break
      case 'evade':
        this._noiseBurst(t, .36, .28, 2800, 194, .02, pan)
        this._tone(t, .30, .16, 174, 73, 'sine', .004, pan)
        this._tone(t + .05, .50, .068, 880, 1175, 'sine', .014, -pan)
        break
      case 'hit':
      case 'parry':
      case 'crush': {
        const hard = event !== 'hit', parry = event === 'parry'
        this._tone(t, hard ? .40 : .18, hard ? .28 : .16, 181, hard ? 34 : 61, 'sine', .002, pan)
        this._noiseBurst(t, .11, .20, 4710, 480, .001, pan)
        this._bronze(t, parry ? 784 : hard ? 220 : 392, hard ? .11 : .056, parry ? 1.2 : hard ? .50 : .20, pan)
        break
      }
    }
  }
```

- [ ] **Step 4: 运行测试确认通过**

Run: `node --test tests/audio.test.js`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add src/audio/sfx.js tests/audio.test.js
git commit -m "feat(audio): route bronze sentinel SFX through 18 baked samples with spatial modulation"
```

---

### Task 6: 新增 BOSS 炉心压迫实时环境音与破势聚焦滤镜（`src/audio/ambience.js` & `src/audio.js`）

**Files:**
- Modify: `src/audio/ambience.js:20-181`
- Modify: `src/audio.js:1-101`
- Test: `tests/audio.test.js`

**Interfaces:**
- Consumes: `BOSS_ASSET_KEYS` from `src/audio/assets.js`, `AssetBank.ensureMany`, `AudioMixer.setFilterTarget`
- Produces:
  - `AmbienceEngine` 新增常驻节点 `bossOsc1`, `bossOsc2`, `bossFilter`, `bossGain`, `bossNoiseFilter`, `bossNoiseGain`（全部在 `constructor` 中一次性创建并在 `dispose()` 中停止/断开）。
  - `Soundscape` 在 `state.boss` 首次为真时调用 `assets.ensureMany(BOSS_ASSET_KEYS, ...)` 抢先解码全部 20 个 BOSS 资产，并在 `boss.stagger > 0 || boss.perfect > 0` 时设置 `2600 Hz` 聚焦低通（优先级：`paused 550 > lowHp 1800 > counterFocus 2600 > 20000`）。

- [ ] **Step 1: 编写失败测试（BOSS 炉心环境音随阶段/距离/破势调制 + `Soundscape` 优先解码与聚焦滤镜）**

在 `tests/audio.test.js` 末尾追加以下测试：

```js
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
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node --test tests/audio.test.js`
Expected: FAIL（`amb.bossGain` 不存在且 `Soundscape` 未调用 `ensureMany` / 未设置 `2600 Hz`）

- [ ] **Step 3: 更新 `src/audio/ambience.js` 和 `src/audio.js`**

1. 在 `src/audio/ambience.js` 的 `constructor` 中复用 `pinkNoise` 缓冲并在末尾添加第 6 层（BOSS 炉心次低频 + 金属压迫噪声）：

```js
    // 1. Continuous flight wind
    const pinkNoise = createPinkNoise(ctx)
    const windSrc = ctx.createBufferSource()
    windSrc.buffer = pinkNoise
    windSrc.loop = true
```

在 `constructor` 的 `// 4. Bronze shield hum` 之后添加：
```js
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
```

在 `AmbienceEngine.sync(state = {})` 中：
- 调整 `// 1. Flight wind` 块，当 BOSS 战悬停（`state.boss && (state.speed || 0) < 1`）时压低背景巡航风声至 `0.024`：
```js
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
```
- 在 `// 5. Low HP heartbeat` 之后新增 `// 6. Boss Sentinel furnace & proximity pressure`：
```js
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
```

2. 更新 `src/audio.js`：
- 第 1 行引入 `BOSS_ASSET_KEYS`：
```js
import { AssetBank, BOSS_ASSET_KEYS } from './audio/assets.js'
```
- 在 `Soundscape` 类属性中添加 `_bossAssetsEnsured = false`，在 `state` 默认对象中添加 `boss: null`。
- 在 `dispose()` 中重置 `this._bossAssetsEnsured = false`。
- 在 `_applyState()` 中添加 BOSS 资产优先解码触发与破势聚焦滤镜：
```js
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
```

- [ ] **Step 4: 运行测试确认通过**

Run: `node --test tests/audio.test.js`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add src/audio/ambience.js src/audio.js tests/audio.test.js
git commit -m "feat(audio): add boss furnace ambience layer, eager decoding, and counter focus filter"
```

---

### Task 7: 接入 `src/main.js` 并完成全套测试与离线单文件打包校验

**Files:**
- Modify: `src/main.js:121-143` and `src/main.js:233-236`

**Interfaces:**
- Consumes: `Soundscape.sync({ ..., boss })`, `Soundscape.play(event, ctx)`
- Produces: 游戏主循环向音频系统实时同步纯数据 BOSS 状态快照，并直传 BOSS 原始语义事件名。

- [ ] **Step 1: 更新 `src/main.js` 中的 `syncAudio()` 与 `resolveEvents()`**

1. 修改 `src/main.js:121-142` 的 `syncAudio()`，传入纯数据 `boss` 快照：
```js
function syncAudio(){
  const paused = !!game && !!activePanel && game.phase!=='loss'
  const current = !game?'menu': paused?'paused':
    game.dragon||game.phase==='preview'?'dragon':game.phase
  const b = game?.boss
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
    boss: b ? {
      state: b.state,
      rage: b.rage,
      hp: b.hp,
      max: b.max,
      stagger: b.stagger,
      perfect: b.perfect,
      charge: b.charge,
      z: b.z,
      melee: !!b.melee,
    } : null,
    paused,
    hidden: document.hidden,
    t: game?game.t:0,
    arrival: game?game.arrival:0,
    x: game?game.x:0,
    y: game?game.y:0,
  })
}
```

2. 修改 `src/main.js:235`，移除 5 个 BOSS 语义事件的旧别名重映射（保留 `nova`/`heal`/`magnet`/`power`/`elixir`/`seal`）：
```js
    sound.play(({nova:'dash',heal:'orb',magnet:'orb',power:'orb',elixir:'orb',seal:'land'})[e.name]||e.name, { x: e.x, y: e.y, type: e.type, stage: game.stage, move:e.move, follow:e.follow, side:e.side })
```

- [ ] **Step 2: 运行全量单元测试套件**

Run: `npm test`
Expected: PASS（全部测试文件零失败）

- [ ] **Step 3: 执行生产构建与离线单文件字节级校验**

Run: `npm run build`
Expected: PASS，输出：
- Vite 构建成功
- `scripts/generate-sw.mjs` 预缓存全部 53 个音频
- `scripts/offline.mjs` 内嵌全部 53 个 `.m4a` 至 `dist/星空古路.html`
- `scripts/check-offline.mjs` 打印 `Verified embedded game module, styles, 8 images, 53 audio files, ...`

- [ ] **Step 4: 提交**

```bash
git add src/main.js
git commit -m "feat(boss): connect boss audio state snapshot and semantic SFX events in main loop"
```

---

## 人工听感验收建议（可选收尾）

完成全部 7 个任务后，启动 `npm run dev`，在主界面点击「战傀试炼」实际试听以下 6 个核心节点，若某项平衡需要微调仅改 `GAIN` / `scores.mjs` 或 `sfx-recipes.mjs` 后重跑 `--only=<key>` 即可：
1. **登场（3s `rise`）**：`sfx-boss-summon` 洪钟与锁链压场 → `bgm-boss` 96 BPM 沉重青铜战行自然接管。
2. **三种蓄力辨识**：横扫（中高频拉弓）、星葬（清越编钟高泛音）、重劈（低沉铜管重力下压）能否不看文字一眼听出闪避方向。
3. **近战横扫与重劈**：左/右横扫声像是否随刀锋掠过耳畔，普通格挡是否沉闷、完美弹反（`parry`）是否爆发清越金鸣 + 短暂聚光压暗。
4. **二阶段转场（50% HP `ignite`）**：`sfx-boss-ignite` 炉心解封轰鸣后，`bgm-boss-rage` 144 BPM 疾奏是否立刻点燃节奏，炉心低频环境音是否更有灼热压迫感。
5. **击破终结（`fall`）**：`bgm-boss-rage` 瞬间淡出留白，凸显 `sfx-boss-shatter` 战傀崩碎余韵。
6. **暂停与切后台**：暂停时滤暗且炉心环境音归零，恢复后无缝续播不重置进度。
