import * as T from 'three'
import { mesh } from './scenery.js'
import { ARRIVAL, LANDING } from './voyage.js'
import { createDipperRuneMap } from './summitTextures.js'
import { buildSummitAltar } from './summitAltar.js'
import { buildCliff } from './summitCliff.js'
import { buildWelcomingPine } from './summitPine.js'
import { buildArmillary } from './summitArmillary.js'

const { sin, cos, PI, pow, hypot, abs, max, min, sqrt } = Math
const TAU = PI * 2
const { lerp, smoothstep, clamp } = T.MathUtils

// Shared geometry builder for the cranes and landing sparks.
class Sculpt {
  p = []; c = []; uv = []; idx = []
  tint = new T.Color()

  vertex(x, y, z, color, value = 1, u = x, v = z) {
    const t = this.tint.setHex(color)
    this.c.push(t.r * value, t.g * value, t.b * value)
    this.uv.push(u, v)
    this.p.push(x, y, z)
    return this.p.length / 3 - 1
  }

  grid(cols, rows, fn) {
    const start = this.p.length / 3
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= cols; i++) {
        this.vertex(...fn(i / cols, j / rows, i, j))
        if (i === cols || j === rows) continue
        const a = start + j * (cols + 1) + i, b = a + cols + 1
        this.idx.push(a, a + 1, b, a + 1, b + 1, b)
      }
    }
  }

  tube(points, color, n = 10, steps = points.length * 4, grooves = 0, uRep = 3.0, vRep = 8.0) {
    const line = new T.CatmullRomCurve3(points.map(([x, y, z]) => new T.Vector3(x, y, z)))
    const frames = line.computeFrenetFrames(steps, false)
    const centers = line.getSpacedPoints(steps)
    this.grid(n, steps, (u, v, _, j) => {
      const a = u * TAU, f = v * (points.length - 1), k = min(points.length - 2, Math.floor(f))
      const g = sin(a * 6 + v * 10) * cos(a * 4 - v * 5) + 0.45 * sin(a * 11 - v * 15)
      const r = lerp(points[k][3], points[k + 1][3], f - k) * (1 + g * grooves)
      const p = centers[j].clone()
        .addScaledVector(frames.normals[j], r * cos(a))
        .addScaledVector(frames.binormals[j], r * sin(a))
      const barkShade = 0.86 + 0.16 * cos(a - 0.6) + g * grooves * 0.9
      return [p.x, p.y, p.z, color, clamp(barkShade, 0.55, 1.18), u * uRep, v * vRep]
    })
  }

  geometry() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2))
    g.setIndex(this.idx)
    g.computeVertexNormals()
    return g
  }

  bake(parent, material, name = '') {
    const m = mesh(parent, this.geometry(), material)
    if (name) m.name = name
    return m
  }
}

// Awakening Big Dipper (北斗七星) & Engraved Celestial Astrolabe Gold Veins inlaid into the ancient terrace.
function buildDipperVeins(parent, time, awaken) {
  const runeTex = createDipperRuneMap()
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: {
      time,
      awaken,
      pulse: { value: 0 },
      runeMap: { value: runeTex }
    },
    vertexShader: `
      varying vec2 vPos;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vPos = vec2(position.x, -position.y);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float time;
      uniform float awaken;
      uniform float pulse;
      uniform sampler2D runeMap;
      varying vec2 vPos;
      varying vec2 vUv;

      float segDist(vec2 p, vec2 a, vec2 b) {
        vec2 pa = p - a, ba = b - a;
        float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
        return length(pa - ba * h);
      }

      void main() {
        float r = length(vPos);
        if (r > 2.26) discard;
        float a = atan(vPos.y, vPos.x);

        float frontRadius = awaken * 3.85;
        float unlocked = smoothstep(r - 0.35, r + 0.08, frontRadius);

        float rings = exp(-abs(r - 0.355) * 95.0) * 0.65
                    + exp(-abs(r - 0.915) * 85.0) * 0.90
                    + exp(-abs(r - 1.19) * 115.0) * 0.42
                    + exp(-abs(r - 2.23) * 80.0) * 0.72;

        float runeEtch = texture2D(runeMap, vUv).r * 1.12;
        float spokes = (1.0 - smoothstep(0.003, 0.020, abs(sin(a * 4.0)))) *
                       smoothstep(0.35, 0.45, r) * (1.0 - smoothstep(1.28, 1.36, r)) * 0.32;

        vec2 S[7];
        S[0] = vec2(-1.580, -1.420);
        S[1] = vec2(-1.780, -0.580);
        S[2] = vec2(-1.080, -0.140);
        S[3] = vec2(-0.360, -0.520);
        S[4] = vec2(0.380, -0.340);
        S[5] = vec2(1.140, 0.080);
        S[6] = vec2(1.820, 0.780);

        float constellation = 0.0;
        for (int i = 0; i < 6; i++) {
          float d = segDist(vPos, S[i], S[i + 1]);
          float segOrder = smoothstep(float(i) * 0.11, float(i) * 0.11 + 0.28, awaken);
          constellation += (exp(-d * 76.0) * 0.95 + 0.28 * exp(-d * 18.0)) * segOrder;
        }
        float bowlClose = segDist(vPos, S[3], S[0]);
        constellation += 0.40 * exp(-bowlClose * 85.0) * smoothstep(0.25, 0.65, awaken);

        float starGlow = 0.0;
        for (int i = 0; i < 7; i++) {
          float d = length(vPos - S[i]);
          float starOn = smoothstep(float(i) * 0.105, float(i) * 0.105 + 0.22, awaken);
          float twinkle = 0.86 + 0.14 * sin(time * 2.5 + float(i) * 1.7);
          float crossSpike = (exp(-abs(vPos.x - S[i].x) * 115.0 - d * 15.0)
                            + exp(-abs(vPos.y - S[i].y) * 115.0 - d * 15.0)) * 0.58;
          starGlow += (exp(-d * 34.0) * 1.55 + exp(-d * 9.5) * 0.48 + crossSpike) * starOn * twinkle;
        }

        float fissureWave = sin(vPos.x * 3.8 + sin(vPos.y * 2.7)) * cos(vPos.y * 3.4 - cos(vPos.x * 2.3));
        float kintsugi = exp(-abs(fissureWave) * 56.0) * smoothstep(1.38, 2.95, r) * (1.0 - smoothstep(2.85, 3.28, r)) * 0.34;

        float shimmer = 0.85 + 0.15 * sin(time * 2.1 - r * 2.6 + a * 2.0);
        float dormantTrace = 0.06 * (rings + runeEtch * 0.55);
        float awakenedVeins = unlocked * ((rings + runeEtch * 1.15 + spokes + kintsugi) * (0.64 + 0.48 * pulse) + constellation * 0.96) * shimmer + starGlow;
        float glowStrength = dormantTrace + awakenedVeins;

        vec3 gold = mix(vec3(1.02, 0.58, 0.15), vec3(2.25, 1.72, 0.86), clamp(starGlow * 0.58 + constellation * 0.35, 0.0, 1.0));
        gl_FragColor = vec4(gold * glowStrength, 0.84);
      }
    `
  })

  const plane = mesh(parent, new T.PlaneGeometry(6.8, 6.8), material, 0, 0.013, 0)
  plane.rotation.x = -PI / 2
  plane.renderOrder = 2
  plane.name = '北斗星脉'

  return seconds => {
    const w = smoothstep(seconds, LANDING - 0.1, LANDING + 2.35)
    const flare = Math.exp(-pow((seconds - (LANDING + 0.65)) / 0.85, 2))
    material.uniforms.awaken.value = w
    material.uniforms.pulse.value = flare
  }
}

function buildGodRays(parent, time) {
  const group = new T.Group()
  group.name = '破晓体积光'
  parent.add(group)

  const rayMat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    uniforms: { time, dawnPower: { value: 0 } },
    vertexShader: `
      varying vec2 vUv;
      varying float vEdgeFade;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vec3 V = normalize(cameraPosition - wp.xyz);
        vec3 N = normalize(mat3(modelMatrix) * normal);
        vEdgeFade = smoothstep(0.08, 0.55, abs(dot(N, V)));
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float time;
      uniform float dawnPower;
      varying vec2 vUv;
      varying float vEdgeFade;
      void main() {
        float x = abs(vUv.x - 0.5) * 2.0;
        float y = vUv.y;
        float beam = exp(-x * x * 4.2) * (1.0 - smoothstep(0.30, 1.0, x));
        float wave = 0.5 + 0.5 * sin(vUv.x * 22.0 + time * 0.24 + sin(vUv.y * 3.5));
        float streaks = 0.55 + 0.45 * wave * wave;
        float lengthwise = smoothstep(0.0, 0.26, y) * (1.0 - smoothstep(0.48, 1.0, y));
        float alpha = beam * streaks * lengthwise * vEdgeFade * dawnPower * 0.215;
        vec3 gold = mix(vec3(1.18, 0.74, 0.30), vec3(1.62, 1.28, 0.78), y);
        gl_FragColor = vec4(gold * alpha, alpha);
      }
    `
  })

  const shafts = [
    [-4.6, 3.6, -4.4, 4.8, 13.8, 0.12, 0.22, -0.44],
    [-2.2, 3.9, -6.0, 5.4, 14.8, 0.08, 0.15, -0.28],
    [-6.0, 2.9, -3.0, 4.4, 12.2, 0.14, 0.28, -0.52],
    [3.8, 3.7, -5.8, 4.8, 13.8, 0.08, -0.18, 0.34],
    [6.1, 3.2, -7.2, 5.4, 14.0, 0.10, -0.24, 0.44],
    [0.4, 4.3, -9.2, 6.8, 15.8, 0.05, 0.0, 0.05]
  ]
  for (const [x, y, z, w, h, rx, ry, rz] of shafts) {
    const shaft = mesh(group, new T.PlaneGeometry(w, h), rayMat, x, y, z)
    shaft.rotation.set(rx, ry, rz)
    shaft.renderOrder = 4
  }

  return seconds => {
    rayMat.uniforms.dawnPower.value = 0.38 + 0.62 * smoothstep(seconds, 4.2, 9.2)
  }
}


// Welds the 3D cliff base seamlessly into heaven.png's painted sunrise sea of clouds!
function buildCloudSea(parent, time) {
  const group = new T.Group()
  group.name = '翻涌云海'
  parent.add(group)

  const makeCloudDeck = (y, outerR, innerHole, speed, opacity, warmBias) => {
    const mat = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      uniforms: { time },
      vertexShader: `
        varying vec3 vWPos;
        varying vec2 vLocal;
        void main() {
          vLocal = position.xy;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float time;
        varying vec3 vWPos;
        varying vec2 vLocal;

        float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n2(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x),
                     mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        float fbm(vec2 p) {
          float v = 0.0, a = 0.5;
          mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 4; i++) {
            v += a * n2(p);
            p = rot * p * 2.04;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          float r = length(vLocal);
          float innerFade = smoothstep(${innerHole.toFixed(2)}, ${(innerHole + 3.6).toFixed(2)}, r);
          float outerFade = 1.0 - smoothstep(${(outerR * 0.45).toFixed(2)}, ${outerR.toFixed(2)}, r);
          if (innerFade * outerFade < 0.005) discard;

          vec2 flow = vLocal * 0.085 + vec2(time * ${(speed * 0.045).toFixed(4)}, time * ${(speed * 0.018).toFixed(4)});
          vec2 warp = vec2(fbm(flow + vec2(1.7, 9.2)), fbm(flow + vec2(8.3, 2.8)));
          float cloud = fbm(flow + warp * 1.15);
          float billow = smoothstep(0.30, 0.78, cloud);

          // Henyey-Greenstein style sunrise scattering: sunlit peach-gold near central -Z axis, cool cerulean on flanks
          vec2 sunHoriz = normalize(vec2(0.14, -0.99));
          vec2 dir = normalize(vWPos.xz + vec2(0.001));
          float sunAlign = clamp(dot(dir, sunHoriz) * 0.5 + 0.5, 0.0, 1.0);
          float scatter = sunAlign * sunAlign * (0.45 + 0.55 * billow);

          vec3 shadowCloud = vec3(0.24, 0.40, 0.56);
          vec3 midCloud = vec3(0.68, 0.76, 0.84);
          vec3 goldCrest = vec3(1.22, 0.86, 0.52);
          vec3 col = mix(shadowCloud, midCloud, billow * 0.75);
          col = mix(col, goldCrest, clamp(scatter * ${warmBias.toFixed(2)}, 0.0, 1.0));

          float alpha = billow * innerFade * outerFade * ${opacity.toFixed(3)};
          gl_FragColor = vec4(col, alpha);
        }
      `
    })
    const deck = mesh(group, new T.PlaneGeometry(outerR * 2, outerR * 2), mat, 0, y, -4.5)
    deck.rotation.x = -PI / 2
    deck.renderOrder = 3
  }

  // Whispering low cliff-rim mist wisps + three stratified valley cloud-sea decks below the cliff
  makeCloudDeck(0.14, 20, 3.6, 0.92, 0.18, 0.94)
  makeCloudDeck(-0.88, 38, 3.4, 0.65, 0.36, 0.88)
  makeCloudDeck(-1.85, 44, 2.6, -0.42, 0.46, 0.76)
  makeCloudDeck(-3.05, 52, 1.6, 0.30, 0.52, 0.62)
}

// Touchdown Contact AO, Feathered Helical Mother-Qi Dissolution Filaments, and Golden Dao-Shockwave.
function buildLandingVFX(parent, random) {
  const contactAO = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { strength: { value: 0 } },
    vertexShader: `
      varying vec2 q;
      void main() {
        q = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 q;
      uniform float strength;
      void main() {
        float boots = exp(-dot(q * vec2(2.6, 3.1), q * vec2(2.6, 3.1)));
        float hem = exp(-dot(q * vec2(1.25, 1.35), q * vec2(1.25, 1.35))) * 0.42;
        gl_FragColor = vec4(0.015, 0.028, 0.048, strength * clamp(boots * 0.72 + hem, 0.0, 0.78));
      }
    `
  })
  const aoPlane = mesh(parent, new T.PlaneGeometry(1.8, 1.8), contactAO, 0, 0.006, 0.04)
  aoPlane.rotation.x = -PI / 2
  aoPlane.renderOrder = 1

  const rippleMat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { age: { value: 0 } },
    vertexShader: `
      varying vec2 q;
      void main() {
        q = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 q;
      uniform float age;
      void main() {
        float a = atan(q.y, q.x), r = length(q);
        float front = 3.15 * (1.0 - pow(max(1.0 - age, 0.0001), 2.4));
        float lotus = 0.035 * sin(8.0 * a + age * 6.0) + 0.015 * cos(16.0 * a - age * 11.0);
        float d = r - front + lotus;
        float ring = exp(-abs(d) * 44.0) * 1.15 + exp(-abs(d) * 9.0) * 0.40;
        ring += 0.55 * exp(-abs(d + 0.24) * 52.0);
        float fade = pow(max(1.0 - age, 0.0001), 1.55) * smoothstep(0.0, 0.08, age);
        gl_FragColor = vec4(vec3(3.4, 1.95, 0.58) * ring * fade, ring * fade);
      }
    `
  })
  const ripple = mesh(parent, new T.PlaneGeometry(6.8, 6.8), rippleMat, 0, 0.019, 0)
  ripple.rotation.x = -PI / 2
  ripple.renderOrder = 3

  // Softly feathered helical Mother-Qi Dissolution Filaments
  const qiGroup = new T.Group()
  parent.add(qiGroup)
  const qiMat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    uniforms: { phase: { value: 0 }, clock: { value: 0 } },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float phase;
      uniform float clock;
      varying vec2 vUv;
      void main() {
        float y = vUv.y;
        float a = vUv.x * 6.2831853;
        float h1 = 0.5 + 0.5 * sin(a * 5.0 - clock * 4.2 + y * 11.0);
        float h2 = 0.5 + 0.5 * cos(a * 9.0 + clock * 3.1 - y * 14.0);
        float helix1 = pow(max(h1, 0.0001), 8.0);
        float helix2 = pow(max(h2, 0.0001), 10.0) * 0.65;
        float verticalMask = smoothstep(0.0, 0.28, y) * (1.0 - smoothstep(0.42, 1.0, y));
        float envelope = sin(phase * 3.1415926) * verticalMask;
        float intensity = (helix1 + helix2) * envelope * 0.62;
        vec3 col = mix(vec3(1.45, 0.76, 0.18), vec3(2.35, 1.68, 0.72), clamp(helix1, 0.0, 1.0));
        gl_FragColor = vec4(col * intensity, clamp(intensity, 0.0, 1.0));
      }
    `
  })
  const qiCylinder = mesh(qiGroup, new T.CylinderGeometry(0.42, 0.92, 2.9, 48, 1, true), qiMat, 0, 0.95, 0)

  const qiDiscMat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    uniforms: { phase: { value: 0 }, clock: { value: 0 } },
    vertexShader: `
      varying vec2 q;
      void main() {
        q = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float phase;
      uniform float clock;
      varying vec2 q;
      void main() {
        float r = length(q), a = atan(q.y, q.x);
        float rune = 0.65 + 0.35 * sin(a * 12.0 + clock * 4.5);
        float ring = (exp(-abs(r - 0.86) * 34.0) + 0.55 * exp(-abs(r - 0.54) * 44.0)) * rune;
        float env = sin(phase * 3.1415926) * 0.78;
        gl_FragColor = vec4(vec3(2.45, 1.55, 0.52) * ring * env, clamp(ring * env, 0.0, 1.0));
      }
    `
  })
  const qiDisc = mesh(qiGroup, new T.PlaneGeometry(2.4, 2.4), qiDiscMat, 0, 0.05, 0)
  qiDisc.rotation.x = -PI / 2

  const rays = new Sculpt()
  for (let i = 0; i < 170; i++) {
    const a = TAU * random(), r = 0.14 + 0.92 * random(), h = pow(random(), 1.8), ph = random()
    rays.grid(1, 4, (u, v) => [r * cos(a), h, r * sin(a), 0xffc468, 0.85 + 1.45 * ph, u, v])
  }
  const sparksMat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexColors: true,
    side: T.DoubleSide,
    uniforms: { age: { value: 0 } },
    vertexShader: `
      uniform float age;
      centroid varying vec3 tint;
      centroid varying float across;
      void main() {
        float t = clamp(age * 1.38 - (1.0 - position.y) * 0.25 - uv.y * 0.05, 0.0, 1.0);
        float radius = 0.28 + 3.25 * t * (2.0 - t);
        float a = atan(position.z, position.x) + 1.25 * t;
        vec3 pos = vec3(cos(a), 0.0, sin(a)) * length(position.xz) * radius;
        pos.y = 0.04 + (0.85 + 3.2 * position.y) * t * (1.75 - t);
        vec4 eye = modelViewMatrix * vec4(pos, 1.0);
        across = uv.x*2.-1.;
        eye.x += across * (0.004+0.008*(1.-uv.y));
        tint = color * 1.33 * (1.0 - uv.y) * sin(3.1415926 * t);
        gl_Position = projectionMatrix * eye;
      }
    `,
    fragmentShader: `
      centroid varying vec3 tint;
      centroid varying float across;
      void main() { gl_FragColor = vec4(max(tint,vec3(0.)), exp(-4.8*across*across)); }
    `
  })
  const wake = rays.bake(parent, sparksMat)
  wake.frustumCulled = false

  return seconds => {
    contactAO.uniforms.strength.value = smoothstep(seconds, LANDING - 0.75, LANDING + 0.1)

    const qiT = clamp((seconds - 3.22) / 1.98, 0, 1)
    qiGroup.visible = qiT > 0 && qiT < 1
    if (qiGroup.visible) {
      const arc = sin(PI * clamp((seconds - 3.34) / 1.52, 0, 1))
      qiGroup.position.set(-1.75 * arc - 0.32 * qiT, 1.05 + qiT * 1.35, 0.85 * (1 - qiT))
      qiGroup.scale.setScalar(0.84 + 0.38 * qiT)
      qiCylinder.rotation.y = seconds * 1.1
      qiMat.uniforms.phase.value = qiT
      qiMat.uniforms.clock.value = seconds
      qiDiscMat.uniforms.phase.value = qiT
      qiDiscMat.uniforms.clock.value = seconds
    }

    const t = clamp((seconds - LANDING) / 2.85, 0, 1)
    sparksMat.uniforms.age.value = t
    rippleMat.uniforms.age.value = min(1, t * 1.65)
    wake.visible = t > 0 && t < 1
    ripple.visible = t > 0 && t < 0.62
  }
}


function buildAtmosphericMotes(parent, random, time) {
  const count = 120
  const geo = new T.PlaneGeometry(0.12, 0.12)
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    uniforms: { time },
    vertexShader: `
      attribute float moteSeed;
      varying vec2 vUv;
      varying float vFade;
      uniform float time;
      void main() {
        vUv = uv;
        vec4 worldCenter = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        vec4 viewCenter = viewMatrix * worldCenter;
        float twinkle = 0.45 + 0.55 * sin(time * 2.4 + moteSeed * 31.0);
        float nearSoft = smoothstep(-3.2, -7.0, viewCenter.z);
        vFade = twinkle * nearSoft * smoothstep(-62.0, -14.0, viewCenter.z) * 0.62;
        float size = (0.042 + 0.075 * fract(moteSeed * 11.7)) * (0.85 + 0.25 * twinkle);
        viewCenter.xy += (uv - 0.5) * size;
        gl_Position = projectionMatrix * viewCenter;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying float vFade;
      void main() {
        float d = length(vUv - 0.5) * 2.0;
        float glint = exp(-d * d * 18.0) + 0.25 * exp(-d * d * 4.5);
        vec3 col = mix(vec3(1.25, 0.72, 0.20), vec3(1.95, 1.48, 0.68), exp(-d * d * 12.0));
        gl_FragColor = vec4(col * glint * vFade, clamp(glint * vFade, 0.0, 1.0));
      }
    `
  })
  geo.setAttribute('moteSeed', new T.InstancedBufferAttribute(
    Float32Array.from({ length: count }, () => random()), 1
  ))
  const inst = new T.InstancedMesh(geo, mat, count)
  inst.frustumCulled = false
  inst.instanceMatrix.setUsage(T.DynamicDrawUsage)
  parent.add(inst)

  const seeds = Array.from({ length: count }, (_, i) => {
    const foreground = i < 76
    if (foreground) {
      // Drifting golden dust motes & pine pollen around the terrace, pine boughs, and armillary
      return {
        x: (random() - 0.5) * 11.5,
        y: 0.2 + random() * 4.8,
        z: -5.5 + random() * 10.5,
        speed: 0.12 + random() * 0.22,
        drift: 0.55 + random() * 0.45,
        phase: random() * TAU,
        minY: 0.0,
        spanY: 5.5
      }
    }
    const side = random() < 0.55 ? -1 : 1
    return {
      x: side * (5.5 + random() * 24),
      y: -2.4 + random() * 8.5,
      z: -10 - random() * 42,
      speed: 0.22 + random() * 0.36,
      drift: 1.1,
      phase: random() * TAU,
      minY: -2.8,
      spanY: 11.2
    }
  })

  const dummy = new T.Object3D()
  return seconds => {
    for (let i = 0; i < count; i++) {
      const s = seeds[i]
      const y = ((s.y + seconds * s.speed - s.minY) % s.spanY) + s.minY
      dummy.position.set(
        s.x + sin(seconds * 0.42 + s.phase) * s.drift,
        y,
        s.z + cos(seconds * 0.34 + s.phase) * s.drift * 0.7
      )
      dummy.updateMatrix()
      inst.setMatrixAt(i, dummy.matrix)
    }
    inst.instanceMatrix.needsUpdate = true
  }
}

function craneGeometry() {
  const b = new Sculpt()
  const ivory = 0xfff8ec, inkFeather = 0x1a2738, crimson = 0xd93024
  b.tube([
    [-0.58, 0.032, 0, 0.004], [-0.32, 0.016, 0, 0.084], [-0.11, 0, 0, 0.122],
    [0.06, 0.004, 0, 0.134], [0.22, 0.024, 0, 0.098], [0.31, 0.044, 0, 0.048]
  ], ivory, 8, 10, 0, 1, 1)
  b.tube([
    [0.22, 0.028, 0, 0.074], [0.38, 0.072, 0, 0.042], [0.66, 0.134, 0, 0.027],
    [0.84, 0.128, 0, 0.036], [0.92, 0.132, 0, 0.054], [0.98, 0.122, 0, 0.028]
  ], inkFeather, 6, 10, 0, 1, 1)
  b.tube([
    [0.34, 0.092, 0, 0.022], [0.64, 0.152, 0, 0.017], [0.82, 0.150, 0, 0.024],
    [0.89, 0.156, 0, 0.030], [0.95, 0.154, 0, 0.016]
  ], ivory, 5, 8, 0, 1, 1)
  b.tube([[0.86, 0.172, 0, 0.013], [0.91, 0.168, 0, 0.031], [0.96, 0.152, 0, 0.008]], crimson, 6, 4, 0, 1, 1)
  b.tube([[0.95, 0.122, 0, 0.027], [1.18, 0.104, 0, 0.002]], 0xc99a52, 5, 2, 0, 1, 1)
  for (const s of [-1, 1]) {
    b.tube([[-0.22, -0.038, s * 0.042, 0.015], [-0.56, -0.058, s * 0.056, 0.011], [-1.12, -0.098, s * 0.064, 0.004]], inkFeather, 4, 3, 0, 1, 1)
  }

  const wingStart = b.p.length / 3
  for (const s of [-1, 1]) {
    const edge = f => 0.22 + 0.096 * sin(f * PI) - 0.27 * pow(f, 3)
    b.grid(5, 15, (u, f) => {
      const width = 0.45 - 0.285 * pow(f, 3)
      return [
        edge(f) - width * u,
        0.046 + 0.048 * sin(u * PI) - 0.018 * u,
        s * (0.062 + f * 1.06),
        ivory,
        1.06 - 0.18 * u - 0.16 * f
      ]
    })
    for (let i = 0; i < 15; i++) {
      const f = i / 15
      const width = 0.45 - 0.285 * pow(f, 3)
      const len = (0.37 - 0.20 * f * f) * (1 + 0.06 * cos(i * 3))
      b.grid(2, 4, (u, v) => {
        const w = (u - 0.5) * (0.056 - 0.032 * v * v)
        const x = edge(f) - width * 0.58 - len * v
        const z = 0.095 + 1.06 * f + w * 2.1 + v * (0.024 + 0.11 * pow(f, 5))
        return [x, 0.042 - 0.064 * v * v + 0.012 * sin(u * PI), s * z, i > 8 ? 0x2c3c52 : inkFeather, 0.78 + u * 0.34]
      })
    }
  }
  const geometry = b.geometry()
  const span = new Float32Array(b.p.length / 3)
  for (let i = wingStart; i < span.length; i++) span[i] = b.p[i * 3 + 2]
  geometry.setAttribute('span', new T.BufferAttribute(span, 1))
  return geometry
}

function buildCranes(parent, time) {
  const geometry = craneGeometry()
  const formation = [0, 1, -1, 2, -2]
  const flock = [...formation, ...formation, ...formation.slice(0, 3)].map((rank, i) => ({
    rank,
    group: Math.floor(i / 5),
    phase: i * 1.42 + 0.38 * sin(i * 2.1)
  }))
  geometry.setAttribute('wingPhase', new T.InstancedBufferAttribute(
    Float32Array.from(flock, member => member.phase), 1
  ))

  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.58,
    metalness: 0.05
  })
  material.onBeforeCompile = shader => {
    shader.uniforms.flightTime = time
    shader.vertexShader = `
      uniform float flightTime;
      attribute float wingPhase;
      attribute float span;
      varying vec3 vCraneWorld;
      varying vec3 vCraneNorm;
    ` + shader.vertexShader.replace('#include <beginnormal_vertex>', `
      #include <beginnormal_vertex>
      float phase = flightTime * 4.8 + wingPhase;
      float glide = smoothstep(-0.45, 0.6, sin(flightTime * 1.25 + wingPhase * 0.24));
      float reach = max(0.0, abs(span) - 0.062);
      float shoulder = 0.12 + (0.15 + 0.48 * glide) * sin(phase);
      float wrist = -0.08 + (0.17 + 0.82 * glide) * sin(phase - 0.82);
      float angle = sign(span) * mix(shoulder, wrist, smoothstep(0.34, 0.62, reach));
      objectNormal.yz = mat2(cos(angle), -sin(angle), sin(angle), cos(angle)) * objectNormal.yz;
    `).replace('#include <begin_vertex>', `
      #include <begin_vertex>
      float inner = min(reach, 0.50), outer = reach - inner;
      transformed.y += inner * sin(shoulder) + outer * sin(wrist);
      transformed.z += sign(span) * (inner * cos(shoulder) + outer * cos(wrist) - reach);
    `).replace('#include <worldpos_vertex>', `
      #include <worldpos_vertex>
      vCraneWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
      vCraneNorm = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
    `)
    shader.fragmentShader = `
      varying vec3 vCraneWorld;
      varying vec3 vCraneNorm;
    ` + shader.fragmentShader.replace('#include <dithering_fragment>', `
      vec3 V = normalize(cameraPosition - vCraneWorld);
      float cRim = 1.0 - clamp(abs(dot(normalize(vCraneNorm), V)), 0.0, 1.0);
      gl_FragColor.rgb += vec3(1.42, 0.98, 0.46) * (cRim * cRim) * 0.75;
      #include <dithering_fragment>
    `)
  }

  const birds = new T.InstancedMesh(geometry, material, flock.length)
  birds.name = '云海仙鹤'
  birds.frustumCulled = false
  birds.instanceMatrix.setUsage(T.DynamicDrawUsage)
  parent.add(birds)

  const pose = new T.Object3D()
  return t => {
    for (let i = 0; i < flock.length; i++) {
      const { rank, group, phase } = flock[i]
      const speed = [0.195, -0.155, 0.142][group]
      const a = (t - 7.9) * speed + group * 2.05 - 0.095 * abs(rank) * Math.sign(speed)
      const rx = 24 + rank * 2.15, rz = 17 + rank * 1.95
      const x = rx * sin(a) - 3.5
      const z = -31 - group * 13 + rz * cos(a)
      const y = 5.4 + 1.28 * sin(a * 2) + group * 2.1 + 0.24 * rank + 0.095 * sin(t * 4.8 + phase - PI)
      const dx = rx * cos(a) * speed, dz = -rz * sin(a) * speed, dy = 2.56 * cos(a * 2) * speed
      pose.position.set(x, y, z)
      pose.rotation.set(0.14 * cos(a) + 0.05 * sin(phase + t), Math.atan2(-dz, dx), Math.atan2(dy, hypot(dx, dz)), 'YZX')
      pose.scale.setScalar(0.96 + 0.09 * sin(phase))
      pose.updateMatrix()
      birds.setMatrixAt(i, pose.matrix)
    }
    birds.instanceMatrix.needsUpdate = true
  }
}

export function createSummit(parent) {
  let seed = 0x79bd84c
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const time = { value: 0 }
  const gust = { value: 0 }
  const awaken = { value: 0 }
  const updateVeins = buildDipperVeins(parent, time, awaken)
  const updateAltar = buildSummitAltar(parent, time, awaken)
  buildCliff(parent,random,time,gust)
  buildWelcomingPine(parent,random,time,gust)
  const updateArmillary = buildArmillary(parent)
  const updateGodRays = buildGodRays(parent, time)
  buildCloudSea(parent, time)
  const updateLanding = buildLandingVFX(parent, random)
  const updateMotes = buildAtmosphericMotes(parent, random, time)
  const updateCranes = buildCranes(parent, time)

  return (seconds, _progress = min(1, seconds / ARRIVAL)) => {
    time.value = seconds
    const wave = clamp((seconds - LANDING) / 1.9, 0, 1)
    gust.value = wave > 0 && wave < 1 ? sin(PI * pow(wave, 0.7)) : 0
    updateVeins(seconds)
    updateAltar(seconds)
    updateArmillary(seconds)
    updateGodRays(seconds)
    updateLanding(seconds)
    updateMotes(seconds)
    updateCranes(seconds)
  }
}
