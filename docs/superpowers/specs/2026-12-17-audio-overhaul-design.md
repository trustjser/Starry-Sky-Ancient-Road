# 《星空古路》音频系统重构设计规范

**日期**：2026-12-17  
**状态**：待用户审阅  
**风格定位**：高燃动作与打击感优先 × 国风仙侠星海史诗  
**实现路线**：混合双引擎管线（CoreAudio 真实器乐编曲 + 离线高精度 DSP 冲击采样 `.m4a` + Web Audio 实时动态混音与环境音）

---

## 1. 背景与目标

当前 [src/audio.js](../../../src/audio.js) 为单文件 333 行纯实时合成实现，存在两类核心听感瓶颈：
1. **背景音乐单薄重复**：主界面、序章、全航程、九龙拉棺、北斗降临与失败全部共用同一段 8 小节 D 五声循环，仅靠改变速度和开关鼓点区分，缺少段落推进、星域反差与演出踩点。
2. **音效打击力与区分度不足**：战斗与天象音效以简单波形滑音为主；宇宙射线、脉冲星、黑洞共用相同预警与发射音；异兽类型（`wyvern` / `eye`）与空间坐标 `e.x` 未参与发声；缺少飞行风声、黑洞引力轰鸣、低血量压迫感及暂停滤暗等实时音景联动。

本次重构目标：
- 为 8 个游戏场景/阶段（9 条 `.m4a` 音轨）打造统一 D 调国风五声根基、但速度与情绪反差鲜明的高燃配乐，并精确对齐 `10s` 函谷关序章与 `12s` 北斗降临镜头节点。
- 全面重制 24 条高冲击离线烘焙音效采样（`.m4a`）+ 实时 UI 轻触音效，补齐天象与异兽区分、左右声像定位、星辉五声连击升调与 BGM 侧链闪避。
- 新增零 GC 常驻 Web Audio 实时动态环境音（御鼎风声、黑洞引力轰鸣、脉冲星充能攀升、母气盾共鸣、低血量心跳）及暂停低通滤暗效果。
- 将全部 `public/audio/*.m4a` 无缝内嵌至离线单文件 `dist/星空古路.html` 并纳入 `scripts/check-offline.mjs` 字节级校验，整包音频控制在约 **3.5–4.5 MB**（Base64 后约 5–6 MB）。

---

## 2. 总体架构与模块划分

### 2.1 运行时模块（`src/audio.js` + `src/audio/`）

```
src/main.js ──(play / sync / setVolume / unlock)──▶ src/audio.js (Soundscape 门面)
                                                        ├── src/audio/assets.js   (资产清单、离线 Base64/HTTP 解码、分级预加载)
                                                        ├── src/audio/mixer.js    (总线拓扑、大厅混响、低通滤镜、Ducking、母带限幅)
                                                        ├── src/audio/music.js    (星域/演出曲目导演、等功率淡入淡出、时间轴同步)
                                                        ├── src/audio/sfx.js      (分层采样播放、声像、变调连击、限流、合成兜底)
                                                        └── src/audio/ambience.js (常驻风声/黑洞/脉冲星/护盾/低血量心跳)
```

各单元边界：
- **`src/audio.js`（`Soundscape`）**：
  - 保留既有 API：`unlock()`、`setVolume(music, effects)`、`setMood(mood)`、`play(event, ctx = {})`、`dispose()`。
  - 新增 `sync(state)`：接收纯数据状态对象 `{ mood, phase, stage, speed, dash, shield, dragon, hp, hazard, paused, hidden, t, arrival }`，不依赖 Three.js 或 `Voyage` 实例。
- **`src/audio/assets.js`（`AssetBank`）**：
  - 导出冻结清单 `AUDIO_MANIFEST`（列出全部 33 条资产的 key、文件名及优先级 `'high' | 'low'`）。
  - 解码来源优先读取 `<script id="offline-audio" type="application/json">` 中 `{ "<filename>": "<raw-base64>" }` 映射，直接经 `atob` 转为 `ArrayBuffer`；若页面无该内嵌节点，则 `fetch('./audio/' + file)`。
  - 分级预加载：`'high'` 优先级（主界面、序章、星域一及核心战斗/UI/仪式音效）率先并行解码，完成后再后台解码 `'low'` 优先级（星域二/三、九龙拉棺、降临/赏景/失败及后期天象）。
- **`src/audio/mixer.js`（`AudioMixer`）**：
  - `musicBus`：`trackInput` → `musicFilter`（BiquadFilter `lowpass`，常态 `20000Hz`，低血量轻暗 `1800Hz`，暂停丝滑降至 `550Hz`）→ `duckGain` → `musicGain` → `master`。
  - `ambienceBus`：`ambienceInput` → `ambienceGain`（随 `effects` 音量缩放，暂停或切后台衰减至 `0`）→ `master`。
  - `sfxBus`：`sfxInput` 分两路——干声直通 `sfxGain`，湿声经高通滤波器（`240Hz`，防低频冲击在混响中浑浊）→ 立体声卷积混响 `ConvolverNode`（预生成 1.9s 空间早反射+弥散尾脉冲，`wet = 0.18`）→ `sfxGain` → `master`。
  - `master`：`DynamicsCompressorNode`（`threshold: -12, knee: 8, ratio: 5, attack: 0.003, release: 0.16`）→ 软削波限幅 `WaveShaperNode` → `ctx.destination`。
  - 提供 `duck(depthDb, holdSec, releaseSec)`，使用绝对增益乘子并在连续冲击时取更深值，防止多次冲击叠加把音乐压死。
- **`src/audio/music.js`（`MusicDirector`）**：
  - 依据 `state` 选曲并执行等功率交叉淡化，管理 `intro` 与 `arrival` 的精确时间轴同步、跳过/重播、暂停保进度、以及素材解码完成前的轻量实时铺底兜底。
- **`src/audio/sfx.js`（`SfxEngine`）**：
  - 播放全部 24 条烘焙采样 + 3 种实时 UI 音（`hover`、`click`、`start`），实现立体声定位、微随机变调、星辉连击升调、事件冷却门限、并发上限保护、BGM Ducking 触发与解码前完整实时合成兜底。
- **`src/audio/ambience.js`（`AmbienceEngine`）**：
  - 在 `setup()` 时一次性创建常驻节点，运行期仅通过 `AudioParam.setTargetAtTime` 平滑调制参数，零每帧对象分配。

### 2.2 本地音频烘焙管线（`scripts/audio/`）

- **`scripts/audio/render-music.swift`**：调用 macOS 原生 `AVAudioEngine` 手动离线渲染模式（`enableManualRenderingMode`）加载系统音色库 `/System/Library/Components/CoreAudio.component/Contents/Resources/gs_instruments.dls`（太鼓 `116`、定音鼓 `47`、古筝/Koto `107`、琵琶/Shamisen `106`、尺八/洞箫 `77`、编钟 `14`、弦乐群 `48`、震音弦乐 `44`、圆号 `60`、铜管群 `61`、史诗合唱 `52`、打击乐通道 `10`），按 JSON 乐谱渲染 48kHz 浮点立体声 WAV。
- **`scripts/audio/dsp.mjs`**：Node 22 离线音频 DSP 工具集，提供 WAV 读写、尾混响回绕无缝循环（tail wrap-around）、双二阶滤波器、共振峰滤波器、立体声混响、现代次低频脉冲/失真低音/瞬态整形、真峰值软限幅、响度归一化与 `afconvert`（AAC `.m4a`）封装。
- **`scripts/audio/build-audio.mjs`**：统一烘焙入口（注册为 `package.json` 中的 `audio:build` 脚本），生成全部 9 条 BGM 与 24 条 SFX 至 `public/audio/`，并自动执行客观质检（时长、峰值电平、RMS 响度、循环首尾跳变检测与总包体报告）。
- **跨平台解耦**：渲染生成的 `public/audio/*.m4a` 直接随仓库提交；日常 `npm run dev`、`npm test`、`npm run build` 均不依赖 Swift 或 macOS。

---

## 3. 背景音乐编排与精准踩点设计

所有曲目锚定 **D 调国风五声体系**（战斗段融合弗里吉亚暗调与现代低音/铜管，降临段转 D 大调释放），共 9 条 `.m4a` 音轨（总计约 3.0–3.5 MB）：

| 文件名 | 场景/状态 | 类型与精确时长 | BPM | 调式与编配要点 | 优先级 |
| --- | --- | --- | --- | --- | --- |
| `bgm-menu.m4a` | 主界面（函谷关星海） | 循环 36.00s（12 小节） | 80 | D 小调五声；A 段大提琴/Sub + 洞箫 + 疏落古筝编钟；B 段弦乐展开 + 低沉太鼓脉动蓄势 | `high` |
| `bgm-intro.m4a` | 序章（五色祭坛） | 一次 11.50s（对齐 `INTRO=10s`） | 92→116 | `0–2.7s` 青铜低鸣与古琴泛音；`2.7–6.5s` 编钟五连音上行+太鼓滚奏+古筝急扫；`6.5–10s` 圆号弦乐冲锋+密集战鼓渐强；`10.0s` 定音鼓大锣重锤落拍交棒 | `high` |
| `bgm-road.m4a` | 星域一（星空古路） | 循环 40.00s（20 小节） | 120 | D 小调高燃启程；紧实八分次低音脉冲 + 太鼓四拍驱动 + 琵琶/古筝切分 + 洞箫与副歌圆号双推力 | `high` |
| `bgm-abyss.m4a` | 星域二（葬星渊） | 循环 40.00s（18 小节） | 108 | D 弗里吉亚暗调（降二度压迫）；厚重失真次低音脉冲 + 错拍重战鼓 + 震音弦乐 + 低音铜管 + 暗调琵琶疾奏 | `low` |
| `bgm-gate.m4a` | 星域三（北斗天门） | 循环 36.36s（20 小节） | 132 | D 小调冲向 F/A 终局高潮；十六分狂暴低音引擎 + 双战鼓战阵 + 合唱铺底 + 圆号铜管全开主题 + 编钟大锣卡拍 | `low` |
| `bgm-dragon.m4a` | 奇遇（九龙拉棺） | 循环 18.00s（12 小节） | 160 | 全场最燃神威主题；前 3 小节（**精确 `4.50s`**，对齐 `REVEAL` 运镜）半速低音铜管齐吼+暴雨太鼓+合唱压场；第 4 小节恢复操控瞬间炸入 160 BPM 极速双踩战鼓与琵琶狂扫 | `low` |
| `bgm-arrival.m4a` | 北斗降临演出 | 一次 13.50s（对齐 `ARRIVAL=12s`） | 84 | `0–5.0s` 宏大弦乐合唱穿云缓降；`5.0s`（`LANDING`）古钟定音鼓落拍切换明亮 D 大调；`8.0–12.0s`（`dawn`）古筝流水与晨曦弦乐渐盛，12s 无缝交棒赏景轨 | `low` |
| `bgm-summit.m4a` | 山巅云海赏景 | 循环 32.00s（10 小节） | 75 | 明亮 D 大调五声；古筝泛音、悠远洞箫与温暖弦乐云海铺底，适合通关静赏 | `low` |
| `bgm-loss.m4a` | 失败（星途未竟） | 循环 20.00s（6 小节） | 72 | D 小调缓沉弦乐与孤寂洞箫余韵 | `low` |

### 曲目切换与同步规则
- **选曲优先级**：`phase === 'menu'` → `bgm-menu`；`phase === 'intro'` → `bgm-intro`；`phase === 'preview' || dragon > 0` → `bgm-dragon`；`phase === 'flight'` → 按 `stage` 选 `bgm-road / bgm-abyss / bgm-gate`；`phase === 'win'` → `arrival < 11.6` 播 `bgm-arrival`，`arrival >= 11.6` 切 `bgm-summit`；`phase === 'loss'` → `bgm-loss`。
- **交叉淡化时长**：星域间 `1.4s`；进入 `dragon` `0.35s`、离开 `dragon` `1.0s`；序章跳过/启动战斗 `0.35s`；降临 `11.6s` 转赏景 `1.2s`；其余常规切换 `0.8s`。
- **演出同步与边界**：
  - 解锁音频时若已处于 `intro` 或 `arrival` 中途，从对应 `offset = state.t` 或 `state.arrival` 起播，确保踩点不偏。
  - `skipArrival()` 立即把 `arrival` 推进到 `12`，`MusicDirector` 检测到 `arrival >= 11.6` 立即交叉淡入 `bgm-summit`。
  - `replayArrival()` 使 `arrival` 从高值回退到 `0`，`MusicDirector` 检测到回退立即重置并重播 `bgm-arrival`。
- **暂停与切后台**：保留当前音轨播放位置不重置；`paused` 时 `musicFilter` 在 `0.18s` 内扫至 `550Hz`、音乐音量平滑降至 `0.36x`；`hidden`（标签页隐藏）时静音 `master` 避免后台发声，返回后恢复。

---

## 4. 全套音效与实时动态环境音设计

### 4.1 24 条离线烘焙采样（`public/audio/sfx-*.m4a`，总计 ~0.5–0.8 MB）

| 分类 | 文件名 | 触发事件与匹配条件 | 声学层次与运行时调制 | BGM Ducking |
| --- | --- | --- | --- | --- |
| 战斗 | `sfx-shot.m4a` | `shot` | 冷冽剑鸣金属瞬态 + 破空气流刃；随机播放率 `0.94–1.06`，微交替声像 `±0.14` | 无 |
| 战斗 | `sfx-hit-wyvern.m4a` | `hit` (`type !== 'eye'`) | 厚重骨甲撞击 + 短促中低频拳击感；按 `e.x` 声像定位，随机播放率 `0.95–1.05` | 无 |
| 战斗 | `sfx-hit-eye.m4a` | `hit` (`type === 'eye'`) | 魔晶脆裂高频谐波 + 能量受创瞬态；按 `e.x` 声像定位，随机播放率 `0.96–1.06` | 无 |
| 战斗 | `sfx-kill-wyvern.m4a` | `kill` (`type !== 'eye'`) | Sub 次低频爆破 + 凶兽低沉震荡陨落 + 清亮剑收尾；按 `e.x` 声像定位 | `-2 dB / 0.3s` |
| 战斗 | `sfx-kill-eye.m4a` | `kill` (`type === 'eye'`) | Sub 爆破 + 高频魔晶崩碎飞溅 + 锐利消散尾音；按 `e.x` 声像定位 | `-2 dB / 0.3s` |
| 战斗 | `sfx-damage.m4a` | `damage` | 青铜鼎沉重闷震 + 灵气盾碎裂咔嚓 + 深 Sub 冲击 | `-5 dB / 0.55s` |
| 技能 | `sfx-dash.m4a` | `dash` | 音爆撕裂瞬态 + 立体声星流残影疾掠 + 高频破空啸 | `-2.5 dB / 0.35s` |
| 技能 | `sfx-shield.m4a` | `shield` | 宏厚青铜鼎鸣 + 玄金符文层层锁合共鸣 | `-2 dB / 0.35s` |
| 技能 | `sfx-block.m4a` | `block` | 青铜钟壁厚重反弹 + 能量火花迸溅；按 `e.x` 声像定位 | `-1.5 dB / 0.25s` |
| 拾取 | `sfx-orb.m4a` | `orb` | 通透玉磬与古筝泛音；1.6s 内连击按 D 五声阶 `[0, 2, 5, 7, 9, 12]` 半音递增 | 无 |
| 天象 | `sfx-ray-warn.m4a` | `warning` (`!type`) | 锐利高能聚束双响警告，清晰催促闪避 | 无 |
| 天象 | `sfx-ray-fire.m4a` | `laser` (`!type`) | 炽烈苍穹光束轰鸣 + 高压静电霹雳撕裂 | `-4.5 dB / 0.55s` |
| 天象 | `sfx-pulsar-warn.m4a` | `warning` (`type === 'pulsar'`) | 冰蓝电磁高频脉冲警告；按脉冲星 `e.x` 声像定位 | 无 |
| 天象 | `sfx-pulsar-wave.m4a` | `laser` (`type === 'pulsar'`) | 沉雄电磁冲击波向外爆震 + 金属相位扫频；按 `e.x` 声像定位 | `-4.5 dB / 0.6s` |
| 天象 | `sfx-blackhole-warn.m4a` | `warning` (`type === 'blackHole'`) | 次低频空间塌缩扭曲轰鸣；按黑洞 `e.x` 声像定位 | `-3.5 dB / 0.6s` |
| 演出 | `sfx-ritual.m4a` | `ritual` | 五碑共鸣 + 熔金奔涌电流 + 鼎身震荡 | `-2 dB / 0.5s` |
| 演出 | `sfx-ascend.m4a` | `ascend` | 战鼓重锤 + 灵气螺旋升空拉升 | `-2.5 dB / 0.5s` |
| 演出 | `sfx-launch.m4a` | `launch` | 破界音爆 + 宏大星流冲破空间屏障 | `-4 dB / 0.65s` |
| 演出 | `sfx-stage.m4a` | `stage` | 青铜星门宏大震荡 + 跨星域空间跃迁冲刷 | `-4 dB / 0.65s` |
| 演出 | `sfx-dragon.m4a` | `dragon` | 远古苍龙共振峰长啸 + 巨型青铜锁链铿锵 + 古棺破空次低频轰鸣 | `-6 dB / 0.85s` |
| 演出 | `sfx-win.m4a` | `win` | 突破北斗终门凯旋圣钟与星云穿破 | `-4 dB / 0.7s` |
| 演出 | `sfx-land.m4a` | `land` | 真实青铜古钟非谐泛音长鸣 + 落地真气波气浪掀袍 | `-4 dB / 0.75s` |
| 演出 | `sfx-dawn.m4a` | `dawn` | 立体声双鹤清越呼应 + 温暖晨风拂过云海 | `-2 dB / 0.5s` |
| 演出 | `sfx-loss.m4a` | `loss` | 鼎光熄灭沉音与孤寂铜磬余震 | `-3 dB / 0.6s` |

- **UI 轻触音效（纯实时 Web Audio 合成，零解码等待）**：
  - `hover`：清透玉石泛音微敲（高 Q 短衰减）。
  - `click`：干脆古琴/青铜微拨双音。
  - `start`：D 五声上行古筝扫弦 + 紧实低鼓定音，点击「踏上古路」瞬间建立史诗感。
- **立体声声像映射**：`pan = clamp((ctx.x ?? 0) / 6, -0.75, 0.75)`（与 `X_LIMIT = 6` 一致）。
- **冷却门限与并发保护**：维持按事件冷却（`hover: 0.08`, `shot: 0.065`, `hit: 0.06`, `kill: 0.08`, `orb: 0.055`, `block: 0.10`, `damage: 0.20`），并限制活跃单次声源总数上限（24 路）防止密集混战过载。
- **加载前兜底**：若某采样尚未解码完成，`sfx.js` 自动调用对应的轻量实时合成兜底函数发声，确保交互零静默。

### 4.2 实时动态环境音（`src/audio/ambience.js`）

全部节点在 `setup()` 中一次性创建并接至 `ambienceBus`，每帧由 `sync(state)` 使用 `setTargetAtTime` 平滑更新（暂停、切后台或非飞行阶段自动衰减为 0）：
1. **御鼎破空风声**：循环粉红噪声经双带通滤波器形成宽立体声星风。飞行中按速度归一化 `v = clamp((speed - 24) / 45, 0, 1)`，增益随速度与 `dash` / `dragon` 提升，中心频率在 `320Hz → 1650Hz` 之间平滑滑动。
2. **黑洞引力轰鸣**：双失谐次低频振荡器（`46Hz` 与 `69Hz`）叠低频 LFO 调制经 `140Hz` 低通输出。仅在 `hazard?.type === 'blackHole'` 时激活，增益随引力包络 `power` 与到黑洞中心距离反比拉高；`dash > 0` 挣脱瞬间削减 80% 体现「行字秘破引力」的爽快感。
3. **脉冲星充能脉动**：窄带谐振振荡器叠振幅脉冲 LFO。仅在 `hazard?.type === 'pulsar'` 且 `beat < 0.55` 时激活，频率从 `240Hz` 连续攀升至 `920Hz`、脉动频率从 `4Hz` 加速到 `16Hz`；波前释放瞬间归零，无缝交棒 `sfx-pulsar-wave`。
4. **母气盾共鸣**：青铜泛音三和弦微嗡鸣（`146.8Hz + 220.2Hz + 293.7Hz` 轻柔三角/正弦混合），在 `shield > 0` 期间激活，最后 `0.5s` 平滑渐弱。
5. **低血量心跳与压迫**：当 `phase === 'flight' && !paused && hp > 0 && hp < 35` 时：
   - 按动态间隔 `interval = 0.54 + 0.30 * clamp((hp - 5) / 29, 0, 1)` 触发低频双搏心跳（`58Hz → 34Hz` 主搏 + 170ms 后 `48Hz → 30Hz` 副搏），血量越低节奏越紧、力度越强。
   - 同时联动 `mixer.setFilterTarget(1800, 0.25)` 轻微压暗 BGM；回血至 `hp >= 35` 后立即解除并恢复 `20000Hz`。

---

## 5. 游戏联动与离线单文件打包改造

### 5.1 游戏逻辑最小化联动
- **[src/hazards.js](../../../src/hazards.js)**（3 行传参补全，事件名不变，100% 兼容既有测试）：
  - `radiation()` 中脉冲星预警与释放改为 `sim.emit('warning', h)` 与 `sim.emit('laser', h)`。
  - `stepHazards()` 中黑洞预警改为 `sim.emit('warning', sim.hazard)`。
- **[src/main.js](../../../src/main.js)**：
  - `resolveEvents()` 改为 `sound.play(e.name, { x: e.x, y: e.y, type: e.type, stage: game.stage })`（`stage` 不再映射为 `launch`）。
  - 新增 `syncAudio()`，在 `mood()`、`loop()`、`skipArrival()`、`replayArrival()`、`mainMenu()`、`visibilitychange` 中调用，把纯状态对象传给 `sound.sync(...)`。

### 5.2 离线单文件打包与校验
- Vite 默认将 `public/audio/*.m4a` 原样复制到 `dist/audio/*.m4a`。
- **[scripts/offline.mjs](../../../scripts/offline.mjs)**：
  - 扫描 `dist/audio/` 下全部 `.m4a` 文件（按文件名排序保证构建产物确定性），生成 `{ "<filename>": "<base64>" }` JSON 对象，以 `<script id="offline-audio" type="application/json">...</script>` 注入 `dist/星空古路.html` 的 `</body>` 之前。
  - 保持 `<script type="module">` 主代码与 `<style>` 字节级原样内嵌，不破坏既有打包结构。
- **[scripts/check-offline.mjs](../../../scripts/check-offline.mjs)**：
  - 校验 `#offline-audio` 节点存在且为合法 JSON。
  - 校验其键集合与 `dist/audio/*.m4a` 以及 `AUDIO_MANIFEST` 完全一致。
  - 校验每个键的 Base64 解码后与对应 `dist/audio/*.m4a` 字节级一致。
  - 维持原有零外部 `src`/`href`/`url(...)` 校验。
- 更新 [README.md](../../../README.md) 中网站部署目录说明（补充 `audio` 目录）与音频重构脚本说明。

---

## 6. 容错策略与测试验证计划

### 6.1 容错策略
- **浏览器自动播放限制**：首次交互触发 `unlock()`，异步 `resume()` 并立即按当前 `state` 启动目标曲目（含序章/降临中途偏移同步）。
- **单文件解码失败隔离**：`AssetBank` 对每个音频文件独立 `try/catch`，单个文件失败不阻塞其余文件，且 `MusicDirector` 与 `SfxEngine` 自动回退至轻量实时合成。
- **完整资源释放**：`dispose()` 停止全部活跃音轨、常驻环境音振荡器与定时器并关闭 `AudioContext`。

### 6.2 验证清单
1. **音频烘焙客观质检（`npm run audio:build` 内置）**：
   - 验证全部 33 个 `.m4a` 文件生成成功，精确核对 `bgm-intro`（11.5s）与 `bgm-arrival`（13.5s）时长。
   - 验证每条音轨真峰值 `≤ -0.5 dBFS`（无削波）、无静音空轨、各 BGM 响度落在 `-15 ~ -12 dBFS RMS` 一致区间、循环轨首尾振幅差极小无咔哒爆音。
   - 核对 `public/audio/` 总大小在预算区间（~3.5–4.5 MB）。
2. **自动化单元测试（新增 `tests/audio.test.js`，Node 22 `node --test`）**：
   - 使用确定性 Mock `AudioContext` 覆盖：初始化与音量控制、全部 9 轨选曲与交叉淡化、`intro`/`arrival` 偏移同步与跳过/重播、暂停 550Hz 滤波与恢复、低血量（`<35`）心跳与压暗、星辉五声连击升调与 1.6s 重置、射线/脉冲星/黑洞与 `wyvern`/`eye` 分流和声像定位、强冲击 BGM Ducking、离线 `#offline-audio` JSON 解析及未解码兜底合成。
   - 运行全部既有测试（`altar`、`voyage`、`hazards`、`rituals`、`scene`）确保全绿。
3. **离线构建与实机听感验证**：
   - 使用 Node 22 运行 `npm run build`，验证 `dist/星空古路.html` 完整通过 `scripts/check-offline.mjs`。
   - 提供实机试听路径（`npm run dev` 或直接打开 `dist/星空古路.html`），按用户主观听感进行最终参数微调。
