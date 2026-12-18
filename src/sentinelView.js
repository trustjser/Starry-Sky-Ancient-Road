import * as T from 'three'
import { loadBossModel } from './bossModel.js'
import { mesh, lightMat, glow } from './scenery.js'
import { temper, embers, mantle, bronzeFoundryMap } from './sentinelArt.js'
import { atmosphere } from './sentinelAtmosphere.js'
import { figureScale } from './sentinelCamera.js'
import { createSentinelFx } from './sentinelFx.js'
import { meleePose } from './sentinelPose.js'
import { MELEE_CONTACT } from './sentinel.js'

const {smoothstep:smooth} = T.MathUtils

// The furnace and eye glints are parented to the bone that owns them.
// During the awakening, light the eyes a beat after the chest catches.
function lightFurnace(model, group) {
  const {nodes,materialLists,fx} = model
  const heart = glow(nodes.FurnaceHeart,0xff9a30,2,.6,0,0,0)
  const centerGlow = glow(group,0xff8723,4,.9)
  const sight = nodes.HeadEyesGlow
  let gleam
  if(sight){
    sight.geometry.computeBoundingSphere()
    const center=sight.geometry.boundingSphere.center
    gleam=glow(sight,0xffbb66,1,.55,center.x,center.y,center.z+.14)
  }
  const dark = new T.Color(), accent = new T.Color(), ember = new T.Color()
  const target = new T.Color()
  const targetPosition = new T.Vector3()
  return (b,cue,pulse,charge,impact)=>{
    const {reveal,ignite,wrath,fall} = cue
    const power = (.045+.955*reveal)*(1-smooth(fall,.29,.63))
    fx.uTime.value=b.age
    fx.uRage.value=wrath
    fx.uCharge.value=Math.max(charge,ignite)
    fx.uImpact.value=impact
    fx.uFracture.value=smooth(fall,.26,.81)*1.08
    dark.setHex(0x0d3136).lerp(target.setHex(0x771502),wrath)
    accent.setHex(0x48dacf).lerp(target.setHex(0xff3107),wrath)
    ember.setHex(0xffa647).lerp(target.setHex(0xff360a),wrath)
    for(const mat of materialLists.BossRuneGlow){
      mat.emissive.copy(accent)
      mat.emissiveIntensity=power*(.59+1.36*pulse)
      mat.color.copy(dark).multiplyScalar(power)
    }
    for(const mat of materialLists.BossCoreGlow){
      mat.emissive.copy(ember)
      mat.emissiveIntensity=power*(1.28+1.65*pulse+1.6*cue.blast)
      mat.color.copy(ember).multiplyScalar(.28*power)
    }
    for(const mat of materialLists.BossBronzeDark){
      mat.emissive.copy(ember).multiplyScalar(.13*impact+.046*ignite)
    }
    heart.material.color.copy(ember)
    heart.material.opacity=(.46+.5*pulse)*power
    heart.scale.setScalar(2.6+2.1*pulse)
    if(gleam){
      gleam.scale.set(1.15+cue.blast*2,.08+.10*pulse,1)
      gleam.material.opacity=power*(.42+.55*pulse)
      gleam.material.color.copy(ember)
    }
    // The thin emissive inlays do not share the eroding bronze shader.
    for(const name of ['BossRuneGlow','BossCoreGlow']){
      for (const m of materialLists[name]) m.visible=fall<.48
    }
    group.worldToLocal(nodes.FurnaceHeart.getWorldPosition(targetPosition))
    centerGlow.position.copy(targetPosition)
    centerGlow.position.z+=1.14
    centerGlow.material.color.copy(ember)
    centerGlow.material.opacity=(.76+cue.blast+impact)*(1-smooth(fall,.28,.77))
    centerGlow.scale.setScalar(3.3+3*pulse+cue.blast*6)
    return targetPosition
  }
}

export function sentinelView(scene,runes) {
  const arena=new T.Group(), group=new T.Group()
  scene.add(arena)
  arena.add(group)
  arena.visible=false
  const noise=bronzeFoundryMap()
  const air=atmosphere(arena,group,noise)
  const dust=embers(arena)
  const updateMantle=mantle(group)
  const effects=createSentinelFx(arena)
  let model, light
  const ready=loadBossModel().then(m=>{
    temper(m,noise)
    m.root.traverse(n=>{
      if(n.isMesh){
        n.castShadow=!n.material.name.endsWith('Glow')
        n.receiveShadow=true
      }
    })
    group.add(m.root)
    light=lightFurnace(m,group)
    model=m
  }).catch(error=>console.error('战傀模型加载失败，保留炉心与星轮',error))

  const wheel=mesh(group,new T.PlaneGeometry(30,30),lightMat(runes),0,.55,-5.6)
  const flare=glow(group,0xffd27a,5,.55,0,0,1)
  const forge=new T.PointLight(0xff842c,55,16)
  group.add(forge)
  const red=new T.Color(0xff2a06)
  function draw(b,aspect,cue){
    arena.visible=!!b
    if(!b)return
    const {rise,ignite,fall,blast,wrath,reveal}=cue
    const m=b.melee
    const stagger=smooth(b.stagger,0,.45)*(m?.contact==='parry'?smooth(m.contactAge,0,.16):1)
    const release=m ? (m.phase==='swing'?1-smooth(m.u,.06,MELEE_CONTACT):0) : smooth(b.strike,.68,1)
    const charge=b.state==='fight'?Math.max(smooth(b.charge,0,.9),release):0
    const swing=m ? (m.phase==='swing'?1-release:m.phase==='recover'?1-smooth(m.u,0,.88):0)
      : (1-release)*smooth(b.strike,0,.68)
    const impact=b.hit/.14
    const pulse=Math.max(impact,charge**4,swing,blast,stagger*.6)
    const t=b.age
    air(t,b,cue)
    dust(t,wrath)
    updateMantle(t,wrath,Math.max(charge,ignite),swing,smooth(fall,.18,.43),rise)
    group.position.set(b.x,b.y-6*rise,b.z-7*rise)
    group.scale.setScalar(figureScale(aspect))
    wheel.material.color.setHex(0xc5aa68).lerp(red,wrath)
    wheel.material.opacity=(model?.root ? .115+.15*pulse : .93)*(1-smooth(fall,.32,.78))
    wheel.rotation.z=.038*t-fall
    forge.color.setHex(0xff9c46).lerp(red,wrath)
    forge.intensity=(11+32*pulse+76*impact+80*blast)*(1-fall)
    flare.material.color.setHex(0xffd27a).lerp(red,wrath)
    flare.scale.set(4+6*pulse+35*blast,.15+.3*pulse+blast,1)
    flare.material.opacity=(.2+.45*pulse+blast)*(1-fall)
    if(model){
      const {root}=model
      const scale=3.15
      root.visible=fall<.77
      root.scale.setScalar(scale)
      root.position.set(0,-.92*scale-7*fall*fall,-.58*scale-impact*.21)
      root.rotation.x=-.12*rise+.15*stagger+.92*fall-.036*impact
      model.setPhase(+(wrath>.5))
      model.update(t*.72,charge,swing,{
        move:b.move,melee:!!m,reverse:m?.move===0 && m.side<0,stagger,rise:1-reveal,ignite,impact:impact*(b.heavy?1:.41),
        aimX:b.aimX||0,aimY:b.aimY||0,clock:t*.72
      })
      meleePose(model,m)
      const center=light(b,cue,pulse,charge,impact)
      flare.position.copy(center)
      flare.position.z+=1.66
    }
    forge.position.copy(flare.position)
    forge.position.z+=1.35
    effects(b,model,group,t)
  }
  draw.ready=ready
  return draw
}
