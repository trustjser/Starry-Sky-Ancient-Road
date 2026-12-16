import * as T from 'three'
import { mesh } from './scenery.js'
import { ARRIVAL, LANDING } from './voyage.js'
import {
  createRockPBR,
  createPineBarkPBR,
  createPineNeedleAtlas,
  createBotanicalGrassAtlas,
  createStelePBR,
  createDipperRuneMap
} from './summitTextures.js'

const { sin, cos, PI, pow, hypot, abs, max, min, sqrt } = Math
const TAU = PI * 2
const { lerp, smoothstep, clamp } = T.MathUtils

// Flexible geometry batcher supporting smooth organic grids, explicit custom normals
// (for SpeedTree-style spherical foliage canopy lighting), and split-vertex beveled stone masonry.
class Sculpt {
  p = []; n = []; c = []; uv = []; idx = []
  hasExplicitNormals = false
  tint = new T.Color()

  vertex(x, y, z, color, value = 1, u = x, v = z, nx = null, ny = null, nz = null) {
    const t = this.tint.setHex(color)
    this.c.push(t.r * value, t.g * value, t.b * value)
    this.uv.push(u, v)
    this.p.push(x, y, z)
    if (nx !== null) {
      this.hasExplicitNormals = true
      this.n.push(nx, ny, nz)
    }
    return this.p.length / 3 - 1
  }

  tri(a, b, d, color, value = 1, scale = 0.52) {
    const uvOf = q => [(q[0] + q[2] * 0.35) * scale, (q[1] * 0.8 + q[2] * 0.42) * scale]
    const i0 = this.vertex(a[0], a[1], a[2], color, value, ...uvOf(a))
    const i1 = this.vertex(b[0], b[1], b[2], color, value, ...uvOf(b))
    const i2 = this.vertex(d[0], d[1], d[2], color, value, ...uvOf(d))
    this.idx.push(i0, i1, i2)
  }

  quad(a, b, d, e, color, value = 1, scale = 0.52) {
    const uvOf = q => [(q[0] + q[2] * 0.35) * scale, (q[1] * 0.8 + q[2] * 0.42) * scale]
    const i0 = this.vertex(a[0], a[1], a[2], color, value, ...uvOf(a))
    const i1 = this.vertex(b[0], b[1], b[2], color, value, ...uvOf(b))
    const i2 = this.vertex(d[0], d[1], d[2], color, value, ...uvOf(d))
    const i3 = this.vertex(e[0], e[1], e[2], color, value, ...uvOf(e))
    this.idx.push(i0, i1, i2, i0, i2, i3)
  }

  facetedLoft(rings, colorFn, capTop = true, capBottom = false, uvScale = 0.52) {
    const sides = rings[0].length
    for (let j = 0; j < rings.length - 1; j++) {
      const upper = rings[j], lower = rings[j + 1]
      for (let i = 0; i < sides; i++) {
        const next = (i + 1) % sides
        const [color, shade = 1] = colorFn(i, j)
        this.quad(upper[i], upper[next], lower[next], lower[i], color, shade, uvScale)
      }
    }
    if (capTop) {
      const top = rings[0]
      const cx = top.reduce((s, q) => s + q[0], 0) / sides
      const cy = top.reduce((s, q) => s + q[1], 0) / sides
      const cz = top.reduce((s, q) => s + q[2], 0) / sides
      const [color, shade = 1] = colorFn(0, -1)
      for (let i = 0; i < sides; i++) {
        this.tri([cx, cy, cz], top[(i + 1) % sides], top[i], color, shade * 1.03, uvScale)
      }
    }
    if (capBottom) {
      const bot = rings[rings.length - 1]
      const cx = bot.reduce((s, q) => s + q[0], 0) / sides
      const cy = bot.reduce((s, q) => s + q[1], 0) / sides
      const cz = bot.reduce((s, q) => s + q[2], 0) / sides
      const [color, shade = 1] = colorFn(0, rings.length)
      for (let i = 0; i < sides; i++) {
        this.tri([cx, cy, cz], bot[i], bot[(i + 1) % sides], color, shade * 0.72, uvScale)
      }
    }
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
    if (this.hasExplicitNormals && this.n.length === this.p.length) {
      g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3))
    } else {
      g.computeVertexNormals()
    }
    return g
  }

  bake(parent, material, name = '') {
    const m = mesh(parent, this.geometry(), material)
    if (name) m.name = name
    return m
  }
}

// Inject world-space procedural granite strata, crevice emerald moss, crystalline micro-sparkle,
// photographic contre-jour dawn rim light, and valley cloud-sea wrap into stone/cliff PBR materials.
function enhanceStonePBR(material, { rim = 0.68, moss = 0.72, mist = 1.0, triplanar = true } = {}) {
  material.onBeforeCompile = shader => {
    shader.vertexShader = `
      varying vec3 vWPos;
      varying vec3 vWNorm;
    ` + shader.vertexShader.replace('#include <worldpos_vertex>', `
      #include <worldpos_vertex>
      vec4 wp = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        wp = instanceMatrix * wp;
      #endif
      wp = modelMatrix * wp;
      vWPos = wp.xyz;
      mat3 nm = mat3(modelMatrix);
      #ifdef USE_INSTANCING
        nm = nm * mat3(instanceMatrix);
      #endif
      vWNorm = normalize(nm * objectNormal);
    `)

    shader.fragmentShader = `
      varying vec3 vWPos;
      varying vec3 vWNorm;
      float sHash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }
      float sNoise(vec3 x) {
        vec3 i = floor(x), f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(sHash(i + vec3(0,0,0)), sHash(i + vec3(1,0,0)), f.x),
              mix(sHash(i + vec3(0,1,0)), sHash(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(sHash(i + vec3(0,0,1)), sHash(i + vec3(1,0,1)), f.x),
              mix(sHash(i + vec3(0,1,1)), sHash(i + vec3(1,1,1)), f.x), f.y), f.z);
      }
      float sFbm(vec3 p) {
        return sNoise(p) * 0.52 + sNoise(p * 2.13 + 7.1) * 0.30 + sNoise(p * 4.41 + 13.7) * 0.18;
      }
    ` + shader.fragmentShader.replace('#include <map_fragment>', `
      #ifdef USE_MAP
        vec4 sampledDiffuseColor;
        ${triplanar ? `
          vec3 bw = abs(normalize(vWNorm));
          bw = pow(max(bw, vec3(0.0001)), vec3(4.0));
          bw /= max(bw.x + bw.y + bw.z, 0.0001);
          vec4 tx = texture2D(map, vWPos.zy * 0.58);
          vec4 ty = texture2D(map, vWPos.xz * 0.58);
          vec4 tz = texture2D(map, vWPos.xy * 0.58);
          sampledDiffuseColor = tx * bw.x + ty * bw.y + tz * bw.z;
        ` : `
          sampledDiffuseColor = texture2D(map, vMapUv);
        `}
        diffuseColor *= sampledDiffuseColor;
      #endif
      // Procedural multi-scale rock patina, rainwater dark streaks, and velvety emerald moss on upward faces
      float nMacro = sFbm(vWPos * 0.85);
      float nFine = sNoise(vWPos * 6.4);
      float strata = 0.82 + 0.28 * sin(vWPos.y * 5.8 + nMacro * 4.2);
      diffuseColor.rgb *= strata * (0.80 + 0.36 * nFine);
      vec3 worldN = normalize(vWNorm);
      float upSlope = smoothstep(0.50, 0.88, worldN.y);
      float outerZone = smoothstep(2.15, 3.15, length(vWPos.xz));
      float mossPatch = smoothstep(0.42, 0.70, sFbm(vWPos * 1.25 + vec3(4.2, 0.0, 2.7))) * upSlope * outerZone * ${moss.toFixed(2)};
      vec3 mossColor = mix(vec3(0.06, 0.14, 0.08), vec3(0.18, 0.30, 0.13), nFine);
      diffuseColor.rgb = mix(diffuseColor.rgb, mossColor, mossPatch * 0.82);
      // Damp crevice darkening & natural granite mineral tone (keeps foreground ledges rich & dark-grained)
      float darkWash = smoothstep(0.32, 0.78, sFbm(vWPos * vec3(2.2, 0.65, 2.2)));
      diffuseColor.rgb *= mix(0.68, 1.02, darkWash) * (1.0 - 0.18 * upSlope * outerZone);
    `).replace('#include <dithering_fragment>', `
      vec3 V = normalize(cameraPosition - vWPos);
      vec3 N = normalize(vWNorm);
      vec3 sunDir = normalize(vec3(0.16, 0.38, -0.91));
      float ndv = 1.0 - clamp(abs(dot(N, V)), 0.0, 1.0);
      float fresnel = ndv * ndv * ndv;
      float sunFacing = smoothstep(-0.22, 0.72, dot(N, sunDir));
      float skyUp = smoothstep(-0.35, 0.85, N.y);
      // Crisp grazing golden sunrise rim strictly on silhouettes (no washed-out pastel rock tops!)
      vec3 rimGold = vec3(1.38, 0.86, 0.34) * fresnel * (0.18 + 0.82 * sunFacing) * (0.28 + 0.72 * skyUp) * ${rim.toFixed(2)};
      // Cool blue-teal ambient shadow tint matching heaven.png mountain ridges
      float shadowSide = (1.0 - sunFacing) * (1.0 - 0.45 * skyUp);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * vec3(0.68, 0.88, 1.08) + vec3(0.012, 0.032, 0.056), shadowSide * 0.42);
      gl_FragColor.rgb += rimGold;
      // Seamless lower-cliff atmospheric dissolve into the golden-azure cloud sea
      float abyssMist = smoothstep(-0.65, -4.6, vWPos.y) * ${mist.toFixed(2)};
      vec3 cloudGlow = mix(vec3(0.20, 0.35, 0.50), vec3(0.95, 0.72, 0.48), smoothstep(4.2, -3.5, vWPos.z));
      gl_FragColor.rgb = mix(gl_FragColor.rgb, cloudGlow, abyssMist * 0.76);
      #include <dithering_fragment>
    `)
  }
  return material
}

function palette(random, time, gust) {
  const rockPBR = createRockPBR(random)
  const barkPBR = createPineBarkPBR(random)
  const needleMap = createPineNeedleAtlas(random)
  const grassMap = createBotanicalGrassAtlas(random)
  const stelePBR = createStelePBR(random)

  const cliff = enhanceStonePBR(new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    map: rockPBR.map,
    normalMap: rockPBR.normalMap,
    normalScale: new T.Vector2(1.85, 1.85),
    roughnessMap: rockPBR.roughnessMap,
    roughness: 0.94,
    metalness: 0.05
  }), { rim: 0.62, moss: 0.90, mist: 1.0, triplanar: true })

  const terrace = enhanceStonePBR(new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    map: rockPBR.map,
    normalMap: rockPBR.normalMap,
    normalScale: new T.Vector2(1.15, 1.15),
    roughnessMap: rockPBR.roughnessMap,
    roughness: 0.84,
    metalness: 0.12
  }), { rim: 0.58, moss: 0.42, mist: 0.35, triplanar: true })

  const bronze = enhanceStonePBR(new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    map: rockPBR.map,
    normalMap: rockPBR.normalMap,
    normalScale: new T.Vector2(0.45, 0.45),
    roughness: 0.38,
    metalness: 0.68,
    emissive: new T.Color(0x281404)
  }), { rim: 0.95, moss: 0.0, mist: 0.15, triplanar: false })

  // Gnarled flaking Huangshan pine bark PBR (matte, mossy shaded crevices, subtle sunrise rim)
  const bark = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    map: barkPBR.map,
    normalMap: barkPBR.normalMap,
    normalScale: new T.Vector2(1.75, 1.75),
    roughnessMap: barkPBR.roughnessMap,
    roughness: 0.94,
    metalness: 0.02
  })
  bark.onBeforeCompile = shader => {
    shader.vertexShader = `
      varying vec3 vBarkPos;
      varying vec3 vBarkNorm;
    ` + shader.vertexShader.replace('#include <worldpos_vertex>', `
      #include <worldpos_vertex>
      vBarkPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
      vBarkNorm = normalize(mat3(modelMatrix) * objectNormal);
    `)
    shader.fragmentShader = `
      varying vec3 vBarkPos;
      varying vec3 vBarkNorm;
    ` + shader.fragmentShader.replace('#include <dithering_fragment>', `
      vec3 V = normalize(cameraPosition - vBarkPos);
      vec3 N = normalize(vBarkNorm);
      vec3 sunDir = normalize(vec3(0.16, 0.38, -0.91));
      float ndv = 1.0 - clamp(abs(dot(N, V)), 0.0, 1.0);
      float rim = (ndv * ndv * ndv) * smoothstep(-0.15, 0.72, dot(N, sunDir));
      // Subtle moss accumulation on lower shaded bark near roots
      float rootMoss = smoothstep(1.35, 0.15, vBarkPos.y) * smoothstep(0.1, 0.75, N.y) * 0.35;
      gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * vec3(0.55, 0.86, 0.56), rootMoss);
      gl_FragColor.rgb += vec3(1.18, 0.74, 0.30) * rim * 0.62;
      #include <dithering_fragment>
    `)
  }

  // Alpha-cutout Thousand-Needle Pine Foliage Shader with Spherical Canopy Normals & Sunrise Subsurface Scattering
  const pineNeedles = new T.MeshStandardMaterial({
    vertexColors: true,
    map: needleMap,
    alphaTest: 0.32,
    side: T.DoubleSide,
    roughness: 0.82,
    metalness: 0.02
  })
  pineNeedles.onBeforeCompile = shader => {
    shader.uniforms.summitTime = time
    shader.uniforms.gust = gust
    shader.vertexShader = `
      uniform float summitTime;
      uniform float gust;
      attribute float aSway;
      varying vec3 vLeafWPos;
      varying vec3 vLeafWNorm;
      varying float vSunEdge;
    ` + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      float swayW = clamp(aSway, 0.0, 1.5);
      float phase = summitTime * 1.75 + position.x * 0.85 + position.z * 1.1 + position.y * 0.55;
      float flutter = 0.026 * sin(phase) + 0.012 * sin(phase * 2.4 + uv.x * 4.0);
      float shock = gust * 0.088 * sin(summitTime * 8.5 - length(position.xz) * 1.5);
      transformed.x += swayW * (flutter + shock * 0.72);
      transformed.z += swayW * (0.016 * cos(phase * 1.5) - gust * 0.045);
      transformed.y += swayW * (shock * 0.22 + 0.008 * sin(phase * 1.9));
      vSunEdge = clamp(uv.y, 0.0, 1.0);
    `).replace('#include <worldpos_vertex>', `
      #include <worldpos_vertex>
      vLeafWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
      vLeafWNorm = normalize(mat3(modelMatrix) * objectNormal);
    `)
    shader.fragmentShader = `
      varying vec3 vLeafWPos;
      varying vec3 vLeafWNorm;
      varying float vSunEdge;
    ` + shader.fragmentShader.replace('#include <dithering_fragment>', `
      vec3 V = normalize(cameraPosition - vLeafWPos);
      vec3 N = normalize(vLeafWNorm);
      vec3 sunDir = normalize(vec3(0.16, 0.38, -0.91));
      // Physical backlighting SSS through wispy outer pine needles facing the rising dawn sun
      float sDot = clamp(dot(-V, sunDir) * 0.5 + 0.5, 0.0, 1.0);
      float sss = (sDot * sDot * sDot) * (0.35 + 0.65 * vSunEdge);
      float crownLight = smoothstep(-0.35, 0.75, N.y);
      float sunWrap = smoothstep(-0.4, 0.8, dot(N, sunDir));
      // Deep cool evergreen-jade shadow undersides vs crisp sunlit emerald needle tips (never yellow-beige!)
      vec3 shadowTint = gl_FragColor.rgb * vec3(0.46, 0.74, 0.76);
      gl_FragColor.rgb = mix(shadowTint, gl_FragColor.rgb * vec3(0.72, 0.96, 0.78), crownLight);
      vec3 dawnSSS = vec3(1.08, 0.76, 0.24) * sss * (0.20 + 0.80 * sunWrap) * (0.25 + 0.75 * crownLight);
      gl_FragColor.rgb = min(gl_FragColor.rgb + dawnSSS * 0.24, vec3(1.28));
      #include <dithering_fragment>
    `)
  }

  // Alpha-cutout Botanical Alpine Grass, Ferns & Backlit Golden Plumes Shader
  const grass = new T.MeshStandardMaterial({
    vertexColors: true,
    map: grassMap,
    alphaTest: 0.28,
    side: T.DoubleSide,
    roughness: 0.74,
    metalness: 0.02
  })
  grass.onBeforeCompile = shader => {
    shader.uniforms.summitTime = time
    shader.uniforms.gust = gust
    shader.vertexShader = `
      uniform float summitTime;
      uniform float gust;
      attribute float aSway;
      varying float vTipH;
      varying vec3 vGrassPos;
    ` + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vTipH = clamp(aSway, 0.0, 1.4);
      float bend = vTipH * vTipH;
      float phase = 2.15 * summitTime + 1.15 * position.x - 0.9 * position.z;
      vec2 radial = normalize(position.xz + vec2(0.001));
      transformed.x += bend * (0.056 * sin(phase) + 0.024 * sin(phase * 2.2) + radial.x * gust * 0.16);
      transformed.z += bend * (0.030 * cos(phase * 1.65) + radial.y * gust * 0.16);
      transformed.y -= bend * gust * 0.032;
      vGrassPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
    `)
    shader.fragmentShader = `
      varying float vTipH;
      varying vec3 vGrassPos;
    ` + shader.fragmentShader.replace('#include <dithering_fragment>', `
      vec3 V = normalize(cameraPosition - vGrassPos);
      vec3 sunDir = normalize(vec3(0.16, 0.38, -0.91));
      float sDot = clamp(dot(-V, sunDir) * 0.5 + 0.5, 0.0, 1.0);
      float backlit = (sDot * sDot) * smoothstep(0.18, 0.95, vTipH);
      // Warm translucent sunrise glow through feathery alpine blades & golden plumes (never bleached hay)
      gl_FragColor.rgb *= vec3(0.84, 0.96, 0.82);
      gl_FragColor.rgb += vec3(0.84, 0.58, 0.22) * backlit * 0.24;
      // Soft ambient root AO so grass sits grounded in rocky crevices
      gl_FragColor.rgb *= mix(0.54, 1.04, smoothstep(0.0, 0.48, vTipH));
      #include <dithering_fragment>
    `)
  }

  // True 4-Map PBR Carved Stone Stele Front Tablet Material (visible weathered granite + 3D carved V-groove normals!)
  const steleFace = new T.MeshStandardMaterial({
    map: stelePBR.map,
    normalMap: stelePBR.normalMap,
    normalScale: new T.Vector2(1.55, 1.55),
    roughnessMap: stelePBR.roughnessMap,
    roughness: 0.84,
    metalness: 0.24,
    emissive: new T.Color(0xffb44c),
    emissiveMap: stelePBR.emissiveMap,
    emissiveIntensity: 0.22
  })
  steleFace.onBeforeCompile = shader => {
    shader.vertexShader = `
      varying vec3 vStPos;
      varying vec3 vStNorm;
    ` + shader.vertexShader.replace('#include <worldpos_vertex>', `
      #include <worldpos_vertex>
      vStPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
      vStNorm = normalize(mat3(modelMatrix) * objectNormal);
    `)
    shader.fragmentShader = `
      varying vec3 vStPos;
      varying vec3 vStNorm;
    ` + shader.fragmentShader.replace('#include <dithering_fragment>', `
      // Subtle reflected sky bounce so the carved granite grain & 3D V-groove relief stay legible
      // while matching the dark weathered cliff rock color seamlessly!
      vec3 V = normalize(cameraPosition - vStPos);
      vec3 N = normalize(vStNorm);
      float ndv = 1.0 - clamp(abs(dot(N, V)), 0.0, 1.0);
      vec3 skyBounce = vec3(0.14, 0.19, 0.24) * diffuseColor.rgb * 0.28;
      vec3 rimGold = vec3(1.05, 0.68, 0.28) * (ndv * ndv * ndv) * 0.46;
      gl_FragColor.rgb += skyBounce + rimGold;
      #include <dithering_fragment>
    `)
  }

  return { cliff, terrace, bronze, bark, pineNeedles, grass, steleFace }
}

// Deterministic 3D ridged multifractal displacement for natural Chinese granite mountain boulders.
function rockNoise3(x, y, z, seed) {
  const a = sin(x * 1.7 + z * 1.3 + seed) * cos(y * 1.5 - x * 0.9 + seed * 1.3)
  const b = sin(x * 3.6 - y * 2.9 + z * 3.1 + seed * 2.1) * 0.48
  const c = cos(x * 7.1 + z * 6.4 - y * 5.2 + seed * 3.7) * 0.22
  const ridge = 1.0 - abs(sin(x * 2.3 + y * 1.9 - z * 2.1 + seed * 1.7))
  return a * 0.46 + b + c + (ridge - 0.5) * 0.38
}

// High-subdivision organic fractured granite boulder / cliff formation (NO low-poly flat 7-gon origami!).
function sculptBoulder(b, cx, cy, cz, rx, ry, rz, seed, uSegs = 18, vSegs = 10, colorHex = 0xcfd9e2, flatTop = 0.52) {
  b.grid(uSegs, vSegs, (u, v) => {
    const a = u * TAU
    // v = 0 is top crown center, v = 0.32 is shoulder shelf, v = 1.0 is deep tapered root
    const phi = v * PI * 0.92
    const ringR = sin(phi)
    // Flatten crown gently into stepped natural granite table shelves while keeping craggy organic silhouette
    const baseY = cos(phi)
    const shelfY = baseY > 0 ? pow(baseY, 1 + flatTop) * 0.42 : baseY * 1.15

    const nx = cos(a) * ringR
    const nz = sin(a) * ringR
    const disp = rockNoise3(nx * 1.85, shelfY * 1.65, nz * 1.85, seed)
    // Horizontal sedimentary / granite cleavage steps along vertical cliff faces
    const strataStep = 0.055 * sin(shelfY * 9.5 + disp * 2.2 + seed)
    const radialScale = clamp(1.0 + disp * 0.28 + strataStep, 0.58, 1.38)

    const x = cx + nx * rx * radialScale
    const y = cy + shelfY * ry + disp * ry * 0.14 * (0.35 + 0.65 * v)
    const z = cz + nz * rz * radialScale

    // Baked geological cavity ambient occlusion: tops bright & textured, crevices & cliff roots dark
    const ao = clamp(0.98 - v * 0.38 + disp * 0.26, 0.44, 1.16)
    return [x, y, z, colorHex, ao, x * 0.45 + y * 0.12, z * 0.45 + y * 0.38]
  })
}

// Dressed beveled ancient stone arc block (for the weathered circular immortal terrace).
function dressedArcSlab(b, a0, a1, r0, r1, y, thick, bevel, color, shade = 1, tilt = 0) {
  const segs = max(2, Math.ceil((a1 - a0) * r1 / 0.55))
  const pt = (a, r, h) => [
    sin(a) * r,
    h + tilt * (r - (r0 + r1) * 0.5),
    cos(a) * r
  ]
  for (let s = 0; s < segs; s++) {
    const t0 = s / segs, t1 = (s + 1) / segs
    const u0 = lerp(a0, a1, t0), u1 = lerp(a0, a1, t1)
    const b0 = s === 0 ? bevel / r1 : 0
    const b1 = s === segs - 1 ? bevel / r1 : 0

    const topIn0 = pt(u0 + b0, r0 + bevel, y)
    const topIn1 = pt(u1 - b1, r0 + bevel, y)
    const topOut0 = pt(u0 + b0, r1 - bevel, y)
    const topOut1 = pt(u1 - b1, r1 - bevel, y)

    const midIn0 = pt(u0, r0, y - bevel)
    const midIn1 = pt(u1, r0, y - bevel)
    const midOut0 = pt(u0, r1, y - bevel)
    const midOut1 = pt(u1, r1, y - bevel)

    const botIn0 = pt(u0, r0, y - thick)
    const botIn1 = pt(u1, r0, y - thick)
    const botOut0 = pt(u0, r1, y - thick)
    const botOut1 = pt(u1, r1, y - thick)

    b.quad(topIn0, topIn1, topOut1, topOut0, color, shade * 1.02, 0.52)
    b.quad(topOut0, topOut1, midOut1, midOut0, color, shade * 1.12, 0.52)
    b.quad(midOut0, midOut1, botOut1, botOut0, color, shade * 0.74, 0.52)
    b.quad(midIn0, topIn0, topIn1, midIn1, color, shade * 0.86, 0.52)
    b.quad(botIn0, midIn0, midIn1, botIn1, color, shade * 0.62, 0.52)

    if (s === 0) {
      b.quad(topIn0, topOut0, midOut0, midIn0, color, shade * 0.92, 0.52)
      b.quad(midIn0, midOut0, botOut0, botIn0, color, shade * 0.66, 0.52)
    }
    if (s === segs - 1) {
      b.quad(topOut1, topIn1, midIn1, midOut1, color, shade * 0.92, 0.52)
      b.quad(midOut1, midIn1, botIn1, botOut1, color, shade * 0.66, 0.52)
    }
  }
}

function dressedBox(b, x, y, z, w, h, d, yaw, bevel, color, shade = 1) {
  const cy = cos(yaw), sy = sin(yaw)
  const xform = (lx, ly, lz) => [x + lx * cy + lz * sy, y + ly, z - lx * sy + lz * cy]
  const hw = w * 0.5, hd = d * 0.5, bv = min(bevel, hw * 0.35, hd * 0.35, h * 0.35)
  const rect = (rw, rd, ry) => [
    xform(-rw, ry, rd),
    xform(rw, ry, rd),
    xform(rw, ry, -rd),
    xform(-rw, ry, -rd)
  ]
  const rings = [rect(hw - bv, hd - bv, h), rect(hw, hd, h - bv), rect(hw, hd, 0)]
  b.facetedLoft(rings, (i, j) => {
    if (j < 0) return [color, shade * 1.04]
    const faceLight = [0.84, 0.94, 1.14, 1.06][i]
    return [color, shade * faceLight * (j === 0 ? 1.04 : 0.80)]
  }, true, false, 0.62)
}

function buildTerraceAndCliff(parent, m, random) {
  const group = new T.Group()
  group.name = '仙台断阶'
  parent.add(group)

  const terrace = new Sculpt()
  const cliff = new Sculpt()
  const trim = new Sculpt()

  // Neutral-cool granite vertex tints (the 512px PBR albedo + triplanar moss/strata provides real stone detail)
  const slate = 0xb5c2ce
  const jadeSlate = 0xa7b8c4
  const darkJoint = 0x4b5864
  const cliffGranite = 0xbecad4
  const cliffWarm = 0xcac6bc
  const bronzeCol = 0xc28f4d
  const giltCol = 0xf4c472

  // Deep hidden mortar bed strictly INSIDE r = 3.25 so dark cracks have real depth without ever showing an outer drum!
  const subRings = [
    Array.from({ length: 24 }, (_, i) => [sin(i * TAU / 24) * 3.18, -0.045, cos(i * TAU / 24) * 3.10]),
    Array.from({ length: 24 }, (_, i) => [sin(i * TAU / 24) * 3.45, -1.25, cos(i * TAU / 24) * 3.35])
  ]
  terrace.facetedLoft(subRings, () => [darkJoint, 0.56], true, false, 0.5)

  // Center landing stone medallion (flat y = 0 for exact traveler foot contact)
  const centerSegs = 16
  for (let i = 0; i < centerSegs; i++) {
    const gap = 0.015
    const a0 = (i / centerSegs) * TAU + gap
    const a1 = ((i + 1) / centerSegs) * TAU - gap
    const shade = 0.88 + 0.16 * random()
    dressedArcSlab(terrace, a0, a1, 0.34, 1.33, 0, 0.20, 0.026, i % 3 ? slate : jadeSlate, shade, 0)
  }
  const keyRings = [
    Array.from({ length: 16 }, (_, i) => [sin(i * TAU / 16) * 0.315, 0, cos(i * TAU / 16) * 0.315]),
    Array.from({ length: 16 }, (_, i) => [sin(i * TAU / 16) * 0.332, -0.02, cos(i * TAU / 16) * 0.332]),
    Array.from({ length: 16 }, (_, i) => [sin(i * TAU / 16) * 0.332, -0.20, cos(i * TAU / 16) * 0.332])
  ]
  terrace.facetedLoft(keyRings, (_, j) => [jadeSlate, j < 0 ? 0.96 : 0.84], true, false, 0.6)

  // Sunken bronze & gilt collar rings
  for (const [r, w, y, col] of [
    [0.334, 0.016, -0.006, giltCol],
    [1.355, 0.028, -0.008, bronzeCol],
    [1.355, 0.011, 0.004, giltCol],
    [2.53, 0.032, -0.014, bronzeCol]
  ]) {
    trim.grid(64, 4, (u, v, _, j) => {
      const a = u * TAU
      const broken = r > 2 && (abs(a - PI) < 0.48 || abs(a - 4.72) < 0.38)
      const yy = broken ? y - 0.38 : y + [0, w * 0.55, 0, -w, 0][j]
      const rr = r + [-w, 0, w, 0, -w][j]
      return [sin(a) * rr, yy, cos(a) * rr, col, 0.90 + 0.15 * sin(a * 8)]
    })
  }

  // First course of ancient weathered flagstones (r = 1.39 .. 2.49)
  const course1 = 18
  for (let i = 0; i < course1; i++) {
    const a0 = (i / course1) * TAU + 0.012
    const a1 = ((i + 1) / course1) * TAU - 0.012
    const shade = 0.82 + 0.24 * random()
    const settle = (random() - 0.5) * 0.012
    dressedArcSlab(terrace, a0, a1, 1.39, 2.49 - (i % 5 === 0 ? 0.04 : 0), -0.004 + settle, 0.28, 0.032, i % 2 ? slate : jadeSlate, shade, settle * 0.5)
  }

  // Outer broken terrace course (r = 2.57 .. 3.44) — partially swallowed by living granite cliff rocks
  const course2 = 24
  for (let i = 0; i < course2; i++) {
    const midA = ((i + 0.5) / course2) * TAU
    if (abs(midA - PI) < 0.42 || abs(midA - 4.78) < 0.44 || abs(midA - 1.32) < 0.28) continue
    const a0 = (i / course2) * TAU + 0.01
    const a1 = ((i + 1) / course2) * TAU - 0.01
    const brokenOuter = 3.44 - (random() > 0.55 ? 0.18 + random() * 0.34 : 0)
    const drop = -0.016 - random() * 0.028
    const shade = 0.78 + 0.24 * random()
    dressedArcSlab(terrace, a0, a1, 2.57, brokenOuter, drop, 0.38, 0.038, i % 3 === 0 ? cliffWarm : slate, shade, -0.018 * random())
  }

  // Stepped ancient forecourt approach slabs (+Z foreground, tucked into the surrounding boulders)
  for (let step = 0; step < 3; step++) {
    const z = 3.45 + step * 0.56
    const y = -0.09 - step * 0.16
    const span = 2.45 - step * 0.28
    for (let k = -1; k <= 1; k++) {
      const bw = (span / 3) - 0.05
      dressedBox(terrace, k * (bw + 0.05), y - 0.26, z, bw, 0.26, 0.54, (random() - 0.5) * 0.04, 0.03, k % 2 ? slate : jadeSlate, 0.84 + 0.16 * random())
    }
  }

  // Weathered low stone pillar bases (残损石栏柱础)
  for (const [px, pz, yaw, hScale] of [
    [-2.52, 2.34, 0.65, 0.95],
    [2.54, 2.28, -0.62, 0.82],
    [-2.40, -2.42, 2.38, 0.72]
  ]) {
    dressedBox(terrace, px, -0.06, pz, 0.58, 0.16, 0.58, yaw, 0.032, slate, 0.88)
    dressedBox(terrace, px, 0.09, pz, 0.42, 0.14 * hScale, 0.42, yaw, 0.028, jadeSlate, 0.94)
    dressedBox(trim, px, 0.08, pz, 0.46, 0.03, 0.46, yaw, 0.01, bronzeCol, 0.95)
  }

  // Sculpted organic Chinese mountain cliff peak: 34 interlocking high-subdivision granite formations
  // wrapping tightly around and below the ancient terrace with ZERO artificial circular curb!
  const rimCount = 26
  for (let i = 0; i < rimCount; i++) {
    const a = (i / rimCount) * TAU + (random() - 0.5) * 0.12
    const front = cos(a) > 0.35 && abs(sin(a)) < 0.52
    const horizon = cos(a) < -0.58 && abs(sin(a)) < 0.55
    const r = (front ? 4.35 : (horizon ? 4.05 : 3.72)) + random() * 0.65
    const x = sin(a) * r * 1.14
    const z = cos(a) * r * 0.95
    // Keep front steps and central horizon open so heaven.png's golden cloud sea flows seamlessly behind the terrace
    const y = horizon ? -0.98 - random() * 0.35 : (front ? -0.72 - random() * 0.35 : -0.40 + random() * 0.32)
    const rx = 1.15 + random() * 0.85
    const ry = 1.95 + random() * 1.65
    const rz = 1.05 + random() * 0.78
    sculptBoulder(cliff, x, y, z, rx, ry, rz, i * 2.13 + 1.1, 18, 10, i % 3 === 0 ? cliffWarm : cliffGranite, 0.55)

    // Deep sheer cliff buttresses plunging straight down into the sea of clouds
    const r2 = r + 0.95 + random() * 0.8
    sculptBoulder(
      cliff,
      sin(a + 0.09) * r2 * 1.16,
      y - 1.45 - random() * 1.15,
      cos(a + 0.09) * r2 * 0.98,
      rx * 1.25,
      ry * 1.45,
      rz * 1.2,
      i * 3.71 + 9.4,
      14,
      8,
      0x9fb0bf,
      0.25
    )
  }

  // Hero sculpted granite cliff shelves cradling the Welcoming Pine (left) and Sword Stele (right)
  const heroBoulders = [
    [-4.05, 0.02, -0.22, 1.55, 1.85, 1.35, 11.4, 22, 12, cliffWarm, 0.68],
    [-4.95, -0.18, 0.65, 1.42, 2.15, 1.28, 16.9, 18, 10, cliffGranite, 0.55],
    [-3.25, -0.22, -1.15, 1.15, 1.45, 0.98, 21.3, 16, 10, cliffGranite, 0.65],
    [-3.35, -0.12, 1.12, 1.05, 1.25, 0.95, 25.1, 16, 10, cliffWarm, 0.72],
    [3.68, -0.10, -1.18, 1.42, 1.85, 1.24, 31.8, 20, 12, cliffWarm, 0.68],
    [4.55, -0.28, -0.42, 1.32, 1.95, 1.18, 37.2, 18, 10, cliffGranite, 0.58],
    [3.12, -0.24, 0.65, 0.95, 1.15, 0.88, 41.6, 16, 10, cliffGranite, 0.74]
  ]
  for (const [bx, by, bz, rx, ry, rz, sd, us, vs, col, ft] of heroBoulders) {
    sculptBoulder(cliff, bx, by, bz, rx, ry, rz, sd, us, vs, col, ft)
  }

  // Scattered organic weathered stone outcrops & moss-cradled rock chips tucking outer flagstones into the cliff
  for (let i = 0; i < 42; i++) {
    const a = random() * TAU
    const r = 2.82 + random() * 1.95
    const x = sin(a) * r * 1.10, z = cos(a) * r * 0.94
    if (hypot(x, z) < 2.68 || (abs(x) < 1.85 && z < -1.6) || (abs(x) < 1.35 && z > 2.8)) continue
    const s = 0.22 + pow(random(), 1.5) * 0.42
    sculptBoulder(
      cliff,
      x,
      -0.10 - (r > 3.55 ? 0.14 : 0) + s * 0.12,
      z,
      s * 1.35,
      s * 0.58,
      s * 1.12,
      i * 4.37 + 5.1,
      12,
      7,
      i % 2 ? cliffWarm : cliffGranite,
      0.72
    )
  }

  terrace.bake(group, m.terrace)
  cliff.bake(group, m.cliff)
  trim.bake(group, m.bronze)

  // Photorealistic Alpha-Cutout Alpine Grass, Ferns & Golden Silver-Grass Plumes (3-plane volumetric tufts!)
  const grassBatch = new Sculpt()
  const grassSway = []
  const addBotanicalTuft = (tx, ty, tz, width, height, variant, yawBase) => {
    const colIdx = variant % 2
    const rowIdx = Math.floor(variant / 2)
    const u0 = colIdx * 0.5 + 0.01, u1 = u0 + 0.48
    const v0 = (1 - rowIdx) * 0.5 + 0.01, v1 = v0 + 0.48
    const shade = 0.86 + 0.26 * random()

    // 3 intersecting curved cards at 60-degree intervals with upward-tilted sky normals
    for (let p = 0; p < 3; p++) {
      const yaw = yawBase + p * (PI / 3) + (random() - 0.5) * 0.24
      const cx = cos(yaw), cz = sin(yaw)
      const bendX = -cz * 0.08 * height, bendZ = cx * 0.08 * height
      grassBatch.grid(2, 3, (u, v) => {
        const localX = (u - 0.5) * width
        const arch = v * v
        const px = tx + cx * localX + bendX * arch
        const py = ty + v * height - 0.03 * height * arch
        const pz = tz + cz * localX + bendZ * arch
        grassSway.push(v * (0.75 + height * 0.7))
        // Upward-biased normal prevents dark black silhouettes in sunrise backlight
        return [px, py, pz, 0xf2f4ec, shade * (0.76 + 0.34 * v), lerp(u0, u1, u), lerp(v0, v1, v), -cz * 0.25, 0.94, cx * 0.25]
      })
    }
  }

  // Curated dense clusters nestled strictly along natural rock crevices, terrace rims, pine roots & stele base
  const curatedZones = [
    // Flanking left pine roots & cliff boulders
    [-3.15, -0.02, 0.65, 10, 0.95],
    [-4.35, -0.04, 1.35, 12, 1.15],
    [-2.75, -0.03, 2.15, 10, 0.85],
    [-2.95, -0.04, -1.65, 9, 0.9],
    // Flanking right sword stele base & cliff rocks
    [3.08, -0.02, -0.45, 10, 0.9],
    [4.12, -0.05, 0.45, 12, 1.05],
    [2.78, -0.03, 2.08, 10, 0.9],
    [2.65, -0.04, -2.05, 8, 0.85],
    // Foreground cliff rim pockets framing the stone steps
    [-1.95, -0.14, 3.45, 10, 1.0],
    [2.05, -0.14, 3.42, 10, 1.0]
  ]
  for (const [zx, zy, zz, count, spread] of curatedZones) {
    for (let i = 0; i < count; i++) {
      const a = random() * TAU, d = pow(random(), 0.7) * spread
      const x = zx + cos(a) * d, z = zz + sin(a) * d
      if (hypot(x, z) < 2.52) continue
      const variant = i % 4
      const w = (variant === 2 ? 0.42 : 0.36) + random() * 0.26
      const h = (variant === 1 ? 0.44 : 0.30) + random() * 0.24
      addBotanicalTuft(x, zy - 0.03, z, w, h, variant, random() * TAU)
    }
  }
  // Additional organic rim scattering
  for (let i = 0; i < 110; i++) {
    const a = random() * TAU
    const r = 2.72 + pow(random(), 0.8) * 2.15
    const x = sin(a) * r * 1.12, z = cos(a) * r * 0.94
    if (hypot(x, z) < 2.62 || (abs(x) < 1.75 && z < -1.8) || (abs(x) < 1.25 && z > 2.9)) continue
    const y = r < 3.45 ? -0.04 : -0.18
    const variant = i % 4
    const w = 0.32 + random() * 0.28
    const h = (variant === 1 ? 0.38 : 0.24) + random() * 0.26
    addBotanicalTuft(x, y, z, w, h, variant, random() * TAU)
  }

  const grassGeo = grassBatch.geometry()
  grassGeo.setAttribute('aSway', new T.Float32BufferAttribute(grassSway, 1))
  mesh(group, grassGeo, m.grass)
}

// Awakening Big Dipper (北斗七星) & Engraved Celestial Astrolabe Gold Veins inlaid into the ancient terrace.
function buildDipperVeins(parent, time) {
  const runeTex = createDipperRuneMap()
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: {
      time,
      awaken: { value: 0 },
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
        if (r > 3.35) discard;
        float a = atan(vPos.y, vPos.x);

        float frontRadius = awaken * 3.85;
        float unlocked = smoothstep(r - 0.35, r + 0.08, frontRadius);

        float rings = exp(-abs(r - 0.335) * 95.0) * 0.65
                    + exp(-abs(r - 1.355) * 85.0) * 0.90
                    + exp(-abs(r - 1.425) * 115.0) * 0.42
                    + exp(-abs(r - 2.525) * 80.0) * 0.72;

        float runeEtch = texture2D(runeMap, vUv).r * 0.68;
        float spokes = smoothstep(0.020, 0.003, abs(sin(a * 4.0))) *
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
        gl_FragColor = vec4(gold * glowStrength, clamp(glowStrength, 0.0, 1.0));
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

// Masterpiece Photorealistic Huangshan Ancient Welcoming Pine (苍古迎客松):
// Asymmetric rock-gripping gnarled roots, flaking pine bark PBR, and 600+ intersecting alpha-cutout
// curved needle-spray cards with SpeedTree-style spherical canopy normals & sunrise SSS!
function buildWelcomingPine(parent, m, random) {
  const group = new T.Group()
  group.name = '迎客古松'
  parent.add(group)

  const wood = new Sculpt()
  const foliage = new Sculpt()
  const swayAttr = []
  const barkTint = 0xd6cabd

  const limb = (pts, sides = 12, grooves = 0.18, uRep = 3.2, vRep = 8.5) => {
    wood.tube(pts, barkTint, sides, pts.length * 5, grooves, uRep, vRep)
  }

  // Asymmetric, muscular cliff-gripping roots visibly draping OVER the left boulders down to the terrace rim
  const roots = [
    [[-3.98, 0.72, -0.16, 0.23], [-3.58, 0.56, 0.22, 0.16], [-3.22, 0.32, 0.58, 0.105], [-2.88, -0.06, 0.92, 0.038]],
    [[-3.68, 0.50, 0.14, 0.11], [-3.26, 0.30, -0.02, 0.072], [-2.88, -0.04, -0.18, 0.028]],
    [[-4.08, 0.66, -0.12, 0.22], [-4.38, 0.44, 0.32, 0.15], [-4.68, 0.14, 0.72, 0.095], [-4.95, -0.40, 1.04, 0.036]],
    [[-4.06, 0.62, -0.26, 0.21], [-4.22, 0.34, -0.68, 0.145], [-4.05, 0.04, -1.16, 0.088], [-3.86, -0.48, -1.48, 0.032]],
    [[-4.14, 0.58, -0.20, 0.19], [-4.62, 0.28, -0.34, 0.13], [-5.08, -0.12, -0.42, 0.072], [-5.42, -0.64, -0.46, 0.028]]
  ]
  for (const r of roots) limb(r, 10, 0.24, 2.4, 5.8)

  // Ancient wind-sculpted main trunk with gnarled bends & rich scaly pine-bark UV scale
  limb([
    [-4.04, 0.18, -0.20, 0.48],
    [-4.14, 0.82, -0.12, 0.36],
    [-4.36, 1.46, -0.25, 0.295],
    [-4.18, 2.04, -0.45, 0.24],
    [-3.76, 2.66, -0.62, 0.185],
    [-3.70, 3.30, -0.72, 0.138],
    [-3.40, 3.88, -0.84, 0.092],
    [-3.16, 4.30, -0.92, 0.045]
  ], 18, 0.24, 4.2, 12.0)

  // Characterful weathered deadwood snags (枯枝/舍利) adding authentic 1000-year bonsai character
  limb([[-4.22, 1.65, -0.32, 0.068], [-4.05, 1.54, 0.12, 0.032], [-3.92, 1.62, 0.38, 0.008]], 6, 0.22, 1.5, 3.0)
  limb([[-3.82, 2.48, -0.56, 0.055], [-3.54, 2.38, -0.22, 0.024], [-3.38, 2.44, -0.05, 0.006]], 6, 0.22, 1.5, 3.0)

  // Curated Huangshan bough architecture
  const boughs = [
    // Iconic welcoming arm (迎客枝) reaching out gracefully above the cliff valley
    [[-4.16, 1.92, -0.42, 0.148], [-3.46, 2.12, -0.32, 0.112], [-2.74, 2.06, -0.18, 0.082], [-2.16, 2.22, -0.12, 0.048], [-1.74, 2.30, -0.08, 0.020]],
    [[-3.68, 2.90, -0.66, 0.112], [-3.02, 3.16, -0.64, 0.082], [-2.42, 3.22, -0.58, 0.052], [-1.96, 3.38, -0.52, 0.022]],
    [[-4.30, 1.50, -0.22, 0.155], [-5.00, 1.66, -0.04, 0.114], [-5.70, 1.92, 0.08, 0.074], [-6.40, 2.08, 0.22, 0.034], [-6.88, 2.22, 0.32, 0.014]],
    [[-3.84, 2.52, -0.58, 0.128], [-4.50, 2.78, -0.46, 0.094], [-5.20, 2.90, -0.42, 0.058], [-5.90, 3.12, -0.52, 0.024]],
    [[-3.66, 3.32, -0.72, 0.098], [-4.28, 3.58, -0.82, 0.068], [-4.90, 3.78, -0.88, 0.036], [-5.38, 3.92, -0.96, 0.014]],
    [[-3.96, 2.26, -0.52, 0.104], [-4.40, 2.50, -1.16, 0.070], [-4.74, 2.72, -1.78, 0.040], [-5.10, 2.86, -2.24, 0.016]],
    [[-3.40, 3.86, -0.84, 0.078], [-2.90, 4.16, -0.76, 0.050], [-2.38, 4.32, -0.64, 0.024]],
    [[-3.20, 4.22, -0.90, 0.052], [-3.60, 4.50, -0.98, 0.030], [-4.00, 4.62, -1.04, 0.014]]
  ]

  // Build one airy, three-dimensional Huangshan pine cloud-pad using 22 smaller intersecting 3D needle-spray cards
  // tilted at varied natural shoot angles (never flat horizontal pancakes!) with Spherical Canopy Normals.
  function addPineCloudPad(cx, cy, cz, rx, rz, height, swayWeight) {
    const cards = 22
    for (let k = 0; k < cards; k++) {
      const tier = k < 7 ? 0 : (k < 16 ? 1 : 2)
      const a = (k / cards) * TAU + random() * 0.45
      const radial = tier === 2 ? (0.10 + 0.48 * random()) : (0.28 + 0.64 * random())
      const px = cx + cos(a) * rx * radial
      const pz = cz + sin(a) * rz * radial
      const py = cy + (tier - 0.85) * height * 0.48 + (random() - 0.5) * 0.05

      const cardW = (0.31 + 0.16 * random()) * (tier === 2 ? 0.86 : 1.04)
      const cardL = (0.29 + 0.15 * random()) * (tier === 2 ? 0.86 : 1.02)

      // Vary pitch across 20°..65° so feathery needle clusters read voluminously from both side & front angles!
      const yaw = a + (random() - 0.5) * 0.82
      const pitch = tier === 0 ? (-0.08 + random() * 0.34) : (tier === 1 ? (0.24 + random() * 0.48) : (0.48 + random() * 0.46))
      const roll = (random() - 0.5) * 0.68

      const fwdX = cos(yaw) * cos(pitch), fwdY = sin(pitch), fwdZ = sin(yaw) * cos(pitch)
      const rightX = -sin(yaw) * cos(roll), rightY = sin(roll), rightZ = cos(yaw) * cos(roll)
      const upX = fwdY * rightZ - fwdZ * rightY
      const upY = fwdZ * rightX - fwdX * rightZ
      const upZ = fwdX * rightY - fwdY * rightX

      const baseShade = tier === 0 ? 0.48 : (tier === 1 ? 0.84 : 1.06)
      const colHex = tier === 0 ? 0x86a89a : (tier === 2 ? 0xdcecd8 : 0xbcd8c6)

      foliage.grid(2, 2, (u, v) => {
        const lx = (u - 0.5) * cardW
        const ly = (v - 0.12) * cardL
        const dome = (0.16 - pow(u - 0.5, 2) * 0.65 - pow(v - 0.45, 2) * 0.45) * 0.12
        const wx = px + rightX * lx + fwdX * ly + upX * dome
        const wy = py + rightY * lx + fwdY * ly + upY * dome
        const wz = pz + rightZ * lx + fwdZ * ly + upZ * dome

        const dnx = (wx - cx) / max(0.15, rx)
        const dny = (wy - (cy - height * 0.35)) / max(0.12, height) + 0.52
        const dnz = (wz - cz) / max(0.15, rz)
        const inv = 1 / max(0.001, sqrt(dnx * dnx + dny * dny + dnz * dnz))

        swayAttr.push(swayWeight * (0.65 + 0.45 * v))
        return [wx, wy, wz, colHex, baseShade * (0.76 + 0.30 * v), u, v, dnx * inv, dny * inv, dnz * inv]
      })
    }
  }

  for (const bough of boughs) {
    limb(bough, 10, 0.20, 2.8, 7.5)
    for (let i = 1; i < bough.length; i++) {
      const [bx, by, bz, br] = bough[i]
      const twigs = i === bough.length - 1 ? 3 : 2
      for (let t = 0; t < twigs; t++) {
        const sideA = (t - (twigs - 1) * 0.5) * 1.15 + (random() - 0.5) * 0.35
        const reach = (0.28 + 0.32 * random()) * (1.15 - i * 0.1)
        const tx = bx + cos(sideA + i) * reach
        const ty = by + 0.12 + random() * 0.14
        const tz = bz + sin(sideA + i) * reach * 0.82
        limb([
          [bx, by, bz, max(0.018, br * 0.56)],
          [(bx + tx) * 0.5, (by + ty) * 0.5 + 0.03, (bz + tz) * 0.5, max(0.011, br * 0.32)],
          [tx, ty, tz, 0.006]
        ], 6, 0.14, 1.8, 4.2)
        const padRx = 0.46 + random() * 0.26
        const padRz = 0.38 + random() * 0.22
        const swayW = clamp((ty - 1.1) * 0.25 + abs(tx + 3.9) * 0.14, 0.18, 1.25)
        addPineCloudPad(tx, ty + 0.04, tz, padRx, padRz, 0.22, swayW)
      }
    }
  }

  wood.bake(group, m.bark)
  const needleGeo = foliage.geometry()
  needleGeo.setAttribute('aSway', new T.Float32BufferAttribute(swayAttr, 1))
  const needleMesh = mesh(group, needleGeo, m.pineNeedles)
  needleMesh.castShadow = true
  needleMesh.receiveShadow = true
}

// Photorealistic Ancient Cliff Sword-Monolith Stele (苍古摩崖剑碑「北斗」):
// Seamless monolithic granite slab with thick chiseled stone surround + genuinely recessed 4-map PBR front tablet!
// Zero protruding poster corners, lifted cleanly above the boulder shelf so pedestal & vermilion seal are fully visible.
function buildSwordStele(parent, m, time) {
  const marker = new T.Group()
  marker.name = '北斗剑碑'
  marker.position.set(3.52, 0.20, -1.12)
  marker.rotation.set(-0.02, -0.45, -0.025)
  parent.add(marker)

  const stone = new Sculpt()
  const trim = new Sculpt()
  const graniteCol = 0xaebbc6
  const plinthCol = 0x9caab6
  const bronzeCol = 0xc6904c

  // Multi-tier carved Sumiru pedestal sitting cleanly atop the right cliff shelf
  dressedBox(stone, 0, -0.34, 0, 1.54, 0.32, 0.94, 0, 0.05, plinthCol, 0.88)
  dressedBox(stone, 0, -0.04, 0, 1.34, 0.20, 0.78, 0, 0.038, graniteCol, 0.94)
  dressedBox(trim, 0, 0.14, 0, 1.24, 0.048, 0.72, 0, 0.015, bronzeCol, 1.04)
  dressedBox(stone, 0, 0.18, 0, 1.16, 0.18, 0.66, 0, 0.032, plinthCol, 0.98)
  for (const sx of [-0.50, 0.50]) {
    dressedBox(trim, sx, 0.30, 0, 0.14, 0.13, 0.52, 0, 0.018, bronzeCol, 1.06)
  }

  // Sculpted thick granite monolith body — wide & solid across y = 0.32..2.22 so the recessed front tablet
  // is framed on ALL FOUR SIDES by thick weathered stone shoulders, then cleaves into a craggy peak above!
  const uSegs = 32, vSegs = 18
  stone.grid(uSegs, vSegs, (u, v) => {
    const a = u * TAU - PI * 0.5 // a = PI/2 is front (+Z), a = -PI/2 is back (-Z)
    // Stay broad (0.56 -> 0.49) across the entire inscribed tablet zone (v = 0..0.76), then taper to sword peak
    const peakT = smoothstep(v, 0.74, 1.0)
    const taperW = lerp(0.57, 0.49, v * 0.75) * (1 - 0.68 * peakT * peakT)
    const taperD = lerp(0.27, 0.22, v * 0.75) * (1 - 0.55 * peakT)
    const skewX = -0.12 * peakT * peakT
    const peakSlash = peakT * (-0.18 * cos(a))

    const sx = cos(a), sz = sin(a)
    // Flatten front face cleanly across the tablet recess while keeping thick craggy stone shoulders on left/right/back
    const frontFace = smoothstep(sz, 0.38, 0.74) * (1 - smoothstep(abs(sx), 0.72, 0.92))
    const crag = rockNoise3(sx * 2.1, v * 4.8, sz * 2.1, 19.7) * (1 - frontFace * 0.96)
    const notch = -0.055 * Math.exp(-pow((v - 0.72) / 0.07, 2)) * smoothstep(sx, 0.5, 0.92)

    let x = sx * (taperW + crag * 0.075 + notch) + skewX
    let y = lerp(0.32, 2.74, v) + peakSlash + crag * 0.032
    let z = sz * (taperD + crag * 0.055)
    if (frontFace > 0.01) {
      // Recess the monolith's front backing well behind the carved tablet plane so ZERO z-occlusion occurs!
      const recessedZ = lerp(0.185, 0.165, v)
      z = lerp(z, recessedZ, frontFace)
    }

    const ao = clamp(0.86 + 0.16 * v + crag * 0.20, 0.52, 1.16)
    return [x, y, z, graniteCol, ao, u * 2.4, v * 3.8]
  })
  stone.tri([-0.24, 2.72, 0.04], [-0.04, 2.58, 0.05], [-0.14, 2.66, -0.06], graniteCol, 1.08, 0.6)

  // Raised chiseled stone surround frame & brow framing the recessed calligraphy tablet on all 4 sides
  dressedBox(stone, 0, 2.15, 0.215, 0.88, 0.09, 0.09, 0, 0.022, graniteCol, 1.06)
  dressedBox(stone, 0, 0.42, 0.228, 0.92, 0.09, 0.095, 0, 0.022, plinthCol, 0.94)
  for (const sx of [-0.42, 0.42]) {
    dressedBox(stone, sx, 0.48, 0.218, 0.09, 1.69, 0.088, 0, 0.022, graniteCol, sx < 0 ? 1.12 : 0.88)
  }

  stone.bake(marker, m.cliff)
  trim.bake(marker, m.bronze)

  // Recessed carved front stone tablet sitting cleanly INSIDE the chiseled stone frame and IN FRONT of recessedZ!
  const faceGeo = new T.PlaneGeometry(0.76, 1.66, 8, 14)
  const fp = faceGeo.attributes.position
  for (let i = 0; i < fp.count; i++) {
    const lx = fp.getX(i), ly = fp.getY(i)
    const v = clamp((ly + 0.83) / 1.66, 0, 1)
    fp.setXYZ(i, lx, ly, lerp(0.242, 0.228, v))
  }
  faceGeo.computeVertexNormals()
  const tablet = mesh(marker, faceGeo, m.steleFace, 0, 1.32, 0)
  tablet.castShadow = true
  tablet.receiveShadow = true

  const crackMat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { time, awaken: { value: 0 } },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float time;
      uniform float awaken;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float c1 = abs(p.x + 0.64 - p.y * 0.22 - 0.05 * sin(p.y * 9.0));
        float c2 = abs(p.x - 0.60 + p.y * 0.28 + 0.04 * cos(p.y * 11.0));
        float line = exp(-c1 * 95.0) * smoothstep(-0.25, 0.82, p.y)
                   + exp(-c2 * 105.0) * smoothstep(-0.68, 0.42, p.y);
        float border = smoothstep(0.92, 0.66, abs(p.x)) * smoothstep(0.95, 0.72, abs(p.y));
        float pulse = (0.18 + 0.82 * awaken) * (0.85 + 0.15 * sin(time * 2.4 + p.y * 4.0));
        float alpha = line * border * pulse * 0.58;
        gl_FragColor = vec4(vec3(1.85, 1.18, 0.42) * alpha, alpha);
      }
    `
  })
  const crackPlane = mesh(marker, new T.PlaneGeometry(0.74, 1.62), crackMat, 0, 1.32, 0.248)
  crackPlane.renderOrder = 1

  return seconds => {
    const w = smoothstep(seconds, LANDING, LANDING + 2.5)
    crackMat.uniforms.awaken.value = w
    m.steleFace.emissiveIntensity = 0.34 + 1.12 * w + 0.10 * sin(seconds * 2.1)
  }
}

// TOP-TIER VFX 1: Volumetric Sunrise God-Rays (丁达尔破晓体积光柱) slanting through the Welcoming Pine & cliff edge!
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
        float beam = exp(-x * x * 4.2) * smoothstep(1.0, 0.30, x);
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

// TOP-TIER VFX 2: Real-Time Procedural Domain-Warped FBM Volumetric Cloud Sea (实时翻涌鎏金云海)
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
      varying vec3 tint;
      void main() {
        float t = clamp(age * 1.38 - (1.0 - position.y) * 0.25 - uv.y * 0.05, 0.0, 1.0);
        float radius = 0.28 + 3.25 * t * (2.0 - t);
        float a = atan(position.z, position.x) + 1.25 * t;
        vec3 pos = vec3(cos(a), 0.0, sin(a)) * length(position.xz) * radius;
        pos.y = 0.04 + (0.85 + 3.2 * position.y) * t * (1.75 - t);
        vec4 eye = modelViewMatrix * vec4(pos, 1.0);
        eye.x += (uv.x - 0.5) * 0.017;
        tint = color * 1.50 * (1.0 - uv.y) * sin(3.1415926 * t);
        gl_Position = projectionMatrix * eye;
      }
    `,
    fragmentShader: `
      varying vec3 tint;
      void main() { gl_FragColor = vec4(tint, 1.0); }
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

// TOP-TIER VFX 3: Delicate Foreground Golden Sunbeam Dust Motes & Distant Valley Spirit-Lights (破晓金尘与东荒流萤)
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
      // Drifting golden dust motes & pine pollen around the terrace, pine boughs, and stele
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
  const m = palette(random, time, gust)

  buildTerraceAndCliff(parent, m, random)
  const updateVeins = buildDipperVeins(parent, time)
  buildWelcomingPine(parent, m, random)
  const updateStele = buildSwordStele(parent, m, time)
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
    updateStele(seconds)
    updateGodRays(seconds)
    updateLanding(seconds)
    updateMotes(seconds)
    updateCranes(seconds)
  }
}
