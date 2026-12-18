import { bladeWave } from './sentinelFx.js'
import { lockCamera, sequence } from './sentinelCamera.js'
import { sentinelView } from './sentinelView.js'
import { createArts, createRelic } from './relics.js'
import { createRealms } from './realms.js'
import * as T from 'three'
import { createRider } from './rider.js'
import { createDragons } from './dragons.js'
import { createBeast } from './beasts.js'
import { astrolabe, glow, lightMat, mesh, scenery, texture } from './scenery.js'
import { Optics } from './optics.js'
import { fissure, wake, impacts, swordFlight, swordArray } from './sorcery.js'
import { createHazards } from './hazards.js'
import { createShield } from './shield.js'
import { Rituals } from './rituals.js'
import { RIDE, REVEAL, clamp } from './voyage.js'

const smooth = T.MathUtils.smoothstep
const sphere = new T.SphereGeometry(1,24,14)
const ring = new T.TorusGeometry(1,0.022,6,48)
const palette = { shot:0x74ecff, orb:0xffbb32, fire:0xff2548 }

function createBody(type) {
  if(type === 'eye' || type === 'wyvern') {
    return createBeast(type)
  }
  if(['magnet','power','elixir'].includes(type))return createRelic(type)
  if(type==='shot') return swordFlight()
  const root = new T.Group()
  const color = palette[type]
  const light = glow(root,color,3.6)
  const core = mesh(root, sphere, new T.MeshBasicMaterial({color:0xfffbdf,toneMapped:false}))
  {
    const orb=type==='orb'
    core.scale.setScalar(orb ? 0.17 : 0.32)
    for(let i=0;i<2;i++) {
      const halo = mesh(root,ring,lightMat(null,color))
      halo.scale.setScalar(orb ? 0.44 : 0.58)
      halo.rotation.x = i===1 ? 1.2 : 0
    }
    if (orb) {
      const glint = glow(root,0xffea8c,2.4)
      glint.scale.x = 0.3
    }
  }
  return {root,update(t) {
    root.rotation.z = t*2
    light.material.opacity = 0.88+Math.sin(t*8)*0.12
  }}
}

// Bodies are recycled across retries, so the renderer can reuse compiled meshes.
function bodyPool(scene) {
  const pool = new Map()
  return sim => {
    for(const list of pool.values()) for(const model of list) model.root.visible = false
    for(const o of sim.loot ? sim.objects.concat(sim.loot) : sim.objects) {
      const key = o.vz && o.type==='fire' ? 'blade' : o.type
      if(!pool.has(key)) pool.set(key,[])
      const list = pool.get(key)
      let model = list.find(m=>!m.root.visible)
      if(!model) {
        model = key==='blade' ? bladeWave() : createBody(key)
        list.push(model)
        scene.add(model.root)
      }
      const root = model.root
      root.visible = true
      root.position.set(o.x,o.y,o.z)
      if(key==='blade') { model.update(o); continue }
      if(o.type==='shot') {
        root.lookAt(o.x-o.dx,o.y-o.dy,o.z+1)
        root.rotateZ(o.age*8)
      } else if(o.hp) {
        root.rotation.set(-o.pitch*.23+o.charge*.25-o.strike*.19,o.bank*.53,-o.bank*.56+.07*Math.sin(sim.t*3+o.id))
        root.scale.setScalar((o.type==='eye'?1.78:1.87)*(1+o.charge*.11))
      } else root.rotation.set(0,0,0)
      model.update(sim.t+o.id,o.charge,o.strike)
    }
  }
}

function particles(scene) {
  const n = 650
  const points = new T.BufferGeometry()
  const pos = new T.BufferAttribute(new Float32Array(n*3),3)
  const col = new T.BufferAttribute(new Float32Array(n*3),3)
  points.setAttribute('position',pos)
  points.setAttribute('color',col)
  const cloud = new T.Points(points,new T.PointsMaterial({
    size:0.14,map:texture(32,c=>{
      const g=c.createRadialGradient(16,16,0,16,16,16)
      g.addColorStop(0,"#fff");g.addColorStop(0.34,"#fffe");g.addColorStop(1,"#fff0")
      c.fillStyle=g;c.fillRect(0,0,32,32)
    }),vertexColors:true,transparent:true,depthWrite:false,blending:T.AdditiveBlending
  }))
  cloud.frustumCulled=false
  scene.add(cloud)
  const pool = Array.from({length:n},()=>({v:new T.Vector3(),p:new T.Vector3(),color:new T.Color(),life:0}))
  let next = 0
  function burst({x,y,z=0},color,count,power) {
    for(let i=0;i<count;i++){
      const a = pool[next++%n]
      a.p.set(x,y,z)
      a.color.setHex(color)
      a.v.randomDirection().multiplyScalar(power*(0.3+Math.random()))
      a.life=0.25+Math.random()*0.48
    }
  }
  return {burst,update(dt,sim){
    if(sim.speed>0 && dt>0) burst({x:sim.x,y:sim.y-0.66,z:0.55},sim.dash?0x6dfaff:0xffad42,sim.dash?9:3,1.7)
    let count=0
    for(const a of pool) {
      if((a.life=Math.max(0,a.life-dt))<=0) continue
      a.p.addScaledVector(a.v,dt)
      a.p.z+=sim.speed*dt*0.44
      pos.setXYZ(count,a.p.x,a.p.y,a.p.z)
      const f = a.life*3.1
      col.setXYZ(count,a.color.r*f,a.color.g*f,a.color.b*f)
      count++
    }
    points.setDrawRange(0,count)
    pos.needsUpdate = col.needsUpdate=true
  },clear(){for(const a of pool) a.life=0}}
}

function streaks(scene) {
  const geo = new T.BufferGeometry()
  const n=440, data = new T.BufferAttribute(new Float32Array(n*6),3)
  geo.setAttribute('position',data)
  const lines = new T.LineSegments(geo,new T.LineBasicMaterial({
    color:0x8ce6ff,transparent:true,depthWrite:false,blending:T.AdditiveBlending
  }))
  lines.frustumCulled=false
  scene.add(lines)
  const seeds=Array.from({length:n},()=>{
    const a=Math.random()*Math.PI*2, r=4+Math.random()*18
    return [Math.sin(a)*r,Math.cos(a)*r,Math.random()*96]
  })
  return (sim,boost)=>{
    lines.material.opacity=sim.speed===0 ? 0 : sim.revealing ? .07 : .23+boost*.48
    seeds.forEach(([x,y,offset],i)=>{
      const z = (offset+sim.distance*1.26)%96-86
      data.setXYZ(i*2,x,y,z)
      data.setXYZ(i*2+1,x,y,z-0.63-boost*6)
    })
    data.needsUpdate = true
  }
}

export class Flight {
  constructor(canvas) {
    const renderer = this.renderer = new T.WebGLRenderer({canvas,alpha:false,antialias:false,powerPreference:'high-performance'})
    renderer.shadowMap.type=T.PCFSoftShadowMap
    const root = this.scene = new T.Scene()
    const scene = this.space = new T.Group()
    root.add(scene)
    this.optics=new Optics(renderer,root)
    this.rituals=new Rituals(root)
    this.hazards=createHazards(scene,this.optics.sky.uniforms)
    this.camera = new T.PerspectiveCamera(56,1,0.1,300)
    root.fog = new T.FogExp2(0x366584,0.0124)
    const key = this.key = new T.DirectionalLight(0xffe0ae,1.86)
    key.position.set(4,6,3)
    scene.add(key.target)
    key.shadow.mapSize.set(1024,1024)
    Object.assign(key.shadow.camera,{left:-15,right:15,bottom:-15,top:15,near:1,far:64})
    key.shadow.camera.updateProjectionMatrix()
    key.shadow.normalBias=.035
    key.shadow.bias=-.00035
    const rim = new T.DirectionalLight(0x56dfff,3.42)
    rim.position.set(-2,3,-5)
    this.rim = rim
    const fire = this.fire = new T.PointLight(0xffa122,16,7)
    this.fill=new T.HemisphereLight(0xc8e6ff,0x917053,0.87)
    scene.add(key,rim,fire,this.fill)
    const runes = astrolabe()
    this.route = new T.Group()
    this.realm = new T.Group()
    scene.add(this.route,this.realm)
    this.landscape = scenery(this.route,runes,root.fog)
    this.runes=runes
    this.sentinel = sentinelView(scene,runes)
    this.bodies = bodyPool(scene)
    this.rays = [fissure(scene),fissure(scene)]
    this.particles = particles(scene)
    this.lines = streaks(scene)
    this.impacts=impacts(scene,runes)
    const craft = this.craft = new T.Group()
    scene.add(craft)
    this.rider = createRider()
    this.dragons = createDragons()
    craft.add(this.rider.root,this.dragons.root)
    this.shield = createShield(craft,this.optics.sky.uniforms)
    this.aura = glow(craft,0xffb031,3.85,0.85,0,-0.82,-0.28)
    this.wake=wake(craft)
    this.swords=swordArray(craft,runes)
    this.arts=createArts(craft,runes)
    this.reset()
  }

  reset() {
    this.shake = this.boost = this.ride = 0
    this.particles.clear()
    this.impacts.clear()
    this.shield.clear()
    this.surge=0
  }

  resize(quality, width = innerWidth, height = innerHeight) {
    this.renderer.shadowMap.enabled=quality!=='low'
    const w = Math.max(1, width)
    const h = Math.max(1, height)
    this.camera.aspect=w/h
    this.camera.updateProjectionMatrix()
    const ratio = Math.min(devicePixelRatio,quality==='high'?2:quality==='low'?1:1.5)
    const maxPixels = quality==='high'?3100000:quality==='low'?440000:1500000
    this.renderer.setPixelRatio(Math.min(ratio,Math.sqrt(maxPixels/(w*h))))
    this.renderer.setSize(w,h,false)
    this.optics.resize(quality)
    this.shield.resize(this.renderer.domElement.height)
  }

  effect(event) {
    if (event.name==='meleeHit' || event.name==='meleeBlock') {
      const blocked=event.name==='meleeBlock'
      this.surge=Math.max(this.surge,blocked?.17:event.move===2?.47:.34)
      return
    }
    if(event.type==='sentinel' && ['hit','crush','parry'].includes(event.name)){
      const heavy=event.name!=='hit'
      this.shake=Math.max(this.shake,heavy?.21:.055)
      this.surge=Math.max(this.surge,heavy?.32:.045)
      this.particles.burst({...event,z:event.z+2},0xffb741,heavy?78:16,heavy?23:12)
      return
    }
    if (['awaken','ignite','shatter','volley'].includes(event.name)) {
      const heavy = event.name !== 'volley'
      this.shake = heavy ? .24 : .12
      this.surge = heavy ? .45 : .14
      this.particles.burst(event,event.name==='ignite'?0xff3610:0xffce65,heavy?245:22,heavy?26:10)
      return
    }
    if(event.name==='shield') {
      this.shield.clear()
      this.particles.burst({x:event.x,y:event.y-0.58,z:event.z||0},0xffcf6e,42,4.4)
      this.surge=Math.max(this.surge,.14)
      return
    }
    if(event.name==='block' && event.direction) {
      this.shield.block(event.direction)
      const r=this.shield.root.scale.x||2.28
      const d=event.direction
      const hit={x:event.x+d.x*r,y:event.y+0.38+d.y*r,z:(event.z||0)+d.z*r}
      this.particles.burst(hit,0xffd66e,38,6.2)
      this.particles.burst(hit,0x6afde0,18,4.6)
      this.surge=Math.max(this.surge,.18)
      return
    }
    if(event.name==='dragon') {
      this.shield.clear()
      this.particles.clear()
      this.impacts.clear()
    } else this.impacts.start(event)
    if(['dash','dragon','launch','stage'].includes(event.name))this.surge=.95
    if(event.name==='kill')this.surge=.24
    const info = {
      seal:[0xffca60,180,7],nova:[0xffc870,90,7],heal:[0x63ffc8,65,4],
      damage:[0xff4228,68,6],block:[0x6afdff,68,6],dash:[0xbaffff,80,5],
      hit:[0xff831b,52,7],kill:[0xff8027,248,14],orb:[0xffdd60,28,4],dragon:[0xffd250,220,11],
      launch:[0xffc85d,185,9]
    }[event.name]
    if(info) this.particles.burst(event,...info)
    if(event.name==='damage') this.shake=0.27
    if(event.name==='launch' || event.name==='dragon') this.shake=0.13
  }

  draw(sim,dt,shaking) {
    const {craft,camera,rider,dragons} = this
    const cinematic=sim.phase==='intro' || sim.phase==='win'
    this.space.visible=!cinematic
    this.rituals.root.visible=cinematic
    if (cinematic) {
      const {roll,rush}=this.rituals.draw(sim,camera)
      this.optics.draw(this.scene,camera,sim,rush,shaking?rush*.4:0,roll,0)
      return
    }
    const {t,x,y} = sim
    const bank = sim.vx/11
    const ride = this.ride = smooth(sim.dragon,0,0.45)
    const boost = this.boost = T.MathUtils.damp(this.boost,sim.dash?1:ride*0.16,9,dt)
    this.shake=Math.max(0,this.shake-dt)
    const shake=()=>shaking?(Math.random()-0.5)*this.shake:0
    const narrow=clamp((1.3-camera.aspect)*0.8,0,0.7)
    camera.fov=54+boost*12+ride*3+narrow*11
    camera.updateProjectionMatrix()
    const cx=x*(0.47+narrow*0.56+ride*0.14)
    camera.position.set(cx+shake(),y*0.56+3.31+shake(),10+narrow*2.6)
    camera.lookAt(cx,1+y*0.56,-10)
    let yaw=0
    let roll=-bank*.052+Math.sin(t*.55)*.013
    this.scene.fog.density=.0124
    if(shaking)roll+=Math.sin(t*1.47)*.009
    this.surge=Math.max(0,this.surge-dt*1.74)
    craft.position.set(x,y+Math.sin(t*2.8)*0.085,0)
    craft.rotation.set((sim.vy*.017-boost*.075)*(1-.85*ride),-bank*.1,-bank*(.24-.17*ride),'YXZ')
    const melee=sim.boss?.melee
    if(melee?.contact==='hit' || melee?.contact==='block') {
      const age=melee.contactAge
      const recoil=(melee.contact==='block'?.3:1)*Math.exp(-8*age)*Math.cos(15*age)
      craft.position.z+=.52*recoil
      if(melee.move===2)craft.rotation.x-=.38*recoil
      else {
        craft.rotation.z-=melee.side*.27*recoil
        craft.rotation.y+=melee.side*.21*recoil
      }
    }
    rider.vessel.visible = ride<0.995
    rider.vessel.scale.setScalar(1-ride)
    rider.update(t,bank,boost)
    dragons.root.visible = ride>0
    if(ride) {
      dragons.root.scale.setScalar(ride)
      dragons.update(t)
      if (sim.revealing) {
        const age=RIDE-sim.dragon
        const head=dragons.heads[0]
        // Three cuts keep the lens outside the moving coils and chain links.
        if (age<1.45) {
          const lead=head.localToWorld(new T.Vector3(-3.3-age*2.15,1.75+age*.62,-4.4+age*2.69))
          const eye=head.localToWorld(new T.Vector3(0,.16,-.18))
          camera.position.copy(lead)
          camera.lookAt(eye)
          camera.fov=48+age*4+narrow*34
          roll+=.073*(age-.8)
          yaw=2.6-age*.45
        } else if (age<2.7) {
          const u=(age-1.45)/1.25
          camera.position.set(x-47+7*u,y+17-u*6,-40+20*u)
          camera.lookAt(x-2,y,-11)
          camera.fov=53+narrow*66
          this.scene.fog.density=.0048
          roll-=.08-.04*u
          yaw=2.15-.52*u
        } else {
          const u=smooth(age,2.7,REVEAL)
          const target=new T.Vector3(x,y+.14,-.08).lerp(new T.Vector3(cx,1+y*.56,-10),u**2)
          const focus=new T.Vector3(x-5.7,y+.78,2.4).lerp(camera.position,u)
          focus.x-=2.25*Math.sin(u*Math.PI)
          focus.z+=1.9*Math.sin(u*Math.PI)
          camera.position.copy(focus)
          camera.lookAt(target)
          camera.fov+=(1-u)*(narrow*33-11)
          yaw=1.1*(1-u)
        }
        camera.updateProjectionMatrix()
      }
    }
    const cue=sim.boss && sequence(sim.boss)
    if(cue){
      lockCamera(camera,sim,shake,shaking,cue)
      roll*=.22
    }
    camera.rotateZ(roll)
    this.fire.position.set(x,y-0.68,1.16)
    this.fire.intensity=3.1+boost*8
    this.rim.color.setHex(sim.stage===1?0xff7540:0x56dfff)
    this.aura.material.opacity=(.55+boost*.4)*(1-ride)
    this.aura.material.color.setHex(sim.dash?0x46faff:0xffa828)
    this.key.castShadow=!!cue && this.renderer.shadowMap.enabled && !cue.fall
    this.fill.intensity=cue ? .44 : .87
    if(cue){
      this.key.target.position.set(sim.boss.x,sim.boss.y,sim.boss.z)
      this.key.position.copy(this.key.target.position)
      this.key.position.x-=16
      this.key.position.y+=21
      this.key.position.z+=12
      this.key.color.setHex(0xe3efff)
      this.key.intensity=(2.2+cue.blast*2.4)*(.45+.55*cue.reveal)
      this.rim.intensity=4.6+cue.blast*3
    }else{
      this.key.target.position.set(0,0,0)
      this.key.position.set(4,6,3)
      this.key.color.setHex(0xffe0ae)
      this.key.intensity=1.86
      this.rim.intensity=3.42
    }
    this.route.visible=!sim.exploring && !sim.boss
    this.realm.visible=!!sim.exploring
    if(sim.exploring){
      this.travel ??= createRealms(this.realm,this.runes)
      this.travel(sim)
      yaw=sim.heading
      this.scene.fog.color.setHex(0x234367)
      this.scene.fog.density=.004
    }else if(sim.boss){
      this.scene.fog.color.setHex(sim.boss.rage?0x461c18:0x263541)
      this.scene.fog.density=.0064
      this.rim.color.setHex(sim.boss.rage?0xff6331:0x9ec9da)
    }else this.landscape(sim)
    this.arts(sim)
    this.hazards(sim)
    this.sentinel(sim.boss,camera.aspect,cue)
    this.bodies(sim)
    this.shield.update(sim,boost)
    this.rays.forEach((draw,i)=>draw(sim.rays[i]))
    this.particles.update(dt,sim)
    this.lines(sim,boost)
    this.wake(sim,dt,boost)
    this.swords(sim,dt)
    this.impacts.update(dt)
    const rush=melee?.phase==='rush' ? .17*Math.sin(melee.u*Math.PI) : 0
    this.optics.draw(this.scene,camera,sim,boost,shaking?Math.max(rush,this.surge):0,roll,yaw,cue)
  }
}
