import { makeDing } from './ding.js'
import * as THREE from 'three'

const { sin, cos, PI } = Math
const tau = PI * 2
const gold = 0xf6bc63, brass = 0xb37c38
const ink = 0x122735, jade = 0x18787b
const silk = 0xfff8e9, lining = 0xb2d2d1, scarlet = 0xdd291d, hair = 0x121423

// Join the hair, cloth panels and ornaments by material, keeping shared normals
// on each individual surface. The fourth coordinate is a per-vertex shade.
class Batch {
  positions = []
  colors = []
  indices = []
  tailoring = []

  grid(color, cols, rows, vertex, wrap = false) {
    const base = this.positions.length / 3
    const stride = wrap ? cols : cols + 1
    const tint = new THREE.Color(color)
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i < stride; i++) {
        const [x, y, z, shade = 1] = vertex(i / cols, j / rows, j)
        this.positions.push(x, y, z)
        if (color===silk) this.tailoring.push(base+(stride*j)+i)
        this.colors.push(tint.r * shade, tint.g * shade, tint.b * shade)
        if (j === rows || i === cols) continue
        const a = base + j * stride + i
        const b = base + j * stride + (i + 1) % stride
        this.indices.push(a, b, a + stride, b, b + stride, a + stride)
      }
    }
  }

  // Stack elliptical cross sections [height, half width, half depth, center X, center Z].
  loft(color, profile, segments = 24, shape) {
    this.grid(color, segments, profile.length - 1, (u, t, i) => {
      const [y, w, d = w, x = 0, z = 0] = profile[i]
      const a = u * tau
      return shape ? shape(a, t, x, y, z, w, d) : [x + w * sin(a), y, z + d * cos(a)]
    }, true)
  }

  oval(color, x, y, z, w, h, d, segments = 12) {
    this.grid(color, segments, Math.ceil(segments / 2), (u, v) => {
      const a = u * tau, b = (v - .5) * PI
      return [x + w * sin(a) * cos(b), y + h * sin(b), z + d * cos(a) * cos(b)]
    }, true)
  }

  cord(color, radius, points, steps = points.length * 2, sides = 5) {
    const path = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)))
    const frames = path.computeFrenetFrames(steps, false)
    const centers = path.getSpacedPoints(steps)
    this.grid(color, sides, steps, (u, t, i) => {
      const p = centers[i].clone()
      p.addScaledVector(frames.normals[i], cos(u * tau) * radius)
      p.addScaledVector(frames.binormals[i], sin(u * tau) * radius)
      return p.toArray()
    }, true)
  }

  mesh(group, params, dynamic = false) {
    const geometry = new THREE.BufferGeometry()
    const position = new THREE.Float32BufferAttribute(this.positions, 3)
    geometry.setAttribute('position', position)
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3))
    if (params.map && this.tailoring.length) {
      // Project in rest space so the threads travel with individual folds.
      const uv=new THREE.BufferAttribute(new Float32Array(position.count*2),2)
      for(const i of this.tailoring){
        uv.setXY(i,.5+position.getX(i)*.66,position.getY(i)/1.55)
      }
      geometry.setAttribute('uv',uv)
    }
    geometry.setIndex(this.indices)
    geometry.computeVertexNormals()
    if (dynamic) {
      position.setUsage(THREE.DynamicDrawUsage)
      geometry.attributes.normal.setUsage(THREE.DynamicDrawUsage)
    }
    const material = new THREE.MeshStandardMaterial({
      vertexColors: true, side: THREE.DoubleSide, ...params
    })
    const mesh = new THREE.Mesh(geometry, material)
    group.add(mesh)
    return mesh
  }
}

let damask
function silkBrocade() {
  if (damask || typeof document==='undefined') return damask
  const sheet=document.createElement('canvas')
  sheet.width=sheet.height=1024
  const c=sheet.getContext('2d')
  c.fillStyle='white'
  c.fillRect(0,0,1024,1024)
  const dye=c.createLinearGradient(0,60,0,975)
  for (const [stop,color] of [[0,'#eee5d7'],[.22,'#f3f0df'],[.38,'#aeb4b3'],[.54,'#ced9d4'],[.74,'#f4f3ec'],[1,'#80999a']])
    dye.addColorStop(stop,color)
  c.fillStyle=dye
  c.fillRect(20,0,990,1024)
  // Curling cloud embroidery and concentric wave borders at the hem.
  c.translate(512,0)
  const brocade = new Path2D('M-44 0Q-29-10-19-6Q0-30 19-6Q29-10 44 0Q25-3 10 5Q0 15-10 5Q-25-3-44 0ZM-15-3Q0-20 15-3Q0 9-15-3')
  c.lineWidth=2
  c.strokeStyle='#9076553d'
  for(let y=15;y<990;y+=39)for(let x=-545;x<495;x+=98){
    c.save()
    c.translate(x+(y%2)*49,y)
    c.stroke(brocade)
    c.restore()
  }
  for(const side of [-1,1]) {
    c.save()
    c.scale(side,1)
    for (const [x,y,size,rotation] of [[209,847,1.18,-.48],[98,844,.68,.22],[204,751,.54,-.68],
      [298,437,.83,-.89],[258,359,.48,-.77],[123,96,.59,.14]]){
      c.save()
      c.translate(x,y)
      c.rotate(rotation)
      c.scale(size,size)
      const plume=new Path2D('M-105 9Q-62 14-44-12C-17-50 18 2-11 1Q-20 0-13-8M-13-24C0-67 71-55 46-19Q27 0 25-17Q25-26 37-21M57-18C86-42 104 1 76 2Q63 1 70-9M113 14Q63-3 17 15Q-8 26-79 16M42 24C2 62-36 37-18 32M89 20Q70 19 48 38')
      c.strokeStyle='#75532e'
      c.lineWidth=10
      c.stroke(plume)
      c.strokeStyle='#d9b364'
      c.lineWidth=5.6
      c.stroke(plume)
      c.fillStyle='#ac814a'
      const leaf=new Path2D('M0 0Q10-21 36-20Q22-2 0 0')
      for(let i=0;i<3;i++){
        c.save()
        c.translate(51+13*i,14+i*8)
        c.rotate(.88-i*.32)
        c.fill(leaf)
        c.restore()
      }
      c.restore()
    }
    c.lineWidth=3
    for(let j=0;j<3;j++)for(let i=0;i<7;i++){
      c.strokeStyle=j%2?'#577f80':'#b98b44'
      for(let k=0;k<3;k++){
        c.beginPath()
        c.arc(59*i+(j%2)*29,904+j*20,30-k*8,PI,tau)
        c.stroke()
      }
    }
    c.restore()
  }
  damask=new THREE.CanvasTexture(sheet)
  damask.colorSpace=THREE.SRGBColorSpace
  damask.anisotropy=4
  return damask
}

function makeTraveler(traveler) {
  const cloth = new Batch(), metal = new Batch()
  const skin = 0xefba95

  for (const side of [-1,1]) {
    const x = side * .113, z = -.046 * side
    cloth.loft(ink, [[-.03,.045,.09,x,z], [.05,.057,.125,x,z-.04], [.106,.043,.057,x,z],
      [.3,.061,.062,x,z], [.61,.094,.09,x,z]], 12)
    cloth.oval(0x201b1d, x, .033, z-.046, .058,.037,.133)
    metal.loft(brass, [[.085,.054,.084,x,z-.02],[.102,.049,.072,x,z-.01]], 12)
  }
  const skirtShape = (a, t, x, y, z, w, d) => {
    const angle = a + (.95 - y) * .48
    const billow = (1 - y) * (.118 * sin(a * 10) + .073 * sin(a * 6))
    const flare = (1 - y) ** 2
    return [x + sin(angle) * w * (1 + billow) + .038 * flare,
      y + flare * (.079 * cos(angle) + .041 * cos(a * 4)),
      z + cos(angle) * d * (1 + billow) + .21 * flare, .83 + billow * 2]
  }
  cloth.loft(ink, [[.09,.255,.211],[.2,.224,.211],[.46,.151,.148],[.96,.117,.104]], 48, skirtShape)
  cloth.loft(silk, [[.155,.369,.332],[.224,.35,.304],[.327,.301,.271],
    [.559,.221,.21],[.724,.187,.152],[.94,.134,.118]], 84, skirtShape)
  cloth.loft(ink, [[.145,.377,.341],[.157,.373,.34],[.174,.363,.334]], 84, skirtShape)
  metal.loft(gold, [[.171,.366,.337],[.18,.364,.334]], 84, skirtShape)
  // Split coat panels cut on the bias with a blue-green silk lining.
  for (const side of [-1, 1]) {
    const panel = (batch, color, lo, hi, top = 0, bottom = 1) => batch.grid(color, hi-lo > .4 ? 36 : 2, bottom-top > .4 ? 20 : 1, (u,v) => {
      const q = lo + u * (hi-lo)
      const t = top + v * (bottom-top)
      const a = side * (.17 + q*1.21 + .12 * sin(t*5 + q*2))
      const y = .968 - t * (.74 - .108 * q + .084 * sin(q*PI)) + .052*t*t*cos(12*q+side)
      const folds = sin(q*18 + t*4) + .42*sin(q*31-t*4)
      const radius = .123 + .08*t + .303*t*t + .028 * folds * t
      return [radius * sin(a) + .048*t*t, y, .032 + .222*t*t + cos(a) * radius, .81 + .19*folds]
    })
    for (const [batch,color,lo,hi] of [[metal,gold,0,.035],[cloth,ink,.035,.06],
      [cloth,jade,.06,.13],[metal,gold,.13,.14],[cloth,silk,.14,1]]) {
      panel(batch,color,lo,hi,0,.944)
      panel(metal,gold,lo,hi,.944,.957)
      panel(cloth,jade,lo,hi,.957,.988)
      panel(metal,gold,lo,hi,.988,1)
    }
  }

  // Crossover robe and short shoulder mantle.
  const torso = [[.9,.136,.108],[1.02,.147,.119],[1.135,.185,.128],
    [1.281,.21,.14],[1.376,.224,.122],[1.421,.193,.103],[1.463,.093,.086]]
  cloth.loft(silk, torso, 36, (a,t,x,y,z,w,d) => {
    const fold = .026 * sin(a*9 + y*6) + .018 * cos(a*7-y*2)
    return [sin(a)*w*(1+fold), y, cos(a)*d*(1+fold), .96 + fold*2]
  })
  cloth.loft(silk, [[1.303,.226,.149],[1.394,.245,.124],[1.432,.18,.113],[1.468,.09,.091]], 32)
  cloth.loft(jade, [[1.297,.226,.151],[1.323,.232,.146]], 32)
  metal.loft(gold, [[1.319,.232,.15],[1.332,.236,.145]], 32)
  cloth.loft(silk, [[1.421,.114,.109],[1.491,.086,.089]], 24)
  for (const s of [-1,1]) {
    cloth.cord(lining,.033,[[s*.093,1.454,-.062],[s*.066,1.329,-.12],[-s*.02,1.191,-.115],[-s*.121,1.031,-.068]])
    metal.cord(gold,.006,[[s*.073,1.461,-.074],[s*.048,1.331,-.153],[-s*.04,1.192,-.139],[-s*.137,1.047,-.084]])
  }
  cloth.loft(ink, [[.893,.152,.137],[.925,.151,.134],[1.013,.161,.13],[1.038,.161,.131]])
  cloth.loft(scarlet, [[.935,.153,.138],[.97,.158,.137],[.99,.16,.134]])
  for (const y of [.907,.928,.994,1.024]) {
    metal.loft(gold, [[y,.165,.14],[y+.009,.164,.14]])
  }
  metal.oval(gold,0,.977,.141,.063,.067,.015)
  cloth.oval(jade,0,.977,.156,.036,.042,.013)
  for (const s of [-1,1]){
    // Inlaid belt plaques, twin knots and a hanging jade drop.
    metal.cord(brass,.008,[[0,.967,.159],[.047*s,1.025,.147],[.081*s,1.018,.128],[.053*s,.966,.158],[.089*s,.923,.121]])
    cloth.cord(scarlet,.016,[[0,.974,.167],[.073*s,1.001,.164],[.094*s,.962,.158],[.052*s,.929,.166],[.01*s,.98,.187]])
    metal.cord(brass,.005,[[.042*s,.97,.163],[.057*s,.866,.213],[.073*s,.802,.251]])
    metal.oval(gold,.073*s,.801,.254,.019,.034,.014,8)
    cloth.oval(jade,.073*s,.803,.265,.012,.024,.009,8)
  }

  for (const s of [-1,1]) {
    // The extended sleeves gather at the elbow then fall in deep folds toward the back.
    const sleeve = (a,t,x,y,z,w,d) => {
      const k = Math.max(0,1.38-y)
      const fold = .102*sin(7*a+3*y) + .048*sin(4*a-y*6)
      return [s*(x + w*sin(a)*(1+fold)-.19*k), y - .39*k*cos(a) - .109*k*sin(a),
        z + d*cos(a)*(1+fold) + k*k*.55, .84+1.72*fold]
    }
    cloth.loft(silk, [[.827,.138,.218,.427,.019],[.912,.148,.201,.408,.016],
      [1.045,.121,.17,.345,.013],[1.181,.107,.13,.286,.013],[1.283,.101,.112,.239,.003],
      [1.364,.087,.099,.209,0],[1.413,.048,.077,.198,0],[1.426,0,0,.189,0]], 36, sleeve)
    cloth.loft(ink, [[.82,.125,.178,.416,.02],[.79,.146,.22,.433,.028],[.845,.145,.219,.427,.022]], 36, sleeve)
    cloth.loft(jade, [[.842,.144,.224,.427,.022],[.875,.15,.22,.425,.021]], 36, sleeve)
    metal.loft(gold, [[.789,.15,.223,.433,.028],[.8,.148,.223,.432,.026]], 36, sleeve)
    metal.loft(gold, [[.87,.151,.221,.425,.021],[.883,.151,.22,.421,.021]], 36, sleeve)
    cloth.loft(silk, [[1.304,.112,.13,.227,0],[1.388,.093,.117,.205,0],
      [1.428,.057,.083,.18,0],[1.434,0,0,.166,0]], 24, sleeve)
    metal.loft(gold, [[1.299,.116,.131,.227,0],[1.316,.112,.131,.227,0]], 24, sleeve)
    metal.cord(brass,.012,[[.079*s,1.448,.082],[.195*s,1.417,.088],[.262*s,1.362,.096],[.312*s,1.289,.066]])
    // Bracers, thumbs and fingertips emerge just beyond the opening.
    cloth.cord(ink,.044,[[.322*s,1.157,0],[.369*s,.984,-.007],[.401*s,.897,-.04]])
    metal.oval(brass,.405*s,.901,-.039,.054,.038,.053)
    cloth.oval(skin,.408*s,.862,-.042,.033,.064,.038)
    cloth.oval(skin,.395*s,.835,-.067,.016,.034,.024,8)
    for (let i=0;i<4;i++) {
      cloth.oval(skin,(.431-i*.004)*s,.809 + .008*Math.abs(i-1),i*.015-.061,.011,.04,.01,8)
    }
  }

  // Head and high tied knot. Loose locks stream out behind the collar.
  cloth.oval(skin,0,1.493,-.007,.067,.097,.062)
  cloth.loft(skin, [[1.504,.019,.034,0,-.073],[1.527,.061,.072,0,-.044],
    [1.605,.099,.104,0,-.021],[1.675,.102,.114,0,-.009],[1.724,.087,.085],[1.757,.013,.012]], 24)
  cloth.oval(skin,0,1.592,-.122,.015,.027,.014)
  for (const s of [-1,1]) {
    cloth.oval(skin,.096*s,1.588,0,.017,.037,.02)
    cloth.oval(hair,.039*s,1.619,-.116,.02,.005,.005,8)
    cloth.cord(hair,.005,[[.019*s,1.635,-.122],[.048*s,1.643,-.115],[.075*s,1.64,-.096]])
    metal.cord(gold,.004,[[.102*s,1.559,0],[.104*s,1.502,.015]])
    metal.oval(gold,.104*s,1.497,.015,.01,.016,.01,8)
  }
  cloth.oval(0x924a3f,0,1.554,-.122,.021,.004,.004,8)
  cloth.loft(hair, [[1.519,.077,.047,0,.064],[1.601,.109,.08,0,.058],
    [1.674,.123,.128,0,.006],[1.732,.108,.113],[1.773,.069,.076,0,.018],[1.794,.038,.033,0,.03]], 32)
  cloth.oval(hair,0,1.847,.038,.063,.095,.067,20)
  cloth.loft(scarlet,[[1.777,.061,.069,0,.033],[1.814,.073,.075,0,.034]])
  metal.loft(gold,[[1.8,.072,.072,0,.035],[1.815,.076,.076,0,.035],[1.829,.075,.076,0,.035]])
  metal.cord(gold,.008,[[-.142,1.839,.051],[0,1.836,.051],[.124,1.829,.051]])
  for (const side of [-1,1]) {
    metal.oval(brass,side*.106,1.835,.051,.014,.022,.016,8)
    metal.cord(gold,.007,[[0,1.788,.094],[.044*side,1.832,.099],[.018*side,1.912,.084],[0,1.946,.066]])
  }
  // A jade coronet at the base of the knot, pinned by a gilt hairpin.
  metal.oval(brass,0,1.789,.104,.049,.037,.015,12)
  cloth.oval(jade,0,1.789,.117,.029,.025,.012,12)
  for (const side of [-1,1]){
    cloth.cord(hair,.011,[[side*.082,1.72,-.075],[side*.103,1.644,-.058],[side*.112,1.566,-.047],[side*.136,1.484,.008]])
    const pin=side*.157
    metal.cord(gold,.006,[[0,1.8,.11],[pin*.48,1.82,.09],[pin,1.839,.051]])
    metal.oval(brass,pin,1.839,.051,.012,.011,.012,8)
    for (let i=0;i<4;i++) {
      cloth.cord(i%2?0x30242a:hair,.008,[[side*(.044+.017*i),1.562,.111-.014*i],
        [side*(.062+.018*i),1.685,.119-.021*i],[side*(.039+.009*i),1.775,.085]])
    }
  }

  const robe = cloth.mesh(traveler,{roughness:.56,map:silkBrocade()??null},true)
  const ornaments = metal.mesh(traveler,{metalness:.55,roughness:.28,emissive:0x422007},true)
  return [wind(robe),wind(ornaments),streamers(traveler)]
}

// Each lock and streamer has two authored centre lines. Flight carries them
// back along +Z. The breeze over the pass sweeps them left, past the shoulder.
// The two edges always travel on the same moving frame, even as it twists.
function streamers(traveler){
  const mane=new Batch(), satin=new Batch()
  const strands=[]
  const curve=(path,n)=>new THREE.CatmullRomCurve3(path.map(p=>new THREE.Vector3(...p))).getSpacedPoints(n)
  function strand(batch,shade,trail,breeze,width,phase,steps,round=false) {
    const start=batch.positions.length/3
    const count=round?6:7
    // Store the cross-section in the spare two axes of the initial profile.
    batch.grid(shade,round?count:count-1,steps,(a,t)=>{
      if (round) return [sin(a*tau),cos(a*tau),0,.76+.22*cos(a*tau*2)]
      const x=a*2-1
      return [x,.19*cos(x*PI),0,.84+.17*sin(x*4+.74)+.13*sin(t*21)]
    },round)
    if(!round)for(let i=0;i<=steps;i++){
      const k=3*(start+i*count)
      batch.colors[k]=.97
      batch.colors[k+1]=.38
      batch.colors[k+2]=.09
    }
    strands.push({start,steps,count,round,width,phase,trail:curve(trail,steps),breeze:curve(breeze,steps)})
  }

  // Broad overlapping locks carry the silhouette. Finer hair escapes from
  // that silhouette in small arcs and loose curls at the tips.
  for(let i=0;i<21;i++){
    const fine=i>8, u=fine?(i-14.5)/5.5:(i-4)/4
    const x=u*.097, offset=.09*sin(i*8), wave=cos(i*2.64)
    const length=(fine?1.39:1.22)+.14*wave-.21*Math.abs(u)
    const pin=[x*.44,1.79,.082-.021*Math.abs(u)]
    const neck=[x,1.636,.156-.079*Math.abs(u)]
    const tail=[pin,neck,[x*1.12,1.49,.221-.061*Math.abs(u)],
      [.018+x*1.45,1.307,.357],[x*1.6+offset,1.14,.524+wave*.043],
      [.113+x*1.89,.898+offset+.154*Math.abs(u),.795],
      [.154+x*1.96+offset,.638+.193*Math.abs(u)+offset,.979-.119*Math.abs(u)]]
    const fly=[pin,neck,[-.158+x*.83,1.514+.047*wave,.204],
      [-.397,1.447+offset*.49,.29+.14*u],
      [-.683,1.46+.086*wave+.043*u,.37+.17*u],
      [-length*.84,1.428+u*(fine?.22:.129),.369+offset],
      [-length,1.38+(fine?.24:.132)*u+offset,.301+.18*u],
      [-length-.041*wave,1.265+(fine?.23:.149)*u,.272-.11*sin(i*45)]]
    strand(mane,i%3===0?0x25212b:hair,tail,fly,fine?.004:.025+wave*.003,i*2.2,36,true)
  }

  for(const side of [-1,1]){
    const knot=[.016*side,.975,.188]
    const trail=[knot,[side*.19,.901,.373],[side*.43,.814,.55],
      [side*.673,.733,.862],[side*.882,.532,1.116],[side*.922,.573,1.38],
      [side*1.09,.43,side<0?1.62:1.47]]
    const fly=side<0?[knot,[-.355,.869,.33],[-.61,.737,.38],
      [-1.003,.664,.478],[-1.533,.84,.344],[-1.985,.966,.297],
      [-2.294,.93,.236],[-2.41,.735,.241],[-2.52,.561,.36]]:
      [knot,[-.221,.721,.292],[-.551,.691,.396],[-1.18,.923,.452],
      [-1.57,.802,.521],[-1.87,.587,.515],[-2.235,.458,.447],
      [-2.471,.31,.419],[-2.469,.185,.391],[-2.711,.095,.374]]
    strand(satin,side<0?0xd9160c:0xb01708,trail,fly,side<0?.089:.079,side<0?.58:3.92,62)
    const pin=[.042*side,1.794,.102]
    strand(satin,scarlet,[pin,[.17*side,1.74,.29],[.32*side,1.59,.65],[.43*side,1.39,.99]],
      [pin,[-.173,1.78,.197],[-.275,1.752+side*.041,.24],[-.475,1.675+.062*side,.27]],
      .018,side*1.8,22)
  }
  const locks=mane.mesh(traveler,{roughness:.36},true)
  const ribbons=satin.mesh(traveler,{roughness:.46,emissive:0x390201},true)
  // Set the common anchor near the waist for camera and shadow culling.
  for(const mesh of [locks,ribbons])mesh.geometry.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,1,0),3.4)
  const surfaces=[ribbons,locks].map(({geometry})=>({
    section:geometry.attributes.position.array.slice(), ...geometry.attributes
  }))
  const centers=Array.from({length:1+Math.max(...strands.map(s=>s.steps))},()=>new THREE.Vector3())
  const tangent=new THREE.Vector3(), axis=new THREE.Vector3(), cross=new THREE.Vector3()
  function move(time,bank,boost,shock,breeze) {
    for(const {start,steps,count,round,width,phase,trail,breeze:fly} of strands){
      const motion=round?.127:width*1.46
      const {section,position,normal}=surfaces[Number(round)]
      for(let i=0;i<=steps;i++){
        const t=i/steps, a=time*3.16-t*8+phase*.32
        const w=motion*t*t
        const center=centers[i].lerpVectors(trail[i],fly[i],breeze)
        center.x+=w*(sin(a)-1.3*bank)
        center.y+=w*(sin(a*1.22+phase)+.32*sin(a*2.17)+boost*2.06)
        center.z+=w*(cos(a*.9)-.53*breeze+boost*1.61)
        const kick=shock*w*(3+.61*sin(a))
        center.x+=kick*Math.sign(center.x)
        center.y+=kick*.81
        center.z+=kick
      }
      axis.set(round?1:0,round?0:1,0)
      for(let i=0;i<=steps;i++){
        const t=i/steps, center=centers[i]
        tangent.subVectors(centers[Math.min(steps,i+1)],centers[Math.max(0,i-1)]).normalize()
        // Parallel transport avoids the sudden flips of a Frenet frame at inflections.
        cross.crossVectors(tangent,axis).normalize()
        axis.crossVectors(cross,tangent)
        const twist=round?0:phase*.33+2.64*PI*t+.56*sin(3.47*time-8*t+phase)
        const c=cos(twist), s=sin(twist)
        const span=width*(round?Math.min(1,((1-t)*2.63+.032)):
          Math.min(.99,.26+3.23*t,.018+(1-t)*2.46))
        for(let j=0;j<count;j++){
          const k=start+i*count+j
          const u=section[3*k],v=section[3*k+1]
          const h=span*(u*c-v*s), d=span*(u*s+v*c)
          position.setXYZ(k,center.x+h*axis.x+d*cross.x,center.y+h*axis.y+d*cross.y,center.z+h*axis.z+d*cross.z)
          // Transform section normals by the same frame. Reusing the analytic
          // slope of the silk fold avoids a triangle pass for every strand.
          const slope=round?0:-.19*PI*sin(u*PI)
          const norm=round?1:1/Math.sqrt(1+slope*slope)
          const nx=round?-u:(c*slope+s)*norm, ny=round?-v:(s*slope-c)*norm
          normal.setXYZ(k,nx*axis.x+ny*cross.x,nx*axis.y+ny*cross.y,nx*axis.z+ny*cross.z)
        }
      }
    }
    for (const {position,normal} of surfaces){
      position.needsUpdate=normal.needsUpdate=true
    }
  }
  move(0,0,0,0,0)
  return move
}

// The robe shares buffers with static features such as the face and boots.
// Recompute only normals incident to a moving panel, including its bound hem.
function panelNormals(mesh,movable){
  const {position,normal}=mesh.geometry.attributes
  const p=position.array, n=normal.array, idx=mesh.geometry.index.array
  const active=new Uint8Array(position.count)
  for(let i=0;i<movable.length;i+=7)active[movable[i]/3]=1
  const faces=[]
  for(let i=0;i<idx.length;i+=3){
    if (active[idx[i]] || active[idx[i+1]] || active[idx[i+2]])
      faces.push(idx[i]*3,idx[i+1]*3,idx[i+2]*3)
  }
  const sum=new Float32Array(n.length)
  return ()=>{
    sum.fill(0)
    for(let i=0;i<faces.length;i+=3){
      const a=faces[i], b=faces[i+1], c=faces[i+2]
      const x=p[b]-p[a], y=p[b+1]-p[a+1], z=p[b+2]-p[a+2]
      const u=p[c]-p[a], v=p[c+1]-p[a+1], w=p[c+2]-p[a+2]
      const nx=y*w-z*v, ny=z*u-x*w, nz=x*v-y*u
      for(let j=i;j<i+3;j++) {
        const k=faces[j]
        sum[k]+=nx; sum[k+1]+=ny; sum[k+2]+=nz
      }
    }
    for(let j=0;j<movable.length;j+=7){
      const i=movable[j], x=sum[i],y=sum[i+1],z=sum[i+2]
      const inv=1/Math.sqrt(x*x+y*y+z*z+1e-25)
      n[i]=x*inv; n[i+1]=y*inv; n[i+2]=z*inv
    }
    normal.needsUpdate=true
  }
}

// Use the same wind field on neighboring fabric and trim so edges stay sewn.
// Touchdown shockwave flares wide sleeves, hem panels and silk ribbons radially outward.
function wind(mesh) {
  const strength=.085, reach=.49, shockGain=1.35
  const position = mesh.geometry.attributes.position
  const rest = position.array.slice()
  const movable = []
  for (let i=0; i<rest.length; i+=3) {
    const x = rest[i], y = rest[i+1], z = rest[i+2]
    const trail = Math.max(0, Math.min(1, (z-.15)/reach))
    const radialDist = Math.hypot(x, z)
    const drape = Math.max(0, Math.min(1, (radialDist - .18) / (.42 + reach * .45))) * Math.max(0, Math.min(1, (1.35 - y) / .95))
    const w = strength * trail
    const sw = shockGain * strength * Math.max(trail, drape * 1.15)
    if (w > 0 || sw > 0) {
      const inv = radialDist > 1e-4 ? 1 / radialDist : 0
      const pull=THREE.MathUtils.smoothstep(z,.114,.74)*THREE.MathUtils.smoothstep(.994-y,0,.71)
      movable.push(i, w, z*5 + x*1.7, sw, x * inv, z * inv, pull)
    }
  }
  mesh.geometry.computeBoundingSphere()
  mesh.geometry.boundingSphere.radius += 1.11
  const updateNormals=panelNormals(mesh,movable)
  return (time, bank, boost, shock, breeze) => {
    const p = position.array
    for (let j=0; j<movable.length; j+=7) {
      const i = movable[j], w = movable[j+1], phase = movable[j+2]
      const sw = movable[j+3], dx = movable[j+4], dz = movable[j+5]
      const pull=breeze*movable[j+6]
      const flare = sw * shock * (.85 + .25 * sin(time * 9 - phase * .6))
      p[i] = rest[i] + w*(.39*sin(time*3.6-phase) - .63*bank) + dx * flare * 1.08 - pull*(.91+.063*sin(3.7*time-phase))
      p[i+1] = rest[i+1] + w*(.24*sin(time*5.3-phase*1.2) + boost*.66) + flare * .46 + pull*(.245+.075*sin(3.65*time-phase*1.43))
      p[i+2] = rest[i+2] + w*(.094*sin(time*3.7-phase) + boost*.29) + dz * flare * 1.08 - pull*.18
    }
    position.needsUpdate = true
    updateNormals()
  }
}

export function createRider() {
  const root = new THREE.Group(), traveler = new THREE.Group()
  const vessel = new THREE.Group()
  root.add(vessel)
  const glow = makeDing(vessel)
  const animate = makeTraveler(traveler)
  root.add(traveler)
  function update(time, bank=0, boost=0, shock=0, gaze=0, windFromRight=0) {
    const breathe = gaze > 0 ? .007 * sin(time * 1.45) : .009 * sin(time * 2.8)
    traveler.rotation.x = -.036 - .146*boost - .078*shock + .064*gaze + breathe
    traveler.rotation.z = -.091*bank + .008*sin(time*(gaze > 0 ? 1.2 : 2.1))
    traveler.rotation.y = -.091*bank
    glow.emissiveIntensity = .87 + .16*sin(time*3.6) + 1.2*boost
    for (const move of animate) move(time,bank,boost,shock,windFromRight)
  }
  return { root, vessel, traveler, update }
}
