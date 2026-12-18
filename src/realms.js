import * as T from 'three'
import { stars, edges } from './explore.js'
import { mesh, glow, lightMat } from './scenery.js'
import { basaltMap } from './dais.js'

const tau=Math.PI*2
const {sin,cos}=Math

// A flared octagonal roof with swept corners, eaves picked out in brass.
function pagoda(){
  const profile=[[0,-14],[1,-9],[2,-6],[3,-5],[3,-4.7],[2,-4.5]]
  for(let i=0;i<5;i++){
    const h=i*3-4.5, r=2.4-i*.26
    profile.push([r*.86,h],[r*.75,h+1.9],[r*1.64,h+1.95],[r*1.65,h+2.1],[r,h+2.48],[r*.7,h+3])
  }
  profile.push([.35,11],[.6,11.3],[.15,12],[0,15])
  const g=new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),64)
  const pos=g.attributes.position,colors=[]
  for(let i=0;i<pos.count;i++){
    const j=i%profile.length,a=Math.floor(i/profile.length)
    const tip=(Math.abs(a%8-4)/4)**4
    const edge=j>=6&&(j-6)%6===3
    if(edge||j>=6&&(j-6)%6===2)pos.setXYZ(i,pos.getX(i)*(1+tip*.19),pos.getY(i)+tip*.89,pos.getZ(i)*(1+tip*.19))
    colors.push(...new T.Color(edge||j>=36||j===4?0xffcd6c:a%4===0?0x974322:0x23344b).toArray())
  }
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.computeVertexNormals()
  return g
}

export function createRealms(parent,runes){
  const world=new T.Group()
  parent.add(world)
  let seed=71
  const random=()=> (seed=seed*16807%2147483647)/2147483647
  const tower=pagoda(), masonry=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,metalness:.38,roughness:.52})
  const stone=new T.MeshStandardMaterial({color:0x657589,map:basaltMap(),flatShading:true})
  const rock=new T.DodecahedronGeometry(1,1)
  const debris=new T.InstancedMesh(rock,stone,850)
  const pose=new T.Object3D()
  for(let i=0;i<debris.count;i++){
    const r=1+random()**3*10
    pose.position.set(900*random()-450,(i%4?-1:1)*(13+r+random()*55),530*random()-265)
    pose.scale.set(r,r*(1+random()),r*.62)
    pose.rotation.set(random(),random(),random())
    pose.updateMatrix()
    debris.setMatrixAt(i,pose.matrix)
  }
  world.add(debris)
  const dust=[]
  for(let i=0;i<16000;i++)dust.push(random()*940-470,random()*220-110,random()*580-290)
  // Curved strands under the travel plane mark bearings between the seven stars.
  for(const [a,b] of edges){
    const p=stars[a],q=stars[b]
    for(let i=0;i<1400;i++){
      const t=random(),f=sin(Math.PI*t)
      dust.push(p.east+(q.east-p.east)*t+f*(9*sin(t*7)+random()**4*6),
        -6-f*(5+random()**3*6),-p.north-(q.north-p.north)*t+f*6*cos(t*9))
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(dust,3))
  world.add(new T.Points(g,new T.PointsMaterial({size:.13,color:0xffce88,transparent:true,opacity:.78,depthWrite:false,blending:T.AdditiveBlending})))
  const brass=new T.MeshStandardMaterial({color:0xdca462,metalness:.48,roughness:.35,emissive:0x492712})
  const ring=new T.TorusGeometry(10,.13,8,128)
  const disk=new T.PlaneGeometry(23,23)
  const jewel=new T.OctahedronGeometry(1)
  const sites=stars.map((s,i)=>{
    const base=new T.Group()
    world.add(base)
    base.position.set(s.east,0,-s.north)
    mesh(base,rock,stone,0,-18,0).scale.set(15,11,15)
    const floor=mesh(base,disk,lightMat(runes,s.color),0,-6.3,0)
    floor.rotation.x=-Math.PI/2
    const skyline=new T.Group()
    base.add(skyline)
    for(let j=0;j<8;j++){
      const a=(j+.5)*tau/8,r=18+4*sin(j*13)
      const towerSite=!s.hazard&&i!==1
      const spire=mesh(skyline,towerSite?tower:jewel,towerSite?masonry:brass,r*sin(a),-3,r*cos(a))
      if(towerSite)spire.scale.setScalar((.64+.25*cos(a*2))*(i===6?1.6:1))
      else {spire.scale.set(.72,7+4*cos(j*3),.72);spire.rotation.z=-.35*sin(a)}
      glow(skyline,s.color,4,.91,spire.position.x,spire.position.y+(towerSite?11:1)*spire.scale.y,spire.position.z)
    }
    const halo=new T.Group()
    halo.position.y=5
    base.add(halo)
    const rune=mesh(halo,disk,lightMat(runes,s.color,.86))
    const orbit=mesh(halo,ring,brass)
    const second=mesh(halo,ring,brass)
    second.rotation.x=1.22
    const heart=mesh(halo,jewel,new T.MeshStandardMaterial({color:s.color,emissive:s.color,metalness:.55,roughness:.22}))
    heart.scale.set(1.1,3,1.1)
    const aura=glow(halo,s.color,20,1.2)
    glow(halo,s.color,2,.84).scale.y=41
    glow(halo,0xffde96,22,.9).scale.y=.26
    return sim=>{
      const d=sim.range(i)
      base.visible=d<265
      if(!base.visible)return
      const t=sim.t+i
      skyline.rotation.y=.18*i
      floor.rotation.z=t*.13
      halo.rotation.y=-sim.bearing(i)-sim.heading
      halo.scale.setScalar(.38+.62*T.MathUtils.smoothstep(d,12,70))
      halo.position.y=5+sin(t)*.65
      orbit.rotation.y=.44*sin(t*.54)
      second.rotation.y=t*.58
      heart.rotation.y=t*1.4
      rune.rotation.z=-.18*t
      const lit=sim.seals.has(i)
      aura.material.opacity=lit?.32:1.1+.17*sin(2*t)
      rune.material.color.setHex(lit?0xffb349:s.color)
      rune.material.opacity=(lit?.39:.96)*(1-T.MathUtils.smoothstep(d,150,250))
    }
  })
  return sim=>{
    const a=sim.heading
    world.rotation.y=a
    world.position.set(-cos(a)*sim.east+sin(a)*sim.north,0,sin(a)*sim.east+cos(a)*sim.north)
    for(const update of sites)update(sim)
  }
}
