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
  advanceEncounter(sim, dt, (d - sim.hazard.start) / (next.end - sim.hazard.start))
}

// The route advances by distance. The seven-star trials can be flown at
// any speed, so they call the same collision and warning code by time.
export function advanceEncounter(sim, dt, progress) {
  const h = sim.hazard
  h.progress = progress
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
varying vec2 local, center;
varying vec3 projected;
void main(){
  local = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
  // Divide after interpolation. Otherwise the tilted field bends a second
  // time at the diagonal seam between the two triangles.
  projected = gl_Position.xyw;
  vec4 origin = projectionMatrix * modelViewMatrix * vec4(0.,0.,0.,1.);
  center = origin.xy / origin.w * .5;
}`

// A single linearly filtered tile supplies independent knot and dust fields.
// Explicit LOD makes derivatives unnecessary inside the lensed disc branches.
function turbulence(){
  const bytes = new Uint8Array(128*128*4)
  let seed=16057
  for(let i=0;i<bytes.length;i++){
    seed=(seed*16807)%2147483647
    bytes[i]=seed&255
  }
  const tile=new T.DataTexture(bytes,128,128)
  tile.wrapS=tile.wrapT=T.RepeatWrapping
  tile.magFilter=tile.minFilter=T.LinearFilter
  tile.needsUpdate=true
  return tile
}

const common = `
varying vec2 local, center;
varying vec3 projected;
uniform float time, opacity;
uniform sampler2D currents;
mat2 rot(float a){ return mat2(cos(a),sin(a),-sin(a),cos(a)); }
vec3 stream(vec2 uv){ return textureLod(currents,uv/128.,0.).rgb; }
float band(float d, float width){
  float u = d / width;
  return 1./(1.+u*u);
}`

const holeFragment = common + `
uniform sampler2D skyA, skyB;
uniform float mixStage, ratio, roll, speed, horizon;
uniform vec2 drift;

vec3 lens(float r){
  vec2 screen = projected.xy / projected.z * .5;
  float bend = 3.1 / max(.45,r*r-.42);
  vec2 p = screen - rot(.065*bend)*(screen-center)*bend;
  p.x *= ratio;
  p = rot(roll)*p / (vec2(1.7778,1.)*max(1.,ratio/1.7778));
  vec2 uv = p * (.90+.07*speed) + .5 + drift;
  vec3 sky = mix(texture2D(skyA,uv).rgb,texture2D(skyB,uv).rgb,mixStage);
  return sky * vec3(.92,.98,1.07) * smoothstep(.96,2.8,r);
}

// A sheared, differentially rotating disc. Sample azimuth as a unit vector
// so the streamers have no discontinuity at +/- pi. Separate cold dust lanes,
// the hot inner torus and short-lived shocks travelling through the gas.
vec3 gas(vec2 disc,float pixel){
  float r=length(disc);
  if(r<1.17||r>9.)return vec3(0.);
  vec2 v=disc/r;
  vec2 orbit=rot(time*.96 + 3.8*log(r))*v;
  vec2 cloud=orbit*2.8+vec2(2.6*r,-1.6*r);
  vec3 warp=stream(cloud+time*.26);
  float rad=r+.16*(warp.r-.5)+.052*(warp.g-.5);
  vec2 uv=vec2(rad*11.,rad*2.)+orbit*3.+.38*warp.gb;
  vec3 billow=stream(uv);
  vec3 lace=stream(uv*2.84+orbit*4.2+.31*billow.bg);
  float ridge=sin(rad*45.+billow.r*3.5);
  float fine=sin(rad*103.+lace.b*3.8)*max(0.,1.-pixel*54.);
  float lane=.26+.95*billow.r*billow.r+.55*lace.g+.14*ridge+.12*fine;
  lane*=.29+.71*smoothstep(.15,.65,warp.g+.19*lace.r);
  float arc=smoothstep(.63,1.,orbit.x+warp.r*.23);
  float heat=smoothstep(1.17,1.40,r)*(1.-smoothstep(1.45,8.9,r));
  float blue=.5+.5*v.x;
  float knots=arc*band(rad-2.05,.35)+band(rad-1.53,.096);
  float energy=heat*lane*(.52+.75*blue+knots);
  vec3 color=mix(vec3(.24,.01,.012),vec3(1.05,.19,.022),heat);
  color=mix(color,vec3(2.36,1.28,.46),min(.92,knots*.43+.62*blue*band(rad-1.72,.79)));
  return color*energy;
}

void main(){
  vec2 p=rot(-.287)*local/horizon;
  float r=length(p);
  float pixel=max(fwidth(r),.002);
  if(r>9.7)discard;
  vec2 dir=p/max(.001,r);
  float outside=smoothstep(.992,1.01,r);
  float alpha=1.-smoothstep(1.84,5.8,r);
  vec3 c=lens(r)*outside*alpha;

  // Thin opposing jets emerge perpendicular to the accretion plane.
  float h=abs(p.y);
  float phase=h*5.-time*7.;
  float spine=p.x+.045*h*sin(phase*.57)*sign(p.y);
  vec3 flux=stream(vec2(p.x*8.,phase));
  float jet=band(spine,.046+.046*h)+.23*band(spine,.25+.09*h);
  c+=mix(vec3(.24,.09,.66),vec3(.19,.49,1.),flux.r)
     *jet*smoothstep(1.3,2.2,h)*(.08+.32*flux.g+.18*flux.b);
  if(r>.99){
    // Two images of the far side wrap above and below the shadow.
    float top=step(0.,p.y);
    float bend=mix(.61,1.08,top)/max(.25,r-.27);
    vec2 rear=vec2(p.x,p.y/(.116+bend*abs(dir.y)));
    c+=gas(rear,pixel*2.)*outside*mix(.39,.78,top);
    // Curved wisps of matter at larger radii make the in-fall visible.
    vec2 coil=rot(log(r)*3.2+time*.48)*dir;
    vec3 veil=stream(coil*6.+r*.92);
    float arm=band(coil.y+.16*(veil.g-.5),.09+.16*veil.b);
    c+=vec3(.65,.08,.04)*arm*veil.r*.24*outside;
  }
  float rim=r-1.012;
  float doppler=.68+.43*dir.x;
  float flare=band(dir.y-.06,.057)*smoothstep(.1,.99,dir.x);
  c+=vec3(1.,.65,.27)*(doppler+flare)*(
      3.5*band(rim,max(.008,pixel*.53))+.22*band(rim,.046));
  c+=vec3(.96,.28,.084)*(.35*band(rim-.065,.019)+.18*band(rim-.124,.009))*outside;
  // Near-side plasma sweeps across the lower edge, leaving the core black.
  vec2 nearDisc=vec2(p.x,(p.y+.106+.018*sin(p.x*2.))/.152);
  vec3 disc=gas(nearDisc,pixel*6.)*(1.-smoothstep(-.16,.03,p.y));
  c=c*(1.-.72*smoothstep(.05,.7,disc.r))+disc;
  c+=vec3(1.,.28,.05)*(.085*band(p.y,.34)*smoothstep(.86,1.42,r)+
      .48*band(p.y-.048,.015)*band(p.x-1.28,.97));
  gl_FragColor=vec4(c,alpha)*opacity*(1.-smoothstep(7.2,9.7,r));
}`

const pulsarFragment = common + `
uniform float radius, reach, charge, flare, frontOpacity;
void main(){
  float r=length(local);
  float pixel=max(fwidth(r),.003);
  if(r>12.9)discard;
  vec2 dir=local/max(.001,r);
  vec3 blue=vec3(.04,.22,.98);
  vec3 ice=vec3(.29,1.31,1.85);
  vec3 purple=vec3(.47,.056,.93);
  float strength=.77+.47*charge+1.26*flare;
  vec2 p=rot(.37+.33*sin(1.96*time))*local;
  vec2 axis=p/max(.001,r);
  float h=abs(p.y);
  // A dark magnetic cavity keeps the blue filaments visible against sunlit clouds.
  float alpha=.78*(1.-smoothstep(1.1,reach+1.3,r));
  vec3 c=vec3(.003,.009,.049)*alpha;
  float phase=h*3.-time*8.;
  vec3 wind=stream(vec2(p.x*7.,phase));
  vec3 plume=stream(vec2(p.x*26.,phase*1.9)+wind.r);
  float width=.046+h*.055;
  float spine=p.x+.039*sin(phase*1.7)*wind.b;
  float braid=abs(spine)-width*(1.32+.48*sin(phase*.85))+.072*(plume.b-.5);
  float jet=band(spine,width);
  vec3 plumeLight=ice*band(spine,width*.2)*1.28+blue*jet*(.45+wind.g);
  plumeLight+=mix(purple,ice,plume.b)*band(braid,.019+.009*h)*.61;
  plumeLight+=purple*band(spine,width*4.)*.22*wind.r;
  c+=plumeLight*strength*(1.-smoothstep(2.9,12.8,h));

  // Dipolar field with drifting charges in two precessing orientations.
  for(int i=0;i<2;i++){
    vec2 v=rot(float(i)*.26*sin(time*3.1))*axis;
    float k=r/max(.026,v.x*v.x);
    float line=2.03*k-.33*sin(2.38*time+float(i))+.53*float(i);
    float ray=band(fract(line)-.5,.029+.14*v.y*v.y);
    float beads=.5+.5*sin(v.y*13.+floor(line)*17.-time*7.);
    c+=mix(purple,ice,v.x*v.x)*ray*(.12+beads*beads*.61)*
       (1.-smoothstep(.72,5.6,k))*strength;
  }
  float size=.67+.11*charge+.19*flare;
  if(r<3.1){
    float z=sqrt(max(0.,1.-r*r/(size*size)));
    vec3 boil=stream(rot(time*1.18)*p*4.+z*3.7);
    vec3 granules=stream(p*23.+boil.rg*2.4+z*8.);
    float core=1.-smoothstep(size-.019,size+.023,r);
    float glow=band(r-size-.056*(granules.r-.5),.08+.086*boil.b);
    c*=1.-.89*core;
    c+=mix(blue,ice,boil.b*granules.r)*core*(.55+boil.r*1.74);
    c+=ice*band(r-size,.025)*1.68+blue*glow*(.33+granules.g)*strength;
    c+=ice*band(r-size-.17*boil.g,.013)*.42;
  }
  c+=(ice*band(p.y,.015)*.54+blue*band(p.y,.16)*.26)
     *(1.-smoothstep(.1,7.3,r))*strength;
  // The fixed ring is the edge of the danger zone. The advancing front
  // shreds into finer violet filaments on the trailing side.
  if(r<reach+.73){
    float edge=r-reach;
    float angle=atan(dir.y,dir.x+.00001);
    float ticks=smoothstep(.78,.97,cos(angle*96.));
    float herald=band(edge,max(pixel,.016))+.68*ticks*band(edge+.087,.047);
    c+=ice*herald*(.18+.49*charge);
    c+=blue*band(edge,.26)*(.05+.12*charge);
    vec3 veins=stream(dir*28.-time*1.6);
    vec3 rays=stream(dir*127.+r*.38);
    if(radius<0.){
      float rush=r-reach*(1.-charge);
      c+=purple*(.33*band(rush,.038)+.26*veins.g*band(rush,.37))*charge;
      c+=blue*rays.g*band(r-size,1.04)*charge*.32;
    }else{
      float trail=radius-r;
      float wave=trail-.154*(veins.g-.5);
      float inner=wave-.46*veins.b-.19*rays.g;
      vec3 front=ice*band(wave,.029)*1.9+blue*band(wave,.127);
      front+=purple*band(inner,.048)*(.22+veins.r);
      front+=mix(blue,ice,veins.g)*rays.g*rays.g*band(trail-.55,.76)*.57;
      front+=vec3(1.2,.62,.28)*band(wave+.188,.016)*veins.g;
      c+=front*frontOpacity;
    }
  }
  gl_FragColor=vec4(c,alpha)*opacity*(1.-smoothstep(11.,12.9,r));
}`

// Each mote has a fixed eccentric orbit and a slowly shrinking semimajor
// axis. Position and velocity are evaluated on the GPU in a single draw.
function debris(uniforms) {
  const count = 2160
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
        float radius = 1.24 + 6.48 * age;
        float angle = seed.z*6.283 + (1.-age)*(8.+seed.y*3.)/radius;
        float y = sin(angle)*(.15 + .12*seed.y + .46*seed.y*seed.y*seed.y);
        vec3 orbit = vec3(cos(angle), y, -sin(angle)*.21) * radius;
        orbit.xy = mat2(.959,.283,-.283,.959)*orbit.xy;
        glow = opacity * smoothstep(0.,.09,age) * (1.-smoothstep(.62,1.,age))
             * (.19+.66*seed.y) * smoothstep(1.08,1.46,length(orbit.xy));
        vec4 eye = modelViewMatrix * vec4(orbit*horizon,1.);
        gl_PointSize = clamp((17.+31.*pow(seed.y,4.)) / max(.1,-eye.z),1.,9.);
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
    currents: {value: turbulence()},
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
  const hole = field(29, holeFragment)
  const star = field(26, pulsarFragment)
  // Composite after the distant sky river and before the protective dome.
  // No background thread should pass straight through the shadow.
  hole.renderOrder = star.renderOrder = 2
  hole.name = '葬星渊 · 光子环'
  star.name = '脉冲星 · 磁极'
  const motes = debris(uniforms)
  motes.renderOrder = 3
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
    // Open on a vast distant silhouette, then match the physical radius
    // exactly before the first damaging pull or pulse.
    hole.scale.setScalar(1 + 3.9 * approach)
    star.scale.setScalar(1 + 1.9 * approach)
    if (star.visible) {
      uniforms.radius.value = h.radius
      uniforms.charge.value = smooth(0, RELEASE, h.beat) * (1 - smooth(RELEASE,.72,h.beat))
      uniforms.flare.value = Math.exp(-Math.abs(h.beat-RELEASE)*32)
      uniforms.frontOpacity.value = 1 - smooth(.91,.98,h.beat)
    }
  }
}
