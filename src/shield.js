import * as T from 'three'
import { SHIELD_DURATION } from './voyage.js'
import { sigil } from './sigils.js'
import { texture } from './scenery.js'

const MAX_HITS = 4
const SHIELD_BASE_SCALE = 2.28
const HIT_DURATION = 0.72

// The inscription wraps the sphere in three channels:
// R: gilded antique-gold talismans, lotus finials, crown star-beads & base seal
// G: luminous celadon-jade cloud scrolls and celestial compass tracery
// B: dormant Daoist hex-cloud barrier fretwork that ignites on impact & unfurl
function engraving() {
  if (typeof document === 'undefined') return null
  const map = texture(2048, c => {
    c.fillStyle = '#000'
    c.fillRect(0, 0, 2048, 1024)
    c.globalCompositeOperation = 'lighter'
    c.lineJoin = c.lineCap = 'round'

    // Dormant interlocking hex-diamond Daoist barrier lattice (B channel).
    // Spans between the upper crown ring (y=204) and lower base ring (y=822).
    c.strokeStyle = '#00f'
    c.fillStyle = '#00f'
    c.lineWidth = 2.2
    const cols = 32
    const stepX = 2048 / cols
    const stepY = 58
    for (let row = 0; row < 12; row++) {
      const cy = 206 + row * stepY
      const off = (row % 2) * stepX * 0.5
      for (let col = -1; col <= cols; col++) {
        const cx = col * stepX + off
        const rx = stepX * 0.48
        const ry = stepY * 0.62
        c.beginPath()
        c.moveTo(cx, cy - ry)
        c.lineTo(cx + rx, cy - ry * 0.34)
        c.lineTo(cx + rx, cy + ry * 0.34)
        c.lineTo(cx, cy + ry)
        c.lineTo(cx - rx, cy + ry * 0.34)
        c.lineTo(cx - rx, cy - ry * 0.34)
        c.closePath()
        c.stroke()
        c.beginPath()
        c.arc(cx, cy - ry, 2.4, 0, Math.PI * 2)
        c.fill()
      }
    }

    // Primary lower talismanic gilt belt (y = 644..723, p.y ≈ -0.39..-0.60).
    c.strokeStyle = c.fillStyle = '#f00'
    for (const y of [644, 652, 715, 723]) {
      c.fillRect(0, y, 2048, y === 652 || y === 715 ? 3 : 2)
    }
    for (let i = 0; i < 24; i++) {
      const x = (i + 0.5) * 2048 / 24
      sigil(c, i + 7, x, 684, 49, 54, 6.2)
      c.save()
      c.translate(x - 1024 / 24, 684)
      c.rotate(Math.PI / 4)
      c.fillRect(-3.6, -3.6, 7.2, 7.2)
      c.restore()
    }

    // Twelve paired jade cloud scrolls rising from the belt, with refined gilt finials.
    for (let i = 0; i < 12; i++) {
      c.save()
      c.translate((i + 0.5) * 2048 / 12, 644)
      for (const sign of [-1, 1]) {
        c.save()
        c.scale(sign, 1)
        c.strokeStyle = '#0f0'
        c.lineWidth = 2.4
        c.stroke(new Path2D('M0 -142 C10 -110 75 -85 36 -50 C5 -23 3 -84 26 -73 C36 -67 23 -54 19 -63 M0 -115 C3 -104 25 -95 29 -83 M0 -72 Q5 -35 30 -41 C67 -50 74 -12 85 -6 M0 88 C7 120 79 136 85 180'))
        c.strokeStyle = '#f00'
        c.lineWidth = 1.9
        c.stroke(new Path2D('M0 -13 C15 -47 51 -36 47 -16 C41 -3 23 -18 36 -22 M36 -30 Q68 -31 85 -2 M0 92 Q18 124 66 138'))
        c.restore()
      }
      // Slender lotus-spire gilt finial nested inside each cloud crest.
      c.fillStyle = '#f00'
      c.fill(new Path2D('M0 -122 L3.4 -96 L0 -80 L-3.4 -96 Z M0 -41 L3.6 -30 L0 -19 L-3.6 -30 Z'))
      c.beginPath()
      c.arc(0, -134, 3.2, 0, Math.PI * 2)
      c.fill()
      c.restore()
    }

    // Bottom cauldron anchor lotus-seal (y = 822..905, beneath the three tripod feet).
    c.fillStyle = '#f00'
    c.fillRect(0, 822, 2048, 2.2)
    c.fillRect(0, 834, 2048, 1.6)
    for (let i = 0; i < 24; i++) {
      const x = (i + 0.5) * 2048 / 24
      c.save()
      c.translate(x, 834)
      c.strokeStyle = '#0f0'
      c.lineWidth = 2.2
      c.stroke(new Path2D('M-34 0 Q-14 30 0 46 Q14 30 34 0'))
      c.fillStyle = '#f00'
      c.beginPath()
      c.arc(0, 56, 3.2, 0, Math.PI * 2)
      c.fill()
      c.restore()
    }

    // Delicate upper crown filigree ring (y = 188..248, p.y ≈ +0.72..+0.84).
    // Stays near the zenith so the central sightline stays completely unobstructed.
    c.strokeStyle = '#0f0'
    c.lineWidth = 2.0
    c.fillStyle = '#0f0'
    for (let i = 0; i < 48; i++) {
      const x = (i + 0.5) * 2048 / 48
      c.fillRect(x - 10, 198, 20, 1.8)
      if (i % 2 === 0) c.fillRect(x - 1.2, 186, 2.4, 12)
    }
    for (let i = 0; i < 12; i++) {
      c.save()
      c.translate((i + 0.5) * 2048 / 12, 200)
      for (const sign of [-1, 1]) {
        c.save()
        c.scale(sign, 1)
        c.strokeStyle = '#0f0'
        c.lineWidth = 2.1
        c.stroke(new Path2D('M0 44 C18 32 34 10 85 4 M0 28 C14 20 26 8 44 12'))
        c.restore()
      }
      c.fillStyle = '#f00'
      c.fill(new Path2D('M0 10 L4.5 22 L0 34 L-4.5 22 Z'))
      c.beginPath()
      c.arc(0, 47, 3.0, 0, Math.PI * 2)
      c.fill()
      c.restore()
    }
  }, 1024)
  map.wrapS = T.RepeatWrapping
  map.colorSpace = T.NoColorSpace
  return map
}

const shellVertex = `
  uniform vec4 hits[${MAX_HITS}];
  centroid varying vec3 sphere, eye, surface;
  centroid varying vec2 chart;
  void main(){
    float recoil = 0.;
    for(int i = 0; i < ${MAX_HITS}; i++){
      vec4 h = hits[i];
      if(h.w < 1.){
        float r = length(position - h.xyz);
        float d = r - 1.95 * sin(1.52 * h.w);
        float env = exp(-d * d * 26.) * (1. - smoothstep(.15, .96, h.w));
        recoil += sin(d * 22.) * env;
      }
    }
    vec3 displaced = position + normal * (0.012 * clamp(recoil, -1.2, 1.2));
    vec4 p = modelViewMatrix * vec4(displaced, 1.);
    sphere = position;
    surface = normalMatrix * normal;
    eye = -p.xyz;
    chart = uv;
    gl_Position = projectionMatrix * p;
  }
`

// Curved sheets of intertwined Xuanhuang mother-qi (celadon jade & antique gold),
// attenuating crystal depth, engraved Daoist talismans, and reactive shockwaves.
// DoubleSide transparent renders BackSide then FrontSide so the rider & tripod sit inside.
const shellFragment = `
  centroid varying vec3 sphere, eye, surface;
  centroid varying vec2 chart;
  uniform float age, strength, warn;
  uniform sampler2D pattern, skyA, skyB;
  uniform float mixStage;
  uniform vec4 hits[${MAX_HITS}];

  float band(float d, float w){
    float x = d / w;
    return 1. / (1. + x * x);
  }

  vec4 disturbance(vec3 p, vec4 hit, float eddy){
    if(hit.w >= 1.) return vec4(0.);
    // Chord distance keeps the shockwave seamless across both poles and UV seam.
    float r = length(p - hit.xyz);
    float radius = 1.95 * sin(1.52 * hit.w);
    float d = r - radius + .024 * eddy;
    float fade = 1. - smoothstep(.18, 1., hit.w);
    float front = band(d, .018) + .52 * band(d + .135, .011);
    float wake = band(d + .12, .155);
    float flare = exp(-r * r * 36. - hit.w * 6.2);
    vec3 col = (vec3(2.15, .82, .14) * (front * .92 + 2.2 * flare) +
                vec3(.06, .74, .62) * wake * .42) * fade;
    float energy = (front * .95 + wake * .95 + flare * 1.15) * fade;
    return vec4(col, energy);
  }

  void main(){
    vec3 n = normalize(surface), v = normalize(eye), p = normalize(sphere);
    float facing = clamp(abs(dot(n, v)), 0., 1.);
    float rim = 1. - facing;
    float rim2 = rim * rim;
    float rim3 = rim2 * rim;
    float side = gl_FrontFacing ? 1. : .18;
    float t = age;

    // Seamless spherical fluid currents for Xuanhuang (celadon-jade & imperial gold) qi.
    vec3 curl = sin(p.yzx * 5. + t * vec3(1.6, -.75, 1.15) + sin(p.zxy * 7. - 1.5 * t));
    vec3 fold = sin(p * 11. - t * 2.15 + curl.yzx * 2.55);
    float eddy = dot(curl, fold) * .33;
    float silk = p.y * 6.8 - 2.45 * t + curl.z * 1.15 + curl.x * .62 + .35 * fold.y + eddy * .28;
    float stream = sin(silk);
    float mist = .5 + .5 * stream;
    float vein = band(stream - .58, .058) + .36 * band(stream - .24, .034);

    // Secondary counter-spiraling Xuanhuang gold qi filament flowing across the shell.
    float goldSilk = p.y * 5.2 - 1.75 * t - curl.x * 1.05 + curl.y * .72 + .38 * fold.z;
    float goldWave = sin(goldSilk);
    float goldVein = band(goldWave - .74, .045) * smoothstep(.14, .62, rim);

    float depth = smoothstep(.04, .74, rim);
    vec3 gold  = vec3(2.15, .88, .16);
    vec3 amber = vec3(1.55, .56, .08);
    vec3 pearl = vec3(.28, 1.24, 1.04);
    vec3 jade  = vec3(.010, .37, .26);
    vec3 blue  = vec3(.008, .078, .24);

    // Subtle curved sky reflection, stronger toward the silhouette rim.
    vec3 reflected = reflect(-v, n);
    vec2 skyUv = clamp(.5 + reflected.xy * vec2(.44, .45) + .014 * fold.xy, .02, .98);
    vec3 sky = mix(texture2D(skyA, skyUv).rgb, texture2D(skyB, skyUv).rgb, mixStage);
    vec3 light = sky * (.005 + .15 * depth);

    float wash = smoothstep(-.38, .66, .46 * p.y + .52 * curl.y + .42 * eddy);
    float fringe = smoothstep(.08, .40, rim);
    float volume = .010 + rim * (.14 + .34 * mist) + .08 * mist * mist * depth;
    light += mix(blue, jade, wash) * volume;
    light += mix(jade, pearl, wash) * (vein * fringe * .24);
    light += mix(amber, gold, .45 + .55 * wash) * (goldVein * .34);

    // Shimmering jewel-jade & warm antique-gold Fresnel rim.
    float glint = .5 + .5 * sin(3.2 * p.y - 3.8 * p.x + curl.x * .95 + t * 1.65);
    float warmRim = smoothstep(.35, .92, .5 + .5 * sin(2.6 * p.x + 2.1 * p.y - t * 1.3 + curl.z));
    vec3 rimCol = mix(mix(vec3(.02, .34, .68), pearl, glint), gold * .85, warmRim * .36 + warn * .28);
    light += rimCol * (rim3 * (.10 + .28 * glint) + 1.38 * band(facing, .068));

    // Soft painterly key-light glaze (organic spiritual jade curvature, no hard softbox bar).
    if(gl_FrontFacing){
      vec3 facet = normalize(n + .045 * curl + .022 * fold);
      vec3 keyDir = normalize(vec3(-.38, .66, .65));
      float spec = max(0., dot(facet, keyDir));
      float spec2 = spec * spec;
      float spec8 = spec2 * spec2 * spec2 * spec2;
      float glaze = spec8 * spec2 * (.20 + .12 * mist) * smoothstep(.18, .68, rim);
      light += mix(vec3(.42, .96, .88), vec3(1.15, .92, .52), .32) * glaze;
    }

    // Impact shockwaves (summed before engraving so waves can ignite runes & Daoist lattice).
    vec3 waveCol = vec3(0.);
    float waveEnergy = 0.;
    for(int i = 0; i < ${MAX_HITS}; i++){
      vec4 hitWave = disturbance(p, hits[i], eddy);
      waveCol += hitWave.rgb;
      waveEnergy += hitWave.a;
    }

    // Opening sealing wave sweeping up from the cauldron base.
    float openT = smoothstep(0., .42, t);
    float edge = p.y + .056 * eddy - mix(-1.24, 1.34, openT);
    float closed = 1. - smoothstep(-.10, .10, edge);
    float seam = band(edge, .022) * smoothstep(0., .045, t) * (1. - smoothstep(.36, .46, t));

    // Sample engraved talismans (R), jade cloud scrolls (G), and dormant Daoist fretwork (B).
    vec3 gilding = texture2D(pattern, chart + vec2(.102 * t, 0.)).rgb;
    float base = max(0., -p.y);
    float glimmer = .72 + .28 * sin(11. * p.x + 4. * p.z + 3. * t);
    float under = 1. - smoothstep(.088, .124, abs(p.y + .498));
    float crownFade = mix(.48, 1., smoothstep(.55, -.05, p.y));
    float runePulse = 1. + min(1.5, waveEnergy * 1.25) + seam * .65;

    // Darken bright sky behind the lower rune belt so antique-gold sigils read crisply.
    light *= 1. - .72 * under;
    light += gold * (gilding.r * (.56 + .52 * glimmer) * crownFade * runePulse + .012 * under + base * base * rim * .028);
    light += pearl * gilding.g * (.10 + .46 * depth) * glimmer * mix(.58, 1., smoothstep(.55, -.1, p.y)) * (1. + min(1.25, waveEnergy * 1.0));

    // Dormant Daoist hex-lattice: faint whisper normally, vivid molten-gold activation on hit/unfurl.
    float latticeGain = .024 * rim2 + min(1.45, waveEnergy * 1.65) + seam * 1.15;
    light += mix(pearl * .62, gold * 1.05, clamp(waveEnergy + seam, 0., 1.)) * gilding.b * latticeGain;

    // Opening golden-jade rim wave.
    light += (gold * .74 + pearl * .24) * seam * (1. - .52 * under);

    // Expiring low-duration breath (graceful amber-jade shimmer in the final ~0.85s).
    float expirePulse = 1. + warn * (.26 * sin(t * 14.5) - .10);
    float dissolve = 1. - smoothstep(.62, 1., warn) * smoothstep(-.2, .9, p.y + .35 * eddy);

    float lead = .08 * smoothstep(0., .16, t);
    float aura = max(lead, closed) * dissolve;
    float alpha = min(.90, .055 + .46 * fringe + .17 * depth + .14 * rim2 + .52 * under + min(.26, waveEnergy * .22)) * aura;

    vec3 outRgb = (light * side * aura * expirePulse + waveCol * (gl_FrontFacing ? 1. : .74)) * strength;
    float outA = alpha * side * strength;
    gl_FragColor = vec4(outRgb, outA);
  }
`

// Six rising spiral paths outside the crystal dome. Ribbons and stardust share
// the exact same trajectory and opening upward unfurl.
const current = `
  uniform float age, strength, warn;
  vec3 path(float u, float id){
    float a = 1.0471975 * id + age * (.68 + .14 * cos(id * 3.1)) + 4.35 * u;
    float lat = -1.16 + 2.66 * u + .13 * sin(6.5 * u + id * 1.4 + age * 1.9);
    return vec3(cos(lat) * sin(a), sin(lat), cos(lat) * cos(a));
  }
  float gleam(vec3 n, vec3 pos){
    float tilt = dot(normalize(normalMatrix * n), normalize(-pos));
    float edge = 1. - smoothstep(.26, .88, abs(tilt));
    float rise = smoothstep(-.10, .08, age * .34 + .96 * smoothstep(0., .44, age) - .5 - .5 * n.y);
    float backFade = mix(.26, 1., smoothstep(-.36, .16, tilt));
    float breathe = 1. + warn * (.22 * sin(age * 14.5) - .08);
    return strength * edge * rise * backFade * breathe;
  }
`

function currents(root, uniforms) {
  const strip = new T.PlaneGeometry(1, 1, 1, 96)
  const geometry = new T.InstancedBufferGeometry()
  geometry.setAttribute('position', strip.attributes.position)
  geometry.setAttribute('uv', strip.attributes.uv)
  geometry.setIndex(strip.index)
  geometry.instanceCount = 6

  const material = new T.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    side: T.DoubleSide, forceSinglePass: true,
    vertexShader: current + `
      centroid varying vec4 brush;
      void main(){
        float u = uv.y, id = float(gl_InstanceID);
        vec3 n = path(u, id);
        float phase = 10.5 * u + 3.4 * id - 3.6 * age;
        float swell = .5 + .5 * cos(phase);
        float rad = 1.032 + .068 * swell + warn * .055;
        vec3 p0 = n * rad;
        vec3 nNext = path(u + .003, id);
        vec3 p1 = nNext * (1.032 + .068 * (.5 + .5 * cos(phase + .0315)) + warn * .055);

        // Build ribbon width in view space so strands never collapse edge-on at the silhouette.
        vec4 eye0 = modelViewMatrix * vec4(p0, 1.);
        vec4 eye1 = modelViewMatrix * vec4(p1, 1.);
        vec3 viewTan = normalize(eye1.xyz - eye0.xyz);
        vec3 viewDir = normalize(-eye0.xyz);
        vec3 sideVec = cross(viewDir, viewTan);
        float sLen = length(sideVec);
        sideVec = sLen > 1e-4 ? sideVec / sLen : vec3(1., 0., 0.);

        float w = 2. * uv.x - 1.;
        float taper = sin(3.14159 * u) * (.32 + .68 * swell);
        float halfWidth = (.076 + .038 * swell) * (.45 + .55 * taper);
        vec3 eyePos = eye0.xyz + sideVec * (w * halfWidth);

        float isGold = step(.5, mod(id + 1., 2.));
        brush = vec4(w, phase, gleam(n, eye0.xyz) * taper, isGold);
        gl_Position = projectionMatrix * vec4(eyePos, 1.);
      }`,
    fragmentShader: `
      centroid varying vec4 brush;
      void main(){
        float x = brush.x, phi = brush.y, alpha = max(brush.z, 0.), isGold = brush.w;
        float curl = sin(phi) * .28;
        float a = abs(x - curl);
        float b = abs(x + .24 + .26 * sin(1.36 * phi));
        float aa = clamp(fwidth(x) * .55, .042, .32);
        float coreA = min(1.45, exp(-a * a / (aa * aa * 1.6)) * .115 / aa);
        float coreB = min(.95, exp(-b * b / (aa * aa * 1.4)) * .058 / aa);
        float veil = exp(-a * 4.2) * .24 + exp(-x * x * 3.6) * .09;

        vec3 jadeCol = vec3(.22, 1.38, 1.12);
        vec3 goldCol = vec3(2.25, 1.12, .26);
        vec3 primary = mix(jadeCol, goldCol, isGold);
        vec3 companion = mix(goldCol, jadeCol, isGold);
        vec3 tint = primary * (coreA + veil) + companion * coreB;
        gl_FragColor = vec4(tint, alpha * .86);
      }`
  })
  const threads = new T.Mesh(geometry, material)
  threads.name = '绕鼎灵丝'
  threads.frustumCulled = false
  threads.renderOrder = 6

  // 3D low-discrepancy plastic-constant R3 seeding (strictly > 0 to stay NaN-safe).
  const count = 360
  const dust = new T.BufferGeometry()
  const seeds = new Float32Array(count * 3)
  const g1 = 0.8191725134, g2 = 0.6710436067, g3 = 0.5497004779
  for (let i = 0; i < count; i++) {
    const k = i + 1
    seeds[i * 3] = (k * g1) % 1
    seeds[i * 3 + 1] = (k * g2) % 1
    seeds[i * 3 + 2] = (k * g3) % 1
  }
  dust.setAttribute('position', new T.BufferAttribute(seeds, 3))

  const sparks = new T.Points(dust, new T.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: current + `
      uniform float viewport;
      varying vec3 star;
      void main(){
        float id = mod(float(gl_VertexID), 6.);
        float seed = position.x;
        float flicker = .5 + .5 * cos(seed * 321. + age * 5.2);
        float f = fract(seed * 177.3);
        float f3 = f * f * f;
        float flare = f3 * f3 * f3;
        float u = fract(seed + age * (.28 + .15 * fract(position.y * 67.)));
        vec3 n = path(u, id);
        vec3 drift = sin(position * vec3(76., 123., 52.) + age * 1.65);
        float rad = 1.055 + .062 * sin(10.5 * u + 3.4 * id - 3.6 * age) + warn * .15;
        vec3 p = n * rad + drift * (.022 + .108 * position.z * position.z);
        vec4 eye = modelViewMatrix * vec4(p, 1.);
        float tintMix = step(.72, position.z);
        star = vec3(gleam(n, eye.xyz) * sin(3.14159 * u) * (.38 + flicker), flare, tintMix);
        float pxScale = viewport / 720.;
        gl_PointSize = clamp((28. + flare * 92.) * pxScale / max(-eye.z, 1.), 1.5, 22.);
        gl_Position = projectionMatrix * eye;
      }`,
    fragmentShader: `
      varying vec3 star;
      void main(){
        vec2 p = abs(gl_PointCoord * 2. - 1.);
        float sparkle = exp(-28. * p.x - 3. * p.y) + exp(-24. * p.y - 6. * p.x);
        float glow = exp(-dot(p, p) * 6.) + 1.65 * sparkle * star.y;
        vec3 col = mix(vec3(3.1, 1.58, .42), vec3(.58, 2.35, 1.95), star.z);
        gl_FragColor = vec4(col, glow * star.x);
      }`
  }))
  sparks.name = '玄黄星尘'
  sparks.frustumCulled = false
  sparks.renderOrder = 7
  root.add(threads, sparks)
}

export function createShield(parent, sky = {}) {
  const hits = Array.from({ length: MAX_HITS }, () => new T.Vector4(0, 0, 0, 1))
  const uniforms = {
    skyA: sky.skyA || { value: null },
    skyB: sky.skyB || { value: null },
    mixStage: sky.mixStage || { value: 0 },
    pattern: { value: engraving() },
    hits: { value: hits },
    age: { value: 0 },
    strength: { value: 0 },
    warn: { value: 0 },
    viewport: { value: 720 }
  }
  const root = new T.Group()
  root.name = '玄黄母气盾'
  root.visible = false
  root.position.y = 0.38
  parent.add(root)

  const shell = new T.Mesh(new T.SphereGeometry(1, 96, 64), new T.ShaderMaterial({
    uniforms, vertexShader: shellVertex, fragmentShader: shellFragment,
    transparent: true, depthWrite: false, premultipliedAlpha: true, side: T.DoubleSide
  }))
  shell.name = '青玉护罩'
  shell.renderOrder = 5
  root.add(shell)
  currents(root, uniforms)

  const inverse = new T.Quaternion()
  const local = new T.Vector3()
  const start = Array(MAX_HITS).fill(-Infinity)
  let cursor = 0

  function clear() {
    root.visible = false
    for (let i = 0; i < hits.length; i++) {
      hits[i].w = 1
      start[i] = -Infinity
    }
    uniforms.warn.value = 0
    cursor = 0
  }

  return {
    root,
    clear,
    resize(height) {
      if (height > 0) uniforms.viewport.value = height
    },
    block(direction) {
      const i = cursor++ % hits.length
      hits[i].set(direction.x, direction.y, direction.z, 0)
      start[i] = null
    },
    update(sim, boost = 0) {
      if (sim.shield <= 0) {
        clear()
        return
      }
      root.visible = true
      const age = uniforms.age.value = Math.max(0, SHIELD_DURATION - sim.shield)
      uniforms.strength.value = T.MathUtils.smoothstep(sim.shield, 0, 0.34)
      uniforms.warn.value = 1 - T.MathUtils.smoothstep(sim.shield, 0.12, 0.88)

      let needsMatrix = false
      for (let i = 0; i < hits.length; i++) {
        if (start[i] === null) { needsMatrix = true; break }
      }
      if (needsMatrix) {
        parent.updateMatrixWorld()
        parent.getWorldQuaternion(inverse).invert()
      }

      let impactPulse = 0
      for (let i = 0; i < hits.length; i++) {
        const hit = hits[i]
        if (start[i] === null) {
          // Resolve world bearing into the craft's current banked pose, then let the
          // wave travel with the craft. Use game time so pausing freezes the ripple.
          local.set(hit.x, hit.y, hit.z).applyQuaternion(inverse)
          if (local.lengthSq() > 1e-8) local.normalize()
          else local.set(0, 0, -1)
          hit.set(local.x, local.y, local.z, 0)
          start[i] = sim.t
        }
        const progress = T.MathUtils.clamp((sim.t - start[i]) / HIT_DURATION, 0, 1)
        hit.w = progress
        if (progress < 1) {
          impactPulse = Math.max(impactPulse, Math.exp(-progress * 8.5))
        }
      }

      root.scale.setScalar(
        SHIELD_BASE_SCALE +
        0.16 * boost +
        0.018 * Math.sin(5 * age) +
        0.085 * Math.exp(-6 * age) +
        0.052 * impactPulse
      )
    }
  }
}
