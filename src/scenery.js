import { sigilRing, constellations } from './sigils.js'
import { basaltMap } from './dais.js'
import * as T from 'three'
import { createSkyRiver } from './river.js'
import { ROUTE, clamp } from './voyage.js'

const tau = Math.PI * 2
const put = (parent, object, x=0, y=0, z=0) => {
  parent.add(object)
  object.position.set(x,y,z)
  return object
}
export const mesh = (parent, geometry, material, ...pos) => put(parent, new T.Mesh(geometry,material), ...pos)
export function texture(size, painter, height=size) {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = height
  painter(canvas.getContext('2d'), size)
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}
export const lightMat = (map, color=0xffffff, opacity=1) => new T.MeshBasicMaterial({
  map, color, opacity, transparent:true, depthWrite:false,
  blending:T.AdditiveBlending, side:T.DoubleSide, toneMapped:false
})
let glowMap
export function glow(parent, color, size, opacity=1, ...pos) {
  glowMap ??= texture(128, ctx => {
    const g = ctx.createRadialGradient(64,64,0,64,64,64)
    for (const [t, a] of [[0,1],[0.09,0.8],[0.24,0.31],[0.5,0.09],[1,0]]) g.addColorStop(t,'rgba(255,255,255,'+a+')')
    ctx.fillStyle = g
    ctx.fillRect(0,0,128,128)
  })
  const obj = put(parent, new T.Sprite(new T.SpriteMaterial({
    color, map:glowMap, opacity, blending:T.AdditiveBlending, transparent:true, depthWrite:false, toneMapped:false
  })), ...pos)
  obj.scale.setScalar(size)
  return obj
}

// Engrave the same celestial calendar on the altar, the portals and the shield.
export function astrolabe() {
  return texture(1024, (c,w) => {
    c.translate(w/2,w/2)
    c.fillStyle = c.strokeStyle = '#fff8d2'
    c.shadowColor = '#ff931b'
    c.shadowBlur = 6
    for (const r of [304,312,332,346,351,426,431,451,474,482]) {
      c.beginPath()
      c.arc(0,0,r,0,tau)
      c.lineWidth = r===431 ? 4 : 1.6
      c.stroke()
    }
    for(let i=0; i<144; i++) {
      c.rotate(tau/144)
      c.fillRect(-1,315,2, i%3 ? 7 : 16)
      c.fillRect(-1,450,2, i%6 ? 9 : 21)
      if (i%12===0) {
        c.save()
        c.translate(0,448)
        c.rotate(tau/8)
        c.strokeRect(-16,-16,32,32)
        c.fillRect(-8,-8,16,16)
        c.restore()
      }
    }
    sigilRing(c,36,388,59)
    c.shadowBlur=2
    c.globalAlpha=.62
    constellations(c,229,290,8)
    sigilRing(c,12,188,46,7)
  })
}

const pivot = new T.Object3D()
function instances(scene,geometry,material,n) {
  const batch = new T.InstancedMesh(geometry,material,n)
  batch.frustumCulled = false
  batch.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(batch)
  return batch
}
function stamp(batch,i,x,y,z,sx,sy,sz,rx=0,ry=0,rz=0) {
  pivot.position.set(x,y,z)
  pivot.scale.set(sx,sy,sz)
  pivot.rotation.set(rx,ry,rz)
  pivot.updateMatrix()
  batch.setMatrixAt(i,pivot.matrix)
  batch.instanceMatrix.needsUpdate = true
}

// Large slabs cleave along tilted planes. Keep shared edges together by
// evaluating the fault and pits in object space, including across UV seams.
function fragment(kind) {
  const geo=new T.IcosahedronGeometry(1,kind<2?4:1)
  const {position,uv}=geo.attributes
  const colors=new T.BufferAttribute(new Float32Array(position.count*3),3)
  geo.setAttribute('color',colors)
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i)
    const plane=y-.38*x+.13*z
    const fault=Math.sin(plane*13+kind*7)
    const cleave=Math.min(.79+.17*x,Math.max(-.68-.26*z,plane))
    const noise=.155*Math.sin(x*6+z*5+kind)+.083*Math.sin(z*11-y*8+kind)+.064*fault
    const r=1+noise
    position.setXYZ(i,x*r,(cleave+.38*x-.13*z)*r,z*r)
    uv.setXY(i,x+.46*z,y-.71*z)
    const v=.65+noise+Math.max(0,fault)**4*.45
    colors.setXYZ(i,v*.83,v*.92,v)
  }
  geo.computeVertexNormals()
  return geo
}

function debris(scene,stone) {
  const asteroids = []
  for(let j=0;j<4;j++) {
    const count=j<2?7:114
    const batch=instances(scene,fragment(j),stone,count)
    const rocks = Array.from({length:count},()=>{
      const size=j<2?.8+Math.random()**1.4*2.7:Math.random()**3*.48+.03
      const a = Math.random()*tau
      const r = 13+size*2.8+Math.random()*36
      return { x:r*Math.cos(a), y:r*Math.sin(a)*0.62, z:Math.random()*210, a, size }
    })
    asteroids.push({batch, rocks})
  }
  return (t,d,dragon)=>{
    for (const {rocks,batch} of asteroids) {
      // During the close-ups the camera flies outside the normal clear volume.
      batch.visible=dragon===0
      if(!batch.visible) continue
      rocks.forEach(({x,y,z,a,size},i)=>{
        const depth = (z+d)%210-190
        const s = size*T.MathUtils.smoothstep(depth,-126,-65)
        stamp(batch,i,x,y,depth,s,s*(1+.55*Math.sin(a*20)),s*(.82+.3*Math.cos(a*7)),a+t*.07,depth*.007,a)
      })
    }
  }
}

// Each key comprises a bevelled stone, a bronze lip and a floating finial.
// They close up around the rotating glyphs as the viewer nears the gate.
function gateKeys(gate) {
  const count=24
  const shapes=[]
  function arc(points) {
    const path=points.map(([u,r])=>{
      const a=u*tau/count
      return new T.Vector2(r*Math.sin(a),r*Math.cos(a))
    })
    shapes.push(new T.Shape(path))
  }
  arc([[-.45,22.96],[0,22.96],[.45,22.96],[.45,23.19],[0,23.19],[-.45,23.19]])
  arc([[-.458,23.48],[0,23.48],[.458,23.48],[.458,24.65],[.34,25.26],
    [.16,25.26],[0,24.64],[-.16,25.26],[-.34,25.26],[-.458,24.65]])
  arc([[-.12,25.66],[0,25.08],[.12,25.66],[0,27.55]])
  const geo=new T.ExtrudeGeometry(shapes,{depth:1.4,bevelSize:.078,bevelThickness:.14,bevelSegments:2})
  const {position,normal,uv}=geo.attributes
  const color=new T.BufferAttribute(new Float32Array(position.count*3),3)
  const tint=new T.Color()
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i)
    const r=Math.hypot(x,y)
    const edge=Math.abs(normal.getZ(i))
    const gilded=r<23.35 || (edge>.05&&edge<.99) || (r>25.45&&Math.abs(x)<.9)
    tint.setHex(gilded?0xf7b969:0x434459)
    color.setXYZ(i,tint.r,tint.g,tint.b)
    uv.setXY(i,.22*x+.23*z,.22*y+.16*z)
  }
  geo.setAttribute('color',color)
  const map=basaltMap()
  const frame=instances(gate,geo,new T.MeshStandardMaterial({
    map,bumpMap:map,bumpScale:.48,metalness:.32,roughness:.52,vertexColors:true,
    transparent:true,depthWrite:false
  }),count)
  frame.name='星门玉键'
  frame.renderOrder=-1
  return (t,ahead)=>{
    frame.visible=ahead<155
    if(!frame.visible)return
    const lock=1-T.MathUtils.smoothstep(ahead,38,155)
    frame.material.opacity=lock
    frame.rotation.z=-t*.076
    for(let i=0;i<count;i++){
      const a=i*tau/count
      const phase=t*1.15+i*4.3
      const gap=(1-lock)*(4+3*Math.sin(phase))+(i%3===0?.58:0)
      stamp(frame,i,-Math.sin(a)*gap,Math.cos(a)*gap,-2+1.32*Math.cos(phase),
        1,1,i%3===0?1.6:1,0,0,a)
    }
  }
}

function heavens(scene, runes) {
  const gate = put(scene, new T.Group())
  const keys=gateKeys(gate)
  const one = mesh(gate,new T.PlaneGeometry(36,36),lightMat(runes,0xffc970,0.9))
  const two = mesh(gate,new T.PlaneGeometry(48,48),lightMat(runes,0xffad57,0.58))
  const focus = glow(scene,0xffc066,77,0.9,0,2,-149)
  const flare = glow(scene,0xffbf59,10,1,0,2,-148)
  flare.scale.x = 73
  const glint = glow(scene,0xfff1b4,15,1,0,2,-147)
  glint.scale.x = 2
  for(const obj of [focus,flare,glint,one,two]) obj.material.fog=false
  const dome = put(scene,new T.Group())
  const dust = new T.BufferGeometry()
  const points = new Float32Array(3200*3)
  for(let i=0; i<points.length; i+=3) {
    const angle = Math.random()*tau, radius = 7+Math.random()**2*90
    points[i]=Math.cos(angle)*radius
    points[i+1]=Math.sin(angle)*radius
    points[i+2]=-Math.random()*124
  }
  dust.setAttribute('position',new T.BufferAttribute(points,3))
  const star=texture(32,c=>{
    const g=c.createRadialGradient(16,16,0,16,16,16)
    g.addColorStop(0,'#fff')
    g.addColorStop(.42,'#fffb')
    g.addColorStop(1,'#fff0')
    c.fillStyle=g
    c.fillRect(0,0,32,32)
  })
  for(let i=0;i<2;i++){
    const s = new T.Points(dust,new T.PointsMaterial({size:0.086,map:star,color:0xffdf9c,transparent:true,opacity:0.75,depthWrite:false,blending:T.AdditiveBlending}))
    put(dome,s,0,0,-124*i)
  }
  return (t,d) => {
    const ahead = Math.min(ROUTE-d, 1000-d%1000)
    const z = -Math.min(196,ahead)
    gate.position.set(0,2,z)
    gate.visible=ahead<750
    keys(t,ahead)
    const strength=1-T.MathUtils.smoothstep(ahead,100,750)
    gate.scale.setScalar(0.4+0.6*strength)
    one.material.opacity=0.93*strength
    two.material.opacity=0.67*strength
    one.rotation.z=t*0.12
    two.rotation.z=-t*0.076
    gate.rotation.y = Math.sin(t*0.31)*0.12
    focus.material.opacity = 0.65+Math.sin(t)*0.11
    dome.position.z = d%124+10
    dome.rotation.z = t*0.012
  }
}

export function scenery(scene,runes,fog) {
  const map=basaltMap()
  const stone = new T.MeshStandardMaterial({map,bumpMap:map,bumpScale:.94,roughness:.86,color:0x465567,flatShading:true,vertexColors:true})
  const updateSky=createSkyRiver(scene)
  const updateDebris=debris(scene,stone), updateHeavens=heavens(scene,runes)
  return sim=>{
    const {t,distance:d}=sim
    updateSky(t,d,sim.stage)
    updateDebris(t,d,sim.dragon)
    updateHeavens(t,d)
    const amber = clamp((d-890)/110,0,1) - clamp((d-1890)/110,0,1)
    const daylight = clamp((d-1890)/110,0,1)
    fog.color.setRGB(0.031+amber*0.15+daylight*0.41,0.14-amber*0.097+daylight*0.32,0.24-amber*0.18+daylight*0.32)
  }
}
