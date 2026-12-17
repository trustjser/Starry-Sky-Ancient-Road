import * as T from 'three'

// Leave space for all three boarding windows. Distance drives both the shader
// and the collisions, so accelerating through an encounter shortens it.
const encounters = [
  { type: 'pulsar', start: 345, end: 512 },
  { type: 'blackHole', start: 1100, end: 1340 },
  { type: 'pulsar', start: 2020, end: 2250 }
]
const HORIZON = 1.48
const FIELD_Z = -.56
const FRONT = 5.3
const THICKNESS = .54
const RELEASE = .55
const smooth = (a, b, n) => T.MathUtils.smoothstep(n, a, b)

export function initHazards(sim) {
  sim.hazard = null
  sim.nextHazard = 0
}

function gravity(sim, h, dt) {
  const dx = h.x - sim.x, dy = h.y - sim.y
  const r = Math.hypot(dx, dy)
  const power = smooth(.06, .28, h.progress) * (1 - smooth(.79, .94, h.progress))
  // Cap the current below the rider's steering speed. A dash breaks the pull
  // while a shield absorbs the damage but still drifts toward the horizon.
  if (!sim.dash && r > 0) {
    const step = dt * power * (1.6 + 4.8 / (1 + r * r * .12))
    const k = Math.min(1, step / r)
    sim.x += dx * k
    sim.y += dy * k
  }
  h.cooldown = Math.max(0, h.cooldown - dt)
  if (!h.cooldown && power > .8 && Math.hypot(h.x - sim.x, h.y - sim.y) <= HORIZON) {
    h.cooldown = 3
    sim.hurt(12, { x: h.x, y: h.y, z: FIELD_Z })
  }
}

function radiation(sim, h) {
  const phase = h.progress * 2
  const cycle = Math.floor(phase)
  h.beat = phase - cycle
  // Slew between the two positions only while the front is inactive.
  h.x = h.side * 2.75 * (1 - 2 * smooth(.94, 1.20, phase))
  if (cycle !== h.cycle) {
    h.cycle = cycle
    h.radius = -1
    h.hit = false
    sim.emit('warning', h)
  }
  if (h.beat < RELEASE || h.beat >= .94) return
  if (h.radius < 0) sim.emit('laser', h)
  const previous = Math.max(0, h.radius)
  h.radius = FRONT * (h.beat - RELEASE) / (.94 - RELEASE)
  const r = Math.hypot(sim.x - h.x, sim.y - h.y)
  if (!h.hit && r >= previous - THICKNESS && r <= h.radius + THICKNESS) {
    h.hit = true
    sim.hurt(8, { x: h.x, y: h.y, z: FIELD_Z })
  }
}

export function stepHazards(sim, dt) {
  if (sim.phase !== 'flight' || dt <= 0) return
  const d = sim.distance
  while (sim.nextHazard < encounters.length && d >= encounters[sim.nextHazard].end) {
    sim.nextHazard++
    sim.hazard = null
  }
  const next = encounters[sim.nextHazard]
  if (!next || sim.dragon) return
  if (d < next.start) {
    // Do not cue a fresh ray that would fire during a celestial encounter.
    if (next.start - d < 90 && sim.nextRay <= d) sim.nextRay = next.end + 90
    return
  }
  sim.nextEnemy = Math.max(sim.nextEnemy, next.end + 20)
  sim.nextRay = Math.max(sim.nextRay, next.end + 90)
  // A dash may have caught up to an earlier telegraph. Let it finish first.
  if (sim.rays.length) return
  if (!sim.hazard) {
    sim.objects = sim.objects.filter(o => o.type === 'orb')
    const side = sim.x < 0 ? -1 : 1
    sim.hazard = {
      type: next.type, start: d, side, x: side * 2.75, y: .92, progress: 0,
      cycle: -1, radius: -1, cooldown: 0
    }
    if (next.type === 'blackHole') sim.emit('warning', sim.hazard)
  }
  const h = sim.hazard
  h.progress = (d - h.start) / (next.end - h.start)
  if (h.type === 'blackHole') gravity(sim, h, dt)
  else radiation(sim, h)
}

export function hazardMessage(sim) {
  const h = sim.hazard
  if (!h || h.progress > .97) return ''
  if (h.type === 'blackHole') {
    if (h.progress > .90) return ''
    const direction = sim.x > h.x ? '右' : '左'
    return '黑洞引力　向' + direction + '挣脱或冲刺'
  }
  if (h.hit || h.beat >= .94) return ''
  if (Math.hypot(sim.x - h.x, sim.y - h.y) > FRONT + THICKNESS) return '脉冲星　已在圈外'
  const direction = h.cycle === 0 ? h.side : -h.side
  return '脉冲星　向' + (direction > 0 ? '左' : '右') + '出圈或开盾'
}

const planeVertex = `
varying vec2 local, screen, center;
void main(){
  local = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
  screen = gl_Position.xy / gl_Position.w * .5 + .5;
  vec4 origin = projectionMatrix * modelViewMatrix * vec4(0.,0.,0.,1.);
  center = origin.xy / origin.w * .5 + .5;
}`

const common = `
varying vec2 local, screen, center;
uniform float time, opacity;
mat2 rot(float a){ return mat2(cos(a),sin(a),-sin(a),cos(a)); }
float hash(vec2 v){
  vec3 q = fract(v.xyx * vec3(.1031,.1030,.0973));
  q += dot(q,q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p){
  vec2 id = floor(p);
  vec2 f = fract(p);
  f = f*f*(3.-2.*f);
  return mix(mix(hash(id),hash(id+vec2(1.,0.)),f.x),
             mix(hash(id+vec2(0.,1.)),hash(id+vec2(1.)),f.x),f.y);
}
float band(float d, float width){
  float u = d / width;
  return 1./(1.+u*u);
}`

const holeFragment = common + `
uniform sampler2D skyA, skyB;
uniform float mixStage, ratio, roll, speed, horizon;
uniform vec2 drift;

vec3 lens(float r){
  // Reproject the same plates and camera roll as Optics. Close to the
  // photon ring the backtraced ray crosses over to the opposite sky.
  vec2 p = screen - .5 - (screen-center) * (2.5 / max(.25,r*r-.56));
  p.x *= ratio;
  p = rot(roll)*p / (vec2(1.7778,1.)*max(1.,ratio/1.7778));
  vec2 uv = p * (.90+.07*speed) + .5 + drift;
  vec3 sky = mix(texture2D(skyA,uv).rgb,texture2D(skyB,uv).rgb,mixStage);
  return sky * vec3(.92,.98,1.07);
}

// Differential rotation stretches the incandescent gas into coherent
// streaks. The advancing side is brighter and hotter than the far limb.
vec3 gas(vec2 disc){
  float r = length(disc);
  if (r > 5.7 || r < 1.09) return vec3(0.);
  vec2 eddy = rot(time * 2.3 / pow(r,1.5) + r*.53) * disc / r;
  float radius = r + .07 * noise(eddy*4. + r*2.);
  vec2 flow = eddy * 2. + vec2(radius*11.,radius*3.);
  float knots = noise(flow) * .52 + noise(flow*3.1) * .31 + noise(flow*10.) * .17;
  float strands = .35 + 1.25 * knots * knots + .34 * sin(radius*121. + knots*3.);
  float heat = smoothstep(1.09,1.34,r) * (1. - smoothstep(1.42,5.7,r));
  float doppler = .93 + .64 * disc.x / r;
  vec3 color = mix(vec3(.94,.078,.008),vec3(2.1,.89,.28),pow(heat,4.)*doppler*.65);
  return color * strands * doppler * heat;
}

void main(){
  vec2 p = rot(-.24) * local / horizon;
  float r = length(p);
  if (r > 6.) discard;
  float outside = smoothstep(.986,1.01,r);
  float alpha = 1. - smoothstep(1.1,3.85,r);
  vec3 c = lens(r) * outside * alpha;
  // The back of the disc appears above and below the shadow, and the
  // unbent foreground layer crosses in front of the shadow.
  if (r > .99) {
    float deflect = (p.y > 0. ? 1.11 : .72) / (r-.24);
    vec2 rear = vec2(p.x, p.y / (.135 + deflect * abs(p.y)/r));
    c += gas(rear) * outside * (p.y > 0. ? .96 : .52);
  }
  vec2 nearDisc = vec2(p.x, (p.y+.065) / .166);
  c += gas(nearDisc) * (1.-smoothstep(-.07,.07,p.y)) * 1.15;
  float asymmetry = .95 + .52*p.x/max(.1,r);
  float rim = r - 1.01;
  c += vec3(1.,.46,.13) * asymmetry * (3.35*band(rim,.009) + .38*band(rim,.048));
  c += vec3(1.,.14,.018) * (.19 * band(rim,.38)*outside + .07*band(p.y,.27)*smoothstep(.93,1.3,r));
  gl_FragColor = vec4(c,alpha)*opacity*(1.-smoothstep(5.6,6.,r));
}`

const pulsarFragment = common + `
uniform float radius, reach, charge, flare, frontOpacity;
void main(){
  float r = length(local);
  if (r > 10.9) discard;
  vec2 dir = local / max(.001,r);
  vec3 blue = vec3(.035,.36,1.);
  vec3 ice = vec3(.32,1.14,1.7);
  vec3 c = vec3(0.);
  // Magnetic field lines are dipole curves, r = k sin²(theta).
  vec2 p = rot(.36 + .26*sin(time*2.1)) * local;
  vec2 unit = p / max(.001,r);
  float latitude = unit.x*unit.x;
  float k = r / max(.03,latitude);
  float strength = .68 + .45*charge + .92*flare;
  if (k < 5.5) {
    float line = k * 2.3 - .22 * sin(time*2.7);
    float arc = band(fract(line) - .5, .024+.055*(1.-latitude));
    float current = .45+.55*pow(abs(sin(10.*unit.y-time*4.+floor(line))),4.);
    c += mix(vec3(.39,.10,.92),ice,latitude*.6) * current * arc
         * (1.-smoothstep(1.,5.5,k)) * .33 * strength;
  }
  // Twin polar plumes, a collimated core and outflowing knots.
  float along = abs(p.y);
  float width = .054 + along*.063;
  float plume = noise(vec2(7.*p.x,along*1.6-time*7.));
  float spine = p.x + .024*sin(along*9.-time*16.) * plume;
  float jet = band(spine,width);
  c += (blue*jet*(.36+plume*1.45) + ice*band(spine,width*.23)*1.8)
        * (1.-smoothstep(.1,10.9,r))*strength;
  c += vec3(.24,.12,1.) * band(spine,width*3.)*.15*plume;
  // Incandescent, rotating surface and flaring corona.
  float size = .52 + .06*charge + .13*flare;
  if (r < 1.95) {
    float z = sqrt(max(0.,1.-r*r/(size*size)));
    float roil = noise(rot(time)*p*5.+z*1.8);
    float granules = noise(p*21.+roil*3.);
    float fire = smoothstep(size+.02,size+.31,r);
    float core = 1.-smoothstep(size-.025,size+.01,r);
    c += mix(blue,ice,z*.76+granules*.24)*core*(1.8+roil*1.3);
    c += ice*band(r-size,.035)*1.9;
    c += blue*band(r-size,.14+.16*roil)*(.24+granules)*strength*(1.-fire*.65);
  }
  c += (ice*band(p.y,.022)*.38 + blue*band(p.y,.12)*.32)
       * (1.-smoothstep(.1,6.,r))*strength;
  // The fixed circumference marks the safe side. Its short divisions
  // fill during the wind-up, then a luminous shock sweeps to the edge.
  if (r < reach + .65) {
    float angle = atan(dir.y,dir.x);
    float edge = r - reach;
    float ticks = smoothstep(.72,.97,cos(angle*96. + time*1.7));
    float herald = band(edge,.015) + .65 * ticks * band(edge+.098,.057);
    c += ice * herald * (.12+.52*charge);
    c += blue * band(edge,.26) * (.05+.12*charge);
    if (radius < 0.) {
      float rush = r - reach*(1.-charge);
      c += blue * (.19*band(rush,.028)+.06*band(rush,.14)) * charge;
    } else {
      float trail = radius - r;
      float braid = noise(dir*24.-time*2.+r*2.);
      float wave = trail - .17*(braid-.5);
      float wind = noise(dir*83.+r*.45);
      c += (ice*band(wave,.039)*2. + blue*band(wave,.21)*1.05
          + vec3(.44,.31,1.) * band(wave-.19,.018)*braid
          + ice*wind*band(trail-.52,.5)*.32)*frontOpacity;
    }
  }
  gl_FragColor = vec4(c * opacity * (1.-smoothstep(10.,10.9,r)),0.);
}`

// Each mote has a fixed eccentric orbit and a slowly shrinking semimajor
// axis. Position and velocity are evaluated on the GPU in a single draw.
function debris(uniforms) {
  const count = 980
  const seeds = new Float32Array(count * 3)
  for (let i = 0; i < seeds.length; i++) seeds[i] = (i * .61803398875) % 1
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.BufferAttribute(seeds,3))
  const material = new T.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: `
      uniform float time, horizon, opacity;
      varying float glow;
      void main() {
        vec3 seed = fract(sin(position*vec3(139.6,251.9,596.2))*987.3);
        float age = fract(seed.x - time*(.053 + seed.y*.041));
        float radius = 1.11 + 4.48 * age;
        float angle = seed.z*6.283 + (1.-age)*(6.+seed.y*3.)/radius;
        float y = sin(angle)*(.17 + seed.y*.18);
        vec3 orbit = vec3(cos(angle), y, -sin(angle)*.33) * radius;
        orbit.xy = mat2(.971,.238,-.238,.971)*orbit.xy;
        glow = opacity * smoothstep(0.,.09,age) * (1.-smoothstep(.62,1.,age))
             * (.33+.66*seed.y) * smoothstep(.98,1.16,length(orbit.xy));
        vec4 eye = modelViewMatrix * vec4(orbit*horizon,1.);
        gl_PointSize = clamp((19.+46.*pow(seed.y,4.)) / -eye.z,1.,9.);
        gl_Position = projectionMatrix*eye;
      }`,
    fragmentShader: `
      varying float glow;
      void main() {
        float r = length(gl_PointCoord-.5);
        gl_FragColor=vec4(vec3(2.9,1.03,.24), glow*(1.-smoothstep(.05,.5,r)));
      }`
  })
  const points = new T.Points(geometry,material)
  points.frustumCulled = false
  return points
}

export function createHazards(scene, sky = {}) {
  const uniforms = {
    skyA: {value: null}, skyB: {value: null}, mixStage: {value: 0},
    ratio: {value: 1}, speed: {value: 0}, drift: {value: new T.Vector2()}, roll: {value: 0},
    ...sky,
    time: {value: 0}, opacity: {value: 0}, horizon: {value: HORIZON},
    radius: {value: -1}, reach: {value: FRONT + THICKNESS},
    charge: {value: 0}, flare: {value: 0}, frontOpacity: {value: 0}
  }
  const root = new T.Group()
  root.visible = false
  scene.add(root)
  // Premultiplied radiance allows an opaque shadow and additive flares to
  // share one pass, leaving the actual player and foreground depth intact.
  function field(size, fragmentShader) {
    const material = new T.ShaderMaterial({
      uniforms, vertexShader: planeVertex, fragmentShader, transparent: true,
      depthWrite: false, premultipliedAlpha: true
    })
    const surface = new T.Mesh(new T.PlaneGeometry(size,size),material)
    root.add(surface)
    return surface
  }
  const hole = field(18, holeFragment)
  const star = field(22, pulsarFragment)
  const motes = debris(uniforms)
  motes.renderOrder = 1
  hole.add(motes)
  return function update(sim) {
    const h = sim.hazard
    root.visible = !!h && sim.phase === 'flight'
    if (!root.visible) return
    hole.visible = h.type === 'blackHole'
    star.visible = !hole.visible
    const p = h.progress
    uniforms.time.value = sim.t
    uniforms.opacity.value = smooth(0,.085,p) * (1 - smooth(.94,1,p))
    const approach = 1 - smooth(0,.20,p)
    const retreat = smooth(.965,1,p)
    root.position.set(h.x,h.y,FIELD_Z - 34 * approach**2 - 23 * retreat**2)
    if (star.visible) {
      uniforms.radius.value = h.radius
      uniforms.charge.value = smooth(0, RELEASE, h.beat) * (1 - smooth(RELEASE,.72,h.beat))
      uniforms.flare.value = Math.exp(-Math.abs(h.beat-RELEASE)*32)
      uniforms.frontOpacity.value = 1 - smooth(.91,.98,h.beat)
    }
  }
}
