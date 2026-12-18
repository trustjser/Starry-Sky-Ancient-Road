# 《星空古路》镇路太古战傀（BOSS）Blender 建模与资产管线实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 使用本地 Blender 5.3.1 以纯代码可复现（`bpy` + `bmesh`）方式雕刻构建《星空古路》全新终局级 BOSS「镇路太古战傀 · 青铜神魔巨灵」，输出 `.blend` 源文件、轻量化 `.glb` 运行时模型（含 10 个独立可动枢轴层级与 5 组双阶段可切换发光 PBR 材质）、多视角 EEVEE 渲染验收图，以及与现有 `createBeast` 接口一致且兼容离线单文件包的 Three.js 加载动画控制器 `src/bossModel.js`。

**Architecture:** 开发期由 `scripts/blender/` 下的 3 个聚焦 Python 模块在无头 Blender 5.3.1 中生成对称雕刻玄甲半身巨躯、胸腔旋转葬星熔核、三目神魔傩面帝冠、双层逆旋破碎浑天星环，以及四臂（上双臂执太古方天断戟与镇渊断戈、下双臂结印托悬浮镇星巨印）；通过 `scripts/build-boss.mjs` 一键导出 `art-src/boss/bronze-sentinel.blend`、`public/models/boss-sentinel.glb` 与三视角摄影棚渲染图。运行时由 `src/bossModel.js` 使用 `three/addons/loaders/GLTFLoader.js` 解析 HTTP 或 `#offline-models` 内嵌 Base64 `.glb`，驱动待机悬浮、蓄力（`charge`）、挥击（`strike`）与一/二阶段神辉变色（镇门青金 → 葬星赤金），无缝兼容 Web PWA 与 `dist/星空古路.html` 单文件版。

**Tech Stack:** Blender 5.3.1 (`/Applications/Blender.app/Contents/MacOS/Blender`, Python `bpy` / `bmesh` / `mathutils`, `BLENDER_EEVEE`), Three.js `0.180.0` (`GLTFLoader`), Node.js `22.23.2` (`/Users/liuyan/.nvm/versions/node/v22.23.2/bin/node`, `node:test`).

**Spec:** 用户直接选定方案「镇路太古战傀 · 青铜神魔巨灵（悬浮半身玄甲巨神 + 背后破碎浑天星环 + 四臂断戟/镇星印 + 胸口熔核）」，跳过独立 spec 文档直接进入实施计划。

## Global Constraints

- Node 命令统一使用 `/Users/liuyan/.nvm/versions/node/v22.23.2/bin/node`；Blender 命令统一使用 `/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup`。
- 不新增任何运行时 `dependencies`（`package.json` 的 `dependencies` 保持仅 `three`）。
- 导出的 `public/models/boss-sentinel.glb` 体积必须 `<= 650 KB`，总三角面数控制在 `8,000`–`55,000` 之间，全部顶点与法线有限（无 NaN），不使用外部位图纹理（纯几何雕刻折边 + 5 槽位 glTF PBR 金属/粗糙度/自发光材质），以保证单文件离线包轻量。
- 模型导出采用 glTF 标准 `+Y` 向上、`+Z` 朝向玩家镜头（Three.js 中正面朝 `+Z`，与 `src/ding.js` 正面饕餮纹及镜头位置 `+Z = 10` 朝 `-Z` 观察方向一致）；整体包围盒宽约 `5.5–7.2`、高约 `5.5–7.0`。
- 必须保留精确命名的 10 个枢轴节点：`BossRoot`、`TorsoCore`、`FurnaceHeart`、`HeadCrown`、`HaloOuter`、`HaloInner`、`ArmUpperL`、`ArmUpperR`、`ArmLowerL`、`ArmLowerR`（以及武器/法印子节点 `WeaponHalberd`、`WeaponGe`、`StarSeal`），以及 5 个精确命名的 PBR 材质：`BossBronzeDark`、`BossBronzeGilt`、`BossStoneRuins`、`BossCoreGlow`、`BossRuneGlow`。
- `.gitignore` 需忽略 `art-src/` 下的大型 `.blend` 与本地渲染草稿（或仅保留构建脚本可随时一键重生成），而 `public/models/boss-sentinel.glb` 作为游戏运行时静态资产纳入版本与离线单文件校验。
- `scripts/offline.mjs` 与 `scripts/check-offline.mjs` 必须同步内嵌并字节级校验 `dist/models/*.glb`，保持 `dist/星空古路.html` 零外部请求且既有 65 项单测全部通过。

## File Structure Map

| 文件路径 | 职责 |
| --- | --- |
| `scripts/blender/boss_kit.py` | Blender `bmesh` 几何雕刻基础库与 5 组 glTF PBR 材质工厂（`BossBronzeDark` / `BossBronzeGilt` / `BossStoneRuins` / `BossCoreGlow` / `BossRuneGlow`、分段放样 `loft_mesh`、倒角装甲板 `armor_plate`、断岩棱柱 `ruin_shard`、符文镶片 `rune_tablet`、层级空节点 `make_pivot`） |
| `scripts/blender/boss_anatomy.py` | 躯干与头部核心组件构建：`TorsoCore`（饕餮重甲胸廓、兽首吞肩、悬空崩裂腰甲与断脊残岩）、`FurnaceHeart`（多层镂空青铜笼与二十面体葬星熔核）、`HeadCrown`（三目神魔傩面、冲天天门断冕、弯折龙角与青铜颌须） |
| `scripts/blender/boss_arsenal.py` | 背环与四臂兵刃构建：`HaloOuter`（破碎浑天外环与刻度齿/符文牌）、`HaloInner`（逆旋八剑内轮）、`ArmUpperL/R`（上双臂肩甲臂铠 + `WeaponHalberd` 方天断戟 + `WeaponGe` 镇渊断戈）、`ArmLowerL/R`（下双臂结印姿态 + `StarSeal` 悬浮镇星巨印） |
| `scripts/blender/build_boss.py` | Blender 无头总装配、网格法线/面数/层级自检、`.blend` 保存、`.glb` 导出，以及三机位 EEVEE 灯光摄影棚渲染（正面特写、45° 半侧面全身、仰视压迫剪影） |
| `scripts/build-boss.mjs` | `npm run boss:build` Node 22 驱动脚本：调用 Blender 生成资产，解析 `.glb` 二进制头与 JSON chunk 校验节点/材质/大小 |
| `src/bossModel.js` | Three.js 运行时 BOSS 模型加载与程序化姿态控制器（支持 `#offline-models` 与 HTTP 加载，暴露 `loadBossModel` / `parseBossModel` / `createBossAnimator`，支持 `update(t, charge, strike)` 与 `setPhase(0 \| 1)` 双态神辉切换） |
| `scripts/offline.mjs` | 将 `dist/models/*.glb` 编码注入 `<script id="offline-models" type="application/json">` 至 `dist/星空古路.html` |
| `scripts/check-offline.mjs` | 校验 `dist/models/boss-sentinel.glb` 与离线单文件内嵌 `#offline-models` 字节级一致 |
| `.gitignore` | 新增 `art-src/` 忽略规则，避免 `.blend` 与高分渲染 PNG 污染仓库 |
| `package.json` | 新增 `"boss:build": "node scripts/build-boss.mjs"` 脚本 |
| `tests/bossModel.test.js` | Node 22 + Three.js `GLTFLoader` 完整单元测试（校验 `.glb` 二进制合法性、10 大枢轴层级、5 大材质、包围盒尺度、无 NaN 顶点、二阶段变色与四臂/双环动态姿态更新） |

---

### Task 1: Blender PBR 材质库与 `bmesh` 仙侠青铜雕刻原语

**Files:**
- Modify: `.gitignore`
- Create: `scripts/blender/boss_kit.py`

**Interfaces:**
- Consumes: Blender 5.3 Python API (`bpy`, `bmesh`, `mathutils.Vector`, `mathutils.Matrix`, `mathutils.Euler`).
- Produces (`scripts/blender/boss_kit.py`):
  - `MATERIAL_SPECS`: dict of 5 named material configs (`BossBronzeDark`, `BossBronzeGilt`, `BossStoneRuins`, `BossCoreGlow`, `BossRuneGlow`)
  - `init_clean_scene() -> bpy.types.Scene`
  - `build_materials() -> dict[str, bpy.types.Material]`
  - `make_pivot(name: str, location=(0,0,0), parent=None) -> bpy.types.Object`
  - `mesh_from_bmesh(name: str, bm: bmesh.types.BMesh, mat: bpy.types.Material, parent=None, location=(0,0,0), rotation=(0,0,0), bevel_width=0.0) -> bpy.types.Object`
  - `loft_sections(name: str, sections: list, mat: bpy.types.Material, parent=None, cap_ends=True, closed_ring=True, bevel_width=0.0) -> bpy.types.Object`
  - `add_box_plate(name: str, size: tuple, mat: bpy.types.Material, parent=None, location=(0,0,0), rotation=(0,0,0), taper=(1.0,1.0), bevel_width=0.025) -> bpy.types.Object`
  - `add_ruin_shard(name: str, radius: float, height: float, sides: int, seed: int, mat: bpy.types.Material, parent=None, location=(0,0,0), rotation=(0,0,0)) -> bpy.types.Object`

- [ ] **Step 1: Update `.gitignore` to ignore `art-src/` working `.blend` and studio renders**

Modify `.gitignore` to append `art-src/`:

```gitignore
node_modules
dist
.DS_Store
.superpowers
art-src/
```

- [ ] **Step 2: Create `scripts/blender/boss_kit.py` with materials and sculptural geometry helpers**

Create `scripts/blender/boss_kit.py`:

```python
import math
import bpy
import bmesh
from mathutils import Vector, Euler

MATERIAL_SPECS = {
    "BossBronzeDark": {
        "base": (0.082, 0.096, 0.118, 1.0),
        "metallic": 0.88,
        "roughness": 0.40,
        "emission": (0.0, 0.0, 0.0, 1.0),
        "emission_strength": 0.0,
    },
    "BossBronzeGilt": {
        "base": (0.78, 0.57, 0.24, 1.0),
        "metallic": 0.93,
        "roughness": 0.26,
        "emission": (0.12, 0.07, 0.02, 1.0),
        "emission_strength": 0.25,
    },
    "BossStoneRuins": {
        "base": (0.055, 0.068, 0.092, 1.0),
        "metallic": 0.12,
        "roughness": 0.84,
        "emission": (0.0, 0.0, 0.0, 1.0),
        "emission_strength": 0.0,
    },
    "BossCoreGlow": {
        "base": (1.0, 0.68, 0.22, 1.0),
        "metallic": 0.0,
        "roughness": 0.15,
        "emission": (1.0, 0.56, 0.14, 1.0),
        "emission_strength": 8.5,
    },
    "BossRuneGlow": {
        "base": (0.32, 0.95, 0.82, 1.0),
        "metallic": 0.0,
        "roughness": 0.20,
        "emission": (0.24, 0.92, 0.78, 1.0),
        "emission_strength": 5.2,
    },
}


def init_clean_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    return scene


def build_materials():
    mats = {}
    for name, spec in MATERIAL_SPECS.items():
        mat = bpy.data.materials.new(name=name)
        if not mat.node_tree:
            mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        if bsdf is None:
            bsdf = mat.node_tree.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.inputs["Base Color"].default_value = spec["base"]
        bsdf.inputs["Metallic"].default_value = spec["metallic"]
        bsdf.inputs["Roughness"].default_value = spec["roughness"]
        bsdf.inputs["Emission Color"].default_value = spec["emission"]
        bsdf.inputs["Emission Strength"].default_value = spec["emission_strength"]
        mats[name] = mat
    return mats


def make_pivot(name, location=(0.0, 0.0, 0.0), rotation=(0.0, 0.0, 0.0), parent=None):
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_type = "PLAIN_AXES"
    obj.empty_display_size = 0.25
    obj.location = Vector(location)
    obj.rotation_euler = Euler(rotation, "XYZ")
    bpy.context.scene.collection.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def mesh_from_bmesh(
    name,
    bm,
    mat,
    parent=None,
    location=(0.0, 0.0, 0.0),
    rotation=(0.0, 0.0, 0.0),
    bevel_width=0.0,
    bevel_segments=2,
):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bevel_width > 0.0 and len(bm.edges) > 0:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=bevel_width,
            segments=bevel_segments,
            profile=0.55,
            affect="EDGES",
            clamp_overlap=True,
        )
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    for poly in mesh.polygons:
        poly.use_smooth = False

    obj = bpy.data.objects.new(name, mesh)
    obj.location = Vector(location)
    obj.rotation_euler = Euler(rotation, "XYZ")
    if mat is not None:
        mesh.materials.append(mat)
    bpy.context.scene.collection.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def loft_sections(
    name,
    sections,
    mat,
    parent=None,
    location=(0.0, 0.0, 0.0),
    rotation=(0.0, 0.0, 0.0),
    cap_ends=True,
    closed_ring=True,
    bevel_width=0.0,
):
    """Loft a list of cross-section point rings (each ring has identical vertex count)."""
    bm = bmesh.new()
    rings = []
    for ring_pts in sections:
        ring = [bm.verts.new(Vector(p)) for p in ring_pts]
        rings.append(ring)

    n_rings = len(rings)
    n_pts = len(rings[0])
    for r in range(n_rings - 1):
        a = rings[r]
        b = rings[r + 1]
        limit = n_pts if closed_ring else n_pts - 1
        for i in range(limit):
            j = (i + 1) % n_pts
            try:
                bm.faces.new((a[i], a[j], b[j], b[i]))
            except ValueError:
                pass

    if cap_ends and closed_ring and n_pts >= 3:
        try:
            bm.faces.new(list(reversed(rings[0])))
            bm.faces.new(rings[-1])
        except ValueError:
            pass

    return mesh_from_bmesh(
        name, bm, mat, parent=parent, location=location, rotation=rotation, bevel_width=bevel_width
    )


def add_box_plate(
    name,
    size,
    mat,
    parent=None,
    location=(0.0, 0.0, 0.0),
    rotation=(0.0, 0.0, 0.0),
    taper=(1.0, 1.0),
    bevel_width=0.02,
):
    """Create a tapered beveled armor slab centered at local origin."""
    sx, sy, sz = size[0] * 0.5, size[1] * 0.5, size[2] * 0.5
    tx, ty = taper
    bot = [(-sx, -sy, -sz), (sx, -sy, -sz), (sx, sy, -sz), (-sx, sy, -sz)]
    top = [(-sx * tx, -sy * ty, sz), (sx * tx, -sy * ty, sz), (sx * tx, sy * ty, sz), (-sx * tx, sy * ty, sz)]
    return loft_sections(
        name,
        [bot, top],
        mat,
        parent=parent,
        location=location,
        rotation=rotation,
        cap_ends=True,
        closed_ring=True,
        bevel_width=bevel_width,
    )


def add_ruin_shard(
    name,
    radius,
    height,
    sides,
    seed,
    mat,
    parent=None,
    location=(0.0, 0.0, 0.0),
    rotation=(0.0, 0.0, 0.0),
):
    """Create a jagged floating ancient basalt/bronze monolith shard."""
    def jitter(i, k):
        return 0.76 + 0.36 * (0.5 + 0.5 * math.sin(seed * 17.3 + i * 2.7 + k * 4.1))

    levels = [
        (-height * 0.5, 0.14),
        (-height * 0.22, 0.82),
        (height * 0.16, 1.0),
        (height * 0.5, 0.24),
    ]
    sections = []
    for k, (z, scale) in enumerate(levels):
        ring = []
        for i in range(sides):
            ang = (2.0 * math.pi * i) / sides + 0.08 * math.sin(seed + k)
            r = radius * scale * jitter(i, k)
            ring.append((r * math.cos(ang), r * math.sin(ang), z))
        sections.append(ring)

    return loft_sections(
        name,
        sections,
        mat,
        parent=parent,
        location=location,
        rotation=rotation,
        cap_ends=True,
        closed_ring=True,
        bevel_width=0.012,
    )
```

- [ ] **Step 3: Smoke-test `boss_kit.py` directly inside headless Blender 5.3.1**

Run:
```bash
/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python-expr "
import sys; sys.path.insert(0, 'scripts/blender')
import boss_kit as kit
kit.init_clean_scene()
mats = kit.build_materials()
root = kit.make_pivot('BossRoot')
plate = kit.add_box_plate('TestPlate', (1.2, 0.4, 0.8), mats['BossBronzeDark'], parent=root, taper=(0.8, 0.9))
shard = kit.add_ruin_shard('TestShard', 0.35, 1.1, 6, 3, mats['BossStoneRuins'], parent=root)
assert len(mats) == 5 and len(plate.data.vertices) > 8 and len(shard.data.vertices) > 12
print('KIT_SMOKE_OK', len(mats), len(plate.data.polygons), len(shard.data.polygons))
"
```
Expected: Exits 0 and prints `KIT_SMOKE_OK 5 ...`.

---

### Task 2: 战傀核心躯干、葬星熔核与三目神魔傩面帝冠 (`boss_anatomy.py`)

**Files:**
- Create: `scripts/blender/boss_anatomy.py`

**Interfaces:**
- Consumes: `scripts/blender/boss_kit.py` (`make_pivot`, `loft_sections`, `add_box_plate`, `add_ruin_shard`, `mesh_from_bmesh`).
- Produces (`scripts/blender/boss_anatomy.py`):
  - `build_torso_and_heart(root, mats) -> tuple[bpy.types.Object, bpy.types.Object]` (returns `(torso_pivot, heart_pivot)` named `TorsoCore` and `FurnaceHeart`)
  - `build_head_crown(torso_pivot, mats) -> bpy.types.Object` (returns `HeadCrown` pivot)
- Coordinate note: In Blender before glTF `+Y`-up conversion, `-Y` is forward (`+Z` in Three.js after `export_yup=True`!). Let's verify: in Blender's glTF exporter with `export_yup=True`, Blender `(X, Y, Z)` transforms to Three.js `(X, Z, -Y)`! Therefore **Blender `-Y` maps to Three.js `+Z` (facing straight toward the player/camera!)**, and **Blender `+Z` maps to Three.js `+Y` (upward!)**. All front facial masks, chest furnace openings, and weapon strikes face **Blender `-Y`**.

- [ ] **Step 1: Create `scripts/blender/boss_anatomy.py` sculpting the torso, chest furnace heart, and horned 3-eye mask crown**

Create `scripts/blender/boss_anatomy.py`:

```python
import math
import bmesh
from mathutils import Vector
import boss_kit as kit


def _octagonal_ring(rx, ry, z, front_flatten=0.88):
    pts = []
    for i in range(12):
        a = (2.0 * math.pi * i) / 12.0
        ca, sa = math.cos(a), math.sin(a)
        y_scale = front_flatten if sa < 0 else 1.0
        pts.append((rx * ca, ry * sa * y_scale, z))
    return pts


def build_torso_and_heart(root, mats):
    bronze = mats["BossBronzeDark"]
    gilt = mats["BossBronzeGilt"]
    stone = mats["BossStoneRuins"]
    core_glow = mats["BossCoreGlow"]
    rune_glow = mats["BossRuneGlow"]

    torso = kit.make_pivot("TorsoCore", location=(0.0, 0.0, 0.35), parent=root)

    # 1. Sculpted colossal bronze rib-torso (hollowed appearance via recessed dark breastplate + glowing ribs)
    torso_profile = [
        _octagonal_ring(0.36, 0.28, -1.35),
        _octagonal_ring(0.62, 0.44, -0.85),
        _octagonal_ring(0.92, 0.58, -0.25),
        _octagonal_ring(1.28, 0.74, 0.48),
        _octagonal_ring(1.42, 0.78, 1.05),
        _octagonal_ring(0.96, 0.56, 1.42),
    ]
    kit.loft_sections("TorsoShell", torso_profile, bronze, parent=torso, bevel_width=0.025)

    # 2. Layered Taotie breastplate framing the open chest furnace (facing -Y)
    for side in (-1.0, 1.0):
        kit.add_box_plate(
            f"ChestPectoral_{'L' if side < 0 else 'R'}",
            (0.66, 0.26, 0.72),
            bronze,
            parent=torso,
            location=(side * 0.68, -0.66, 0.72),
            rotation=(0.14, side * -0.18, side * 0.22),
            taper=(0.78, 0.85),
            bevel_width=0.028,
        )
        kit.add_box_plate(
            f"ChestGiltTrim_{'L' if side < 0 else 'R'}",
            (0.58, 0.09, 0.14),
            gilt,
            parent=torso,
            location=(side * 0.66, -0.80, 0.96),
            rotation=(0.12, side * -0.15, side * 0.22),
            taper=(0.85, 0.85),
            bevel_width=0.015,
        )
        # Three curved bronze rib-bars arching over the furnace cavity
        for r_idx in range(3):
            z_off = 0.22 + r_idx * 0.25
            kit.add_box_plate(
                f"FurnaceRib_{'L' if side < 0 else 'R'}_{r_idx}",
                (0.46, 0.11, 0.085),
                gilt if r_idx == 1 else bronze,
                parent=torso,
                location=(side * 0.36, -0.74 + r_idx * 0.02, z_off),
                rotation=(0.06, side * 0.24, side * 0.36),
                taper=(0.72, 0.82),
                bevel_width=0.012,
            )

    # 3. Massive layered Beast-Mask Pauldrons (兽首吞肩铠) & spine dorsal fins
    for side in (-1.0, 1.0):
        tag = "L" if side < 0 else "R"
        for tier in range(3):
            span = 0.82 - tier * 0.14
            kit.add_box_plate(
                f"Pauldron_{tag}_{tier}",
                (span, 0.78 - tier * 0.10, 0.26),
                bronze if tier != 1 else gilt,
                parent=torso,
                location=(side * (1.28 + tier * 0.11), -0.04, 1.08 + tier * 0.19),
                rotation=(0.05, side * (-0.34 - tier * 0.12), side * 0.08),
                taper=(0.72, 0.80),
                bevel_width=0.024,
            )
        # Swept gilt shoulder horn
        horn_Load = [
            [(side * 1.48, -0.22, 1.24), (side * 1.62, -0.06, 1.24), (side * 1.52, 0.12, 1.24)],
            [(side * 1.82, -0.30, 1.48), (side * 1.92, -0.14, 1.48), (side * 1.84, 0.02, 1.48)],
            [(side * 2.08, -0.36, 1.84), (side * 2.13, -0.28, 1.84), (side * 2.09, -0.22, 1.84)],
        ]
        kit.loft_sections(f"PauldronHorn_{tag}", horn_Load, gilt, parent=torso, bevel_width=0.01)

    # Dorsal vertebral spires along +Y back
    for i in range(5):
        z_pos = -0.55 + i * 0.42
        kit.add_box_plate(
            f"DorsalSpine_{i}",
            (0.18, 0.44 + i * 0.05, 0.24),
            gilt if i % 2 == 1 else bronze,
            parent=torso,
            location=(0.0, 0.64 + i * 0.03, z_pos),
            rotation=(-0.38, 0.0, 0.0),
            taper=(0.35, 0.45),
            bevel_width=0.015,
        )

    # 4. Shattered floating lower waist tassets & suspended abyssal stone stalactites
    for i in range(7):
        ang = (2.0 * math.pi * i) / 7.0 + 0.22
        rad = 0.56 + (i % 2) * 0.18
        kit.add_ruin_shard(
            f"LowerRuinShard_{i}",
            radius=0.22 + (i % 3) * 0.05,
            height=0.88 + (i % 2) * 0.34,
            sides=6,
            seed=i + 11,
            mat=stone if i % 2 == 0 else bronze,
            parent=torso,
            location=(rad * math.cos(ang), rad * math.sin(ang), -1.55 - (i % 3) * 0.26),
            rotation=(0.14 * math.sin(i), 0.16 * math.cos(i), ang),
        )
    # Central broken spine tail spike + glowing fissure veins
    kit.add_ruin_shard(
        "CentralAbyssTail",
        radius=0.30,
        height=1.45,
        sides=7,
        seed=99,
        mat=stone,
        parent=torso,
        location=(0.0, 0.04, -1.92),
    )
    for i in range(4):
        ang = (2.0 * math.pi * i) / 4.0 + 0.4
        kit.add_box_plate(
            f"WaistRuneVein_{i}",
            (0.07, 0.07, 0.62),
            rune_glow,
            parent=torso,
            location=(0.48 * math.cos(ang), 0.38 * math.sin(ang), -0.92),
            rotation=(0.0, 0.0, ang),
            bevel_width=0.008,
        )

    # 5. Articulated FurnaceHeart inside hollowed chest (-Y front cavity)
    heart = kit.make_pivot("FurnaceHeart", location=(0.0, -0.44, 0.54), parent=torso)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.34)
    kit.mesh_from_bmesh("FurnaceCoreGem", bm, core_glow, parent=heart, bevel_width=0.012)

    # Intersecting gilt gimbal cages around the furnace core
    for idx, rot in enumerate([(0.4, 0.2, 0.0), (-0.35, 0.5, 1.05)]):
        ring_sections = []
        steps = 16
        for s in range(steps):
            a0 = (2.0 * math.pi * s) / steps
            cx, cz = 0.45 * math.cos(a0), 0.45 * math.sin(a0)
            nx, nz = math.cos(a0), math.sin(a0)
            w = 0.036
            ring_sections.append([
                (cx - nx * w, -w, cz - nz * w),
                (cx + nx * w, -w, cz + nz * w),
                (cx + nx * w, w, cz + nz * w),
                (cx - nx * w, w, cz - nz * w),
            ])
        ring_sections.append(ring_sections[0])
        kit.loft_sections(
            f"FurnaceCage_{idx}",
            ring_sections,
            gilt,
            parent=heart,
            rotation=rot,
            cap_ends=False,
        )

    return torso, heart


def build_head_crown(torso, mats):
    bronze = mats["BossBronzeDark"]
    gilt = mats["BossBronzeGilt"]
    core_glow = mats["BossCoreGlow"]
    rune_glow = mats["BossRuneGlow"]

    head = kit.make_pivot("HeadCrown", location=(0.0, -0.14, 1.62), parent=torso)

    # Sculpted armored Nuo-mask skull
    skull_sections = [
        _octagonal_ring(0.28, 0.28, -0.22, front_flatten=0.82),
        _octagonal_ring(0.44, 0.42, 0.06, front_flatten=0.80),
        _octagonal_ring(0.48, 0.46, 0.36, front_flatten=0.78),
        _octagonal_ring(0.38, 0.38, 0.62, front_flatten=0.84),
    ]
    kit.loft_sections("HelmSkull", skull_sections, bronze, parent=head, bevel_width=0.02)

    # Fierce Taotie brow ridge & cheek fangs facing -Y
    for side in (-1.0, 1.0):
        tag = "L" if side < 0 else "R"
        kit.add_box_plate(
            f"BrowRidge_{tag}",
            (0.34, 0.16, 0.11),
            gilt,
            parent=head,
            location=(side * 0.20, -0.37, 0.34),
            rotation=(0.12, side * -0.28, side * 0.24),
            taper=(0.65, 0.8),
            bevel_width=0.012,
        )
        kit.add_box_plate(
            f"CheekGuard_{tag}",
            (0.18, 0.24, 0.36),
            bronze,
            parent=head,
            location=(side * 0.36, -0.26, 0.06),
            rotation=(0.08, side * -0.16, side * 0.15),
            taper=(0.6, 0.8),
            bevel_width=0.014,
        )
        # Twin glowing lateral eyes
        kit.add_box_plate(
            f"EyeGlow_{tag}",
            (0.16, 0.08, 0.065),
            core_glow,
            parent=head,
            location=(side * 0.18, -0.37, 0.24),
            rotation=(0.0, side * -0.22, side * 0.18),
            bevel_width=0.008,
        )

    # Forehead vertical Third Celestial Eye (天眼)
    kit.add_box_plate(
        "ThirdEyeGlow",
        (0.075, 0.09, 0.24),
        rune_glow,
        parent=head,
        location=(0.0, -0.39, 0.44),
        taper=(0.45, 0.7),
        bevel_width=0.008,
    )

    # Swept-back majestic bronze Dragon Horns (双龙巨角)
    for side in (-1.0, 1.0):
        tag = "L" if side < 0 else "R"
        horn_rings = []
        pts_curve = [
            (side * 0.36, -0.08, 0.46, 0.13),
            (side * 0.68, 0.05, 0.68, 0.11),
            (side * 0.96, 0.22, 1.02, 0.075),
            (side * 1.08, 0.32, 1.42, 0.025),
        ]
        for cx, cy, cz, r in pts_curve:
            ring = []
            for k in range(6):
                a = (2.0 * math.pi * k) / 6.0
                ring.append((cx + r * math.cos(a), cy + r * math.sin(a), cz + 0.4 * r * math.sin(a)))
            horn_rings.append(ring)
        kit.loft_sections(f"CrownHorn_{tag}", horn_rings, gilt, parent=head, bevel_width=0.008)

    # Towering shattered Tianmen Imperial Crown (冲天断冕)
    for idx, (x_off, h, tilt) in enumerate([(-0.22, 0.56, 0.16), (0.0, 0.82, 0.0), (0.22, 0.62, -0.16)]):
        kit.add_box_plate(
            f"CrownSpire_{idx}",
            (0.15, 0.10, h),
            gilt if idx == 1 else bronze,
            parent=head,
            location=(x_off, -0.06 + idx * 0.01, 0.74 + h * 0.35),
            rotation=(-0.12, tilt, 0.0),
            taper=(0.42, 0.6),
            bevel_width=0.012,
        )

    return head
```

- [ ] **Step 2: Smoke-test `boss_anatomy.py` in headless Blender 5.3.1**

Run:
```bash
/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python-expr "
import sys; sys.path.insert(0, 'scripts/blender')
import boss_kit as kit, boss_anatomy as anat
kit.init_clean_scene()
mats = kit.build_materials()
root = kit.make_pivot('BossRoot')
torso, heart = anat.build_torso_and_heart(root, mats)
head = anat.build_head_crown(torso, mats)
assert torso.name == 'TorsoCore' and heart.name == 'FurnaceHeart' and head.name == 'HeadCrown'
print('ANATOMY_OK', len(bpy.data.objects) if 'bpy' in dir() else 'verified')
"
```
Expected: Exits 0 and prints `ANATOMY_OK ...`.

---

### Task 3: 破碎浑天双星环、四臂重铠与上古兵刃法印 (`boss_arsenal.py`)

**Files:**
- Create: `scripts/blender/boss_arsenal.py`

**Interfaces:**
- Consumes: `scripts/blender/boss_kit.py`.
- Produces (`scripts/blender/boss_arsenal.py`):
  - `build_halos(root, mats) -> tuple[bpy.types.Object, bpy.types.Object]` (returns `(halo_outer, halo_inner)` named `HaloOuter` and `HaloInner` lying in the `X-Z` vertical plane behind the Boss at `Y > 0`)
  - `build_four_arms_and_weapons(torso, mats) -> dict[str, bpy.types.Object]` (returns dict with `ArmUpperL`, `ArmUpperR`, `ArmLowerL`, `ArmLowerR`, `WeaponHalberd`, `WeaponGe`, `StarSeal`)

- [ ] **Step 1: Create `scripts/blender/boss_arsenal.py`**

Create `scripts/blender/boss_arsenal.py`:

```python
import math
import boss_kit as kit


def _arc_segment(name, radius, thickness, depth, a_start, a_end, steps, mat, parent, y_pos=0.0):
    """Build a curved bronze armillary ring segment in the vertical X-Z plane."""
    sections = []
    hw, hd = thickness * 0.5, depth * 0.5
    for i in range(steps + 1):
        u = i / steps
        a = a_start + (a_end - a_start) * u
        ca, sa = math.cos(a), math.sin(a)
        r_in, r_out = radius - hw, radius + hw
        sections.append([
            (r_in * ca, y_pos - hd, r_in * sa),
            (r_out * ca, y_pos - hd, r_out * sa),
            (r_out * ca, y_pos + hd, r_out * sa),
            (r_in * ca, y_pos + hd, r_in * sa),
        ])
    return kit.loft_sections(name, sections, mat, parent=parent, cap_ends=True, closed_ring=True, bevel_width=0.014)


def build_halos(root, mats):
    bronze = mats["BossBronzeDark"]
    gilt = mats["BossBronzeGilt"]
    stone = mats["BossStoneRuins"]
    rune_glow = mats["BossRuneGlow"]
    core_glow = mats["BossCoreGlow"]

    # Outer broken celestial armillary ring (behind torso at Y = +0.78)
    halo_outer = kit.make_pivot("HaloOuter", location=(0.0, 0.78, 1.15), parent=root)
    outer_arcs = [
        (-0.32, 0.88, 14),
        (1.08, 2.06, 12),
        (2.26, 3.46, 14),
        (3.72, 4.65, 11),
        (4.92, 5.74, 10),
    ]
    for idx, (a0, a1, steps) in enumerate(outer_arcs):
        _arc_segment(f"OuterRingArc_{idx}", 2.86, 0.24, 0.16, a0, a1, steps, bronze, halo_outer)
        _arc_segment(f"OuterGiltTrim_{idx}", 3.02, 0.06, 0.20, a0 + 0.04, a1 - 0.04, max(4, steps - 2), gilt, halo_outer)
        mid = 0.5 * (a0 + a1)
        # Inset glowing celestial rune tablet on each broken arc
        kit.add_box_plate(
            f"OuterRuneTablet_{idx}",
            (0.14, 0.21, 0.34),
            rune_glow,
            parent=halo_outer,
            location=(2.86 * math.cos(mid), 0.0, 2.86 * math.sin(mid)),
            rotation=(0.0, -mid + math.pi * 0.5, 0.0),
            bevel_width=0.01,
        )

    # Floating broken stone & sundial teeth orbiting outer ring
    for i in range(12):
        a = (2.0 * math.pi * i) / 12.0 + 0.13
        kit.add_box_plate(
            f"OuterSpokeTooth_{i}",
            (0.10, 0.12, 0.42 if i % 2 == 0 else 0.28),
            gilt if i % 3 == 0 else stone,
            parent=halo_outer,
            location=(3.24 * math.cos(a), 0.0, 3.24 * math.sin(a)),
            rotation=(0.0, -a + math.pi * 0.5, 0.0),
            taper=(0.35, 0.6),
            bevel_width=0.01,
        )

    # Inner counter-rotating 8-blade Bagua sword wheel (Y = +0.52)
    halo_inner = kit.make_pivot("HaloInner", location=(0.0, 0.52, 1.15), parent=root)
    for idx in range(4):
        a0 = idx * (math.pi * 0.5) + 0.09
        a1 = a0 + math.pi * 0.38
        _arc_segment(f"InnerWheelArc_{idx}", 1.96, 0.13, 0.11, a0, a1, 9, gilt, halo_inner)

    for i in range(8):
        a = (2.0 * math.pi * i) / 8.0
        kit.add_box_plate(
            f"InnerSwordSpoke_{i}",
            (0.13, 0.08, 0.64),
            bronze if i % 2 else gilt,
            parent=halo_inner,
            location=(2.18 * math.cos(a), 0.0, 2.18 * math.sin(a)),
            rotation=(0.0, -a + math.pi * 0.5, 0.0),
            taper=(0.18, 0.45),
            bevel_width=0.008,
        )
        kit.add_box_plate(
            f"InnerNodeGem_{i}",
            (0.09, 0.13, 0.14),
            core_glow if i % 2 == 0 else rune_glow,
            parent=halo_inner,
            location=(1.96 * math.cos(a), 0.0, 1.96 * math.sin(a)),
            rotation=(0.0, -a + math.pi * 0.5, 0.0),
            bevel_width=0.008,
        )

    return halo_outer, halo_inner


def _build_arm_limb(pivot, tag, scale, bronze, gilt, rune_glow):
    side = -1.0 if "L" in tag else 1.0
    # Upper humerus armor
    kit.add_box_plate(
        f"{tag}_Upper",
        (0.34 * scale, 0.34 * scale, 0.86 * scale),
        bronze,
        parent=pivot,
        location=(side * 0.18 * scale, -0.06 * scale, -0.36 * scale),
        rotation=(0.24, side * -0.22, 0.0),
        taper=(0.80, 0.82),
        bevel_width=0.02 * scale,
    )
    # Ornate elbow guard
    kit.add_box_plate(
        f"{tag}_Elbow",
        (0.40 * scale, 0.40 * scale, 0.24 * scale),
        gilt,
        parent=pivot,
        location=(side * 0.34 * scale, -0.24 * scale, -0.82 * scale),
        rotation=(0.35, side * -0.18, 0.0),
        taper=(0.70, 0.75),
        bevel_width=0.016 * scale,
    )
    # Forearm vambrace reaching forward (-Y)
    kit.add_box_plate(
        f"{tag}_Vambrace",
        (0.32 * scale, 0.88 * scale, 0.32 * scale),
        bronze,
        parent=pivot,
        location=(side * 0.38 * scale, -0.68 * scale, -1.04 * scale),
        rotation=(0.22, 0.0, side * -0.12),
        taper=(0.76, 0.78),
        bevel_width=0.018 * scale,
    )
    kit.add_box_plate(
        f"{tag}_VambraceRune",
        (0.08 * scale, 0.56 * scale, 0.08 * scale),
        rune_glow,
        parent=pivot,
        location=(side * 0.52 * scale, -0.68 * scale, -1.02 * scale),
        rotation=(0.22, 0.0, side * -0.12),
        bevel_width=0.008 * scale,
    )
    # Armored gauntlet fist
    kit.add_box_plate(
        f"{tag}_Gauntlet",
        (0.36 * scale, 0.36 * scale, 0.34 * scale),
        gilt,
        parent=pivot,
        location=(side * 0.32 * scale, -1.18 * scale, -1.14 * scale),
        bevel_width=0.02 * scale,
    )


def build_four_arms_and_weapons(torso, mats):
    bronze = mats["BossBronzeDark"]
    gilt = mats["BossBronzeGilt"]
    stone = mats["BossStoneRuins"]
    core_glow = mats["BossCoreGlow"]
    rune_glow = mats["BossRuneGlow"]

    arm_ul = kit.make_pivot("ArmUpperL", location=(-1.38, -0.05, 1.02), rotation=(0.12, 0.28, -0.16), parent=torso)
    arm_ur = kit.make_pivot("ArmUpperR", location=(1.38, -0.05, 1.02), rotation=(0.12, -0.28, 0.16), parent=torso)
    arm_ll = kit.make_pivot("ArmLowerL", location=(-0.98, -0.18, 0.18), rotation=(-0.18, 0.18, 0.22), parent=torso)
    arm_lr = kit.make_pivot("ArmLowerR", location=(0.98, -0.18, 0.18), rotation=(-0.18, -0.18, -0.22), parent=torso)

    _build_arm_limb(arm_ul, "ArmUpperL", 1.05, bronze, gilt, rune_glow)
    _build_arm_limb(arm_ur, "ArmUpperR", 1.05, bronze, gilt, rune_glow)
    _build_arm_limb(arm_ll, "ArmLowerL", 0.82, bronze, gilt, rune_glow)
    _build_arm_limb(arm_lr, "ArmLowerR", 0.82, bronze, gilt, rune_glow)

    # Upper Right Weapon: 太古方天断戟 (WeaponHalberd)
    halberd = kit.make_pivot("WeaponHalberd", location=(0.34, -1.22, -1.14), rotation=(0.18, -0.14, 0.06), parent=arm_ur)
    kit.add_box_plate("HalberdShaft", (0.11, 0.11, 4.45), bronze, parent=halberd, location=(0.0, 0.0, 0.55), bevel_width=0.012)
    kit.add_box_plate("HalberdCollar", (0.26, 0.24, 0.34), gilt, parent=halberd, location=(0.0, 0.0, 2.02), bevel_width=0.016)
    kit.add_box_plate("HalberdSpearTip", (0.22, 0.08, 0.96), gilt, parent=halberd, location=(0.0, 0.0, 2.66), taper=(0.12, 0.35), bevel_width=0.01)
    # Crescent moon side-blade + molten fracture edge
    kit.add_box_plate(
        "HalberdCrescentBlade",
        (0.68, 0.07, 1.32),
        bronze,
        parent=halberd,
        location=(0.44, 0.0, 2.06),
        rotation=(0.0, 0.12, 0.0),
        taper=(0.55, 0.7),
        bevel_width=0.012,
    )
    kit.add_box_plate(
        "HalberdMoltenEdge",
        (0.12, 0.09, 1.24),
        core_glow,
        parent=halberd,
        location=(0.76, 0.0, 2.06),
        rotation=(0.0, 0.12, 0.0),
        taper=(0.4, 0.6),
        bevel_width=0.008,
    )

    # Upper Left Weapon: 镇渊断戈 (WeaponGe)
    ge = kit.make_pivot("WeaponGe", location=(-0.34, -1.22, -1.14), rotation=(0.22, 0.18, -0.08), parent=arm_ul)
    kit.add_box_plate("GeShaft", (0.11, 0.11, 3.95), bronze, parent=ge, location=(0.0, 0.0, 0.42), bevel_width=0.012)
    kit.add_box_plate("GeCrossBeak", (0.98, 0.08, 0.32), gilt, parent=ge, location=(-0.46, 0.0, 1.92), rotation=(0.0, -0.22, 0.0), taper=(0.25, 0.5), bevel_width=0.01)
    kit.add_box_plate("GeGlowEdge", (0.86, 0.09, 0.09), core_glow, parent=ge, location=(-0.48, 0.0, 1.76), rotation=(0.0, -0.22, 0.0), bevel_width=0.008)

    # Lower Arms Centered Relic: 悬浮镇星巨印 (StarSeal, child of TorsoCore poised before lower palms)
    seal = kit.make_pivot("StarSeal", location=(0.0, -1.42, -0.52), rotation=(0.25, 0.0, 0.785), parent=torso)
    kit.add_box_plate("SealBaseBlock", (0.76, 0.76, 0.46), bronze, parent=seal, bevel_width=0.026)
    kit.add_box_plate("SealGiltRim", (0.84, 0.84, 0.12), gilt, parent=seal, location=(0.0, 0.0, -0.14), bevel_width=0.016)
    kit.add_box_plate("SealDragonKnob", (0.36, 0.36, 0.34), gilt, parent=seal, location=(0.0, 0.0, 0.36), taper=(0.62, 0.62), bevel_width=0.018)
    kit.add_box_plate("SealBottomStamp", (0.62, 0.62, 0.08), rune_glow, parent=seal, location=(0.0, 0.0, -0.24), bevel_width=0.01)
    for k in range(4):
        ang = k * math.pi * 0.5
        kit.add_ruin_shard(
            f"SealOrbitShard_{k}",
            radius=0.09,
            height=0.28,
            sides=5,
            seed=30 + k,
            mat=stone,
            parent=seal,
            location=(0.68 * math.cos(ang), 0.68 * math.sin(ang), 0.0),
        )

    return {
        "ArmUpperL": arm_ul,
        "ArmUpperR": arm_ur,
        "ArmLowerL": arm_ll,
        "ArmLowerR": arm_lr,
        "WeaponHalberd": halberd,
        "WeaponGe": ge,
        "StarSeal": seal,
    }
```

- [ ] **Step 2: Smoke-test `boss_arsenal.py` in headless Blender 5.3.1**

Run:
```bash
/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python-expr "
import sys; sys.path.insert(0, 'scripts/blender')
import boss_kit as kit, boss_anatomy as anat, boss_arsenal as ars
kit.init_clean_scene()
mats = kit.build_materials()
root = kit.make_pivot('BossRoot')
torso, _ = anat.build_torso_and_heart(root, mats)
ho, hi = ars.build_halos(root, mats)
gear = ars.build_four_arms_and_weapons(torso, mats)
assert ho.name == 'HaloOuter' and hi.name == 'HaloInner' and 'StarSeal' in gear
print('ARSENAL_OK', sorted(gear.keys()))
"
```
Expected: Exits 0 and prints `ARSENAL_OK ['ArmLowerL', 'ArmLowerR', 'ArmUpperL', 'ArmUpperR', 'StarSeal', 'WeaponGe', 'WeaponHalberd']`.

---

### Task 4: Blender 总装配、`.blend`/`.glb` 导出、三机位渲染与 `npm run boss:build`

**Files:**
- Create: `scripts/blender/build_boss.py`
- Create: `scripts/build-boss.mjs`
- Modify: `package.json`

**Interfaces:**
- Consumes: `scripts/blender/boss_kit.py`, `scripts/blender/boss_anatomy.py`, `scripts/blender/boss_arsenal.py`.
- Produces:
  - `art-src/boss/bronze-sentinel.blend`
  - `art-src/boss/renders/front.png`, `art-src/boss/renders/three_quarter.png`, `art-src/boss/renders/low_hero.png`
  - `public/models/boss-sentinel.glb` (`<= 650 KB`)
  - `npm run boss:build` CLI command

- [ ] **Step 1: Create `scripts/blender/build_boss.py` to assemble, audit, export `.blend` + `.glb`, and render studio views**

Create `scripts/blender/build_boss.py`:

```python
import json
import math
import os
import sys
import bpy
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import boss_kit as kit
import boss_anatomy as anat
import boss_arsenal as ars

REQUIRED_NODES = [
    "BossRoot",
    "TorsoCore",
    "FurnaceHeart",
    "HeadCrown",
    "HaloOuter",
    "HaloInner",
    "ArmUpperL",
    "ArmUpperR",
    "ArmLowerL",
    "ArmLowerR",
    "WeaponHalberd",
    "WeaponGe",
    "StarSeal",
]


def parse_cli_args():
    argv = sys.argv
    extra = argv[argv.index("--") + 1 :] if "--" in argv else []
    out_glb = extra[0] if len(extra) > 0 else "public/models/boss-sentinel.glb"
    out_blend = extra[1] if len(extra) > 1 else "art-src/boss/bronze-sentinel.blend"
    render_dir = extra[2] if len(extra) > 2 else "art-src/boss/renders"
    return os.path.abspath(out_glb), os.path.abspath(out_blend), os.path.abspath(render_dir)


def audit_hierarchy_and_geometry():
    for name in REQUIRED_NODES:
        if bpy.data.objects.get(name) is None:
            raise RuntimeError(f"Missing required pivot node: {name}")

    tri_count = 0
    min_v = Vector((1e9, 1e9, 1e9))
    max_v = Vector((-1e9, -1e9, -1e9))

    bpy.context.view_layer.update()
    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        mesh = obj.data
        mesh.calc_loop_triangles()
        tri_count += len(mesh.loop_triangles)
        for v in mesh.vertices:
            world = obj.matrix_world @ v.co
            if not all(math.isfinite(c) for c in world):
                raise RuntimeError(f"Non-finite vertex in {obj.name}")
            min_v.x = min(min_v.x, world.x)
            min_v.y = min(min_v.y, world.y)
            min_v.z = min(min_v.z, world.z)
            max_v.x = max(max_v.x, world.x)
            max_v.y = max(max_v.y, world.y)
            max_v.z = max(max_v.z, world.z)

    if not (2000 <= tri_count <= 55000):
        raise RuntimeError(f"Triangle count {tri_count} outside target budget [2000, 55000]")

    size = max_v - min_v
    return {
        "triangles": tri_count,
        "mesh_objects": sum(1 for o in bpy.data.objects if o.type == "MESH"),
        "bounds_size": [round(size.x, 3), round(size.y, 3), round(size.z, 3)],
    }


def render_studio_previews(scene, render_dir):
    os.makedirs(render_dir, exist_ok=True)
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 960
    scene.render.image_settings.file_format = "PNG"

    world = bpy.data.worlds.new("BossStudioWorld")
    scene.world = world
    if not world.node_tree:
        world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.012, 0.026, 0.048, 1.0)
        bg.inputs[1].default_value = 1.1

    lights = []
    specs = [
        ("KeyWarm", "AREA", (4.8, -6.5, 5.4), (240.0, (1.0, 0.86, 0.66)), 4.0),
        ("RimCyan", "AREA", (-5.5, 4.8, 4.2), (320.0, (0.28, 0.88, 1.0)), 4.5),
        ("CoreFill", "POINT", (0.0, -2.4, 1.1), (45.0, (1.0, 0.56, 0.18)), 0.5),
    ]
    target = bpy.data.objects.get("TorsoCore")
    for lname, ltype, loc, (energy, color), lsize in specs:
        ldata = bpy.data.lights.new(lname, type=ltype)
        ldata.energy = energy
        ldata.color = color
        if ltype == "AREA":
            ldata.size = lsize
        lobj = bpy.data.objects.new(lname, ldata)
        lobj.location = Vector(loc)
        scene.collection.objects.link(lobj)
        track = lobj.constraints.new(type="TRACK_TO")
        track.target = target
        track.track_axis = "TRACK_NEGATIVE_Z"
        track.up_axis = "UP_Y"
        lights.append(lobj)

    cam_data = bpy.data.cameras.new("StudioCam")
    cam_data.lens = 42
    cam = bpy.data.objects.new("StudioCam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam

    aim = kit.make_pivot("_StudioAim", location=(0.0, 0.0, 1.05))
    cam_track = cam.constraints.new(type="TRACK_TO")
    cam_track.target = aim
    cam_track.track_axis = "TRACK_NEGATIVE_Z"
    cam_track.up_axis = "UP_Y"

    views = [
        ("front.png", (0.0, -9.6, 1.35)),
        ("three_quarter.png", (5.8, -7.8, 2.25)),
        ("low_hero.png", (-3.2, -7.2, -0.85)),
    ]
    for filename, pos in views:
        cam.location = Vector(pos)
        bpy.context.view_layer.update()
        scene.render.filepath = os.path.join(render_dir, filename)
        bpy.ops.render.render(write_still=True)

    # Remove studio helper objects before saving clean game asset if needed
    for helper in [cam, aim, *lights]:
        bpy.data.objects.remove(helper, do_unlink=True)


def main():
    out_glb, out_blend, render_dir = parse_cli_args()
    scene = kit.init_clean_scene()
    mats = kit.build_materials()

    root = kit.make_pivot("BossRoot", location=(0.0, 0.0, 0.0))
    torso, _ = anat.build_torso_and_heart(root, mats)
    anat.build_head_crown(torso, mats)
    ars.build_halos(root, mats)
    ars.build_four_arms_and_weapons(torso, mats)

    stats = audit_hierarchy_and_geometry()

    # Export clean runtime GLB (no studio lights/cameras)
    os.makedirs(os.path.dirname(out_glb), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_normals=True,
        export_cameras=False,
        export_lights=False,
    )

    # Save editable .blend and render 3 studio beauty shots
    os.makedirs(os.path.dirname(out_blend), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=out_blend)
    render_studio_previews(scene, render_dir)

    print("BOSS_BUILD_STATS:" + json.dumps(stats))


if __name__ == "__main__":
    main()
```

- [ ] **Step 2: Create `scripts/build-boss.mjs` and wire `"boss:build"` in `package.json`**

Create `scripts/build-boss.mjs`:

```js
import { strict as assert } from 'node:assert'
import { spawnSync } from 'node:child_process'
import { readFile, stat } from 'node:fs/promises'
import { resolve } from 'node:path'

const BLENDER = process.env.BLENDER_BIN || '/Applications/Blender.app/Contents/MacOS/Blender'
const GLB_PATH = resolve('public/models/boss-sentinel.glb')
const BLEND_PATH = resolve('art-src/boss/bronze-sentinel.blend')
const RENDER_DIR = resolve('art-src/boss/renders')

const run = spawnSync(
  BLENDER,
  ['--background', '--factory-startup', '--python', resolve('scripts/blender/build_boss.py'), '--', GLB_PATH, BLEND_PATH, RENDER_DIR],
  { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 }
)

if (run.status !== 0) {
  console.error(run.stdout)
  console.error(run.stderr)
  process.exit(run.status || 1)
}

const statsLine = run.stdout.split('\n').find(line => line.startsWith('BOSS_BUILD_STATS:'))
assert.ok(statsLine, 'Blender build did not emit BOSS_BUILD_STATS')
const stats = JSON.parse(statsLine.slice('BOSS_BUILD_STATS:'.length))

const glb = await readFile(GLB_PATH)
assert.equal(glb.toString('ascii', 0, 4), 'glTF', 'Invalid GLB magic header')
assert.equal(glb.readUInt32LE(4), 2, 'Expected glTF 2.0 binary')
assert.ok(glb.length <= 650 * 1024, `GLB exceeds 650 KB budget: ${(glb.length / 1024).toFixed(1)} KB`)

const jsonLen = glb.readUInt32LE(12)
const gltfJson = JSON.parse(glb.toString('utf8', 20, 20 + jsonLen))
const nodeNames = new Set((gltfJson.nodes || []).map(n => n.name))
for (const name of ['BossRoot', 'TorsoCore', 'FurnaceHeart', 'HeadCrown', 'HaloOuter', 'HaloInner', 'ArmUpperL', 'ArmUpperR', 'ArmLowerL', 'ArmLowerR', 'StarSeal']) {
  assert.ok(nodeNames.has(name), `Exported GLB missing pivot node: ${name}`)
}

const blendStat = await stat(BLEND_PATH)
assert.ok(blendStat.size > 0, 'Saved .blend file is empty')

console.log(
  `Built Boss Sentinel: ${(glb.length / 1024).toFixed(1)} KB GLB, ${stats.triangles} tris, ` +
  `bounds=${stats.bounds_size.join('x')}m, renders -> art-src/boss/renders/`
)
```

Modify `package.json` `"scripts"` to add `"boss:build"`:

```json
    "audio:build": "node scripts/audio/build-audio.mjs",
    "icons:build": "node scripts/generate-icons.mjs",
    "boss:build": "node scripts/build-boss.mjs"
```

- [ ] **Step 3: Execute `boss:build` and visually inspect the 3 rendered PNGs**

Run:
```bash
/Users/liuyan/.nvm/versions/node/v22.23.2/bin/node scripts/build-boss.mjs
ls -lh public/models/boss-sentinel.glb art-src/boss/bronze-sentinel.blend art-src/boss/renders/
```
Expected: Exits 0, prints GLB size `<= 650 KB`, and writes `front.png`, `three_quarter.png`, and `low_hero.png` for visual review.

---

### Task 5: Three.js 运行时加载/姿态控制器 (`src/bossModel.js`)、离线单文件支持与单元测试

**Files:**
- Create: `src/bossModel.js`
- Modify: `scripts/offline.mjs`
- Modify: `scripts/check-offline.mjs`
- Create: `tests/bossModel.test.js`

**Interfaces:**
- Consumes: `public/models/boss-sentinel.glb`, `three`, `three/addons/loaders/GLTFLoader.js`.
- Produces (`src/bossModel.js`):
  - `export const BOSS_PIVOTS`: frozen array of required pivot names
  - `export const BOSS_PHASES`: `{ GUARDIAN: 0, BERSERK: 1 }`
  - `export function createBossAnimator(gltfRoot)`: wraps a parsed `THREE.Object3D`, indexes pivot nodes & emissive materials, returns `{ root, nodes, materials, setPhase(phase), update(t, charge = 0, strike = 0) }`
  - `export function parseBossGlb(arrayBuffer): Promise<ReturnType<typeof createBossAnimator>>`
  - `export function loadBossModel(url = './models/boss-sentinel.glb', doc = globalThis.document): Promise<ReturnType<typeof createBossAnimator>>`

- [ ] **Step 1: Write the failing unit test `tests/bossModel.test.js`**

Create `tests/bossModel.test.js`:

```js
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { Box3, Vector3 } from 'three'
import { BOSS_PHASES, BOSS_PIVOTS, loadBossModel, parseBossGlb } from '../src/bossModel.js'

const GLB_FILE = resolve('public/models/boss-sentinel.glb')

test('boss-sentinel.glb parses in Three.js with complete pivots, 5 PBR materials, finite geometry, and colossus bounds', async () => {
  const bytes = await readFile(GLB_FILE)
  assert.ok(bytes.byteLength > 1024 && bytes.byteLength <= 650 * 1024)
  const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)

  const boss = await parseBossGlb(arrayBuffer)
  for (const name of BOSS_PIVOTS) {
    assert.ok(boss.nodes[name], `missing pivot node in parsed scene: ${name}`)
  }
  for (const matName of ['BossBronzeDark', 'BossBronzeGilt', 'BossStoneRuins', 'BossCoreGlow', 'BossRuneGlow']) {
    assert.ok(boss.materials[matName], `missing PBR material: ${matName}`)
  }

  let meshCount = 0
  boss.root.updateMatrixWorld(true)
  boss.root.traverse(node => {
    assert.ok(node.matrixWorld.elements.every(Number.isFinite))
    if (!node.isMesh) return
    meshCount++
    const pos = node.geometry.attributes.position
    const norm = node.geometry.attributes.normal
    assert.ok(pos && pos.count >= 4 && pos.array.every(Number.isFinite))
    assert.ok(norm && norm.array.every(Number.isFinite))
  })
  assert.ok(meshCount >= 20, `expected sculpted multi-part assembly, got ${meshCount} meshes`)

  const box = new Box3().setFromObject(boss.root)
  const size = box.getSize(new Vector3())
  assert.ok(size.x > 4.5 && size.x < 9.0, `unexpected width ${size.x}`)
  assert.ok(size.y > 4.5 && size.y < 9.5, `unexpected height ${size.y}`)
})

test('boss animator articulates halos, furnace heart, four arms, and phase 1/2 aura colors cleanly', async () => {
  const bytes = await readFile(GLB_FILE)
  const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
  const boss = await parseBossGlb(arrayBuffer)

  const outer0 = boss.nodes.HaloOuter.rotation.z
  const inner0 = boss.nodes.HaloInner.rotation.z
  const armR0 = boss.nodes.ArmUpperR.rotation.x

  boss.update(2.4, 0.85, 0)
  assert.notEqual(boss.nodes.HaloOuter.rotation.z, outer0)
  assert.notEqual(boss.nodes.HaloInner.rotation.z, inner0)
  assert.ok(Math.sign(boss.nodes.HaloOuter.rotation.z - outer0) !== Math.sign(boss.nodes.HaloInner.rotation.z - inner0))
  const chargedArmR = boss.nodes.ArmUpperR.rotation.x
  assert.notEqual(chargedArmR, armR0)

  boss.update(2.6, 0, 1.0)
  assert.notEqual(boss.nodes.ArmUpperR.rotation.x, chargedArmR)
  boss.root.updateMatrixWorld(true)
  boss.root.traverse(node => assert.ok(node.matrixWorld.elements.every(Number.isFinite)))

  // Phase color toggle: GUARDIAN (jade-gold) -> BERSERK (crimson-magma)
  boss.setPhase(BOSS_PHASES.GUARDIAN)
  const guardianRuneG = boss.materials.BossRuneGlow.emissive.g
  boss.setPhase(BOSS_PHASES.BERSERK)
  assert.ok(boss.materials.BossRuneGlow.emissive.r > boss.materials.BossRuneGlow.emissive.g)
  assert.ok(boss.materials.BossRuneGlow.emissive.g < guardianRuneG)

  // Verify offline base64 bundle loading path without network fetch
  const fakeDoc = {
    getElementById(id) {
      if (id !== 'offline-models') return null
      return { textContent: JSON.stringify({ 'boss-sentinel.glb': bytes.toString('base64') }) }
    }
  }
  const offlineBoss = await loadBossModel('./models/boss-sentinel.glb', fakeDoc)
  assert.ok(offlineBoss.nodes.BossRoot)
})
```

- [ ] **Step 2: Run `tests/bossModel.test.js` to verify it fails before `src/bossModel.js` exists**

Run:
```bash
/Users/liuyan/.nvm/versions/node/v22.23.2/bin/node --test tests/bossModel.test.js
```
Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `../src/bossModel.js`.

- [ ] **Step 3: Implement `src/bossModel.js` and update `scripts/offline.mjs` + `scripts/check-offline.mjs`**

Create `src/bossModel.js`:

```js
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

export const BOSS_PIVOTS = Object.freeze([
  'BossRoot',
  'TorsoCore',
  'FurnaceHeart',
  'HeadCrown',
  'HaloOuter',
  'HaloInner',
  'ArmUpperL',
  'ArmUpperR',
  'ArmLowerL',
  'ArmLowerR',
  'WeaponHalberd',
  'WeaponGe',
  'StarSeal'
])

export const BOSS_PHASES = Object.freeze({
  GUARDIAN: 0,
  BERSERK: 1
})

function decodeBase64ToArrayBuffer(b64) {
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(b64, 'base64')
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
  }
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out.buffer
}

export function createBossAnimator(gltfScene) {
  const root = new THREE.Group()
  root.name = '镇路太古战傀'
  root.add(gltfScene)

  const nodes = {}
  const materials = {}
  gltfScene.traverse(obj => {
    if (obj.name && !nodes[obj.name]) nodes[obj.name] = obj
    if (obj.isMesh && obj.material) {
      const list = Array.isArray(obj.material) ? obj.material : [obj.material]
      for (const mat of list) {
        if (mat.name && !materials[mat.name]) materials[mat.name] = mat
      }
    }
  })

  // Capture rest transforms so procedural animation offsets remain drift-free.
  const rest = {}
  for (const name of BOSS_PIVOTS) {
    const n = nodes[name]
    if (n) {
      rest[name] = {
        pos: n.position.clone(),
        rot: n.rotation.clone()
      }
    }
  }

  let phase = BOSS_PHASES.GUARDIAN

  function setPhase(nextPhase) {
    phase = nextPhase === BOSS_PHASES.BERSERK ? BOSS_PHASES.BERSERK : BOSS_PHASES.GUARDIAN
    const core = materials.BossCoreGlow
    const rune = materials.BossRuneGlow
    if (phase === BOSS_PHASES.BERSERK) {
      core?.emissive?.setRGB(1.0, 0.22, 0.06)
      if (core) core.emissiveIntensity = 11.5
      rune?.emissive?.setRGB(1.0, 0.34, 0.12)
      if (rune) rune.emissiveIntensity = 7.2
    } else {
      core?.emissive?.setRGB(1.0, 0.58, 0.16)
      if (core) core.emissiveIntensity = 8.5
      rune?.emissive?.setRGB(0.24, 0.92, 0.78)
      if (rune) rune.emissiveIntensity = 5.2
    }
  }

  setPhase(BOSS_PHASES.GUARDIAN)

  function update(t, charge = 0, strike = 0) {
    const rage = phase === BOSS_PHASES.BERSERK ? 1.38 : 1.0
    const w = t * rage

    if (nodes.TorsoCore) {
      const r = rest.TorsoCore
      nodes.TorsoCore.position.set(
        r.pos.x + 0.06 * Math.sin(w * 1.4),
        r.pos.y + 0.14 * Math.sin(w * 2.1),
        r.pos.z - 0.24 * charge + 0.36 * strike
      )
      nodes.TorsoCore.rotation.set(
        r.rot.x - 0.12 * charge + 0.22 * strike + 0.04 * Math.cos(w * 1.8),
        r.rot.y + 0.07 * Math.sin(w * 1.1),
        r.rot.z + 0.03 * Math.sin(w * 1.6)
      )
    }

    if (nodes.FurnaceHeart) {
      nodes.FurnaceHeart.rotation.set(w * 1.9, w * 2.7 + charge * 2.2, w * 1.3)
      const pulse = 1 + 0.11 * Math.sin(w * 7.5) + 0.28 * charge + 0.16 * strike
      nodes.FurnaceHeart.scale.setScalar(pulse)
    }

    if (nodes.HeadCrown && rest.HeadCrown) {
      const r = rest.HeadCrown
      nodes.HeadCrown.rotation.set(
        r.rot.x - 0.14 * charge + 0.12 * strike + 0.05 * Math.sin(w * 2.0),
        r.rot.y + 0.08 * Math.sin(w * 1.3),
        r.rot.z
      )
    }

    if (nodes.HaloOuter && rest.HaloOuter) {
      nodes.HaloOuter.rotation.z = rest.HaloOuter.rot.z + w * 0.34 + charge * 0.55
    }
    if (nodes.HaloInner && rest.HaloInner) {
      nodes.HaloInner.rotation.z = rest.HaloInner.rot.z - w * 0.68 - charge * 1.15 + strike * 0.8
    }

    for (const [key, s] of [['ArmUpperL', -1], ['ArmUpperR', 1]]) {
      const n = nodes[key], r = rest[key]
      if (!n || !r) continue
      n.rotation.set(
        r.rot.x - 0.52 * charge + 0.88 * strike + 0.07 * Math.sin(w * 2.2 + s),
        r.rot.y + s * (0.24 * charge - 0.32 * strike),
        r.rot.z + s * (0.18 * charge - 0.26 * strike)
      )
    }

    for (const [key, s] of [['ArmLowerL', -1], ['ArmLowerR', 1]]) {
      const n = nodes[key], r = rest[key]
      if (!n || !r) continue
      n.rotation.set(
        r.rot.x + 0.26 * charge - 0.44 * strike + 0.06 * Math.cos(w * 2.5 + s),
        r.rot.y - s * (0.18 * charge - 0.28 * strike),
        r.rot.z
      )
    }

    if (nodes.StarSeal && rest.StarSeal) {
      const r = rest.StarSeal
      nodes.StarSeal.position.set(
        r.pos.x,
        r.pos.y + 0.08 * Math.sin(w * 3.2) + 0.18 * charge,
        r.pos.z - 0.22 * charge + 0.85 * strike
      )
      nodes.StarSeal.rotation.y = r.rot.y + w * 1.5 + charge * 2.4
      nodes.StarSeal.scale.setScalar(1 + 0.22 * charge + 0.15 * strike)
    }
  }

  return { root, nodes, materials, setPhase, update }
}

export function parseBossGlb(arrayBuffer) {
  const loader = new GLTFLoader()
  return new Promise((resolve, reject) => {
    loader.parse(arrayBuffer, '', gltf => resolve(createBossAnimator(gltf.scene)), reject)
  })
}

export async function loadBossModel(url = './models/boss-sentinel.glb', doc = globalThis.document) {
  const fileName = url.split('/').pop()
  const offlineEl = doc?.getElementById?.('offline-models')
  if (offlineEl?.textContent) {
    const map = JSON.parse(offlineEl.textContent)
    if (map[fileName]) {
      return parseBossGlb(decodeBase64ToArrayBuffer(map[fileName]))
    }
  }
  const res = await globalThis.fetch(url)
  if (!res.ok) throw new Error(`Failed to load boss model ${url}: ${res.status}`)
  return parseBossGlb(await res.arrayBuffer())
}
```

Modify `scripts/offline.mjs` right before `bundle = bundle.replace('</body>', ...)` to also embed `dist/models/*.glb`:

```js
const modelsDir = resolve(dir, 'models')
let modelTag = ''
try {
  const modelFiles = (await readdir(modelsDir)).filter(f => f.endsWith('.glb')).sort()
  if (modelFiles.length) {
    const modelMap = {}
    for (const file of modelFiles) {
      const data = await readFile(resolve(modelsDir, file))
      modelMap[file] = data.toString('base64')
    }
    modelTag = '<script id="offline-models" type="application/json">' + JSON.stringify(modelMap) + '</script>'
  }
} catch {}
bundle = bundle.replace('</body>', () => audioTag + modelTag + '</body>')
```

Modify `scripts/check-offline.mjs` to strip `#offline-models` when scanning `documentOnly` and verify byte-exact round-trip of `dist/models/*.glb`:

```js
const modelMatch = html.match(/<script id="offline-models" type="application\/json">([\s\S]*?)<\/script>/)
assert.ok(modelMatch, 'Embedded offline models bundle is missing')
const embeddedModels = JSON.parse(modelMatch[1])
const diskModels = (await readdir(resolve(dir, 'models'))).filter(f => f.endsWith('.glb')).sort()
assert.ok(diskModels.includes('boss-sentinel.glb'), 'Missing boss-sentinel.glb in dist/models')
assert.deepEqual(Object.keys(embeddedModels).sort(), diskModels, 'Embedded models keys do not match dist/models')
for (const file of diskModels) {
  const expectedBytes = await readFile(resolve(dir, 'models', file))
  const actualBytes = Buffer.from(embeddedModels[file], 'base64')
  assert.ok(actualBytes.equals(expectedBytes), 'Embedded model mismatch for ' + file)
}

const documentOnly=html.replace(script[0],'').replace(style[0],'').replace(audioMatch[0],'').replace(modelMatch[0],'')
```

- [ ] **Step 4: Run full unit test suite and full production + offline build**

Run:
```bash
/Users/liuyan/.nvm/versions/node/v22.23.2/bin/node --test
/Users/liuyan/.nvm/versions/node/v22.23.2/bin/node ./node_modules/vite/bin/vite.js build --base=./ && /Users/liuyan/.nvm/versions/node/v22.23.2/bin/node scripts/optimize-art.mjs && /Users/liuyan/.nvm/versions/node/v22.23.2/bin/node scripts/generate-sw.mjs && /Users/liuyan/.nvm/versions/node/v22.23.2/bin/node scripts/offline.mjs && /Users/liuyan/.nvm/versions/node/v22.23.2/bin/node scripts/check-offline.mjs
```
Expected: All tests pass (0 failures) and full build + `check-offline.mjs` exits 0.
