import * as T from 'three'
import { loadBossModel } from './bossModel.js'
import { mesh, lightMat, glow } from './scenery.js'
import { temper, ruins } from './sentinelArt.js'

const smooth=T.MathUtils.smoothstep

export function lockCamera(camera,sim,shake,shaking) {
  const b=sim.boss
  const wide=smooth(camera.aspect,.62,1.5)
  const intro=b.state==='rise'?1-smooth(b.time,.35,3):0
  const fall=b.state==='fall'?smooth(b.time,.75,2):0
  const kick=shaking ? b.hit*(b.heavy?2:.42)+b.strike*.22 : 0
  const x=sim.x,y=sim.y
  const shoulder=wide*2.55+.45
  const pos=new T.Vector3(x+shoulder+intro*4+shake(),y*.77+2.15-2*intro+shake(),10.8+1.6*(1-wide)-kick)
  const aim=new T.Vector3(b.x*.7+x*.3,2.3+y*.35+intro*2,b.z)
  const target=new T.Vector3(x*.47,1+y*.56,-10)
  camera.position.lerp(pos,1-fall)
  camera.lookAt(aim.lerp(target,fall))
  camera.fov=T.MathUtils.lerp(48+13*(1-wide)+sim.dash*3-7*intro-4*kick,camera.fov,fall)
  camera.updateProjectionMatrix()
}

export function sentinelView(scene,runes) {
  const arena=new T.Group(),group=new T.Group()
  scene.add(arena)
  arena.add(group)
  arena.visible=false
  const atmosphere=ruins(arena)
  let model
  loadBossModel().then(m=>{
    temper(m)
    model=m
    group.add(m.root)
  }).catch(error=>console.error('战傀模型加载失败，保留炉心与星轮',error))

  const wheel=mesh(group,new T.PlaneGeometry(26,26),lightMat(runes),0,0,-5)
  const heart=glow(group,0xffac40,4,1,0,0,1.1)
  const flare=glow(group,0xffdf90,8,1,0,0,1.4)
  const forge=new T.PointLight(0xff8834,80,14)
  group.add(forge)
  forge.position.set(0,.45,3.6)
  const cut=mesh(group,new T.RingGeometry(8.8,9.1,100,1,-1.4,2.8),lightMat(null))
  const shock=mesh(group,new T.RingGeometry(.98,1,100),lightMat(null))
  const glint=glow(group,0xffce70,4)
  const point=new T.Vector3()
  const sparks=[]
  for(let i=0;i<46;i++){
    const a=i*2.4, r=.4+Math.sin(i*7)**2*1.8
    for(const d of [r,r*(1.07+.36*Math.sin(i)**2)])sparks.push(d*Math.cos(a),d*Math.sin(a),d*.65)
  }
  const lines=new T.BufferGeometry()
  lines.setAttribute('position',new T.Float32BufferAttribute(sparks,3))
  const flash=new T.LineSegments(lines,new T.LineBasicMaterial({
    color:new T.Color(5,2.1,.43),transparent:true,depthWrite:false,blending:T.AdditiveBlending
  }))
  group.add(flash)
  return (b,t,aspect)=>{
    arena.visible=!!b
    if(!b)return
    const rise=b.state==='rise'?1-smooth(b.time,0,2.8):0
    const fall=b.state==='fall'?b.time/2:0
    const size=Math.min(1,aspect*1.28)
    const stagger=smooth(b.stagger,0,.45)
    // Preserve the highest wind-up pose through the first frame of the swing.
    const release=smooth(b.strike,.52,1)
    const charge=Math.max(smooth(b.charge,0,.68),release)
    const swing=(1-release)*smooth(b.strike,0,.52)
    const impact=b.hit/.14
    const heat=b.rage?0xff3208:0xffaa41
    const pulse=Math.max(impact,b.charge**5,b.strike,stagger)
    atmosphere(t,b.rage)
    group.position.set(b.x,b.y-9*rise,b.z-10*rise)
    group.scale.setScalar(size)
    wheel.material.color.setHex(b.rage?0xfc4919:0xbba76c)
    wheel.material.opacity=(model ? .12+.19*pulse : .88)*(1-fall)
    wheel.rotation.z=.038*t-fall
    forge.color.setHex(heat)
    forge.intensity=(28+65*pulse+240*impact)*(1-fall)
    heart.material.color.setHex(heat)
    heart.scale.setScalar((3+4*pulse+21*fall)*(1-fall))
    flare.scale.set((4+9*pulse)*(1-fall),.18+.32*pulse,1)
    flare.material.opacity=(.35+pulse)*(1-fall)
    cut.visible=b.strike>0 && b.move!==1
    cut.rotation.set(b.move===0?1.22:.2,b.move===0?.12:1.1,-1.54+b.strike*1.6)
    cut.position.z=4
    cut.material.color.setHex(heat).multiplyScalar(3)
    cut.material.opacity=swing
    shock.scale.setScalar(fall?fall*32:2+14*(1-b.strike))
    shock.material.color.setHex(heat)
    shock.material.opacity=fall?1-fall:b.strike*.65
    flash.visible=impact>0
    flash.position.z=1.4
    flash.scale.setScalar((.65+1.6*(1-impact))*(b.heavy?1.6:1))
    flash.rotation.z=b.hp
    flash.material.opacity=impact
    if(!model)return
    const {root,nodes,materials}=model
    const scale=3.15*(1-fall**3)
    root.scale.setScalar(scale)
    root.position.set(0,-.91*scale-7*fall*fall,-.58*scale-impact*.38)
    root.rotation.x=-.28*rise+.35*stagger+.9*fall-.075*impact
    model.setPhase(+b.rage)
    model.update(b.age*.63,charge*.65,swing*.72)
    const left=nodes.ArmUpperL,right=nodes.ArmUpperR
    const wind=charge-swing
    if(b.move===0){
      nodes.TorsoCore.rotation.y-=.5*wind
      left.rotation.z-=1.14*wind
      left.rotation.y-=.65*wind
    }else if(b.move===2){
      right.rotation.x-=1.32*wind
      right.rotation.z+=.6*wind
    }else{
      left.rotation.z-=charge*1.42
      right.rotation.z+=charge*1.42
    }
    nodes.HeadCrown.rotation.x+=.46*stagger
    left.rotation.x+=.45*stagger
    right.rotation.x+=.45*stagger
    const rune=materials.BossRuneGlow
    rune.emissive.setHex(b.rage?0xff3006:0x6dc4bd)
    rune.emissiveIntensity=.68+1.5*pulse
    rune.color.setHex(b.rage?0x8c2107:0x355655)
    materials.BossCoreGlow.emissiveIntensity=2.2+4*pulse
    materials.BossBronzeDark.emissive.setHex(heat).multiplyScalar(.19*impact)
    glint.visible=!!b.skill && b.charge>.55
    if(glint.visible){
      const tip=b.move===0?nodes.GeMoltenEdge:b.move===2?nodes.HalberdMoltenEdge:nodes.StarSeal
      if(tip.geometry && !tip.geometry.boundingSphere)tip.geometry.computeBoundingSphere()
      if(tip.geometry)point.copy(tip.geometry.boundingSphere.center)
      else point.set(0,0,0)
      glint.position.copy(group.worldToLocal(tip.localToWorld(point)))
      glint.scale.setScalar(1+6*smooth(b.charge,.55,1))
    }
  }
}
