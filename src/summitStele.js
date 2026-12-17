import * as T from 'three'
import { basaltMap } from './dais.js'
import { LANDING } from './voyage.js'

const { sin, cos, PI } = Math
const jade = 0x677678, blue = 0x4a6066, ink = 0x273b43, ash = 0x98a29a
const bronze = 0xb98145, gold = 0xffd398, gilt = 0xf7b957

// Each course is cut separately, then batched by surface. Use the world of
// the stone itself for UVs so the grain runs through every moulding.
class Carving {
  points = []
  colors = []
  uv = []
  tint = new T.Color()

  add(geo, color, wear = 0) {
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

// The brush strokes are closed contours, including the joined horizontal
// and hook strokes. The same contours cut holes in the face and lay down
// the recessed gold leaf. No system fonts or transparent text cards.
function calligraphy() {
  const paths=[]
  function stroke(top, commands) {
    const s=new T.Shape()
    for(const [i,cmd] of commands.entries()) {
      const pts=cmd.map((n,k)=>k%2 ? top-.00635*n : (n-50)*.00655)
      if(!i)s.moveTo(...pts)
      else if(pts.length===2)s.lineTo(...pts)
      else if(pts.length===4)s.quadraticCurveTo(...pts)
      else s.bezierCurveTo(...pts)
    }
    s.closePath()
    paths.push(s)
  }

  stroke(2.098,[
    [32,8],[38,6,49,12,46,18],[44,27,44,47,44,61],[45,87,42,91,39,94],
    [35,93,33,84,34,77],[35,66],[23,73,15,84,12,82],[7,80,3,74,4,70],
    [10,70,17,68,35,58],[36,42],[22,46,15,53,9,41],[15,43,25,35,36,34],
    [36,16,36,13,32,8]
  ])
  stroke(2.098,[
    [51,9],[59,6,70,12,67,19],[64,29,63,40,62,49],[70,43,77,35,76,29],
    [82,30,92,38,88,42],[73,50,65,53,62,54],[61,71,60,77,69,77],
    [80,77,84,75,88,55],[90,71,91,74,96,80],[93,89,81,90,66,88],
    [57,87,51,83,52,69],[54,21,56,16,51,9]
  ])
  stroke(1.398,[
    [22,8],[30,8,45,13,42,23],[40,30,35,27,32,24],[25,12,24,10,22,8]
  ])
  stroke(1.398,[
    [11,31],[21,32,36,33,35,45],[34,50,29,50,25,47],[18,40,16,35,11,31]
  ])
  stroke(1.398,[
    [47,3],[57,1,66,9,64,14],[61,27,61,38,60,49],[68,48,76,46,83,43],
    [87,43,97,48,96,53],[95,56,83,54,75,55],[60,57],[61,87,59,94,55,98],
    [48,92,50,76,50,58],[35,61,23,65,15,68],[11,68,5,63,4,58],
    [18,59,35,54,50,51],[50,19,52,12,47,3]
  ])
  return paths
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

function scrollCrown(stone,metal,stars) {
  // Cloud shoulders rise on either side of the central sword-shaped finial.
  const profile=[[.49,2.257],[.612,2.329],[.61,2.437],[.576,2.513],
    [.467,2.526],[.415,2.644],[.332,2.704],[.207,2.708],[.12,2.82],[0,2.905]]
  const shape=outline([...profile,...profile.slice(0,-1).reverse().map(([x,y])=>[-x,y])])
  stone.cut(shape,-.238,.24,blue,.032,.024)
  stone.course(2.212,2.31,1.25,.738,jade,.024)
  metal.course(2.235,2.263,1.264,.755,bronze,.009)
  const brow=[[.034,2.364,.01],[.104,2.454,.043],[.264,2.489,.063],
    [.306,2.584,.045],[.258,2.631,.043],[.207,2.575,.028],[.238,2.577,.006]]
  const mane=[[.024,2.492,.012],[.12,2.636,.063],[.206,2.694,.049],
    [.392,2.666,.068],[.421,2.565,.062],[.353,2.417,.035],[.402,2.385,.009]]
  const curl=[[.141,2.337,.003],[.374,2.324,.032],[.538,2.38,.061],
    [.519,2.474,.046],[.462,2.447,.028],[.477,2.418,.004]]
  for(const side of [-1,1]){
    for(const [arc,tint] of [[brow,ash],[mane,jade],[curl,ash]]){
      scroll(stone,arc,.263,tint,.073,side)
      scroll(metal,arc.map(([x,y,w])=>[x,y,w*.18]),.334,bronze,.007,side)
    }
    // A pair of narrow amber slits under the brows of the guardian mask.
    const eye=outline([[.095,2.37],[.195,2.422],[.286,2.423],[.204,2.36]].map(([x,y])=>[side*x,y]))
    stars.cut(eye,.275,.289,gilt,.004)
  }
  function sword(w,low,high,d,col,batch){
    const y=.5*(high+low)
    batch.cut(outline([[0,low],[w*.65,y-.033],[w,y+.012],[0,high],[-w,y+.012],[-w*.65,y-.033]]),d-.073,d,col,.008)
  }
  sword(.139,2.293,2.91,.347,ink,stone)
  sword(.097,2.328,2.855,.361,bronze,metal)
  sword(.069,2.392,2.783,.377,blue,stone)
  sword(.028,2.476,2.691,.393,gold,stars)
}

export function buildSwordStele(parent,random,time) {
  const root = new T.Group()
  root.name='北斗剑碑'
  root.position.set(3.55,.03,-1.2)
  root.rotation.set(-.012,-.46,-.016)
  parent.add(root)
  const stone=new Carving(),metal=new Carving(),stars=new Carving()
  pedestal(stone,metal)
  stone.course(.535,2.265,1.086,.501,blue,.042,.015)
  // A recessed field between two worn, chamfered jambs. Keep the lip
  // well clear of the letters even when viewed from above during descent.
  const glyphs=calligraphy()
  const face=outline([[-.392,.56],[.392,.56],[.392,2.212],[-.392,2.212]])
  face.holes=glyphs
  stone.cut(face,.245,.273,ink)
  for(const s of glyphs)stars.cut(s,.252,.265,gilt)
  for(const side of [-1,1]){
    const rail=[[.391,.545],[.525,.545],[.51,1.221],[.52,2.236],[.398,2.236]]
    const path=outline(rail.map(([x,y])=>[x*side,y]))
    stone.cut(path,.152,.297,jade,.019,.014)
    const inside=.373*side
    metal.cut(outline([[inside,.556],[inside+side*.01,.556],[inside+side*.01,2.221],[inside,2.221]]),.271,.283,bronze)
    // Winding broken-key border with diamond stops cut in low relief.
    for(let j=0;j<7;j++){
      const y=.584+.229*j
      const shape=outline([[.409,y],[.451,y+.042],[.49,y],[.451,y-.032]].map(([x,v])=>[x*side,v]))
      metal.cut(shape,.309,.328,j%3===0?gilt:bronze,.003)
      scroll(stone,[[.45,y+.057,.013],[.48,y+.097,.014],[.426,y+.14,.013],[.46,y+.181,.009]],.315,ash,.017,side)
    }
  }
  // A miniature seven-star bronze inlay above the inscription.
  const dipper=[[-.202,2.126],[-.15,2.17],[-.087,2.156],[-.099,2.102],
    [-.017,2.127],[.095,2.13],[.203,2.175]]
  for(let i=0;i<dipper.length;i++){
    const [x,y]=dipper[i]
    stars.cut(outline([[x-.013,y],[x,y-.022],[x+.013,y],[x,y+.022]]),.274,.29,gold)
    const [u,v]=dipper[i===0?3:i-1]
    metal.cut(outline([[x,y+.005],[u,v+.005],[u,v-.005],[x,y-.005]]),.273,.28,gilt)
  }
  // Cinnabar cartouche and two hand-cut seal-script radicals.
  stars.cut(outline([[-.307,.605],[-.177,.61],[-.18,.789],[-.31,.784]]),.274,.279,0xc02319)
  for(let j=0;j<2;j++){
    const y=.628+j*.079
    const path=[[-.292,0],[-.292,.057],[-.201,.057],[-.201,.008],[-.261,.008],[-.261,.032],[-.226,.032]]
    const points=path.map(([x,v])=>[x,y+v+(random()-.5)*.005,.005])
    scroll(metal,points,.28,gold,.01)
  }
  scrollCrown(stone,metal,stars)

  const map=basaltMap()
  const params={map,bumpMap:map,vertexColors:true,side:T.DoubleSide}
  stone.bake(root,'青玉须弥座与碑身',new T.MeshStandardMaterial({...params,roughness:.78,bumpScale:.72,metalness:.1}))
  metal.bake(root,'鎏金云雷边饰',new T.MeshStandardMaterial({...params,roughness:.46,bumpScale:.26,metalness:.47,emissive:0x5b3312,emissiveIntensity:.34}))
  const leaf = new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.52,metalness:.23})
  // Tone the light with the local gold and cinnabar pigments, and let a
  // single narrow highlight sweep from the base to the crown on landing.
  const awaken={value:0}
  leaf.onBeforeCompile = shader=>{
    shader.uniforms.steleTime=time
    shader.uniforms.steleAwake=awaken
    shader.vertexShader='varying float chiselHeight;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      chiselHeight=position.y;`)
    shader.fragmentShader='uniform float steleTime,steleAwake; varying float chiselHeight;\n'+shader.fragmentShader
      .replace('#include <emissivemap_fragment>',`
        #include <emissivemap_fragment>
        float wave=1.-smoothstep(.02,.38,abs(chiselHeight-steleAwake*3.6));
        float shine=.84+.12*sin(steleTime*1.64+chiselHeight*2.3);
        totalEmissiveRadiance+=diffuseColor.rgb*(.18+shine*steleAwake+1.45*wave);
      `)
  }
  stars.bake(root,'北斗金书',leaf)
  return seconds=>{
    awaken.value=T.MathUtils.smoothstep(seconds,LANDING+.35,LANDING+2.95)
  }
}
