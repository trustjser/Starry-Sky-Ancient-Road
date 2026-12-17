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
    node.receiveShadow=true
    node.castShadow=!node.userData.receiveOnly
  }
}

// Layered volumetric cloud sea: high clouds part during descent, sunlit golden crests
// skim the cliff rim, and cool azure valley mist fills the deep chasm below.
function mist(parent) {
  const map=texture(512,(c,n)=>{
    const fog=c.createRadialGradient(n/2,n/2,0,n/2,n/2,n*.49)
    fog.addColorStop(0,'#fff')
    fog.addColorStop(.46,'#ffffffb0')
    fog.addColorStop(.78,'#ffffff38')
    fog.addColorStop(1,'#ffffff00')
    c.fillStyle=fog
    c.fillRect(0,0,n,n)
    c.globalCompositeOperation='source-atop'
    const tile=document.createElement('canvas')
    const brush=tile.getContext('2d')
    for(let k=8;k<=256;k*=2) {
      tile.width=tile.height=k
      const pixels=brush.createImageData(k,k)
      for(let i=0;i<pixels.data.length;i+=4) {
        const v=Math.random()**1.55*255
        pixels.data.set([v,v,v,255],i)
      }
      brush.putImageData(pixels,0,0)
      c.globalAlpha=1.42/Math.log2(k)
      c.drawImage(tile,0,0,n,n)
    }
    c.globalAlpha=1
    const pixels=c.getImageData(0,0,n,n)
    const p=pixels.data
    for(let i=0;i<p.length;i+=4) {
      p[i+3]*=smooth(p[i],34,192)
      p[i]=p[i+1]=p[i+2]=255
    }
    c.putImageData(pixels,0,0)
  })
  const clouds=Array.from({length:32},(_,i)=>{
    const cloud=new T.Sprite(new T.SpriteMaterial({map,transparent:true,depthWrite:false,fog:false}))
    cloud.material.rotation=sin(i*1.7)*.11
    const wide=i>=20?30+14*cos(i*3):24+11*cos(i*4)
    const tall=i>=20?5.5+1.8*sin(i*7):4.2+1.2*sin(i*13)
    cloud.scale.set(wide,tall,1)
    parent.add(cloud)
    return cloud
  })
  return (t,ending)=>{
    clouds.forEach((c,i)=>{
      if(!ending){
        c.visible=i<21
        if(!c.visible)return
        const a=2.4*i, d=14+5*sin(i)
        c.position.set(cos(a)*d+4*sin(t*.2+i),sin(i*24)*1.05-.36+sin(t*.64+i)*.22,sin(a)*d)
        c.material.color.setHex(0x699ad0)
        c.material.opacity=.23
        return
      }
      c.visible=true
      if(i<8){
        // High altitude cloud deck parted by the descending tripod
        const a=2.35*i
        c.position.set(cos(a)*5.4+3.2*sin(t*.22+i),6.2+i*1.02,2.8+2.2*sin(a))
        c.material.color.setHex(0xffe7c8)
        c.material.opacity=.88*(1-smooth(t,1.05,2.85))
      }else if(i<21){
        // Warm golden-peach dawn cloud crests wrapping the valley horizon
        const k=i-8
        const a=-PI*.88+(k/12)*PI*1.76+sin(k)*.12
        const d=13.5+6.5*sin(k*2.1)
        c.position.set(sin(a)*d+3.2*sin(t*.16+i),-1.15+sin(i*17)*.65+sin(t*.48+i)*.18,-Math.abs(cos(a))*d-2.5)
        c.material.color.setHex(k%3===0?0xffcfa0:0xffe4c4)
        c.material.opacity=.24+.06*sin(i)
      }else{
        // Cool cerulean shadow mist deep below the sheer cliff escarpment
        const k=i-21
        const a=2.15*k
        const d=9.5+5.5*cos(k*1.9)
        c.position.set(cos(a)*d+2.6*cos(t*.14+i),-2.85+sin(k*9)*.55+sin(t*.4+i)*.16,sin(a)*d-3.2)
        c.material.color.setHex(0x7aa4cb)
        c.material.opacity=.27
      }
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
    const progress=Math.min(1,t/(ending?ARRIVAL:INTRO))
    this.mist(t,ending)
    this.dust(t,ending)
    const {root,vessel,traveler,update}=this.rider
    const {sun,skyLight,glint}=this
    const fog=this.scene.fog
    let roll, rush
    if(!ending){
      fog.density=.016
      fog.color.setHex(0x225178)
      sun.position.set(4,4.1,-6).setLength(22)
      sun.color.setHex(0xc3e5ff)
      sun.intensity=4.35
      if(this.fill){
        this.fill.color.setHex(0xffdeb7)
        this.fill.intensity=1.68
        this.fill.position.set(-4,2,4)
      }
      skyLight.color.setHex(0x9dcfff)
      skyLight.groundColor.setHex(0x70412c)
      skyLight.intensity=.93
      const push=ease(t,-.8,5.84)
      const rise=ease(t,6.45,9.3)
      const launch=smooth(t,8.45,INTRO)
      const turn=smooth(t,.1,8.5)
      const height=1.222+(.075+.039*sin(t*2.4))*smooth(t,3.4,6.6)+2.65*rise+launch*13
      this.places.intro.update(t,progress,height,camera.aspect)
      root.position.set(0,height,-launch*8)
      vessel.position.set(0,0,0)
      vessel.rotation.set(0,0,0)
      vessel.visible=true
      vessel.scale.setScalar(1)
      update(t,0,rise,0,0,(1-.59*narrow)*(1-.83*launch))
      traveler.scale.setScalar(1)
      glint.position.copy(root.position)
      glint.position.y-=.98
      glint.material.opacity=.21+rise*.82
      const arc=-1.12+1.75*turn-.62*ease(t,6,9.3)
      camera.position.set(arc,6.78-5.27*push+3.48*rise+launch*9,11.84-5.63*push+rise*4.6+narrow*3.8)
      const offset=(.69+.46*push)*(1-rise)*(1-narrow)
      camera.lookAt(-offset,1.05+push*.63+3.38*rise+launch*12,-.86+push*.86-launch*12)
      camera.fov=51-8.5*push+rise*12+launch*10+narrow*21
      roll=.017*cos(t*.85)
      rush=launch
    }else{
      this.places.win.update(t,progress)
      fog.color.setHex(0x6e94bf)
      fog.density=.0068
      sun.position.set(2.2,4.4,-10.5).setLength(24)
      sun.color.setHex(0xffd292)
      sun.intensity=2.65+1.45*smooth(t,4.8,9.2)
      if(this.fill){
        this.fill.color.setHex(0x9cc2e6)
        this.fill.intensity=.82
        this.fill.position.set(-4,3,5)
      }
      skyLight.color.setHex(0xffeacc)
      skyLight.groundColor.setHex(0x284054)
      skyLight.intensity=1.18
      const drop=(1-clamp(t/3.35,0,1))**2
      const jump=smooth(t,3.18,LANDING)
      const dissolve=ease(t,3.30,4.92)
      const hop=sin(PI*jump)
      const h=1.52*(1-jump)+drop*12+.78*hop
      const final=ease(t,5.2,11.85)
      const glide=ease(t,-1,5)
      const breathe=sin((t-ARRIVAL)*.24)*final
      root.position.set(0,h,drop*3+1.26*(1-jump))
      const impactAge=t-LANDING
      const shock=impactAge>0&&impactAge<1.8?impactAge*10.8*Math.exp(-impactAge*4.1):0
      const gaze=ease(t,5.35,8.8)
      update(t,.15*hop,drop*.62+hop*.38,shock,gaze)
      // The Mother-Qi tripod glides calmly to port and ascends into golden Dao-light without top-spinning.
      vessel.position.set(-1.78*sin(PI*dissolve)*(1-.63*narrow),1.52*jump+.98*dissolve-hop*.78,1.26*jump-.38*dissolve)
      vessel.rotation.set(.08*dissolve,-.58*dissolve,.14*sin(PI*dissolve))
      vessel.scale.setScalar(1-dissolve*dissolve)
      vessel.visible=dissolve<1
      traveler.scale.set(1,1,1)
      glint.position.copy(root.position).add(vessel.position)
      glint.position.y-=.85*(1-dissolve)
      glint.material.opacity=.44*(1-dissolve)+sin(PI*dissolve)*1.32
      camera.position.set((-4.2+6.1*glide-1.9*final)*(1-.52*narrow)+breathe*.28,
        9*drop+5.35-3.88*glide+.88*final+.07*breathe,14-9.1*glide+3.95*final+2.5*narrow)
      camera.position.z+=1.75*(1-jump)+.48*hop+4.1*narrow*(1-final)
      // Pull back as the shot opens so the armillary and roots stay inside
      // the portrait safe area. Preserve the intimacy of the landing.
      const portrait=final*smooth(1-camera.aspect,.25,.6)
      camera.position.z+=4.6*portrait
      camera.position.y+=1.46*portrait
      camera.lookAt(0,h+.38+.58*jump+.18*final,root.position.z-3.35*final)
      camera.fov=57-16.5*glide+6.8*final+narrow*20
      roll=-.048*(1-glide)
      rush=1-smooth(t,0,1.74)
    }
    camera.rotateZ(roll)
    camera.updateProjectionMatrix()
    return {roll,rush}
  }
}
