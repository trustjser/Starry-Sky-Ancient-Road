import * as T from 'three'
import { mesh, glow, lightMat, texture } from './scenery.js'
import { basaltMap, createDais } from './dais.js'
import { sigil, sigilRing, constellations } from './sigils.js'
import { createIncense } from './incense.js'

const {sin,cos,PI} = Math
const tau = 2*PI
const smooth = T.MathUtils.smoothstep
const rand=i=>T.MathUtils.euclideanModulo(sin(i*531.08+5.54)*25364.4375,1)

// Small paper lanterns over the pass trace the wind across the valley.
// The lowest row starts below the rim, then clears it during the camera push.
function lanterns(root) {
  const count=63
  const profile=[[.26,-.58],[.31,-.53],[.43,-.13],[.46,.38],[.36,.55],[.001,.57]]
  const shell=new T.LatheGeometry(profile.map(([x,y])=>new T.Vector2(x,y)),12)
  const shade=new T.ShaderMaterial({
    side:T.DoubleSide,
    vertexShader:`
      varying vec2 v;
      void main(){
        v=vec2(uv.x,position.y);
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 v;
      void main(){
        float ribs=.79+.21*smoothstep(0.,.17,abs(fract(12.*v.x)-.5));
        float flame=exp(-6.*abs(v.y+.35));
        vec3 paper=mix(vec3(.49,.036,.005),vec3(6.4,2.82,.42),flame);
        float rim=1.-.68*smoothstep(.52,.56,abs(v.y));
        gl_FragColor=vec4(paper*ribs*rim,1.);
      }`
  })
  const objects=new T.InstancedMesh(shell,shade,count)
  const halo=texture(64,c=>{
    const g=c.createRadialGradient(32,32,0,32,32,32)
    g.addColorStop(0,'#ffe198')
    g.addColorStop(.18,'#ff943885')
    g.addColorStop(.52,'#fd6d1517')
    g.addColorStop(1,'#ff5e0000')
    c.fillStyle=g
    c.fillRect(0,0,64,64)
  })
  const light=new T.InstancedMesh(new T.PlaneGeometry(5,5),lightMat(halo,0xffb052,.96),count)
  objects.frustumCulled=light.frustumCulled=false
  root.add(objects,light)
  const pivot=new T.Object3D()
  const seeds=Array.from({length:count},(_,i)=>{
    const r=rand(i+123)
    const a=(i%2?-1:1)*(.22+.99*rand(i+245))
    return {x:sin(a)*(22+53*r),y:rand(i+447)*(6+r*14)-6,z:-cos(a)*(22+53*r),
      size:.19+.33*rand(i+87)**2,rate:.46+.72*rand(i+71)}
  })
  return t=>{
    seeds.forEach(({x,y,z,size,rate},i)=>{
      pivot.position.set(x+.59*t+sin(t*.48+i),y+t*rate,z+.72*sin(t*.61+i))
      pivot.rotation.set(.09*cos(i+t),i+t*.19,.13*sin(i+t*.84)-.14)
      pivot.scale.setScalar(size)
      pivot.updateMatrix()
      objects.setMatrixAt(i,pivot.matrix)
      pivot.position.y-=.33*size
      pivot.rotation.set(0,0,0)
      pivot.updateMatrix()
      light.setMatrixAt(i,pivot.matrix)
    })
    objects.instanceMatrix.needsUpdate=light.instanceMatrix.needsUpdate=true
  }
}

// A carved star chart in the three unbroken courses of the basalt dais.
function diagram(root) {
  const map=texture(2048,c=>{
    c.translate(1024,1024)
    c.strokeStyle=c.fillStyle='#ffefce'
    const ring=(r,w)=>{
      c.beginPath()
      c.arc(0,0,r*240,0,tau)
      c.lineWidth=w
      c.stroke()
    }
    for(const r of [.27,.57,.69,.89,1.06,1.21,1.46,1.7,2.08,2.27,3.43,3.6,4.04]) ring(r,2)
    constellations(c,542,822,12)
    sigilRing(c,36,454,69)
    sigilRing(c,64,916,78,11)
    for(let i=0;i<80;i++){
      c.rotate(tau/80)
      c.fillRect(-2,-343,4,i%5?13:42)
      if(i%5)continue
      c.save()
      c.translate(0,-210)
      c.rotate(PI/4)
      c.lineWidth=3
      c.strokeRect(-13,-13,26,26)
      c.fillRect(-6,-6,12,12)
      c.restore()
    }
    for(let i=0;i<8;i++){
      c.rotate(tau/8)
      c.beginPath()
      c.moveTo(-23,-68)
      c.quadraticCurveTo(9,-82,0,-125)
      c.quadraticCurveTo(-37,-81,-23,-68)
      c.stroke()
    }
  })
  const plate=mesh(root,new T.PlaneGeometry(2048/240,2048/240),lightMat(map,0xffb34b),0,.012,0)
  plate.rotation.x=-PI/2
  const inlay=mesh(root,plate.geometry,new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,color:0x4a2913}),0,.009,0)
  inlay.rotation.set(-PI/2,0,.004)
  plate.renderOrder=2
  const wash=glow(root,0xffac3c,2,.3,0,.11,0)
  const lantern=new T.PointLight(0xffa330,1,5,1.7)
  lantern.position.set(.19,.36,.52)
  root.add(lantern)
  const rings=[.93,1.33,1.78].map((r,i)=>{
    const band=mesh(root,new T.RingGeometry(r,r+.012,128),lightMat(null,i===1?0xffdf86:0xff9e38))
    band.rotation.x=-PI/2
    return band
  })
  return (t,p)=>{
    const pulse=.82+.18*cos(t*3.5)
    const surge=smooth(p,.19,.71)
    plate.material.opacity=(.56+1.17*surge)*pulse
    lantern.intensity=.44+surge*1.55
    wash.material.opacity=.28+pulse*surge*.54
    rings.forEach((r,i)=>{
      const u=(p*2.2+i/3)%1
      r.scale.setScalar(.7+u*.99)
      r.position.y=.03+.23*u*surge
      r.material.opacity=sin(PI*u)*(.48+surge)
    })
  }
}

// Fractured basalt steles, set at different elevations across the pass.
// Each slab has a solid bevelled core, flaking outer ribs and a recessed seal.
function stones(root,map) {
  const rock=new T.MeshStandardMaterial({map,bumpMap:map,bumpScale:1.12,roughness:.74,metalness:.12,vertexColors:true})
  const seals=[]
  const actor=new T.Object3D(),v=new T.Vector3(),normal=new T.Vector3()
  const nm=new T.Matrix3()
  const table=[
    [-10.7,5.9,-11.3,1.81,-.15,0xffebbe],
    [11.6,7.15,-13.4,1.87,-.21,0xff9853],
    [-8.3,3.48,-16.3,1.45,.16,0x60e6c5],
    [9.1,3.7,-18.2,1.82,-.13,0x8fcfff],
    [18.7,6.7,-16.8,2.24,-.16,0xffbd60],
  ]
  table.forEach(([x,top,z,width,lean,hex],id)=>{
    const positions=[],normals=[],uv=[],colors=[]
    const group=new T.Group()
    root.add(group)
    const a=-Math.atan2(x,6-z)
    const yaw=a+sin(id*17)*.22
    const pivot=new T.Object3D()
    pivot.position.set(x,top,z)
    pivot.rotation.set(.11*sin(id*15),yaw,lean,'YXZ')
    pivot.updateMatrixWorld()
    const transform=new T.Matrix4()
    const seed=13*id
    function crag(i,sx,sy,sz,cx,cy,cz) {
      const shape=new T.Shape()
      const jitter=k=>rand(seed*37+i*87+k)
      shape.moveTo(-.49,-.84)
      shape.lineTo(-.5,-.28-jitter(5)*.31)
      shape.lineTo(-.48,-.067)
      shape.lineTo(-.29,-.032)
      shape.lineTo(.18,-.019*jitter(7))
      shape.lineTo(.31,-.028)
      shape.lineTo(.48,-.087*jitter(3))
      shape.lineTo(.49,-.63)
      shape.lineTo(.32,-.96)
      shape.lineTo(-.18,-1)
      const g=new T.ExtrudeGeometry(shape,{depth:1,bevelEnabled:true,bevelSize:.045,bevelThickness:.066,bevelSegments:1})
      g.translate(0,0,-.5)
      actor.position.set(cx,cy,cz)
      actor.rotation.set(i?(jitter(11)-.5)*.32:0,i?jitter(12)*1.17:0,i?(jitter(4)-.5)*.33:0)
      actor.scale.set(sx,sy,sz)
      actor.updateMatrix()
      transform.multiplyMatrices(pivot.matrixWorld,actor.matrix)
      nm.getNormalMatrix(transform)
      const {position,normal:n}=g.attributes
      const tint=new T.Color(i?0x697482:0x414b58).multiplyScalar(.73+.77*jitter(2))
      for(let k=0;k<position.count;k++){
        v.fromBufferAttribute(position,k).applyMatrix4(transform)
        normal.fromBufferAttribute(n,k).applyMatrix3(nm).normalize()
        positions.push(...v.toArray())
        normals.push(...normal.toArray())
        uv.push(v.x*.39+v.z*.23,v.y*.34-v.x*.08)
        const shade=(.53+smooth(v.y,-4,top)*.68)*(n.getZ(k)>.98?.94:1.58)
        colors.push(tint.r*shade,tint.g*shade,tint.b*shade)
      }
      g.dispose()
    }
    crag(0,width,top+8,.96,0,0,0)
    for(let k=1;k<=58;k++){
      const r=.09+.31*rand(k+seed)
      const crest=k<=6
      const y=crest?.76*rand(k*19+seed)-.21:-rand(k+37+seed)*(top+1.9)-.27
      crag(k,r*width,.36+rand(k+51)**2*2.65,.27+r*1.14,
        (k%2?1:-1)*width*((crest?.34:.44)+.19*rand(k+18)),y,.25+rand(k)*.27)
    }
    const script=texture(256,c=>{
      c.fillStyle=c.strokeStyle='#fff5d2'
      for(let i=0;i<5;i++){
        c.save()
        c.translate(126,124+i*194)
        c.rotate(.08*sin(i*34+id*5))
        sigil(c,i+id*5,0,0,142,168,5.7)
        c.restore()
      }
      // Incandescent seams spread up the edge and occasionally fork
      // towards the carved glyphs. Preserve a dark gutter on either side.
      c.shadowBlur=14
      c.shadowColor='#ffad47'
      for(let k=0;k<14;k++){
        const sign=k%2?1:-1
        let x=sign>0?7:249,y=rand(k+32+seed)*1024
        c.beginPath()
        c.moveTo(x,y)
        for(let j=0;j<11;j++){
          x+=26*(rand(j+k*37+seed)-.5)+sign*2.3
          y+=rand(k+j*23)*14
          c.lineTo(x,y)
          if(j===5){
            c.lineTo(x+sign*17,y+5)
            c.lineTo(x+sign*23,y+21)
            c.moveTo(x,y)
          }
        }
        c.lineWidth=k%3?2.6:5
        c.stroke()
      }
    },1024)
    const geometry=new T.BufferGeometry()
    for(const [key,array,size] of [['position',positions,3],['normal',normals,3],['uv',uv,2],['color',colors,3]])
      geometry.setAttribute(key,new T.Float32BufferAttribute(array,size))
    mesh(group,geometry,rock).name='五色残碑'
    const plate=mesh(group,new T.PlaneGeometry(.81*width,width*3.24),lightMat(script,hex))
    plate.position.set(0,-width*1.67-.23,.57).applyMatrix4(pivot.matrixWorld)
    plate.quaternion.copy(pivot.quaternion)
    plate.material.color.multiplyScalar(1.87)
    const source=new T.Vector3(0,-1.32,.73).applyMatrix4(pivot.matrixWorld)
    const fire=glow(group,hex,3.4,.32,...source.toArray())
    const tint=new T.Color(hex)
    seals.push({x,group,source,angle:Math.atan2(source.x,source.z),plate,fire,tint})
  })
  return seals
}

export function createAltar(parentGroup){
  const root=new T.Group()
  root.name='五色祭坛'
  parentGroup.add(root)
  const map=basaltMap()
  const platform=createDais(root,map)
  const chart=diagram(root)
  const tablets=stones(root,map)
  const incense=createIncense(root,tablets)
  const lights=lanterns(root)
  return (t,p,h,aspect=16/9)=>{
    platform(t,p)
    chart(t,p)
    lights(t)
    // Keep the steles and the sources of their filaments in the same
    // composition on narrow screens, without squeezing the carvings.
    const spread=Math.min(1,(aspect/1.8)**.63)
    tablets.forEach((stone,i)=>{
      const {x,group,source,plate,fire}=stone
      group.position.x=x*(spread-1)
      source.x=group.position.x+fire.position.x
      stone.angle=Math.atan2(source.x,source.z)
      const awaken=smooth(p,.075+i*.032,.29+i*.032)
      const pulse=.83+.17*sin(t*2.2+3*i)
      plate.material.opacity=.37+awaken*pulse
      fire.material.opacity=awaken*pulse*.58
    })
    incense(t,p,h)
  }
}
