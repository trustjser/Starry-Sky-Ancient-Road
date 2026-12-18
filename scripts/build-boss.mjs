import { strict as assert } from 'node:assert'
import { spawnSync } from 'node:child_process'
import { readFile, stat } from 'node:fs/promises'
import { resolve } from 'node:path'

const BLENDER = process.env.BLENDER_BIN || '/Applications/Blender.app/Contents/MacOS/Blender'
const GLB_PATH = resolve('public/models/boss-sentinel.glb')
const BLEND_PATH = resolve('art-src/boss/bronze-sentinel.blend')
const RENDER_DIR = resolve('art-src/boss/renders')

const REQUIRED_NODES = [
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
  'StarSeal',
]

const REQUIRED_MATERIALS = [
  'BossBronzeDark',
  'BossBronzeGilt',
  'BossStoneRuins',
  'BossCoreGlow',
  'BossRuneGlow',
]

const REQUIRED_RENDERS = ['front.png', 'three_quarter.png', 'low_hero.png']

const run = spawnSync(
  BLENDER,
  ['--background', '--factory-startup', '--python', resolve('scripts/blender/build_boss.py'), '--', GLB_PATH, BLEND_PATH, RENDER_DIR],
  { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024, env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } }
)

if (run.status !== 0) {
  if (run.error) console.error(run.error.message)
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
assert.equal(glb.readUInt32LE(8), glb.length, 'GLB header length mismatch')
assert.equal(glb.readUInt32LE(16), 0x4e4f534a, 'Expected JSON chunk in GLB')
assert.ok(glb.length <= 650 * 1024, `GLB exceeds 650 KB budget: ${(glb.length / 1024).toFixed(1)} KB`)

const jsonLen = glb.readUInt32LE(12)
const gltfJson = JSON.parse(glb.toString('utf8', 20, 20 + jsonLen))

const nodeNames = new Set((gltfJson.nodes || []).map(n => n.name))
for (const name of REQUIRED_NODES) {
  assert.ok(nodeNames.has(name), `Exported GLB missing pivot node: ${name}`)
}

const materialNames = new Set((gltfJson.materials || []).map(m => m.name))
for (const mat of REQUIRED_MATERIALS) {
  assert.ok(materialNames.has(mat), `Exported GLB missing PBR material: ${mat}`)
}

const blendStat = await stat(BLEND_PATH)
assert.ok(blendStat.size > 0, 'Saved .blend file is empty')

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
for (const filename of REQUIRED_RENDERS) {
  const renderPath = resolve(RENDER_DIR, filename)
  const png = await readFile(renderPath)
  assert.ok(png.length > 8, `Rendered PNG is empty: ${filename}`)
  assert.ok(png.subarray(0, 8).equals(PNG_MAGIC), `Invalid PNG signature: ${filename}`)
}

console.log(
  `Built Boss Sentinel: ${(glb.length / 1024).toFixed(1)} KB GLB, ${stats.triangles} tris, ` +
  `bounds=${stats.bounds_size.join('x')}m, renders -> art-src/boss/renders/`
)
