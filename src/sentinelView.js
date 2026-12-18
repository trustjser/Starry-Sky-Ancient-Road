import * as T from 'three'
import { loadBossModel } from './bossModel.js'
import { mesh, lightMat, glow } from './scenery.js'
import { temper, ruins, mantle } from './sentinelArt.js'

const smooth = T.MathUtils.smoothstep

export function lockCamera(camera, sim, shake, shaking) {
  const b = sim.boss
  const wide = smooth(camera.aspect, .62, 1.5)
  const intro = b.state === 'rise' ? 1 - smooth(b.time, .35, 3) : 0
  const fall = b.state === 'fall' ? smooth(b.time, .75, 2) : 0
  const kick = shaking ? b.hit * (b.heavy ? 2 : .42) + b.strike * .22 : 0
  const x = sim.x, y = sim.y
  const shoulder = wide * 2.55 + .45
  const pos = new T.Vector3(x + shoulder + intro * 4 + shake(), y * .77 + 2.15 - 2 * intro + shake(), 10.8 + 1.6 * (1 - wide) - kick)
  const aim = new T.Vector3(b.x * .7 + x * .3, 2.3 + y * .35 + intro * 2, b.z)
  const target = new T.Vector3(x * .47, 1 + y * .56, -10)
  camera.position.lerp(pos, 1 - fall)
  camera.lookAt(aim.lerp(target, fall))
  camera.fov = T.MathUtils.lerp(48 + 13 * (1 - wide) + sim.dash * 3 - 7 * intro - 4 * kick, camera.fov, fall)
  camera.updateProjectionMatrix()
}

export function sentinelView(scene, runes) {
  const arena = new T.Group(), group = new T.Group()
  scene.add(arena)
  arena.add(group)
  arena.visible = false
  const atmosphere = ruins(arena)
  const updateMantle = mantle(group)

  let model
  loadBossModel().then(m => {
    temper(m)
    model = m
    group.add(m.root)
  }).catch(error => console.error('战傀模型加载失败，保留炉心与星轮', error))

  const wheel = mesh(group, new T.PlaneGeometry(27, 27), lightMat(runes), 0, 0.25, -5.2)
  // Restrained furnace corona nested cleanly inside the hollowed chest vault (no whiteout wash over sculpted ribs!)
  const heart = glow(group, 0xff9830, 2.6, 0.72, 0, 0.15, 0.95)
  const flare = glow(group, 0xffd27a, 5.2, 0.55, 0, 0.15, 1.15)
  const forge = new T.PointLight(0xff842c, 55, 16)
  group.add(forge)
  forge.position.set(0, .55, 3.8)
  const cut = mesh(group, new T.RingGeometry(8.8, 9.15, 100, 1, -1.4, 2.8), lightMat(null))
  const shock = mesh(group, new T.RingGeometry(.98, 1, 100), lightMat(null))
  const glint = glow(group, 0xffce70, 4)
  const point = new T.Vector3()
  const sparks = []
  for (let i = 0; i < 46; i++) {
    const a = i * 2.4, r = .4 + Math.sin(i * 7) ** 2 * 1.8
    for (const d of [r, r * (1.07 + .36 * Math.sin(i) ** 2)]) sparks.push(d * Math.cos(a), d * Math.sin(a), d * .65)
  }
  const lines = new T.BufferGeometry()
  lines.setAttribute('position', new T.Float32BufferAttribute(sparks, 3))
  const flash = new T.LineSegments(lines, new T.LineBasicMaterial({
    color: new T.Color(5, 2.1, .43), transparent: true, depthWrite: false, blending: T.AdditiveBlending
  }))
  group.add(flash)

  return (b, t, aspect) => {
    arena.visible = !!b
    if (!b) return
    const rise = b.state === 'rise' ? 1 - smooth(b.time, 0, 2.8) : 0
    const ignite = b.state === 'ignite' ? Math.sin(Math.min(1, b.time / 1.75) * Math.PI) : 0
    const fall = b.state === 'fall' ? b.time / 2 : 0
    const size = Math.min(1, aspect * 1.28)
    const stagger = smooth(b.stagger, 0, .45)
    // Preserve the highest wind-up pose through the first frame of the swing.
    const release = smooth(b.strike, .52, 1)
    const charge = Math.max(smooth(b.charge, 0, .68), release)
    const swing = (1 - release) * smooth(b.strike, 0, .52)
    const impact = b.hit / .14
    const heat = b.rage ? 0xff2d06 : 0xff9d36
    const pulse = Math.max(impact, b.charge ** 4, b.strike, ignite, stagger * 0.6)

    atmosphere(t, b.rage)
    updateMantle(t, b.rage, Math.max(charge, ignite), swing, fall, rise)

    group.position.set(b.x, b.y - 9 * rise, b.z - 10 * rise)
    group.scale.setScalar(size)
    wheel.material.color.setHex(b.rage ? 0xfc3e12 : 0xc5aa68)
    wheel.material.opacity = (model ? .14 + .22 * pulse : .88) * (1 - fall)
    wheel.rotation.z = .038 * t - fall
    forge.color.setHex(heat)
    forge.intensity = (22 + 48 * pulse + 185 * impact + 85 * ignite) * (1 - fall)

    heart.material.color.setHex(heat)
    heart.material.opacity = (.52 + .38 * pulse) * (1 - fall)
    heart.scale.setScalar((2.1 + 3.0 * pulse + 18 * fall) * (1 - fall))
    flare.material.color.setHex(b.rage ? 0xff6e32 : 0xffd27a)
    flare.scale.set((3.0 + 7.2 * pulse) * (1 - fall), .14 + .26 * pulse, 1)
    flare.material.opacity = (.22 + .65 * pulse) * (1 - fall)

    cut.visible = b.strike > 0 && b.move !== 1
    cut.rotation.set(b.move === 0 ? 1.22 : .2, b.move === 0 ? .12 : 1.1, -1.54 + b.strike * 1.6)
    cut.position.z = 4
    cut.material.color.setHex(heat).multiplyScalar(3)
    cut.material.opacity = swing
    shock.scale.setScalar(fall ? fall * 32 : ignite ? 3 + ignite * 15 : 2 + 14 * (1 - b.strike))
    shock.material.color.setHex(heat)
    shock.material.opacity = fall ? 1 - fall : Math.max(b.strike * .65, ignite * .55)
    flash.visible = impact > 0
    flash.position.z = 1.4
    flash.scale.setScalar((.65 + 1.6 * (1 - impact)) * (b.heavy ? 1.6 : 1))
    flash.rotation.z = b.hp
    flash.material.opacity = impact

    if (!model) return
    const { root, nodes, materials, materialLists, fx } = model
    const scale = 3.22 * (1 - fall ** 3)
    root.scale.setScalar(scale)
    root.position.set(0, -.92 * scale - 7 * fall * fall, -.58 * scale - impact * .38)
    root.rotation.x = -.22 * rise + .24 * stagger + .9 * fall - .06 * impact

    model.setPhase(+b.rage)
    model.update(b.age * .72, charge, swing, {
      move: b.move,
      rage: b.rage,
      stagger,
      rise,
      ignite,
      impact,
      aimX: b.aimX || 0,
      aimY: b.aimY || 0,
    })

    // Sync live cast-bronze shader uniforms (Fresnel rim, etched groove glow, rage transformation)
    if (fx) {
      fx.uTime.value = t
      fx.uRage.value = b.rage ? 1 : 0
      fx.uCharge.value = Math.max(charge, ignite)
      fx.uImpact.value = impact
    }

    // Drive emissive pulse cleanly across ALL material instances (zero stale cyan tablets in rage!)
    const runes = materialLists?.BossRuneGlow || (materials.BossRuneGlow ? [materials.BossRuneGlow] : [])
    for (const rune of runes) {
      rune.emissive.setHex(b.rage ? 0xff3408 : 0x4fd2c4)
      rune.emissiveIntensity = (b.rage ? 1.25 : 0.72) + 1.65 * pulse
      rune.color.setHex(b.rage ? 0x8c2107 : 0x244646)
    }
    const cores = materialLists?.BossCoreGlow || (materials.BossCoreGlow ? [materials.BossCoreGlow] : [])
    for (const core of cores) {
      core.emissive.setHex(b.rage ? 0xff2b06 : 0xff8c22)
      core.emissiveIntensity = 1.85 + 2.9 * pulse
      core.color.setHex(b.rage ? 0xff4c18 : 0xffab38)
    }
    const darks = materialLists?.BossBronzeDark || (materials.BossBronzeDark ? [materials.BossBronzeDark] : [])
    for (const dark of darks) {
      dark.emissive.setHex(heat).multiplyScalar(.22 * impact + .08 * ignite)
    }

    glint.visible = !!b.skill && b.charge > .55
    if (glint.visible) {
      const tip = b.move === 0 ? nodes.GeMoltenEdge : b.move === 2 ? nodes.HalberdMoltenEdge : nodes.StarSeal
      if (tip?.geometry && !tip.geometry.boundingSphere) tip.geometry.computeBoundingSphere()
      if (tip?.geometry) point.copy(tip.geometry.boundingSphere.center)
      else point.set(0, 0, 0)
      if (tip) {
        glint.position.copy(group.worldToLocal(tip.localToWorld(point)))
        glint.scale.setScalar(1 + 5.5 * smooth(b.charge, .55, 1))
      }
    }
  }
}
