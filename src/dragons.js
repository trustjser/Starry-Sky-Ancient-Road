import * as THREE from 'three'
import { createCoffin } from './coffin.js'

const { sin, cos, PI, abs } = Math
const { lerp, clamp } = THREE.MathUtils
const tau = 2 * PI
const length = 17
const joints = 40
const jaw = joints + 1
const up = new THREE.Vector3(0, 1, 0)
const right = new THREE.Vector3(1, 0, 0)
const black = 0x090d13
const iron = 0x1e2731
const slate = 0x35414d
const ash = 0x89887f
const bone = 0xd9c7a3
const copper = 0x765033
const bronze = 0xb08a59
const fire = 0xff7620
const ember = 0x943315
const pearl = 0xffdf92
const random = seed => {
  const n = sin(seed * 127.1) * 43758.5453
  return n - Math.floor(n)
}

// All nine skeletons share one sculpt. In its rest pose the skull is at
// the origin, the snout faces -Z and the vertebrae extend down +Z.
function sculpture() {
  const vertices = [], colors = [], indices = [], bones = [], weights = [], wind = []
  const tint = new THREE.Color()
  let anchor
  function vertex(v, color, flow = 0) {
    vertices.push(v.x, v.y, v.z)
    tint.set(color)
    colors.push(tint.r, tint.g, tint.b)
    wind.push(flow)
    const index = anchor ?? clamp(v.z / length, 0, 1) * joints
    const i = Math.floor(index)
    bones.push(i, Math.ceil(index), 0, 0)
    weights.push(1 - (index - i), index - i, 0, 0)
    return vertices.length / 3 - 1
  }
  function shape(geo, color, position, scale, euler = [0, 0, 0]) {
    const start = vertices.length / 3
    const v = new THREE.Vector3()
    const rot = new THREE.Euler(...euler)
    const offset = new THREE.Vector3(...position)
    const size = new THREE.Vector3(...scale)
    for (let i = 0; i < geo.attributes.position.count; i++) {
      vertex(v.fromBufferAttribute(geo.attributes.position, i).multiply(size).applyEuler(rot).add(offset), color)
    }
    for (const i of geo.index.array) indices.push(start + i)
  }
  const sphere = new THREE.SphereGeometry(1, 10, 6)
  function bulb(...args) { shape(sphere, ...args) }

  // Each section has a separate tint, cross section and wind response.
  function strip(color, sides, segments, flow, section) {
    const ramp = Array.isArray(color) ? color.map(c => new THREE.Color(c)) : null
    for (let i = 0; i <= segments; i++) {
      const t = i / segments
      if (ramp) {
        const a = t * (ramp.length - 1), j = Math.min(ramp.length-2, Math.floor(a))
        color = tint.copy(ramp[j]).lerp(ramp[j+1], a - j)
      }
      const point = section(t, i)
      for (let k = 0; k < sides; k++) {
        const id = vertex(point(tau*k/sides), color, flow*t*t)
        if (i) {
          const next = k === sides - 1 ? id + 1 - sides : id + 1
          indices.push(id-sides, next-sides, id, next-sides, next, id)
        }
      }
    }
  }
  // Shapes that cannot be represented by a circular sweep, e.g. cheekbones,
  // nose bridge, and the two tapering jaws. Section = [z, y, width, height].
  function loft(color, profile, sides = 16) {
    const p = new THREE.Vector3()
    strip(color, sides, profile.length - 1, 0, (_, i) => {
      const [z, y, w, h] = profile[i]
      return a => p.set(w*cos(a), y+h*sin(a), z)
    })
  }
  function sweep(color, path, sides = 5, segments = path.length-1, flatten = 1, flow = 0, ridge = 0) {
    const curve = new THREE.CatmullRomCurve3(path.map(([x, y, z]) => new THREE.Vector3(x, y, z)))
    const v = new THREE.Vector3(), u = new THREE.Vector3(), p = new THREE.Vector3()
    const axis = new THREE.Vector3(), center = new THREE.Vector3()
    strip(color, sides, segments, flow, (t, i) => {
      const a = t * (path.length-1)
      const j = Math.min(path.length-2, Math.floor(a))
      const r = lerp(path[j][3], path[j+1][3], a-j) * (1-ridge*(i%2))
      curve.getPoint(t, center)
      curve.getTangent(t, axis)
      if (!i) v.copy(abs(axis.y) < 0.96 ? up : right)
      u.crossVectors(v, axis).normalize()
      v.crossVectors(axis, u).normalize()
      return angle => p.copy(center).addScaledVector(u, cos(angle)*r*flatten).addScaledVector(v, sin(angle)*r)
    })
  }
  function finish() {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(bones, 4))
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4))
    geometry.setAttribute('wind', new THREE.Float32BufferAttribute(wind, 1))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    return geometry
  }
  return { vertex, indices, bulb, sweep, loft, shape, pin(id) { anchor = id }, finish }
}

function head(hide, light) {
  const { bulb, sweep, loft } = hide
  hide.pin(0)
  light.pin(0)
  // The upper jaw runs from the flat tip of the nose up to the paired
  // cheekbones. Deep dark recesses separate the teeth and eye sockets.
  loft([black, iron, slate, iron, black], [
    [-2.02,0.07,0.04,0.04], [-1.97,0.09,0.36,0.18], [-1.83,0.15,0.53,0.29],
    [-1.66,0.16,0.57,0.35], [-1.44,0.165,0.49,0.27], [-1.11,0.17,0.46,0.3],
    [-0.84,0.185,0.5,0.365], [-0.61,0.13,0.63,0.47], [-0.37,0.065,0.8,0.58],
    [-0.09,0.05,0.85,0.69], [0.2,0.045,0.81,0.66], [0.61,0,0.69,0.55],
    [0.94,0,0.44,0.38], [1.17,0,0.02,0.02]
  ], 20)
  loft([0x190908,0x461709,black],[
    [-1.86,-0.103,0.1,0.03],[-1.53,-0.102,0.41,0.045],[-0.83,-0.16,0.46,0.12],
    [-0.47,-0.28,0.49,0.22],[-0.12,-0.32,0.46,0.25],[0.11,-0.25,0.06,0.04]
  ])
  sweep([iron,ash,slate,black], [[0,0.28,-1.75,0.07],[0,0.42,-1.36,0.06],
    [0,0.55,-0.75,0.1],[0,0.72,-0.22,0.14],[0,0.78,0.39,0.04],[0,0.83,0.8,0.001]],7,10,1.45)
  const teeth = [copper, bone, 0xf9e4ba]
  const horn = [iron, 0x564836, 0x89745b, 0xb69f7f, bone]
  for (const s of [-1,1]) {
    bulb(black,[s*0.336,0.363,-1.839],[0.153,0.11,0.164],[-0.41,0,s*0.26])
    sweep([iron,ash,slate,iron],[[s*0.196,0.24,-1.955,0.055],[s*0.23,0.45,-1.84,0.074],
      [s*0.37,0.5,-1.735,0.088],[s*0.47,0.39,-1.626,0.045],[s*0.5,0.25,-1.432,0.022]],6,8)
    sweep([iron,slate,ash,iron],[[s*0.37,0.29,-1.78,0.102],[s*0.45,0.25,-1.24,0.065],
      [s*0.4,0.36,-0.86,0.098],[s*0.31,0.49,-0.55,0.147],[s*0.2,0.65,-0.29,0.061]],6,10)
    sweep([iron,ash,slate,iron],[[0,0,-1.993,0.061],[s*0.413,-0.065,-1.87,0.09],
      [s*0.547,-0.071,-1.62,0.104],[s*0.492,0.014,-1.26,0.061],[s*0.541,-0.081,-0.82,0.102],
      [s*0.703,-0.2,-0.45,0.085],[s*0.75,-0.12,-0.132,0.022]],7,15)
    // A hooked spear-shaped brow frames the narrow, luminous eye.
    const slant = [0,-s*0.87,s*0.45]
    bulb(black,[s*0.56,0.224,-0.59],[0.349,0.205,0.1],slant)
    light.bulb(pearl,[s*0.579,0.243,-0.628],[0.239,0.094,0.074],slant)
    bulb(black,[s*0.641,0.244,-0.677],[0.021,0.11,0.024],slant)
    sweep([slate,iron,ash,slate,black],[[s*0.237,0.331,-0.895,0.046],[s*0.441,0.295,-0.772,0.118],
      [s*0.628,0.466,-0.541,0.172],[s*0.897,0.62,-0.245,0.102],
      [s*1.12,0.752,0.23,0.053],[s*1.19,0.903,0.578,0.001]],7,12)
    sweep([black,ash,slate,iron],[[s*0.33,0.064,-0.87,0.045],[s*0.534,0.098,-0.7,0.055],
      [s*0.767,0.165,-0.416,0.1],[s*0.889,0.35,-0.2,0.108],[s*1.19,0.49,0.31,0.001]],6,8)
    for (let k = 0; k < 4; k++) {
      const x = s*(0.68+k*0.042), y = 0.25-k*0.17
      sweep([slate,iron,ash,iron],[[x*0.8,y,-0.67,0.051],[x,y-0.09,-0.278,0.18],
        [x*1.25,y*1.56,0.286,0.141],[x*1.6,y*2.12,0.87+0.44*random(k),0.002]],5,7,0.77)
    }
    for (let k = 0; k < 9; k++) {
      const z = -1.85+0.154*k, x = s*(k===0 ? 0.255 : k===1 ? 0.42 : 0.448)
      const d = k===1 ? 0.524 : (0.18+0.11*random(0.89+k))
      sweep(teeth,[[x,-0.05,z,d*0.193],[x*1.03,-d*0.67,z+0.04,d*0.112],
        [x*0.92,-d,z+0.15,0.001]],5,4)
    }
    // Ribbed stag antlers. The main tine arcs back behind the crown.
    sweep(horn,[[s*0.42,0.467,-0.17,0.24],[s*0.585,0.83,0.29,0.19],[s*0.71,1.08,0.821,0.153],
      [s*0.816,1.149,1.433,0.114],[s*1.088,1.421,1.921,0.079],[s*1.151,1.705,2.428,0.04],
      [s*1.054,1.93,2.82,0.001]],9,24,0.81,0,0.116)
    sweep(horn,[[s*0.629,0.928,0.57,0.146],[s*0.49,1.268,0.751,0.113],
      [s*0.46,1.549,1.037,0.063],[s*0.519,1.824,1.543,0.002]],7,12,0.83,0,0.1)
    sweep(horn,[[s*0.769,1.11,1.23,0.11],[s*1.112,1.165,1.425,0.089],
      [s*1.426,1.254,1.952,0.053],[s*1.692,1.564,2.196,0.002]],7,11,0.83,0,0.1)
    sweep(horn,[[s*1.082,1.385,1.893,0.061],[s*1.41,1.48,2.332,0.036],[s*1.48,1.785,2.673,0.001]],6,6)
    sweep([iron, ash, black], [[s*0.52,0.157,0,0.26],[s*0.972,0.356,0.491,0.27],
      [s*1.31,0.63,1.307,0.01]],7,6,0.62)
    // Asymmetrical tendrils lag behind the muzzle and ripple in the wind.
    for (let k = 0; k < 3; k++) {
      const d = k*0.085
      const whisker = [[s*0.372,0.187,-1.852,0.063],[s*(0.92+d),0.16-d,-1.832,0.057],
        [s*(1.441+d),0.33+d,-1.121,0.039],[s*(1.61+d),0.26*s+d,0.16,0.031],
        [s*(1.98-d),-0.25-d*3,1.28,0.026],[s*(1.792+d),-0.588+s*d,2.594,0.021],
        [s*(1.563-d),0.015+s*0.3,3.635,0.013],[s*(1.72+d),-0.273,4.763,0.002]]
      if (k === 0) hide.sweep(horn,whisker,5,42,1,0.57)
      else light.sweep([ember,fire,bronze,ember],whisker.map(([x,y,z,r]) => [x,y,z,r*0.24]),3,40,1,0.55+d)
    }
  }
  // A separately articulated jaw reveals the ember-lit throat.
  hide.pin(jaw)
  light.pin(jaw)
  loft([iron,slate,iron,black],[
    [-1.807,-0.739,0.047,0.02],[-1.712,-0.72,0.33,0.086],[-1.468,-0.68,0.424,0.127],
    [-1.234,-0.63,0.397,0.13],[-0.73,-0.472,0.426,0.156],[-0.437,-0.422,0.559,0.216],
    [0,-0.293,0.621,0.251],[0.407,-0.212,0.397,0.175],[0.652,-0.193,0.03,0.02]
  ])
  light.loft([0x411208,ember,fire,ember],[
    [-1.61,-0.65,0.01,0.025],[-1.12,-0.53,0.232,0.042],[-0.795,-0.33,0.291,0.066],
    [-0.503,-0.27,0.27,0.106],[-0.345,-0.21,0.02,0.15]
  ],10)
  for (const s of [-1,1]) {
    for (let k = 0; k < 7; k++) {
      const x = s*(k===0?0.211:0.35), y = -0.7+k*0.043, z = -1.623+0.139*k
      const h = k===1 ? 0.34 : 0.181+random(k)*0.086
      sweep(teeth,[[x,y,z,0.069],[x*1.12,y+h*0.73,z,0.04],[x*1.14,y+h,z+0.064,0.001]],5,3)
    }
    for (let k = 0; k < 5; k++) {
      const x = s*(0.01+0.078*k), z = -1.657+0.137*k
      sweep([iron,slate,ash,iron],[[x,-0.707,z,0.071],[x*1.4,-1.027,z+0.347,0.068],
        [x*2.17,-1.26+0.093*k,z+1.352,0.046],[x*1.8,-1.15,z+2.61-0.25*k,0.015],
        [x*2.2,-1.21,z+3.407-0.261*k,0.002]],4,10,0.66,0.32)
    }
  }
  hide.pin()
  light.pin()
}

function radius(z) {
  const u = z/length
  const chest = 0.093*Math.exp(-((z-2.5)**2)/1.4)
  const hip = 0.084*Math.exp(-((z-11.47)**2)/2.5)
  return 0.14+0.426*(1-u**2.45)+chest+hip
}

function scales(hide, light) {
  const { sweep } = hide
  const spine = Array.from({ length: 37 }, (_, i) => {
    const z = i*length/36
    return [0,0,z,radius(z)]
  })
  sweep(black, spine, 14, 50)
  const p = new THREE.Vector3()
  // Shingle each scale over the next row. The broad surfaces are obsidian,
  // with cold steel showing only on the raised lip and the ventral armour.
  for (let i = 0; i < 63; i++) {
    const z = i * 0.262
    const columns = i<44 ? 16 : i<55 ? 12 : 9
    const step = tau/columns
    for (let j = 0; j < columns; j++) {
      const seed = i*17+j
      const a = (j+0.5*(i%2)+0.041*random(seed))*step
      const belly = cos(a)<-0.68
      const face = belly ? 0x514a40 : (random(seed+12) < 0.35 ? 0x252c34 : 0x131c26)
      const edge = belly ? 0xa39581 : (random(seed+19) < 0.112 ? bronze : 0x58616d)
      function plate(dz, da, h, color) {
        const b = a+da*step, l = z+dz, r = radius(l)*h
        return hide.vertex(p.set(r*sin(b),r*cos(b),l),color)
      }
      const v = plate(0,0,0.992,black)
      plate(0.17, 0.57,1.014,iron)
      plate(0.336,0.48,1.053,face)
      plate(0.431,0.277,1.089,edge)
      plate(0.505+random(seed)*0.044,0,1.124,edge)
      plate(0.431,-0.277,1.089,edge)
      plate(0.336,-0.48,1.053,face)
      plate(0.17,-0.57,1.014,iron)
      plate(0.311,0,1.14,face)
      for (let k = 0; k < 8; k++) hide.indices.push(v+8,v+(k+1)%8,v+k)
    }
  }
  // Dark dorsal bone blades, here and there lit by thin ember fissures.
  for (let i = 0; i < 46; i++) {
    const z = 0.41+i*0.339, r = radius(z)
    const scale = 1+0.69*Math.exp(-i*0.234)
    const h = scale*r*(0.46+random(i+3.3)*0.85)
    const d = r*(0.9+random(i*0.521))*scale
    const s = (i%2 ? 0.32 : -0.32)*h
    const path = [[0,r*0.98,z,r*0.36],[s*0.3,r+h*0.58,z+d*0.31,r*0.21],
      [s*0.67,r+h*0.88,z+d*0.63,r*0.097],[s,r+h,z+d,0.001]]
    sweep([black,iron,i%3 ? ash : bronze], path, 5,4,0.52,0.057)
    if (i%3) light.sweep([ember,fire,ember],path.map(([x,y,l,w])=>[x-w*0.51,y,l,w*0.07]),3,4,1,0.057)
  }
}

function mane(hide, light) {
  // Split and taper the locks individually. The long feather-like filaments
  // run into the neck, wrists and tail rather than ending in a solid crest.
  for (const s of [-1,1]) {
    for (let i = 0; i < 26; i++) {
      const a = i/25*2.79+0.06
      const z = 0.43*random(i+67)-0.28
      const l = 1.7+2.56*random(i+0.53)
      const flare = 1.01+0.48*random(i+23)
      const strand = (t,r,w) => [s*r*sin(a+t*0.15),r*cos(a+t*0.3),z+l*t,w]
      const path = [strand(0,0.61,0.14),strand(0.23,0.88,0.164),
        strand(0.47,flare,0.093),strand(0.79,flare*0.89,0.05),strand(1,flare*1.15,0.001)]
      hide.sweep([black,i%2 ? slate : iron,i%5 ? 0x5f6569 : bronze,black],path,4,8,0.63,0.354)
      if (i%3 === 1) {
        light.sweep([ember,fire,ember,0x370801],[strand(0.12,0.8,0.009),strand(0.33,flare+0.14,0.019),
          strand(0.66,flare+0.023,0.012),strand(0.91,1.26,0.008),strand(1.31,1.12,0.001)],3,9,1,0.365)
      }
    }
    for (let i = 0; i < 9; i++) {
      const a = i*0.33+0.195
      const strand = (z,r,w) => [s*r*sin(a), r*cos(a), z, w]
      const feather=0.56+random(i+3.4)*.42
      const path = [strand(14.8,0.21,0.085),strand(15.43,0.321,0.091),
        strand(16.05,0.392+0.22*random(i+5),0.068),strand(16.58,0.386,0.036),strand(16.7+feather,0.51,0.001)]
      hide.sweep([iron,slate,i%3 ? ash : bronze,iron],path,4,14,0.65,0.12)
    }
  }
  const collar = new THREE.TorusGeometry(0.254,0.052,4,14)
  for (let i=0; i<3; i++) {
    const r = 1-0.096*i
    hide.shape(collar,i===1 ? bronze : copper,[0,0,16.628+0.124*i],[r,r,1])
  }
  hide.shape(collar,bronze,[0,0,17.022],[0.66,0.946,0.93],[PI/2,0,0])
}

function claws(hide) {
  for (let i = 0; i < 4; i++) {
    const s = i%2 ? 1 : -1
    const fore = i < 2
    const z = length*(fore ? 6 : 27)/joints
    const sign = fore ? 1 : -1
    hide.pin(jaw+1+i)
    hide.sweep([iron,slate,iron,black,slate,iron],[[s*0.23,0,z,0.313],[s*0.772,-0.209,z+0.28*sign,0.301],
      [s*0.956,-0.693,z+0.69*sign,0.203],[s*1.085,-0.88,z+0.536*sign,0.199],
      [s*1.275,-1.067,z+0.155*sign,0.228],[s*1.341,-1.276,z-0.167,0.116]],8,13,0.92)
    for (let j = 0; j < 6; j++) {
      const l = j*0.083, d = 0.416*random(j+7)
      hide.sweep([black,slate,ash],[[s*(0.496+l),-0.052-l,z+0.319*sign,0.17],
        [s*(0.846+l),0.017-l,z+0.479*sign+0.324,0.107],
        [s*(0.955+l),0.127-l,z+0.48*sign+0.676+d,0.001]],5,4,0.8,0.069)
    }
    hide.bulb(iron,[s*1.349,-1.225,z-0.154],[0.29,0.17,0.297])
    for (let k = -1; k < 3; k++) {
      const a = k*0.83-0.4
      const toe = (d,h,w) => [s*(1.35+d*sin(a)),h,z-0.19-d*cos(a),w]
      hide.sweep([slate,iron,slate], [toe(0.065,-1.24,0.096),toe(0.248,-1.194,0.101),
        toe(0.415,-1.285,0.083)],6,4,1,0,0.107)
      hide.sweep([copper,ash,bone], [toe(0.374,-1.27,0.085),toe(0.488,-1.344,0.069),
        toe(0.509,-1.534,0.043),toe(0.426,-1.686,0.001)],5,5)
    }
  }
  hide.pin()
}

function buildDragon() {
  const hide = sculpture(), light = sculpture()
  scales(hide, light)
  head(hide, light)
  mane(hide, light)
  claws(hide)
  return [hide.finish(), light.finish()]
}

// The nine dragons do not form a plane. Their different depths let the
// camera graze a near head before the far dragons emerge behind it.
const lanes = [
  [[-5.4, 1.8,-4.6],[-16.3, 4.6,-14.2],1.53],
  [[ 5.1, 1.4,-4.2],[ 18.4, 6.3,-16.6],5.14],
  [[-5.3,-0.9,-4.1],[-18.7,-4.2,-16.7],4.08],
  [[ 5.4,-0.6,-4.6],[ 15.8,-3.7,-13.6],0.37],
  [[-2.7, 1.9,-6.1],[-10.4,10.3,-19.2],3.72],
  [[ 2.3, 1.7,-6.7],[ 12.9, 9.4,-21.8],1.21],
  [[-2.6,-1.7,-5.5],[-10.5,-11.5,-18.2],0.8],
  [[ 2.3,-1.8,-6.1],[ 11.2,-12.8,-20.1],3.92],
  [[-0.4, 3.7,-7.6],[  0.6,11.6,-23.9],2.09],
]

function makeFlight(root, parts, materials, lane) {
  const [tail, head, phase] = lanes[lane]
  const bones = Array.from({ length: joints+1 }, (_, i) => {
    const bone = new THREE.Bone()
    bone.position.z = length*i/joints
    root.add(bone)
    return bone
  })
  for (const parent of [0,6,6,27,27]) {
    const bone = new THREE.Bone()
    bones[parent].add(bone)
    bones.push(bone)
  }
  for (let i = 0; i <= joints; i++) bones[i].updateMatrixWorld()
  const skeleton = new THREE.Skeleton(bones)
  parts.forEach((part, i) => {
    const mesh = new THREE.SkinnedMesh(part, materials[i])
    mesh.bind(skeleton, new THREE.Matrix4())
    mesh.frustumCulled = false
    root.add(mesh)
  })
  const x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3()
  const orientation = new THREE.Matrix4()
  const outer = lane < 4
  const central = lane === 8
  const side = Math.sign(tail[0])
  const origin = new THREE.Vector3(side*0.72,-0.55,-2.15)
  const span = origin.distanceTo(new THREE.Vector3(...tail))
  const count = Math.round(span/0.227)
  const base = new THREE.Vector3()
  const target = new THREE.Vector3()
  const speed = 1.19 + 0.43*random(lane+4)
  const size = central ? 1.16 : 0.955+0.169*random(lane+0.1)
  function pose(time) {
    const wave = time*speed+phase
    const drift = wave*0.63+phase
    // The tail is tethered. Its arc keeps the metal links under tension.
    base.set(tail[0]+0.59*cos(wave),tail[1]+0.619*sin(wave),tail[2]+0.33*sin(drift))
      .sub(origin).setLength(span).add(origin)
    target.set(head[0]+(central ? 2.38 : 1.23)*sin(drift+0.65), head[1]+1.168*cos(drift),
      head[2]+1.417*sin(wave*0.53))
    for (let i = 0; i <= joints; i++) {
      const t = 1-i/joints
      const arc = sin(PI*t)
      const reach = t**5-t
      const bend = sin(t*(8.14+0.52*cos(phase))+wave)*(arc+0.19*sin(t*2*PI))
      const rise = cos(t*(7.54+0.58*sin(phase))+wave+0.61)*arc
      const p = bones[i].position.lerpVectors(base,target,t)
      p.x += side*(bend*(outer ? 1.31 : 2.056)+reach*(central ? 0.3 : 1.14))
      p.y += rise*(outer ? 1.99 : 1.124)+reach*(outer ? 0.691 : -0.276)
      p.z += bend*(outer ? 1.571 : 0.75)+rise*0.184
    }
    // Parallel cross sections follow the spine. The neck anticipates a
    // turn and the legs trail it by a fraction of the swimming cycle.
    for (let i = 0; i <= joints; i++) {
      z.subVectors(bones[Math.min(i+1,joints)].position,bones[Math.max(i-1,0)].position).normalize()
      x.crossVectors(up,z).normalize()
      y.crossVectors(z,x)
      const joint = bones[i]
      joint.quaternion.setFromRotationMatrix(orientation.makeBasis(x,y,z))
      joint.rotateZ(side*(sin(wave-i*0.19)*0.392+cos(drift+i*0.175)*0.165))
      joint.scale.set(size,size,1)
      if (i < 5) {
        const u = 1-i/5
        joint.rotateY(u*(0.141*sin(drift)-side*0.081))
        joint.rotateX(u*0.111*cos(wave))
      }
    }
    bones[jaw].rotation.x = -0.11-0.128*sin(wave*1.03+1.76)
    for (let i = 0; i < 4; i++) {
      const s = i%2 ? 1 : -1
      const limb = wave*0.91+i*1.57
      bones[jaw+1+i].rotation.set(-0.161+0.18*sin(limb), s*0.165*cos(limb), s*0.21*cos(limb-0.89))
    }
  }
  return { origin, count, pose, bones, tail: bones[joints].position }
}

function chains(root, flights) {
  const links = new THREE.InstancedMesh(
    new THREE.TorusGeometry(0.078,0.024,5,11),
    new THREE.MeshStandardMaterial({ color: 0xc39866, emissive: 0x3c1f09, metalness: 0.69, roughness: 0.34 }),
    flights.reduce((sum,flight) => sum+flight.count,0)
  )
  links.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  links.frustumCulled = false
  root.add(links)
  const link = new THREE.Object3D()
  const tangent = new THREE.Vector3()
  return function updateChains(time) {
    let index = 0
    for (const {origin, count, tail} of flights) {
      const sag = 0.194+0.073*sin(time*2.29+tail.x)
      const twist = time*2.153+tail.z
      for (let i = 0; i < count; i++) {
        const t = (i+0.5)/count
        link.position.lerpVectors(origin,tail,t)
        link.position.y -= sag*sin(t*PI)
        tangent.subVectors(tail,origin)
        tangent.y -= sag*PI*cos(t*PI)
        link.scale.y = tangent.length()/count*8.36
        link.quaternion.setFromUnitVectors(up,tangent.normalize())
        link.rotateY((i%2)*PI*0.5+0.205*sin(twist+i*0.26)+t*1.361)
        link.updateMatrix()
        links.setMatrixAt(index++,link.matrix)
      }
    }
    links.instanceMatrix.needsUpdate = true
  }
}

// Tileable mineral grain in RGB, soft turbulent smoke in alpha. Keeping
// the noise in a shared texture avoids evaluating several octaves per pixel.
function grainMap() {
  const n = 128
  const pixels = new Uint8Array(n*n*4)
  const field = new Float32Array(n*n).map((_,i) => random(i))
  const smooth = x => x*x*(3-2*x)
  function octave(x,y,size) {
    const u = x*size/n, v = y*size/n
    const i = Math.floor(u), j = Math.floor(v)
    const sx = smooth(u-i), sy = smooth(v-j)
    const sample = (a,b) => field[(a%size)+n*(b%size)]
    return lerp(lerp(sample(i,j),sample(i+1,j),sx),lerp(sample(i,j+1),sample(i+1,j+1),sx),sy)
  }
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const r = Math.hypot(2*x/n-1,2*y/n-1)
      const fog = octave(x,y,6)*0.57+octave(x,y,13)*0.23+octave(x,y,32)*0.2
      const mineral = field[y*n+x]*0.23+0.44*octave(x,y,38)+fog*0.33
      const value = mineral*255
      pixels.set([value,value,value,255*clamp((fog-0.33)*4,0,1)*Math.max(0,1-r*r)**2],4*(x+y*n))
    }
  }
  const map = new THREE.DataTexture(pixels,n,n)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipMapLinearFilter
  map.generateMipmaps = map.needsUpdate = true
  return map
}

function makeMaterials(time, grain) {
  const hide = new THREE.MeshStandardMaterial({
    vertexColors: true, metalness: 0.49, roughness: 0.41, side: THREE.DoubleSide
  })
  const firelight = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })
  for (const mat of [hide,firelight]) {
    mat.onBeforeCompile = shader => {
      shader.uniforms.age = time
      shader.vertexShader = `
        attribute float wind;
        uniform float age;
        varying vec3 carving;
      ` + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        carving = position;
        float phase = 3.7 * age - position.z * 2.09;
        transformed.xy += wind * vec2(sin(phase + position.x), 0.72 * cos(phase*1.29 + position.y));
      `)
      if (mat !== hide) return
      shader.uniforms.grain = { value: grain }
      shader.fragmentShader = `
        varying vec3 carving;
        uniform sampler2D grain;
      ` + shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        vec2 vein = carving.xy * .72 + carving.z * vec2(.78,-.35);
        float stone = texture2D(grain, vein).r;
        diffuseColor.rgb *= .53 + .92*stone;
      `).replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor *= .71 + .62*stone;
      `).replace('#include <opaque_fragment>', `
        float edge = pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
        vec3 glint = mix(vec3(.14,.24,.42),vec3(.63,.36,.145),smoothstep(-.5,.53,normal.x+normal.y));
        outgoingLight += glint * edge * (.24+.64*stone);
        #include <opaque_fragment>
      `)
    }
  }
  return [hide, firelight]
}

function makeFire(root, flights, grain) {
  const pixels = new Uint8Array(64*64*4)
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const r = Math.hypot(x-31.5,y-31.5)/32
      pixels.set([255,255,255,255*Math.max(0,1-r)**3],4*(x+y*64))
    }
  }
  const map = new THREE.DataTexture(pixels,64,64)
  map.magFilter = map.minFilter = THREE.LinearFilter
  map.needsUpdate = true

  function cloud(count,size,color,opacity,texture = map) {
    const positions = new THREE.BufferAttribute(new Float32Array(flights.length*count*3),3)
    positions.setUsage(THREE.DynamicDrawUsage)
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position',positions)
    const points = new THREE.Points(geometry, new THREE.PointsMaterial({
      map: texture, size, color, transparent: true, opacity, depthWrite: false,
      blending: THREE.AdditiveBlending
    }))
    points.frustumCulled = false
    root.add(points)
    return positions
  }
  const halos = cloud(4,2.87,fire,0.884)
  const sparks = cloud(83,0.173,0xffae52,1)
  const smoke = cloud(19,5.72,0xb99d99,0.124,grain)
  const p = new THREE.Vector3()
  return function updateFire(time) {
    let h = 0, k = 0, m = 0
    for (const {origin,tail,bones} of flights) {
      const head = bones[0]
      for (const s of [-1,1]) {
        p.set(s*0.647,0.265,-0.71).multiply(head.scale).applyQuaternion(head.quaternion).add(head.position)
        halos.setXYZ(h++,p.x,p.y,p.z)
      }
      p.set(0,-0.322,-1.58).applyQuaternion(head.quaternion).add(head.position)
      halos.setXYZ(h++,p.x,p.y,p.z)
      const pulse = (time*0.58+h*0.173)%1
      p.lerpVectors(tail,origin,pulse)
      halos.setXYZ(h++, p.x,p.y-0.19*sin(PI*pulse),p.z)
      for (let i=0;i<83;i++) {
        const t = (time*0.65+k*0.618)%1
        const parent = bones[i%joints]
        const r = (0.57+t*1.67)*(1-t*t)
        const a = time*0.76+k*2.39
        p.set(r*cos(a),r*sin(a),t*2.5).applyQuaternion(parent.quaternion).add(parent.position)
        sparks.setXYZ(k++,p.x,p.y,p.z)
      }
      for (let i=0;i<19;i++) {
        const parent = bones[i*2]
        const a = 1.311*m+time*0.832
        p.set(cos(a),sin(a),0.8+cos(a*1.33)).applyQuaternion(parent.quaternion).add(parent.position)
        smoke.setXYZ(m++,p.x,p.y,p.z)
      }
    }
    halos.needsUpdate = sparks.needsUpdate = smoke.needsUpdate = true
  }
}

export function createDragons() {
  const root = new THREE.Group()
  root.name = '九龙拉棺'
  root.add(createCoffin())
  const age = { value: 0 }
  const grain = grainMap()
  const materials = makeMaterials(age,grain)
  const parts = buildDragon()
  const flights = lanes.map((_,i) => makeFlight(root,parts,materials,i))
  const updateFire = makeFire(root,flights,grain)
  const updateChains = chains(root,flights)
  function update(time) {
    age.value = time
    materials[1].color.setScalar(1.85+0.34*sin(3.6*time)+0.19*sin(8.54*time))
    for (const flight of flights) flight.pose(time)
    updateChains(time)
    updateFire(time)
  }
  update(0)
  return { root, update, heads: flights.map(f => f.bones[0]) }
}
