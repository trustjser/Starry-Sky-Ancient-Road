import * as T from 'three'
import { createAltar } from './altar.js'
import { createSummit } from './summit.js'
import { createRider } from './rider.js'
import { glow, texture } from './scenery.js'
import { INTRO, LANDING, ARRIVAL, clamp } from './voyage.js'

const {sin,cos,PI}=Math
const smooth=T.MathUtils.smoothstep
const ease=T.MathUtils.smootherstep

function shadowSurfaces(node) {
  if (!node.isMesh || node.material.transparent) return
  if (node.material.isMeshStandardMaterial || node.material.isMeshLambertMaterial) {
    node.castShadow=node.receiveShadow=true
  }
}

// A stack of translucent banks of mist. The descending camera actually
// crosses them, leaving the high clouds behind as the ground comes into view.
function mist(parent) {
  const map=texture(384,(c,n)=>{
    const fog=c.createRadialGradient(n/2,n/2,0,n/2,n/2,n*.5)
    fog.addColorStop(0,'#fff')
    fog.addColorStop(.53,'#ffffff95')
    fog.addColorStop(1,'#ffffff00')
    c.fillStyle=fog
    c.fillRect(0,0,n,n)
    c.globalCompositeOperation='source-atop'
    const tile=document.createElement('canvas')
    const brush=tile.getContext('2d')
    for(let k=6;k<=192;k*=2) {
      tile.width=tile.height=k
      const pixels=brush.createImageData(k,k)
      for(let i=0;i<pixels.data.length;i+=4) {
        const v=Math.random()**1.7*255
        pixels.data.set([v,v,v,255],i)
      }
      brush.putImageData(pixels,0,0)
      c.globalAlpha=1.5/Math.log2(k)
      c.drawImage(tile,0,0,n,n)
    }
    c.globalAlpha=1
    const pixels=c.getImageData(0,0,n,n)
    const p=pixels.data
    for(let i=0;i<p.length;i+=4) {
      p[i+3]*=smooth(p[i],32,185)
      p[i]=p[i+1]=p[i+2]=255
    }
    c.putImageData(pixels,0,0)
  })
  const clouds=Array.from({length:21},(_,i)=>{
    const cloud=new T.Sprite(new T.SpriteMaterial({map,transparent:true,depthWrite:false,fog:false}))
    cloud.material.rotation=sin(i)*.13
    cloud.scale.set(24+12*cos(i*4),4+sin(i*13),1)
    parent.add(cloud)
    return cloud
  })
  return (t,ending)=>{
    clouds.forEach((c,i)=>{
      const high=ending && i<7
      const a=2.4*i, d=high?5:14+5*sin(i)
      c.position.set(cos(a)*d+4*sin(t*.2+i),high?6+i*.92:sin(i*24)*1.05-.36+sin(t*.64+i)*.22,
        high?3+2*sin(a):sin(a)*d)
      c.material.color.setHex(ending?0xffe2c4:0x7de5f6)
      c.material.opacity=high?.94*(1-smooth(t,1.1,2.75)):ending?.23:.33
    })
  }
}

// Gold dust peels from the outer ring into the updraft. Each mote has its
// own azimuth, radius and phase so foreground and background move separately.
function pollen(parent) {
  const count=1270
  const geo=new T.BufferGeometry()
  const pos=new T.BufferAttribute(new Float32Array(count*3),3)
  const colors=new T.BufferAttribute(new Float32Array(count*3),3)
  geo.setAttribute('position',pos)
  geo.setAttribute('color',colors)
  const map=texture(32,c=>{
    const grad=c.createRadialGradient(16,16,0,16,16,16)
    grad.addColorStop(0,'white')
    grad.addColorStop(.31,'#fff9')
    grad.addColorStop(1,'#fff0')
    c.fillStyle=grad
    c.fillRect(0,0,32,32)
  })
  const points=new T.Points(geo,new T.PointsMaterial({map,size:.064,transparent:true,depthWrite:false,blending:T.AdditiveBlending,vertexColors:true}))
  points.frustumCulled=false
  parent.add(points)
  const seeds=Array.from({length:count},()=>[Math.random(),Math.random(),Math.random(),Math.random()])
  return (t,ending)=>{
    const up=smooth(t,4,9)
    const blast=ending?smooth(t,LANDING,LANDING+2.8):0
    seeds.forEach(([a,b,d,k],i)=>{
      const f=(k+t*(.052+.062*b)+(ending?0:up*.87))%1
      const burst=ending && i<830
      const r=burst?.3+blast*(1+d*7):.95+10*d*(ending?1:1-.68*up)
      const angle=a*PI*2+t*.084+(ending?0:up*(b*2+2))
      const h=burst?.05+sin(PI*blast)*b*1.8:f*(ending?7:7+up*13)
      const v=burst?7*sin(PI*blast):(.17+b**3*5.2)*sin(PI*f)*(.7+.3*sin(t*3+a*490))
      pos.setXYZ(i,sin(angle)*r+.64*sin(t*.6+a*56),h,cos(angle)*r)
      colors.setXYZ(i,v,v*(.4+b*.31),v*(.06+b*.18))
    })
    pos.needsUpdate=colors.needsUpdate=true
  }
}

export class Rituals {
  constructor(scene) {
    this.scene=scene
    this.root=new T.Group()
    scene.add(this.root)
    this.rider=createRider()
    this.rider.root.traverse(shadowSurfaces)
    this.sun=new T.DirectionalLight()
    this.sun.castShadow=true
    const {shadow}=this.sun
    shadow.mapSize.set(1536,1536)
    Object.assign(shadow.camera,{left:-10,right:10,top:10,bottom:-10,near:1,far:46})
    shadow.camera.updateProjectionMatrix()
    shadow.bias=-.00035
    shadow.normalBias=.032
    this.fill=new T.DirectionalLight(0xffebd5,1.4)
    this.fill.position.set(-2,4,3)
    this.skyLight=new T.HemisphereLight()
    this.glint=glow(this.root,0xffc056,4)
    this.root.add(this.rider.root,this.sun,this.fill,this.skyLight)
    this.mist=mist(this.root)
    this.dust=pollen(this.root)
    this.places={}
  }

  // Keep the two landscapes in independent groups so the other landscape's
  // lights, particles and geometry cannot leak into an establishing shot.
  draw(sim,camera) {
    const ending=sim.phase==='win'
    const t=ending?sim.arrival:sim.t
    const narrow=clamp((1.32-camera.aspect)*.84,0,.8)
    if (!this.places[sim.phase]) {
      const group=new T.Group()
      this.root.add(group)
      const update=ending?createSummit(group):createAltar(group)
      group.traverse(shadowSurfaces)
      this.places[sim.phase]={group,update}
    }
    for(const [key,{group}] of Object.entries(this.places))group.visible=key===sim.phase
    this.places[sim.phase].update(t,Math.min(1,t/(ending?ARRIVAL:INTRO)))
    this.mist(t,ending)
    this.dust(t,ending)
    const {root,vessel,traveler,update}=this.rider
    const {sun,skyLight,glint}=this
    const fog=this.scene.fog
    let roll, rush
    if(!ending){
      fog.density=.020
      fog.color.setHex(0x29667a)
      sun.position.set(1,4,-6).setLength(22)
      sun.color.setHex(0x86edff)
      sun.intensity=3.4
      skyLight.color.setHex(0xb1e4ff)
      skyLight.groundColor.setHex(0x89533e)
      skyLight.intensity=1.03
      const push=ease(t,-1.2,6.25)
      const rise=ease(t,6.45,9.3)
      const launch=smooth(t,8.45,INTRO)
      const turn=smooth(t,.1,8.5)
      const height=1.32+sin(t*2.4)*.047+2.65*rise+launch*13
      root.position.set(0,height,-launch*8)
      vessel.position.set(0,0,0)
      vessel.rotation.set(0,0,0)
      vessel.visible=true
      vessel.scale.setScalar(1)
      update(t,0,rise)
      traveler.scale.setScalar(1)
      glint.position.copy(root.position)
      glint.position.y-=.98
      glint.material.opacity=.25+rise
      const arc=-4.1+9.1*turn-5*ease(t,6,9.3)
      camera.position.set(arc,6.3-4.43*push+3.58*rise+launch*9,13-7.25*push+rise*5+narrow*3)
      camera.lookAt(0,1.2+push*.8+3.12*rise+launch*12,-.95+push*.95-launch*12)
      camera.fov=51-8*push+rise*12+launch*10+narrow*18
      roll=.022*cos(t*.85)
      rush=launch
    }else{
      fog.color.setHex(0x769acc)
      fog.density=.008
      sun.position.set(2,5,-8).setLength(22)
      sun.color.setHex(0xffd59b)
      sun.intensity=2.3+1.35*smooth(t,5,9)
      skyLight.color.setHex(0xfff0d4)
      skyLight.groundColor.setHex(0x536478)
      skyLight.intensity=1.56
      const drop=(1-clamp(t/3.35,0,1))**2
      const jump=smooth(t,3.18,LANDING)
      const dissolve=ease(t,3.34,4.86)
      const hop=sin(PI*jump)
      const h=1.52*(1-jump)+drop*12+.81*hop
      const final=ease(t,5.25,11.85)
      const glide=ease(t,-1,5)
      const breathe=sin((t-ARRIVAL)*.26)*final
      root.position.set(0,h,drop*3+1.3*(1-jump))
      update(t,.19*hop,drop*.62+hop*.41)
      // The tripod peels away to port as the traveller steps onto the rock.
      vessel.position.set(-2*sin(PI*dissolve)*(1-.63*narrow),1.52*jump+.66*dissolve-hop*.81,1.3*jump)
      vessel.rotation.set(0,dissolve*PI*2,dissolve*.3)
      vessel.scale.setScalar(1-dissolve)
      vessel.visible=dissolve<1
      traveler.scale.set(1,1-.08*Math.exp(-(((t-LANDING)/.16)**2)),1)
      glint.position.copy(root.position).add(vessel.position)
      glint.position.y-=.89*(1-dissolve)
      glint.material.opacity=.44*(1-dissolve)+sin(PI*dissolve)*1.14
      camera.position.set(-4.5+7*glide-2.5*final+breathe*.34,
        9*drop+5.4-3.85*glide+1.05*final+.09*breathe,14-9.5*glide+4.5*final+2*narrow)
      camera.position.z+=1.8*(1-jump)+.5*hop+3.2*narrow*(1-final)
      camera.lookAt(0,h+.38+.60*jump+.37*final,root.position.z-3*final)
      camera.fov=58-17*glide+8.5*final+narrow*20
      roll=-.053*(1-glide)
      rush=1-smooth(t,0,1.74)
    }
    camera.rotateZ(roll)
    camera.updateProjectionMatrix()
    return {roll,rush}
  }
}
