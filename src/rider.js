import * as THREE from 'three'

const { sin, cos, PI } = Math
const tau = PI * 2
const gold = 0xf6bc63, brass = 0xb37c38, bronze = 0x28504e, patina = 0x42716b
const ink = 0x122735, jade = 0x18787b, light = 0xffce6a
const silk = 0xfff8e9, lining = 0xb2d2d1, scarlet = 0xdd291d, hair = 0x121423

// Join the relief work, cloth panels and ornaments by material, keeping shared normals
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
    if (dynamic) position.setUsage(THREE.DynamicDrawUsage)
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
    const material = new THREE.MeshStandardMaterial({
      vertexColors: true, side: THREE.DoubleSide, ...params
    })
    const mesh = new THREE.Mesh(geometry, material)
    group.add(mesh)
    return mesh
  }
}

function makeDing(root) {
  const vessel = new Batch(), trim = new Batch(), fire = new Batch()
  const radial = (angle, r, y, offset = 0) => [
    sin(angle) * r + cos(angle) * offset, y, cos(angle) * r - sin(angle) * offset
  ]

  // Rolled lip, cast bowl and recessed mouth.
  vessel.loft(bronze, [
    [-.78, 0], [-.78, .31], [-.765, .37], [-.72, .48], [-.655, .61],
    [-.57, .716], [-.515, .763], [-.49, .775], [-.447, .789],
    [-.36, .81], [-.255, .826], [-.186, .832], [-.15, .833], [-.134, .8],
    [-.083, .81], [-.07, .867], [-.04, .88], [0, .87], [.015, .84],
    [.015, .725], [-.02, .704], [-.13, .7], [-.15, 0]
  ], 96, (a, t, x, y, z, r) => {
    const flutes = y < -.5 ? .015 * cos(32 * a) * sin((-y - .5) * 11) : 0
    const stain = .84 + .16 * sin(a * 43 + y * 68) + .11 * sin(a * 21 - y * 115)
    return [sin(a) * (r + flutes), y, cos(a) * (r + flutes), stain]
  })
  function rim(batch, color, r, y, width, height = width) {
    batch.loft(color, [[y - height, r - width], [y - height * .6, r],
      [y + height * .6, r], [y + height, r - width]], 80)
  }
  rim(trim, gold, .886, -.023, .014)
  rim(trim, brass, .89, -.064, .024, .012)
  rim(trim, gold, .76, .018, .016, .009)
  rim(fire, light, .846, -.112, .01, .009)
  rim(trim, brass, .855, -.157, .03, .02)
  rim(trim, brass, .8, -.477, .025, .018)
  rim(fire, light, .786, -.51, .014, .009)
  rim(trim, gold, .765, -.54, .02, .015)
  rim(trim, brass, .395, -.762, .025, .016)
  rim(fire, light, .34, -.784, .02, .01)
  // A pool of luminous qi under the rider.
  vessel.grid(0xc96c17, 80, 16, (u,t) => {
    const r = .706 * (1 - t)
    const glow = .07 + 1.8 * t ** 5 + .63 * (1-t) ** 12
    return [...radial(tau*u,r,-.039), glow * (1 + .2 * sin(u*tau*8))]
  }, true)
  for (const r of [.255,.276,.55,.64,.677]) {
    fire.loft(0xffef9f, [[-.036, r], [-.036, r - .01]], 64)
  }
  for (let i=0; i<32; i++) {
    fire.grid(light, 1, 1, (u,t) => radial(i*tau/32, .623 - (i%2 ? .031 : .055)*t, -.036, .014*(u-.5)))
    fire.grid(light, 1, 1, (u,t) => radial(i*tau/32, .436 + .009*u, -.036, .36*(t-.5)))
  }

  // Repeated reliefs follow the curvature of the cast bronze.
  function relief(batch, color, angle, radius, width, points) {
    batch.grid(color, 1, points.length - 1, (u, t, i) => {
      const [x, y] = points[i]
      const prev = points[Math.max(0, i - 1)], next = points[Math.min(points.length - 1, i + 1)]
      const theta = Math.atan2(next[1] - prev[1], next[0] - prev[0])
      const dr = (u - .5) * width
      return radial(angle + (x - sin(theta) * dr) / radius, radius + (y + .3) * .15, y + cos(theta) * dr)
    })
  }
  for (let i = 0; i < 32; i++) {
    const a = i * tau / 32
    const [x, y, z] = radial(a, .842, -.049)
    trim.oval(gold, x * 1.04, y, z * 1.04, .019, .019, .019, 6)
    // Stylized square spirals in the fluted lower band.
    relief(trim, brass, a, .748, .012, [[-.047,-.611], [-.047,-.56],
      [.046,-.56], [.046,-.606], [-.003,-.606], [-.003,-.581]])
  }
  for (let i = 0; i < 6; i++) {
    const a = i * tau / 6
    const mark = (batch, color, width, coords, r = .837) => relief(batch, color, a, r, width, coords)
    for (const s of [-1, 1]) {
      const scroll = (batch, color, width, coords, r) =>
        mark(batch, color, width, coords.map(([x,y]) => [x*s,y]), r)
      scroll(trim, gold, .026, [[0,-.445], [.12,-.32], [0,-.193]])
      scroll(fire, light, .018, [[0,-.38], [.053,-.317], [0,-.253]])
      scroll(trim, brass, .03, [[.056,-.198], [.176,-.273], [.246,-.27], [.325,-.196], [.4,-.196]])
      scroll(trim, gold, .013, [[.094,-.19], [.179,-.232], [.238,-.232], [.276,-.191]])
      scroll(vessel, patina, .041, [[.06,-.456], [.197,-.379], [.277,-.397], [.385,-.312], [.385,-.251]])
      scroll(trim, gold, .016, [[.096,-.452], [.22,-.41], [.291,-.425], [.399,-.357]])
      scroll(fire, light, .016, [[.153,-.307], [.19,-.338], [.233,-.315]])
      scroll(trim, brass, .014, [[.259,-.307], [.329,-.26], [.329,-.321], [.273,-.36]])
      scroll(trim, gold, .022, [[.348,-.448], [.419,-.388], [.419,-.186]])
    }
    trim.oval(brass, ...radial(a, .829, -.317), .053,.069,.053, 8)
    fire.oval(0xffe488, ...radial(a, .873, -.317), .028,.043,.028, 8)
  }

  // Pair of broad, beveled rectangular ears with channels for the inlay.
  for (const side of [-1, 1]) {
    const angle = side * 1.28
    const path = [[-.166,-.02],[-.166,.275],[-.151,.323],[-.119,.335],
      [.119,.335],[.151,.323],[.166,.275],[.166,-.02]]
    const bevel = [[-1,-.6],[-.6,-1],[.6,-1],[1,-.6],[1,.6],[.6,1],[-.6,1],[-1,.6]]
    vessel.grid(patina, 8, path.length - 1, (u,t,i) => {
      const [x,y] = path[i], [du,dv] = bevel[Math.round(u*8)]
      const [dx,dy] = i === 0 || i === path.length - 1 ? [Math.sign(x),0] :
        [Math.sin((i-3.5)*PI/5),Math.cos((i-3.5)*PI/5)]
      return radial(angle, .791 + y * .33 + dv * .052, y + dy * du * .046, x + dx * du * .046)
    }, true)
    for (const r of [.74,.843]) {
      trim.cord(gold, .01, path.map(([x,y]) => radial(angle, r + y*.33, y, x)), 30)
    }
    for (const x of [-.166,.166]) {
      trim.oval(brass, ...radial(angle,.805,.044,x), .08, .061, .08, 8)
      trim.oval(gold, ...radial(angle,.88,.322,x*.91), .075,.057,.072, 8)
    }
  }
  // Tripod feet, each with a tapered socket, anklet and claw.
  for (const a of [PI / 3, PI, -PI / 3]) {
    const foot = (batch, color, rows) => batch.loft(color, rows.map(([y, r, w]) =>
      [y, w, w, r * sin(a), r * cos(a)]), 12)
    foot(vessel, bronze, [[-1.22,.703,0],[-1.21,.7,.098],[-1.17,.678,.099],[-1.08,.641,.059],
      [-.91,.616,.073],[-.791,.622,.097],[-.707,.643,.156],[-.627,.633,.16],[-.565,.626,.112]])
    foot(trim, brass, [[-1.216,.699,.088],[-1.202,.699,.106],[-1.181,.687,.105],[-1.18,.689,.093]])
    foot(trim, gold, [[-1.09,.636,.062],[-1.065,.635,.072],[-1.047,.63,.055]])
    foot(trim, brass, [[-.855,.617,.086],[-.816,.623,.12],[-.777,.627,.112]])
    trim.cord(gold, .014, [radial(a,.712,-1.15),radial(a,.687,-.93),radial(a,.738,-.793)])
    trim.oval(brass, ...radial(a,.747,-.685), .08,.105,.08, 8)
    fire.oval(light, ...radial(a,.81,-.69), .034,.056,.034, 8)
    for (const side of [-1,1]) {
      trim.cord(gold, .016, [radial(a,.729,-.783),radial(a,.777,-.682,.087*side),
        radial(a,.758,-.621,.13*side),radial(a,.696,-.587,.176*side)])
    }
  }
  vessel.mesh(root, {metalness:.58, roughness:.42})
  trim.mesh(root, {metalness:.68, roughness:.31, emissive:0x361b05})
  return fire.mesh(root, {emissive:0xf58c21, emissiveIntensity:.8}).material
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
  for (const [stop,color] of [[0,'#b8bbaf'],[.22,'#f3f0df'],[.38,'#c7ceca'],[.54,'#ced9d4'],[.74,'#f4f3ec'],[1,'#779d9d']])
    dye.addColorStop(stop,color)
  c.fillStyle=dye
  c.fillRect(20,0,990,1024)
  // Curling cloud embroidery and concentric wave borders at the hem.
  c.translate(512,0)
  for(const side of [-1,1]) {
    c.save()
    c.scale(side,1)
    for (const [x,y,size,rotation] of [[201,864,.91,-.48],[104,829,.55,.22],[204,759,.54,-.68],
      [226,412,.66,-.89],[240,341,.47,-.77],[129,108,.42,.17]]){
      c.save()
      c.translate(x,y)
      c.rotate(rotation)
      c.scale(size,size)
      const plume=new Path2D('M-105 9Q-62 14-44-12C-17-50 18 2-11 1Q-20 0-13-8M-13-24C0-67 71-55 46-19Q27 0 25-17Q25-26 37-21M57-18C86-42 104 1 76 2Q63 1 70-9M113 14Q63-3 17 15Q-8 26-79 16M42 24C2 62-36 37-18 32M89 20Q70 19 48 38')
      c.strokeStyle='#527878'
      c.lineWidth=10
      c.stroke(plume)
      c.strokeStyle='#d9b364'
      c.lineWidth=5.6
      c.stroke(plume)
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
  const cloth = new Batch(), metal = new Batch(), locks = new Batch(), ribbons = new Batch()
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
    const billow = (1 - y) * (.09 * sin(a * 10) + .066 * sin(a * 6))
    const flare = (1 - y) ** 2
    return [x + sin(angle) * w * (1 + billow) + .088 * flare,
      y + flare * (.079 * cos(angle) + .041 * cos(a * 4)),
      z + cos(angle) * d * (1 + billow) + .21 * flare, .95 + billow * 1.5]
  }
  cloth.loft(ink, [[.09,.255,.211],[.2,.224,.211],[.46,.151,.148],[.96,.117,.104]], 48, skirtShape)
  cloth.loft(silk, [[.155,.429,.332],[.224,.404,.304],[.327,.334,.271],
    [.559,.229,.21],[.724,.187,.152],[.94,.134,.118]], 72, skirtShape)
  cloth.loft(jade, [[.145,.437,.341],[.157,.433,.34],[.191,.42,.33]], 72, skirtShape)
  metal.loft(gold, [[.187,.423,.334],[.199,.421,.325]], 72, skirtShape)
  // Split coat panels cut on the bias with a blue-green silk lining.
  for (const side of [-1, 1]) {
    const panel = (batch, color, lo, hi, top = 0, bottom = 1) => batch.grid(color, hi-lo > .4 ? 24 : 2, bottom-top > .4 ? 16 : 1, (u,v) => {
      const q = lo + u * (hi-lo)
      const t = top + v * (bottom-top)
      const a = side * (.17 + q*1.21 + .12 * sin(t*5 + q*2))
      const y = .968 - t * (.85 - .19 * q + .054 * sin(q*PI))
      const folds = sin(q*19 + t*3)
      const radius = .123 + .08*t + .329*t*t + .016 * folds * t
      return [radius * sin(a) + .1*t*t, y, .032 + .222*t*t + cos(a) * radius, .87 + .085*folds]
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
  cloth.loft(ink, [[1.303,.226,.149],[1.394,.245,.124],[1.432,.18,.113],[1.468,.09,.091]], 32)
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

  for (const s of [-1,1]) {
    // The extended sleeves gather at the elbow then fall in deep folds toward the back.
    const sleeve = (a,t,x,y,z,w,d) => {
      const k = Math.max(0,1.38-y)
      const fold = .083*sin(7*a+3*y) + .042*sin(4*a-y*6)
      return [s*(x + w*sin(a)*(1+fold)), y - .46*k*cos(a) - .145*k*sin(a),
        z + d*cos(a)*(1+fold) + k*k*.61, .94+fold]
    }
    cloth.loft(silk, [[.827,.138,.218,.427,.019],[.912,.148,.201,.408,.016],
      [1.045,.121,.17,.345,.013],[1.181,.107,.13,.286,.013],[1.283,.101,.112,.239,.003],
      [1.364,.087,.099,.209,0],[1.413,.048,.077,.198,0],[1.426,0,0,.189,0]], 36, sleeve)
    cloth.loft(ink, [[.82,.125,.178,.416,.02],[.79,.146,.22,.433,.028],[.845,.145,.219,.427,.022]], 36, sleeve)
    cloth.loft(jade, [[.842,.144,.224,.427,.022],[.875,.15,.22,.425,.021]], 36, sleeve)
    metal.loft(gold, [[.789,.15,.223,.433,.028],[.8,.148,.223,.432,.026]], 36, sleeve)
    metal.loft(gold, [[.87,.151,.221,.425,.021],[.883,.151,.22,.421,.021]], 36, sleeve)
    cloth.loft(ink, [[1.304,.112,.13,.227,0],[1.388,.093,.117,.205,0],
      [1.428,.057,.083,.18,0],[1.434,0,0,.166,0]], 24, sleeve)
    metal.loft(gold, [[1.299,.116,.131,.227,0],[1.316,.112,.131,.227,0]], 24, sleeve)
    metal.cord(brass,.012,[[.079*s,1.448,.082],[.195*s,1.417,.088],[.262*s,1.362,.096],[.312*s,1.289,.066]])
    // Bracers, thumbs and fingertips emerge just beyond the opening.
    cloth.cord(ink,.044,[[.325*s,1.157,0],[.414*s,.984,-.007],[.494*s,.897,-.04]])
    metal.oval(brass,.491*s,.901,-.039,.054,.038,.053)
    cloth.oval(skin,.508*s,.862,-.042,.033,.064,.038)
    cloth.oval(skin,.495*s,.835,-.067,.016,.034,.024,8)
    for (let i=0;i<4;i++) {
      cloth.oval(skin,(.531-i*.004)*s,.809 + .008*Math.abs(i-1),i*.015-.061,.011,.04,.01,8)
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
  for (let i=-4; i<=4; i++) {
    const u=i/4
    const length = .9 - .22*Math.abs(u) + .1*sin(i*8)
    const x = u*.108, end = .11 + .188*u + .047*cos(1.6*i)
    const curve = new THREE.CatmullRomCurve3([
      [end+.066,1.543-length,.985-.13*Math.abs(u)],
      [end,1.644-length,.81-.11*Math.abs(u)],
      [end*.8+.01,1.594-length*.72,.57-.09*Math.abs(u)],
      [x*1.3+.02,1.59-length*.5,.43-.084*Math.abs(u)],
      [x*1.19-.018,1.59-length*.27,.297-.067*Math.abs(u)],
      [x,1.551,.148-.08*Math.abs(u)],
      [x,1.666,.119-.084*Math.abs(u)],
      [x*.8,1.743,.084-.051*Math.abs(u)],
      [x*.4,1.794,.063]
    ].map(p => new THREE.Vector3(...p)))
    const centers = curve.getPoints(29)
    locks.grid(i%2 ? hair : 0x211f2c, 8, 29, (a,t,j) => {
      const w = .029 * Math.min(1, t*2.65, (1.04-t)*6)
      const p = centers[j]
      return [p.x+w*sin(a*tau),p.y,p.z+w*cos(a*tau)]
    },true)
    if (Math.abs(i)===4) {
      cloth.cord(hair,.014,[[x*.63,1.72,-.075],[x,1.644,-.058],[x,1.566,-.047],[x*1.18,1.484,.008]])
    }
  }

  // Silk streamers are twisted strips, their two hems follow the same surface.
  function streamer(side, top) {
    const strip = (color, start, end) => ribbons.grid(color, 2, 32, (u,t) => {
      const v = start + u*(end-start)
      const phase = (side < 0 ? .7 : -.62) + (top ? 1.5 : 0)
      const twist = 2.7*tau*t + phase
      const width = (top ? .016 : .05) * (1 - .48*t) * v
      const x = side * ((top ? .04 : .127) + (top ? .43 : .94)*t + .086*sin(11*t+phase)*t)
      const y = (top ? 1.797 : .956) - (top ? .49 : .57)*t + .122*sin(10*t+phase)*t
      const z = (top ? .076 : .077) + t*(top ? 1 : side < 0 ? 1.71 : 1.44)
      return [x + width*sin(twist), y+width*cos(twist),z-width*sin(twist),.85+.15*cos(twist)]
    })
    strip(scarlet,-1,.87)
    strip(top ? scarlet : gold,.87,1)
  }
  for (const s of [-1,1]) {
    streamer(s,false)
    streamer(s,true)
  }
  const robe = cloth.mesh(traveler,{roughness:.61,map:silkBrocade()??null},true)
  const ornaments = metal.mesh(traveler,{metalness:.55,roughness:.28,emissive:0x422007},true)
  const mane = locks.mesh(traveler,{roughness:.43},true)
  const sash = ribbons.mesh(traveler,{roughness:.44,emissive:0x460500},true)
  return [robe, ornaments, mane, sash]
}

// Use the same wind field on neighboring fabric and trim so edges stay sewn.
// Touchdown shockwave flares wide sleeves, hem panels and silk ribbons radially outward.
function wind(mesh, strength, reach, shockGain = 1) {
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
      movable.push(i, w, z*5 + x*1.7, sw, x * inv, z * inv)
    }
  }
  mesh.geometry.computeBoundingSphere()
  mesh.geometry.boundingSphere.radius += strength * (1 + shockGain)
  return (time, bank, boost, shock = 0) => {
    const p = position.array
    for (let j=0; j<movable.length; j+=6) {
      const i = movable[j], w = movable[j+1], phase = movable[j+2]
      const sw = movable[j+3], dx = movable[j+4], dz = movable[j+5]
      const flare = sw * shock * (.85 + .25 * sin(time * 9 - phase * .6))
      p[i] = rest[i] + w*(.39*sin(time*3.6-phase) - .63*bank) + dx * flare * 1.08
      p[i+1] = rest[i+1] + w*(.24*sin(time*5.3-phase*1.2) + boost*.66) + flare * .46
      p[i+2] = rest[i+2] + w*(.094*sin(time*3.7-phase) + boost*.29) + dz * flare * 1.08
    }
    position.needsUpdate = true
  }
}

export function createRider() {
  const root = new THREE.Group(), traveler = new THREE.Group()
  const vessel = new THREE.Group()
  root.add(vessel)
  const glow = makeDing(vessel)
  const [robe, ornaments, mane, sash] = makeTraveler(traveler)
  root.add(traveler)
  const animate = [
    wind(robe,.085,.49,1.35),
    wind(ornaments,.085,.49,1.35),
    wind(mane,.235,.9,1.15),
    wind(sash,.415,1.45,1.45)
  ]
  function update(time, bank=0, boost=0, shock=0, gaze=0) {
    const breathe = gaze > 0 ? .007 * sin(time * 1.45) : .009 * sin(time * 2.8)
    traveler.rotation.x = -.036 - .146*boost - .078*shock + .064*gaze + breathe
    traveler.rotation.z = -.091*bank + .008*sin(time*(gaze > 0 ? 1.2 : 2.1))
    traveler.rotation.y = -.091*bank
    glow.emissiveIntensity = .87 + .16*sin(time*3.6) + 1.2*boost
    for (const move of animate) move(time,bank,boost,shock)
  }
  return { root, vessel, traveler, update }
}
