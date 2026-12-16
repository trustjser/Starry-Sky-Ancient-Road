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

function rockMap() {
  return texture(512,(ctx, w) => {
    ctx.fillStyle = '#41474b'
    ctx.fillRect(0,0,w,w)
    const layer = document.createElement('canvas')
    const brush = layer.getContext('2d')
    for (let k=4;k<=512;k*=2) {
      layer.width = layer.height = k
      const im = brush.createImageData(k,k)
      for (let i=0; i<im.data.length; i+=4) {
        const v = 145 * Math.random()
        im.data.set([v,v+3,v+8,255],i)
      }
      brush.putImageData(im,0,0)
      ctx.globalAlpha = k===512 ? 0.37 : 0.27
      ctx.drawImage(layer,0,0,w,w)
    }
    ctx.globalAlpha = 0.45
    for(let i=0;i<85;i++) {
      let x=w*Math.random(), y=w*Math.random()
      ctx.beginPath()
      ctx.moveTo(x,y)
      const angle = Math.random()*tau
      for(let j=0;j<9;j++) {
        x += 9*Math.cos(angle)+Math.random()*22-11
        y += 9*Math.sin(angle)+Math.random()*22-11
        ctx.lineTo(x,y)
      }
      ctx.lineWidth = Math.random()*1.4
      ctx.strokeStyle = '#161720'
      ctx.stroke()
    }
  })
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
    c.textAlign = 'center'
    c.font = '46px STKaiti, KaiTi, serif'
    for (const letter of '天地玄黄宇宙洪荒日月盈昃辰宿列张寒来暑往秋收冬藏金木水火土星霄汉') {
      c.rotate(tau/32)
      c.fillText(letter,0,-372)
    }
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

function debris(scene,stone) {
  const asteroids = []
  for(let j=0;j<2;j++) {
    const geo = new T.DodecahedronGeometry(1,1)
    const p = geo.attributes.position
    for(let i=0;i<p.count;i++){
      const x=p.getX(i), y=p.getY(i), z=p.getZ(i)
      const n=1+0.42*Math.sin(x*5+y*9+z*7+j*3)
      p.setXYZ(i,x*n,y*n,z*n)
    }
    geo.computeVertexNormals()
    const count = 100
    const batch = instances(scene,geo,stone,count)
    const rocks = Array.from({length:count},(_,i)=>{
      const size = i<3 ? 1.5+Math.random()*2 : Math.random()**3*0.51+0.03
      const a = Math.random()*tau
      const r = 12+size*2+Math.random()*42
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
        stamp(batch,i,x,y,depth,s,s*(1+0.54*Math.sin(a*20)),s*0.84,a+t*0.07,depth*0.007,a)
      })
    }
  }
}

function heavens(scene, runes) {
  const gate = put(scene, new T.Group())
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
  const map=rockMap()
  const stone = new T.MeshStandardMaterial({map,bumpMap:map,bumpScale:0.36,roughness:0.93,color:0x7893ac,flatShading:true})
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
