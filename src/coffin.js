import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const { PI, cos, sin, floor } = Math
const TAU = 2 * PI

function texture(image) {
  const map = new THREE.CanvasTexture(image)
  map.colorSpace = THREE.SRGBColorSpace
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.anisotropy = 4
  return map
}

// Corrosion grows in islands with pitted edges. Tile the same casting across the
// raised ornaments and the recesses, then burnish just their exposed surfaces.
function forge() {
  if (typeof document === 'undefined') return {}
  const n = 256
  let seed = 7919
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const grain = Float32Array.from({length:n*n}, random)
  function noise(x, y, step) {
    const i = floor(x / step), j = floor(y / step)
    const u = x / step - i, v = y / step - j, mask = n / step - 1
    const top = (j & mask) * n, bottom = ((j+1) & mask) * n, next = (i+1) & mask
    return (grain[top+i]*(1-u) + grain[top+next]*u)*(1-v)
      + (grain[bottom+i]*(1-u) + grain[bottom+next]*u)*v
  }
  const layers = Array.from({length:3}, () => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = n
    const ctx = canvas.getContext('2d')
    return {ctx, pixels:ctx.createImageData(n,n)}
  })
  for (let y=0; y<n; y++) for (let x=0; x<n; x++) {
    const veins = noise(x,y,32)*.28 + noise(x,y,16)*.2 + noise(x,y,8)*.16
      + noise(x,y,4)*.14 + noise(x,y,2)*.12 + grain[y*n+x]*.1
    const oxide = Math.min(1, Math.max(0,(veins-.522)*7.5))
    const pore = random()
    const shine = .77 + pore*.34 + (veins-.5)*1.4
    const pit = pore < .024 ? .27 : shine
    const rgb = [
      [94-40*oxide,83+33*oxide,68+37*oxide],
      [203-66*oxide,157-26*oxide,96+9*oxide],
      [138+pore*35-oxide*55,138+pore*35-oxide*55,138+pore*35-oxide*55],
    ]
    for(let layer=0;layer<3;layer++) {
      const data = layers[layer].pixels.data, p = (y*n+x)*4
      for(let channel=0;channel<3;channel++) data[p+channel] = rgb[layer][channel]*pit
      data[p+3] = 255
    }
  }
  const [metal,gilt,pits] = layers.map(({ctx,pixels}) => {
    ctx.putImageData(pixels,0,0)
    return texture(ctx.canvas)
  })
  pits.colorSpace = THREE.NoColorSpace
  return {metal,gilt,pits}
}

// The incised lines are drawn in pairs: dark channels, worn gilt beside them.
// Motifs are vector paths so the lid and side panels share the same vocabulary.
function engraving(burnished, width, height, paint) {
  if (!burnished) return null
  const canvas = document.createElement('canvas')
  const unit = 7
  canvas.width = width*unit
  canvas.height = height*unit
  const c = canvas.getContext('2d')
  c.scale(unit,unit)
  c.translate(width/2,height/2)
  c.fillStyle = '#252d2c'
  c.fillRect(-width/2,-height/2,width,height)
  c.lineJoin = 'round'
  c.lineCap = 'round'
  function line(path, weight=.44, color='#b6894f') {
    const mark = new Path2D(path)
    c.strokeStyle = '#090b0b'
    c.lineWidth = weight+1.02
    c.stroke(mark)
    c.strokeStyle = color
    c.lineWidth = weight
    c.stroke(mark)
  }
  const teal = '#708779'
  // A field of spiral thunder motifs under the larger reliefs.
  for (let x=-width/2; x<width/2; x+=5) for (let y=-height/2; y<height/2; y+=5) {
    c.save()
    c.translate(x,y)
    line('M0 0H4V4H.85V.92H3V3H1.85V2',.38,'#48564d')
    c.restore()
  }
  function spiral(x,y,size) {
    c.save()
    c.translate(x,y)
    c.scale(size,size)
    line('M-6 0 Q-5 2 -3 1 C-2 -4 4 -3 3 1 C2 4 -2 2 -1 0 Q0 -1 1 .3 M2 3 Q5 3 7 1',.64,teal)
    c.restore()
  }
  // A coiling archaic dragon with a forked antler, hooked mouth, whiskers and fins.
  function dragon() {
    const spine = 'M15 5 C32 9 26 -16 43 -15 C68 -15 42 19 67 14 C81 11 68 -15 89 -15 Q105 -15 101 2 Q95 13 88 6 Q83 -1 91 -4 Q97 -3 93 2'
    line(spine,7.7,'#ba8a4b')
    line(spine,5.68,'#738879')
    line(spine,2.05,'#44645c')
    line(spine,.62,'#ceb171')
    for (const [x,y,angle] of [[29,-3,-1],[54,-1,1.27],[75,1,-1.1]]) {
      c.save()
      c.translate(x,y)
      c.rotate(angle)
      for(let i=-8; i<9; i+=2.4) line(`M${i} -3.1 l1.4 3.1 -1.4 3.1`,.44,'#c59a58')
      c.restore()
    }
    line('M18 -4 Q34 -6 32 -18 L29 -14 29 -19 M22 -5 L29 -8 26 -10 19 -8',.89)
    line('M13 0 L15 -5 20 -8 27 -5 21 -1 26 1 19 2 22 7 13 3 8 4 9 1 Z',1.4,teal)
    line('M10 3 Q10 8 17 8 L21 12 Q14 11 11 8 M12 -1 Q13 -6 7 -7 C3 -8 5 -15 10 -12',.68)
    line('M16 -3 l2.6 1 -3.6 1.6 z',1,'#ffd989')
    line('M44 -11 L40 -5 30 5 33 7 37 4 39 9 M57 9 L51 13 48 6 43 7 45 11 M82 -9 L81 -3 88 14 86 18 89 16 93 18',1.44,teal)
    line('M98 10 Q104 7 108 -3 Q107 7 99 14 L103 11',1)
    spiral(39,14,1.1)
    spiral(65,-11,.95)
    spiral(17,16,.88)
    spiral(86,15,.7)
  }
  paint(c,line,dragon,spiral)
  c.resetTransform()
  c.globalCompositeOperation='multiply'
  c.globalAlpha=.78
  c.fillStyle=c.createPattern(burnished.image,'repeat')
  c.fillRect(0,0,canvas.width,canvas.height)
  c.globalCompositeOperation='screen'
  c.globalAlpha=.16
  c.fillRect(0,0,canvas.width,canvas.height)
  return texture(canvas)
}

function lidArt(c,line,dragon) {
  for (let i=0; i<2; i++) {
    c.save()
    c.translate(0,-73)
    for (const side of [-1,1]) {
      c.save()
      c.scale(.415*side,1)
      dragon()
      c.restore()
    }
    c.restore()
    c.rotate(PI)
  }
  // Cipher wheel and eight trigrams around the center of the lid.
  for (const r of [17,19,24,29,35,36,41,44,45]) {
    line(`M-${r} 0 a ${r} ${r} 0 1 0 ${r*2} 0 a ${r} ${r} 0 1 0 -${r*2} 0`, .55)
  }
  for (let i=0;i<8;i++) {
    line('M-6 -43H6 M0 -42V-38 M-10 -36L0 -44 10 -36 M-5 -25L0 -20 5 -25',.66)
    for(let j=0;j<3;j++) {
      const y = -34+j*1.9
      line(i & 1<<j ? `M-6 ${y} h5 m2 0 h5` : `M-6 ${y} h12`,1.25,'#b39a69')
    }
    c.rotate(PI/4)
  }
  line('M0 -15L15 0 0 15 -15 0 Z M0 -12V12 M-8 0H8 M-4 -4H4 M-4 4H4',1.14)
}

function panelArt(c,line,dragon) {
  for(let i=0;i<2;i++) {
    dragon()
    line('M0 -21H108V21H0 M1 -22H111V22H1',.56)
    c.scale(-1,1)
  }
}

export function createCoffin() {
  const root = new THREE.Group()
  const {metal,gilt,pits} = forge()
  const bronze = (color, map=metal, roughness=.57, metalness=.51, emissive=0x000000) =>
    new THREE.MeshStandardMaterial({ color,map:map || null,bumpMap:pits || null,bumpScale:.0035,roughness,metalness,emissive })
  const casting = bronze(0xecfaff)
  const black = bronze(0x81878b,metal,.57,.42)
  const jade = bronze(0xc4e4df,metal,.52,.42)
  const gold = bronze(0xffecca,gilt,.37,.62,0x1d0e04)
  const brass = bronze(0xaeaa98,gilt,.46,.56)
  const fire = new THREE.MeshBasicMaterial({color:0xdf6a19})
  const core = new THREE.MeshBasicMaterial({color:0xffc34d})

  const batches = new Map()
  const frame = new THREE.Matrix4()
  function place(mat,geo,x,y,z,rotation=0) {
    const g = geo.index ? geo.toNonIndexed() : geo
    g.rotateZ(rotation).translate(x,y,z).applyMatrix4(frame)
    const {position,normal,uv} = g.attributes
    // Project entire triangles together. A bevel and a broad plate use the same grain size.
    for (let i=0; i<position.count; i+=3) {
      const nx = Math.abs(normal.getX(i)+normal.getX(i+1)+normal.getX(i+2))
      const ny = Math.abs(normal.getY(i)+normal.getY(i+1)+normal.getY(i+2))
      const nz = Math.abs(normal.getZ(i)+normal.getZ(i+1)+normal.getZ(i+2))
      for(let j=i;j<i+3;j++) {
        const u = nx>ny && nx>nz ? position.getZ(j) : position.getX(j)
        const v = ny>=nx && ny>nz ? position.getZ(j) : position.getY(j)
        uv.setXY(j,u*.95-v*.29,v*.95+u*.29)
      }
    }
    if(!batches.has(mat)) batches.set(mat,[])
    batches.get(mat).push(g)
  }
  function box(mat,x,y,z,w,h,d,r=0,turn=0) {
    place(mat,r ? new RoundedBoxGeometry(w,h,d,1,r) : new THREE.BoxGeometry(w,h,d),x,y,z,turn)
  }
  function relief(mat,outline,z,depth,bevel=.006) {
    const profile = new THREE.Shape(outline.map(([x,y])=>new THREE.Vector2(x,y)))
    place(mat,new THREE.ExtrudeGeometry(profile,{
      depth,bevelSegments:1,bevelThickness:bevel,bevelSize:bevel,bevelEnabled:bevel>0
    }),0,0,z)
  }
  function stone(mat,x,y,z,rx,ry,rz,turn=0) {
    place(mat,new THREE.SphereGeometry(1,8,5).scale(rx,ry,rz),x,y,z,turn)
  }
  function ring(mat,x,y,z,r,thickness) {
    place(mat,new THREE.TorusGeometry(r,thickness,8,28),x,y,z)
  }
  function curl(mat,path,z,r,steps) {
    const curve = new THREE.CatmullRomCurve3(path.map(([u,v]) => new THREE.Vector3(u,v,z)))
    place(mat,new THREE.TubeGeometry(curve,steps,r,5),0,0,0)
  }
  function panel(map,width,height,depth,y=0) {
    if(!map) return
    const geo = new THREE.PlaneGeometry(width,height).translate(0,y,depth).applyMatrix4(frame)
    const material = new THREE.MeshStandardMaterial({
      map,bumpMap:map,bumpScale:.019,roughness:.74,metalness:.37
    })
    root.add(new THREE.Mesh(geo,material))
  }

  // Cast silhouette with a chamfered crown, tapered hollow, overhanging plinth
  // and a hairline of fire between the nested sarcophagi.
  function molding(mat, levels) {
    const points = [], indices = []
    for(const [y,w,l,b] of levels) {
      const base = points.length/3, a=w/2, d=l/2
      for (const [x,z] of [[-a+b,d],[a-b,d],[a,d-b],[a,-d+b],[a-b,-d],[-a+b,-d],[-a,-d+b],[-a,d-b]]) {
        points.push(x,y,z)
      }
      if (base) for(let i=0;i<8;i++) {
        const p=base-8+i, q=base-8+(i+1)%8
        indices.push(p,q,p+8,q,q+8,p+8)
      }
    }
    const offset=points.length/3-8
    for(let k=1;k<7;k++) indices.push(0,k+1,k,offset,offset+k,offset+k+1)
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position',new THREE.Float32BufferAttribute(points,3))
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(new Float32Array(points.length/3*2),2))
    geo.setIndex(indices)
    const flat=geo.toNonIndexed()
    flat.computeVertexNormals()
    place(mat,flat,0,0,0)
  }
  molding(black,[[-.97,1.93,4.11,.13],[-.78,1.96,4.14,.05],[-.17,1.96,4.14,.05],[-.06,2,4.18,.062]])
  molding(casting,[[-1,1.91,4.15,.081],[-.98,2.055,4.315,.071],[-.936,2.14,4.385,.071],
    [-.883,2.14,4.385,.071],[-.856,2.045,4.24,.049],[-.817,2.045,4.24,.049],[-.79,1.96,4.14,.044]])
  molding(brass,[[-.893,2.144,4.391,.074],[-.882,2.144,4.391,.074],[-.871,2.116,4.351,.072]])
  molding(gold,[[-.842,2.051,4.25,.047],[-.833,2.051,4.25,.047]])
  molding(jade,[[-.219,1.95,4.14,.042],[-.198,2.044,4.237,.06],[-.176,2.044,4.237,.06],[-.167,1.991,4.16,.052]])
  molding(fire,[[-.164,2.03,4.235,.056],[-.154,2.03,4.235,.056]])
  molding(casting,[[-.151,2.08,4.321,.083],[-.127,2.14,4.385,.08],[-.083,2.14,4.385,.08],
    [-.068,2.09,4.31,.063],[-.021,1.955,4.217,.077],[0,1.903,4.139,.072]])
  molding(brass,[[-.128,2.144,4.391,.08],[-.116,2.144,4.391,.08]])
  molding(gold,[[-.079,2.133,4.368,.08],[-.072,2.11,4.348,.08]])

  function cartouche(x,y,z,s) {
    for (const [mat,r,d] of [[black,1,0],[gold,.89,.012],[black,.8,.022],[brass,.64,.032]]) {
      box(mat,x,y,z+d,r*s,r*s,.034,.005,PI/4)
    }
    const glyph = [[0,.28],[.21,.07],[.064,.07],[.064,-.064],[.18,-.064],[0,-.28],
      [-.18,-.064],[-.064,-.064],[-.064,.07],[-.21,.07]]
    relief(fire,glyph.map(([u,v]) => [x+s*u,y+s*v]),z+.048,.006,.001)
  }

  // Raised animal masks with curled horns, deep eye sockets and a ring held
  // beneath the snout. The same cast is repeated at three physical sizes.
  function mask(x,y,z,s,loop) {
    for (const side of [-1,1]) {
      function cast(mat,points,offset,h,b=.006) {
        relief(mat,points.map(([u,v])=>[x+u*s*side,y+v*s]),z+offset*s,h*s,b*s)
      }
      cast(black,[[0,.25],[.16,.28],[.28,.205],[.462,.26],[.419,.06],[.287,-.12],[.214,-.188],[.093,-.122],[0,-.17]],0,.043)
      cast(jade,[[.057,.127],[.135,.183],[.204,.184],[.279,.117],[.448,.247],[.407,.091],[.273,-.06],[.112,-.107],[.05,.002]],.041,.037,.013)
      // Swept outer horn, horn channel and its gilt edge.
      cast(casting,[[.016,.04],[.083,.161],[.193,.2],[.29,.142],[.403,.16],[.436,.271],
        [.39,.228],[.309,.239],[.307,.278],[.231,.267],[.195,.231],[.113,.269],[.048,.236]],.045,.071,.009)
      cast(brass,[[.04,.106],[.104,.221],[.206,.187],[.242,.241],[.274,.246],[.256,.207],
        [.386,.198],[.411,.227],[.388,.18],[.279,.181],[.2,.158],[.118,.193]],.112,.015,.004)
      cast(gold,[[.042,.084],[.116,.163],[.198,.129],[.346,.151],[.217,.087],[.129,.112]],.108,.04,.008)
      cast(black,[[.048,.076],[.138,.125],[.239,.081],[.317,.121],[.219,.012],[.145,-.008]],.079,.04)
      cast(fire,[[.095,.059],[.154,.08],[.229,.046],[.169,.021],[.136,.022]],.119,.015,.002)
      cast(core,[[.128,.062],[.148,.063],[.194,.04],[.145,.037]],.134,.003,.001)
      cast(brass,[[.086,.034],[.135,-.032],[.248,-.008],[.354,.097],[.32,.008],[.247,-.061],[.159,-.067],[.106,-.051]],.074,.029,.005)
      cast(casting,[[.125,-.067],[.176,-.104],[.283,-.073],[.369,-.011],[.267,-.154],
        [.221,-.221],[.206,-.151],[.116,-.125]],.043,.044,.011)
      cast(gold,[[.065,-.112],[.128,-.095],[.128,-.151],[.089,-.213]],.087,.032,.004)
      cast(jade,[[.057,-.035],[.089,-.016],[.149,-.052],[.141,-.096],[.089,-.109],[.059,-.086]],.103,.068,.009)
      cast(black,[[.084,-.064],[.107,-.048],[.133,-.069],[.111,-.092]],.173,.007,.002)
      if(s>1) {
        // Sweeping gilt whiskers and flame-like cheek fins on the two main masks.
        const mirrored = path => path.map(([u,v]) => [x+u*side*s,y+v*s])
        curl(brass,mirrored([[.074,-.05],[.127,-.085],[.172,-.063],[.276,-.126],[.369,-.087],
          [.405,-.144],[.365,-.18],[.334,-.15],[.366,-.14]]),z+.121,.012,24)
        curl(gold,mirrored([[.128,-.107],[.211,-.176],[.296,-.167],[.348,-.219]]),z+.071,.006,10)
        cast(brass,[[.154,-.132],[.188,-.203],[.328,-.251],[.206,-.229],[.171,-.25]],.049,.032)
        cast(brass,[[.164,.235],[.202,.27],[.319,.287],[.255,.259],[.218,.231]],.125,.016,.003)
        cast(gold,[[.32,.073],[.439,.11],[.485,.194],[.463,.084],[.372,.039]],.072,.015,.003)
      }
    }
    relief(casting,[[0,.292],[.079,.163],[.042,.061],[.082,-.072],[0,-.12],[-.082,-.072],
      [-.042,.061],[-.079,.163]].map(([u,v])=>[x+u*s,y+v*s]),z+.088*s,.081*s,.014*s)
    box(gold,x,y+.18*s,z+.183*s,.073*s,.073*s,.02*s,.006*s,PI/4)
    box(fire,x,y+.18*s,z+.197*s,.042*s,.042*s,.012*s,0,PI/4)
    stone(brass,x,y+.036*s,z+.19*s,.026*s,.104*s,.022*s)
    ring(loop ? gold : brass,x,y-.188*s,z+.136*s,.128*s,.023*s)
    if (!loop) {
      if (s>1) for(let i=1;i<8;i++) {
        const a=i*PI/4
        box(gold,x+sin(a)*.128*s,y+(.128*cos(a)-.188)*s,z+.136*s,.017,.055,.055,0,-a)
      }
      ring(brass,x,y-.188*s,z+.04*s,.092*s,.009*s)
      cartouche(x,y-.188*s,z+.046*s,.108*s)
    }
  }

  const longFace=engraving(metal,224,46,panelArt)
  const lid=engraving(metal,96,212,lidArt)
  for(let face=0;face<4;face++) {
    const long=face%2===1
    frame.makeRotationY(face*PI/2)
    const half=long?2.07:.98, d=long?.98:2.07
    if (long) panel(longFace,3.2,.588,d+.003,-.505)
    for(const side of [-1,1]) {
      const x = side*(half-.066)
      // Folded right-angle straps bind the corners of the nested shells.
      box(casting,x,-.508,d+.053,.202,.72,.137,.023)
      box(brass,x,-.508,d+.118,.123,.695,.022,.007)
      box(jade,x,-.508,d+.125,.083,.639,.031,.012)
      for(const y of [-.778,-.239]) {
        box(casting,x,y,d+.089,.229,.114,.142,.013)
        box(brass,x,y,d+.156,.084,.085,.026,.006,PI/4)
        box(gold,x,y,d+.169,.048,.048,.022,0,PI/4)
      }
      for(const y of [-.661,-.518,-.375]) {
        box(gold,x,y,d+.144,.059,.059,.027,.006,PI/4)
      }
    }
    if (long) {
      for (const side of [-1,1]) {
        const x = 1.64*side
        box(black,x,-.503,d+.021,.49,.566,.068,.039)
        box(casting,x,-.503,d+.053,.426,.518,.041,.027)
        mask(x,-.48,d+.068,.716,false)
      }
      cartouche(0,-.509,d+.009,.258)
      for (let x=-1.27; x<=1.3; x+=.098) {
        box(brass,x,-.104,d+.092,.053,.021,.011)
        box(brass,x,-.916,d+.092,.053,.023,.011)
      }
    } else {
      for(const s of [-1,1]) {
        for(const y of [-.679,-.335]) {
          box(brass,s*.651,y,d+.014,.243,.228,.029,.012,PI/4)
          box(jade,s*.651,y,d+.029,.202,.184,.025,.008,PI/4)
          box(black,s*.651,y,d+.043,.167,.145,.018,0,PI/4)
          if(face===0) {
            const x=s*.651
            const turn = y<-.5 ? -1 : 1
            for (let j=0; j<2; j++) {
              const k = j ? 1 : -1
              box(brass,x+.034*k,y,d+.059,.1,.009,.012,0,-turn*k*PI/4)
              box(gold,x+.031*k,y-.043*turn,d+.059,.081,.008,.012,0,turn*k*PI/4)
            }
            box(fire,x,y,d+.064,.012,.124,.011)
            box(gold,x,y+.038*turn,d+.063,.042,.043,.012,0,PI/4)
          }
        }
      }
      mask(0,-.482,d+.017,1.087,false)
      if(face===2) for(const side of [-1,1]) mask(.72*side,-.462,d+.035,.47,true)
    }
  }
  frame.makeRotationX(-PI/2)
  panel(lid,1.76,3.961,.001)
  for(const side of [-1,1]) {
    box(brass,.89*side,0,.004,.017,3.97,.017)
    box(brass,0,1.991*side,.004,1.79,.02,.017)
    for (const s of [-1,1]) {
      const corner = path => path.map(([u,v]) => [u*side,v*s])
      relief(casting,corner([[.539,1.99],[.552,1.909],[.648,1.907],[.754,1.848],
        [.799,1.783],[.81,1.572],[.897,1.51],[.905,1.963],[.874,2.008]]),.003,.027,.012)
      relief(brass,corner([[.613,1.969],[.765,1.926],[.832,1.816],[.847,1.625],
        [.867,1.795],[.859,1.977]]),.032,.014,.004)
      box(jade,.817*side,1.91*s,.054,.132,.132,.048,.014,PI/4)
      box(gold,.817*side,1.91*s,.079,.067,.069,.017,0,PI/4)
      box(brass,.847*side,1.024*s,.009,.035,.719,.02)
      for(let j=0;j<6;j++) {
        box(gold,.84*side,(.748+j*.117)*s,.016,.044,.042,.023,0,PI/4)
      }
      const cloud = [[.843,.36],[.823,.707],[.696,.949],[.45,1.027],
        [.332,.911],[.41,.788],[.519,.85],[.466,.93],[.422,.884]]
      curl(brass,corner(cloud),.009,.012,34)
      curl(gold,corner([[.744,.992],[.611,.945],[.641,.819],[.76,.857],[.743,.919],[.702,.892]]),.011,.008,18)
      relief(jade,corner([[.812,1.43],[.848,1.57],[.917,1.556],[.916,1.244],[.845,1.23]]),.007,.021,.009)
      relief(brass,corner([[.84,1.428],[.865,1.51],[.886,1.389],[.866,1.286]]),.029,.017,.004)
    }
  }
  ring(brass,0,0,.003,.806,.011)
  ring(brass,0,0,.003,.35,.008)
  for (let i=0; i<8; i++) {
    const a=TAU*i/8
    box(gold,sin(a)*.806,cos(a)*.806,.012,.054,.054,.017,0,PI/4)
    box(fire,sin(a)*.806,cos(a)*.806,.022,.022,.022,.012,0,PI/4)
    for(let j=1;j<5;j++) {
      const theta = a+j*TAU/40
      box(brass,sin(theta)*.78,cos(theta)*.78,.006,.008,.047,.013,0,-theta)
    }
  }
  for (const [material, parts] of batches) {
    root.add(new THREE.Mesh(mergeGeometries(parts),material))
  }
  return root
}
