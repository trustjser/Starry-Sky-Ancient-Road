import * as T from 'three'
import { sigil } from './sigils.js'
import { texture } from './scenery.js'
import { basaltMap } from './dais.js'
import { LANDING } from './voyage.js'

const { sin, cos, PI } = Math
const jade = 0x677678, blue = 0x4a6066, ink = 0x273b43, ash = 0x98a29a
const bronze = 0xb98145, gold = 0xffd398

// Each course is cut separately, then batched by surface. Use the world of
// the stone itself for UVs so the grain runs through every moulding.
class Carving {
  points = []
  colors = []
  uv = []
  tint = new T.Color()

  add(geo, color, wear = 0) {
    if(geo.index)geo=geo.toNonIndexed()
    const {position:p, normal:n} = geo.attributes
    const tint = this.tint.setHex(color)
    for (let i = 0; i < p.count; ++i) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
      const facet = n.getY(i)
      const a = sin(x * 63 + y * 17 + z * 26) + .6 * sin(y * 93 - z * 22 + x * 34)
      const chip = wear * (.25 * a - Math.max(0, a - .95) ** 2 * 2.3)
      const light = (1 + .16 * a) * (facet < -.2 ? .53 : 1 + .24 * facet)
      this.points.push(x * (1 + chip), y + chip * .29, z * (1 + chip))
      this.colors.push(tint.r * light, tint.g * light, tint.b * light)
      this.uv.push(x + z * .67, y - z * .37)
    }
    geo.dispose()
  }

  cut(shape, back, front, color, bevel = 0, wear = 0) {
    const geo = new T.ExtrudeGeometry(shape, {
      depth: front - back, bevelEnabled: !!bevel, bevelSize: bevel,
      bevelThickness: bevel, bevelSegments: 2, curveSegments: 6
    })
    this.add(geo.translate(0, 0, back), color, wear)
  }

  // A pair of chamfered front corners catches the sunrise even at a grazing
  // camera angle. Dimensions refer to each step's finished top and bottom.
  course(bottom, top, width, depth, color, bevel, wear = .009) {
    const x = width / 2 - bevel, z = depth / 2 - bevel
    const r = Math.min(.11, x * .17)
    const shape = outline([
      [-x+r,-z], [x-r,-z], [x,-z+r], [x,z-r],
      [x-r,z], [-x+r,z], [-x,z-r], [-x,-z+r]
    ])
    const geo = new T.ExtrudeGeometry(shape, {
      depth: top-bottom-2*bevel, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2
    })
    this.add(geo.rotateX(-PI/2).translate(0,bottom+bevel,0),color,wear)
  }

  bake(parent, name, material) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(this.points,3))
    geo.setAttribute('color', new T.Float32BufferAttribute(this.colors,3))
    geo.setAttribute('uv', new T.Float32BufferAttribute(this.uv,2))
    geo.computeVertexNormals()
    const model = new T.Mesh(geo,material)
    model.castShadow = model.receiveShadow = true
    model.name = name
    parent.add(model)
    return model
  }
}

function outline(points) {
  return new T.Shape(points.map(([x,y])=>new T.Vector2(x,y)))
}

// Variable-width chiselling along the paired cloud scrolls. The centre ridge
// takes the light while the two shoulders sink into the darker substrate.
function scroll(batch, path, z, color, depth, sign = 1) {
  const spline = new T.CatmullRomCurve3(path.map(([x,y,w])=>new T.Vector3(sign*x,y,w)))
  const pts = spline.getPoints((path.length-1)*4)
  const pos = []
  let previous
  for(let i=0; i<pts.length; i++){
    const {x,y,z:w}=pts[i]
    const p=pts[Math.max(i-1,0)], q=pts[Math.min(i+1,pts.length-1)]
    const a=Math.atan2(q.y-p.y,q.x-p.x)
    const line=[-1,-.68,0,.68,1].map(t=>[
      x-w*sin(a)*t,y+w*cos(a)*t,z+depth*(1-t*t)*Math.min(1,w/.022)
    ])
    if(previous) for(let j=0;j<4;++j){
      pos.push(...previous[j],...line[j],...line[j+1],...previous[j],...line[j+1],...previous[j+1])
    }
    previous=line
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.computeVertexNormals()
  batch.add(g,color)
}

function pedestal(stone, metal) {
  for(const [lo,hi,w,d,col,b] of [
    [-.68,.046,1.62,1.08,blue,.047],[.04,.128,1.54,1.01,ash,.021],
    [.121,.207,1.42,.93,jade,.026],[.204,.337,1.23,.76,ink,.017],
    [.325,.378,1.35,.86,blue,.018],[.37,.459,1.51,.96,jade,.024],
    [.454,.526,1.34,.82,ash,.019],[.518,.57,1.17,.71,blue,.01]
  ])stone.course(lo,hi,w,d,col,b)
  metal.course(.185,.219,1.415,.94,bronze,.008)
  metal.course(.340,.367,1.43,.93,bronze,.007)
  // Rounded, overlapping lotus petals along the waist of the pedestal.
  for(let i=-4;i<=4;i++){
    const x=i*.125
    const leaf=new T.Shape()
    leaf.moveTo(x,.198)
    leaf.quadraticCurveTo(x+.112,.246,x,.347)
    leaf.quadraticCurveTo(x-.112,.246,x,.198)
    stone.cut(leaf,.36,.405,jade,.011)
    metal.cut(outline([[x,.222],[x+.011,.267],[x,.331],[x-.011,.267]]),.414,.422,bronze)
  }
}

// A bronze armillary on a low lotus pedestal. The fixed meridian is open
// above the horizon. Only the tilted calendar and inner orbit turn.
function calendarMap() {
  if (typeof document==='undefined')return null
  return texture(2048,c=>{
    c.fillStyle='#132c30'
    c.fillRect(0,0,2048,64)
    c.fillStyle=c.strokeStyle='#ffe2a3'
    for(let i=0;i<32;i++){
      sigil(c,i+6,32+64*i,32,43,46,6.5)
      c.fillRect(i*64,27,3,10)
    }
    c.fillRect(0,2,2048,2)
    c.fillRect(0,60,2048,2)
  },64)
}

function wheel(batch,r,width,depth,rotation){
  const profile=[[r-width,0],[r-width,.71*depth],[r-.74*width,depth],[r-.48*width,depth],
    [r-.35*width,.85*depth],[r+.35*width,.85*depth],[r+.48*width,depth],[r+.74*width,depth],
    [r+width,.71*depth],[r+width,0]]
  for(const side of [-1,1]){
    const path=profile.map(([x,y])=>new T.Vector2(x,side*y))
    batch.add(new T.LatheGeometry(path,88).rotateX(rotation),bronze)
  }
  for(const offset of [-.74,.74]){
    batch.add(new T.TorusGeometry(r+width*offset,.006,5,88).translate(0,0,depth)
      .rotateX(rotation-PI/2),gold)
  }
}

export function buildArmillary(parent) {
  const root=new T.Group()
  root.name='北斗浑天仪'
  root.position.set(3.54,.01,-1.28)
  root.rotation.y=-.28
  root.scale.setScalar(.91)
  parent.add(root)
  const stone=new Carving(),frame=new Carving(),belt=new Carving()
  pedestal(stone,frame)
  const center=1.275
  // Sculpt two curling supports wrapping around the lower meridian.
  for(const side of [-1,1]){
    for(const path of [
      [[.12,.55,.095],[.31,.646,.066],[.51,.696,.056],[.68,.826,.047],
        [.765,1.064,.035],[.71,1.188,.023],[.669,1.09,.006]],
      [[.32,.596,.026],[.494,.658,.043],[.61,.726,.035],[.699,.68,.02],[.66,.641,.01]],
    ]) {
      scroll(frame,path,.045,bronze,.065,side)
      scroll(frame,path.map(([x,y,w])=>[x,y,w*.18]),.114,gold,.009,side)
    }
    frame.add(new T.SphereGeometry(.059,12,8).translate(.711*side,center,0),gold)
    frame.add(new T.ConeGeometry(.055,.19,8).rotateZ(-side*PI/2).translate(.805*side,center,0),bronze)
  }
  const rim=new Carving()
  wheel(rim,.717,.036,.046,PI/2)
  for(const [r,y] of [[.074,.538],[.052,2.013]]){
    rim.add(new T.OctahedronGeometry(r).scale(1,1.92,1).translate(0,y-center,0),gold)
  }
  wheel(belt,.811,.021,.064,0)
  const map=basaltMap()
  const metal=new T.MeshStandardMaterial({map,bumpMap:map,bumpScale:.21,vertexColors:true,
    side:T.DoubleSide,metalness:.48,roughness:.42,emissive:0x5d340b,emissiveIntensity:.54})
  stone.bake(root,'青玉莲台',new T.MeshStandardMaterial({map,bumpMap:map,bumpScale:.68,
    vertexColors:true,roughness:.78,metalness:.13,side:T.DoubleSide}))
  frame.bake(root,'云纹双耳',metal)
  const fixed=rim.bake(root,'子午环',metal)
  fixed.position.y=center

  const orbit=new T.Group()
  root.add(orbit)
  orbit.position.y=center
  orbit.rotation.set(.39,.04,.31)
  belt.bake(orbit,'黄道环',metal)
  const calendar=new T.Mesh(new T.CylinderGeometry(.834,.834,.113,96,1,true),
    new T.MeshBasicMaterial({map:calendarMap(),color:0xb99d75}))
  calendar.name='符文历带'
  orbit.add(calendar)
  const inner=new T.Mesh(new T.TorusGeometry(.593,.014,7,84),
    new T.MeshStandardMaterial({color:0xba8950,roughness:.41,metalness:.45,emissive:0x6d4525}))
  inner.name='游环'
  inner.position.y=center
  root.add(inner)

  // An asymmetric bowl and curved handle, held in front of the inner orbit.
  const dipper=new T.Group()
  dipper.name='斗柄七曜'
  dipper.position.set(0,center,.072)
  root.add(dipper)
  const positions=[[-.243,.143],[-.482,.12],[-.39,-.128],[-.188,-.084],
    [.022,-.043],[.242,.104],[.449,.147]].map(([x,y])=>new T.Vector3(x,y,.025*cos(x*7)))
  const lines=new Carving()
  for(const [i,j] of [[0,1],[1,2],[2,3],[3,0],[3,4],[4,5],[5,6]]){
    lines.add(new T.TubeGeometry(new T.LineCurve3(positions[i],positions[j]),1,.011,6),bronze)
  }
  // Dark settings keep the individual lights legible against the bright clouds.
  for(const {x,y,z} of positions){
    lines.add(new T.TorusGeometry(.044,.014,8,22).translate(x,y,z),0x482c1e)
  }
  lines.bake(dipper,'斗柄金丝',metal)
  const stars=new T.InstancedMesh(new T.IcosahedronGeometry(1,1),
    new T.MeshStandardMaterial({color:0xffd08b,emissive:0xffaf3d,roughness:.25,metalness:.61}),7)
  stars.name='北斗七星'
  stars.frustumCulled=false
  dipper.add(stars)
  const pose=new T.Object3D()
  return seconds=>{
    const a=T.MathUtils.smoothstep(seconds,LANDING+.1,LANDING+3.36)
    calendar.rotation.y=.074*seconds+a*1.52
    calendar.material.color.setRGB(.57+.96*a,.43+.72*a,.23+.56*a)
    inner.rotation.set(-.23,.49+.28*sin(seconds*.33)+a*PI,.1)
    dipper.rotation.z=.088*sin(seconds*.43)-.12
    dipper.position.y=center+.021*sin(seconds*1.8)
    stars.material.emissiveIntensity=.16+2.32*a
    positions.forEach((p,i)=>{
      pose.position.copy(p)
      const bloom=T.MathUtils.smoothstep(a,.102*i,.25+.102*i)
      pose.scale.setScalar(.006+bloom*(.029+.003*sin(seconds*3.1+i*7)))
      pose.updateMatrix()
      stars.setMatrixAt(i,pose.matrix)
    })
    stars.instanceMatrix.needsUpdate=true
  }
}
