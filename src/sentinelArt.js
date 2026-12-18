import * as T from 'three'
import { mesh, texture, lightMat } from './scenery.js'

const clamp = T.MathUtils.clamp

// Painterly cosmic foundry reflection map (deep indigo moonlit sky + warm amber hearth below;
// zero harsh white rectangles so ancient cast bronze keeps heavy sculpted contrast).
function bronzeReflection() {
  const reflection = texture(512, (ctx, w) => {
    const g = ctx.createLinearGradient(0, 0, 0, 256)
    for (const [p, c] of [
      [0.00, '#0d1824'],
      [0.20, '#2e4a5e'],
      [0.36, '#507286'],
      [0.47, '#111822'],
      [0.52, '#06080d'],
      [0.64, '#5e3418'],
      [0.78, '#23130c'],
      [1.00, '#060506'],
    ]) g.addColorStop(p, c)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, 256)

    const blooms = [
      [118, 68, 92, 'rgba(170,214,236,0.34)'],
      [372, 56, 84, 'rgba(255,204,138,0.30)'],
      [256, 168, 114, 'rgba(255,136,48,0.34)'],
      [74, 178, 70, 'rgba(220,104,38,0.20)'],
    ]
    for (const [cx, cy, r, col] of blooms) {
      const rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, r)
      rg.addColorStop(0, col)
      rg.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = rg
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2)
    }
  }, 256)
  reflection.mapping = T.EquirectangularReflectionMapping
  return reflection
}

// Tileable organic ancient cast-bronze foundry map (matches src/ding.js forgeMaps aesthetic):
// R = hammered bronze micro-pits & casting wear
// G = sparse organic volcanic fissure veins (Voronoi/ridged hairline cracks — zero artificial grid!)
// B = mottled verdigris bronze oxidation patina
function bronzeFoundryMap() {
  const map = texture(256, (c, w) => {
    const img = c.createImageData(w, w)
    const d = img.data
    const hash = (x, y) => {
      const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
      return s - Math.floor(s)
    }
    const vnoise = (x, y, freq) => {
      const fx = x * freq, fy = y * freq
      const ix = Math.floor(fx), iy = Math.floor(fy)
      const tx = fx - ix, ty = fy - iy
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty)
      const wrap = n => ((n % freq) + freq) % freq
      const a = hash(wrap(ix), wrap(iy))
      const b = hash(wrap(ix + 1), wrap(iy))
      const e = hash(wrap(ix), wrap(iy + 1))
      const f = hash(wrap(ix + 1), wrap(iy + 1))
      return (a * (1 - sx) + b * sx) * (1 - sy) + (e * (1 - sx) + f * sx) * sy
    }
    // Pre-generate 12 tileable Voronoi cell centers for natural ancient cracked-bronze fissures
    const nCells = 12
    const pts = Array.from({ length: nCells }, (_, i) => [hash(i * 19.3, 7.1), hash(3.7, i * 29.7)])

    for (let y = 0; y < w; y++) {
      for (let x = 0; x < w; x++) {
        const u = x / w, v = y / w
        const fbm = vnoise(u, v, 4) * 0.46 + vnoise(u, v, 10) * 0.30 + vnoise(u, v, 24) * 0.24
        const pit = vnoise(u, v, 48) * 0.58 + hash(x, y) * 0.42
        const hammer = vnoise(u * 0.8, v * 2.4, 20)

        // Organic domain-warped Voronoi edge distance -> sparse irregular ancient volcanic cracks
        const wu = u + (vnoise(u, v, 6) - 0.5) * 0.085
        const wv = v + (vnoise(u + 0.37, v + 0.61, 6) - 0.5) * 0.085
        let d1 = 9, d2 = 9
        for (let i = 0; i < nCells; i++) {
          let dx = wu - pts[i][0]
          let dy = wv - pts[i][1]
          if (dx > 0.5) dx -= 1
          if (dx < -0.5) dx += 1
          if (dy > 0.5) dy -= 1
          if (dy < -0.5) dy += 1
          const dist = Math.hypot(dx, dy)
          if (dist < d1) { d2 = d1; d1 = dist } else if (dist < d2) { d2 = dist }
        }
        const edgeGap = d2 - d1
        const crack = clamp(1 - edgeGap / 0.022, 0, 1) ** 2.4
        const oxide = clamp((fbm - 0.44) * 1.85 + crack * 0.28, 0, 1)

        const idx = (y * w + x) * 4
        d[idx] = Math.round(clamp(pit * 0.62 + hammer * 0.38, 0, 1) * 255)
        d[idx + 1] = Math.round(crack * 255)
        d[idx + 2] = Math.round(oxide * 255)
        d[idx + 3] = 255
      }
    }
    c.putImageData(img, 0, 0)
  })
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.colorSpace = T.NoColorSpace
  return map
}

// Ancient Shang-Zhou cast bronze PBR + baked vertex cavity AO + organic foundry grain + sharp silhouette Fresnel rim.
export function temper(model) {
  const reflection = bronzeReflection()
  const foundryMap = bronzeFoundryMap()
  const sharedUniforms = {
    uPatina: { value: foundryMap },
    uTime: { value: 0 },
    uRage: { value: 0 },
    uCharge: { value: 0 },
    uImpact: { value: 0 },
  }

  const specs = [
    // [name, hexColor, metalness, roughness, envIntensity, rimScale, crackStrength]
    ['BossBronzeDark', 0x524840, 0.56, 0.52, 0.88, 1.00, 1.0],
    ['BossBronzeGilt', 0xdca452, 0.72, 0.34, 1.02, 0.62, 0.22],
    ['BossStoneRuins', 0x31363d, 0.10, 0.89, 0.52, 0.65, 0.55],
  ]

  for (const [name, color, metalness, roughness, envIntensity, rimScale, crackStrength] of specs) {
    const mats = model.materialLists?.[name] || (model.materials[name] ? [model.materials[name]] : [])
    for (const mat of mats) {
      mat.color.setHex(color)
      mat.metalness = metalness
      mat.roughness = roughness
      mat.vertexColors = true
      mat.envMap = reflection
      mat.envMapIntensity = envIntensity
      mat.onBeforeCompile = s => {
        s.uniforms.uPatina = sharedUniforms.uPatina
        s.uniforms.uTime = sharedUniforms.uTime
        s.uniforms.uRage = sharedUniforms.uRage
        s.uniforms.uCharge = sharedUniforms.uCharge
        s.uniforms.uImpact = sharedUniforms.uImpact
        s.uniforms.uRimScale = { value: rimScale }
        s.uniforms.uCrackStrength = { value: crackStrength }

        s.vertexShader = 'varying vec3 vObjPos; varying vec3 vObjNorm;\n' + s.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvObjPos = position;\nvObjNorm = normalize(normal);'
        )
        s.fragmentShader = `
          uniform sampler2D uPatina;
          uniform float uTime, uRage, uCharge, uImpact, uRimScale, uCrackStrength;
          varying vec3 vObjPos;
          varying vec3 vObjNorm;
          vec3 sampleTriplanar(vec3 p, vec3 n, float scale) {
            vec3 w = pow(abs(n) + vec3(1e-4), vec3(4.0));
            w /= (w.x + w.y + w.z);
            vec3 tx = texture2D(uPatina, p.zy * scale).rgb;
            vec3 ty = texture2D(uPatina, p.xz * scale).rgb;
            vec3 tz = texture2D(uPatina, p.xy * scale).rgb;
            return tx * w.x + ty * w.y + tz * w.z;
          }
        ` + s.fragmentShader.replace(
          '#include <roughnessmap_fragment>',
          `
          #include <roughnessmap_fragment>
          vec3 triFine = sampleTriplanar(vObjPos, vObjNorm, 0.52);
          vec3 triMacro = sampleTriplanar(vObjPos, vObjNorm, 0.16);
          float pit = triFine.r;
          float crack = triFine.g * uCrackStrength;
          float oxide = smoothstep(0.45, 0.90, triMacro.b * 0.72 + triFine.b * 0.28);

          // Cast-bronze hammered pits, dark ancient soot & subtle verdigris patina
          diffuseColor.rgb *= (0.76 + pit * 0.34) * (1.0 - 0.32 * crack);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.028, 0.088, 0.076), oxide * 0.52 * uCrackStrength);
          roughnessFactor = clamp(roughnessFactor + 0.24 * oxide + 0.18 * (pit - 0.5) + 0.14 * crack, 0.24, 0.96);
          `
        ).replace(
          '#include <emissivemap_fragment>',
          `
          #include <emissivemap_fragment>
          vec3 viewDirF = normalize(vViewPosition);
          vec3 normF = normalize(vNormal);
          float ndv = clamp(abs(dot(normF, viewDirF)), 0.0, 1.0);
          // Tight silhouette grazing Fresnel (kisses razor edges cleanly without washing flat faces)
          float fresnel = pow(1.0 - ndv, 3.6);

          vec3 calmRim = mix(vec3(0.22, 0.52, 0.58), vec3(0.95, 0.66, 0.24), clamp(vObjNorm.y * 0.5 + 0.5, 0.0, 1.0));
          vec3 wrathRim = vec3(2.1, 0.36, 0.05);
          vec3 rimCol = mix(calmRim, wrathRim, uRage);
          float rimBoost = (0.28 + 0.42 * uRage + 0.32 * uCharge + 0.85 * uImpact) * uRimScale;
          totalEmissiveRadiance += rimCol * fresnel * rimBoost;

          // Sparse organic volcanic magma hairline cracks radiating from core during Berserk / heavy charge
          float coreProximity = exp(-length(vObjPos - vec3(0.0, 0.55, 0.4)) * 0.42);
          float crackGlow = pow(clamp(crack, 0.0, 1.0), 1.55) * (0.06 * uCharge + 0.48 * uRage * (0.35 + 0.65 * coreProximity) + 0.32 * uImpact);
          float hearthWave = 0.78 + 0.22 * sin(uTime * 4.2 - vObjPos.y * 2.2);
          vec3 magmaCol = mix(vec3(1.25, 0.56, 0.10), vec3(2.4, 0.28, 0.04), uRage);
          totalEmissiveRadiance += magmaCol * crackGlow * hearthWave;
          `
        )
      }
      mat.needsUpdate = true
    }
  }

  model.fx = sharedUniforms
  return sharedUniforms
}

// Grand billowing ancient celestial battle-ribbons (混天残帛), abyssal mist shroud, & orbiting furnace ember vortex.
export function mantle(group) {
  const root = new T.Group()
  root.name = '镇天战帛与炉心星涡'
  group.add(root)

  const uniforms = {
    uTime: { value: 0 },
    uRage: { value: 0 },
    uCharge: { value: 0 },
    uStrike: { value: 0 },
    uFade: { value: 1 },
  }

  // 1. Twin Sweeping Ancient Celestial Obsidian-Crimson Battle Ribbons streaming far behind the shoulders
  for (const side of [-1, 1]) {
    const geo = new T.PlaneGeometry(1.85, 13.8, 10, 40)
    const pos = geo.attributes.position
    const uv = geo.attributes.uv
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      const y = pos.getY(i)
      const v = clamp(0.5 - y / 13.8, 0, 1) // 0 at shoulder mount, 1 at trailing wind-whipped tail
      const taper = 0.36 + 0.72 * Math.sin(Math.min(1, v * 1.15) * Math.PI)
      // Dramatic sweeping arch rising above shoulders then streaming wide & deep behind the flanks!
      const spreadX = side * (2.2 + 7.4 * Math.pow(v, 0.82) + 1.1 * Math.sin(v * 3.4))
      const liftY = 1.6 * Math.sin(Math.min(1, v * 2.2) * Math.PI * 0.5) - 6.2 * Math.pow(v, 1.35)
      const trailZ = -1.6 * v - 4.2 * Math.pow(v, 1.15)
      pos.setXYZ(i, spreadX + x * taper * 0.85, liftY + x * 0.32 * taper, trailZ + x * 0.20 * side)
      uv.setXY(i, clamp((x / 1.85) + 0.5, 0, 1), v)
    }
    const mat = new T.ShaderMaterial({
      uniforms: { ...uniforms, uSide: { value: side } },
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      vertexShader: `
        uniform float uTime, uRage, uCharge, uStrike, uSide;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 p = position;
          float t = uTime * (1.75 + 0.90 * uRage + 1.0 * uCharge);
          float pin = smoothstep(0.0, 0.16, uv.y);
          float amp = pin * (0.55 + 1.35 * uv.y + 0.60 * uCharge + 0.80 * uStrike);
          float wave1 = sin(uv.y * 6.2 - t * 2.1 + uSide * 1.2);
          float wave2 = cos(uv.y * 12.0 - t * 3.4 + uv.x * 2.2);
          p.z += (wave1 * 0.85 + wave2 * 0.26) * amp;
          p.x += uSide * (0.42 * wave1 + 0.65 * uCharge * uv.y) * pin;
          p.y += (0.36 * wave2 + 1.15 * uCharge * uv.y) * pin;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime, uRage, uCharge, uFade, uSide;
        varying vec2 vUv;
        void main() {
          float edge = abs(vUv.x - 0.5) * 2.0;
          float fray = sin(vUv.x * 32.0 + uSide * 2.0) * 0.085 + sin(vUv.x * 78.0) * 0.04;
          float tailFade = 1.0 - smoothstep(0.58 + fray, 0.98 + fray, vUv.y);
          float rootFade = smoothstep(0.0, 0.10, vUv.y);
          float sideMask = 1.0 - smoothstep(0.84, 1.0, edge);

          // Deep ceremonial obsidian-crimson silk + antique burnished-gold border embroidery + ember qi wisps
          vec3 clothCol = mix(vec3(0.055, 0.062, 0.085), vec3(0.22, 0.035, 0.02), uRage);
          float borderBand = smoothstep(0.70, 0.82, edge) * (1.0 - smoothstep(0.87, 0.96, edge));
          float qiWave = 0.5 + 0.5 * sin(vUv.y * 24.0 - uTime * 3.0);
          float innerScroll = smoothstep(0.82, 0.98, sin(vUv.y * 18.0 + sin(vUv.x * 10.0) * 1.4));
          vec3 goldCol = mix(vec3(1.10, 0.72, 0.24), vec3(2.2, 0.42, 0.08), uRage);
          vec3 qiCol = mix(vec3(0.92, 0.64, 0.22), vec3(2.5, 0.34, 0.05), uRage);

          vec3 col = clothCol;
          col = mix(col, goldCol * (0.85 + 0.45 * uCharge), borderBand * 0.90);
          col += qiCol * innerScroll * (0.18 + 0.36 * qiWave + 0.65 * uCharge) * (1.0 - edge);

          float alpha = rootFade * tailFade * sideMask * (0.62 + 0.26 * borderBand) * uFade;
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    })
    mesh(root, geo, mat, side * 1.75, 2.75, -2.35)
  }

  // 2. Swirling Abyssal Mist & Ember Shroud beneath the shattered war-skirt
  const shroudGeo = new T.PlaneGeometry(17, 9.0, 1, 1)
  const shroudMat = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime, uRage, uCharge, uFade;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - vec2(0.5, 0.46)) * vec2(2.0, 2.1);
        float r = length(p);
        float ang = atan(p.y, p.x);
        float swirl = sin(ang * 3.0 - uTime * (1.1 + uRage * 0.8) + r * 5.0);
        float wisps = 0.5 + 0.5 * sin(p.x * 6.0 + swirl * 1.4 - uTime * 1.3) * cos(p.y * 4.8 - uTime * 1.8);
        float mask = exp(-r * r * 2.5) * smoothstep(1.0, 0.14, r) * (0.42 + 0.58 * wisps);
        vec3 base = mix(vec3(0.12, 0.30, 0.38), vec3(0.92, 0.18, 0.04), uRage);
        vec3 hot = mix(vec3(0.95, 0.55, 0.16), vec3(1.75, 0.34, 0.05), uRage);
        vec3 col = mix(base, hot, wisps * (0.40 + 0.55 * uCharge));
        gl_FragColor = vec4(col * (0.24 + 0.34 * uCharge + 0.24 * uRage), mask * uFade);
      }
    `,
  })
  const shroud = mesh(root, shroudGeo, shroudMat, 0, -5.8, -2.0)

  // 3. Orbiting Furnace & StarSeal Energy Spark Vortex
  const nSparks = 130
  const spGeo = new T.BufferGeometry()
  const seeds = Float32Array.from({ length: nSparks * 3 }, (_, idx) => {
    const i = Math.floor(idx / 3)
    const c = idx % 3
    if (c === 0) return (i / nSparks) * Math.PI * 2
    if (c === 1) return ((Math.sin(i * 41.7) * 43758.5) % 1 + 1) % 1
    return ((Math.sin(i * 93.3 + 7.1) * 23561.3) % 1 + 1) % 1
  })
  spGeo.setAttribute('position', new T.BufferAttribute(seeds, 3))
  const vortexMat = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `
      uniform float uTime, uRage, uCharge, uStrike;
      varying float vHeat, vAlpha;
      void main() {
        float a0 = position.x;
        float h = fract(position.y + uTime * (0.13 + 0.18 * position.z + 0.25 * uRage));
        float ang = a0 + uTime * (0.72 + 1.3 * position.z + 0.85 * uRage) + h * 4.0;
        float pull = 1.0 - 0.36 * uCharge + 0.42 * uStrike;
        float radius = (2.1 + 4.8 * position.z) * (0.62 + 0.58 * sin(h * 3.14159)) * pull;
        vec3 p = vec3(cos(ang) * radius, (h - 0.52) * 11.4, sin(ang) * radius * 0.58 - 0.8);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp((125.0 + 90.0 * uCharge) / max(1.0, -mv.z), 1.5, 8.5);
        vHeat = position.z;
        vAlpha = sin(h * 3.14159) * (0.40 + 0.55 * uCharge + 0.35 * uRage);
      }
    `,
    fragmentShader: `
      uniform float uRage, uFade;
      varying float vHeat, vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float g = max(0.0, 1.0 - d);
        vec3 calm = mix(vec3(0.32, 0.94, 0.82), vec3(1.45, 0.84, 0.24), vHeat);
        vec3 wrath = mix(vec3(2.1, 0.38, 0.05), vec3(2.7, 0.88, 0.22), vHeat);
        gl_FragColor = vec4(mix(calm, wrath, uRage), g * g * vAlpha * uFade);
      }
    `,
  })
  const vortex = new T.Points(spGeo, vortexMat)
  vortex.frustumCulled = false
  root.add(vortex)

  return (t, rage, charge, strike, fall, rise) => {
    uniforms.uTime.value = t
    uniforms.uRage.value = +rage
    uniforms.uCharge.value = charge
    uniforms.uStrike.value = strike
    uniforms.uFade.value = (1 - fall) * (1 - 0.35 * rise)
    shroud.position.y = -5.8 - 1.2 * rise
  }
}

// Broken columns recede into the mist. Shared geometry keeps the arena to two draws.
export function ruins(scene) {
  const basalt = texture(256, (c, w) => {
    c.fillStyle = '#544d48'
    c.fillRect(0, 0, w, w)
    for (let i = 0; i < 6500; i++) {
      c.fillStyle = i % 2 ? '#16151650' : '#9888772a'
      c.fillRect(Math.random() * w, Math.random() * w, 1 + Math.random() * 4, Math.random() * 13)
    }
    c.fillStyle = '#121216'
    for (let y = 0; y < w; y += 32) c.fillRect(0, y, w, 1)
    for (let x = 0; x < w; x += 32) c.fillRect(x, 0, 2, w)
  })
  basalt.wrapT = T.RepeatWrapping
  basalt.repeat.y = 3
  const stone = new T.MeshStandardMaterial({ map: basalt, bumpMap: basalt, bumpScale: .65, roughness: .94, flatShading: true })
  const shafts = new T.InstancedMesh(new T.CylinderGeometry(.84, 1, 1, 8), stone, 72)
  const block = new T.Object3D()
  for (let i = 0; i < 24; i++) {
    const side = i % 2 ? 1 : -1, d = Math.floor(i / 2)
    const x = side * (12 + d * 2.8 + Math.sin(i * 72) * 4), z = -19 - d * 5.2
    const top = -7 + Math.sin(i * 45) * 8 + d * .95
    for (let j = 0; j < 3; j++) {
      block.position.set(x, top + [-21, 0, -1.4][j], z)
      block.scale.set(1, 1, 1).multiplyScalar(j === 0 ? 1.8 : 2.1)
      block.scale.y = j === 0 ? 42 : .54
      block.rotation.set(0, i, .025 * Math.sin(i * 7))
      block.updateMatrix()
      shafts.setMatrixAt(3 * i + j, block.matrix)
    }
  }
  scene.add(shafts)
  const dust = new T.BufferGeometry()
  const data = Float32Array.from({ length: 1350 * 3 }, () => Math.random())
  dust.setAttribute('position', new T.BufferAttribute(data, 3))
  const embers = new T.Points(dust, new T.ShaderMaterial({
    uniforms: { time: { value: 0 }, rage: { value: 0 } },
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: `
      uniform float time;
      varying float brightness;
      void main(){
        vec3 p=position;
        p.y=fract(p.y+time*(.025+.054*p.z));
        p.x+=.035*sin(time+p.z*100.)+.05*p.y;
        vec4 v=modelViewMatrix*vec4((p.x-.5)*80.,p.y*39.-17.,-p.z*52.,1.);
        gl_Position=projectionMatrix*v;
        gl_PointSize=clamp(83./-v.z,1.,5.);
        brightness=sin(p.y*3.14159)*(.54+.46*sin(time*3.+position.x*221.));
      }`,
    fragmentShader: `
      uniform float rage;
      varying float brightness;
      void main(){
        float f=max(0.,1.-length(gl_PointCoord-.5)*2.);
        gl_FragColor=vec4(mix(vec3(.86,.57,.26),vec3(3.,.48,.06),rage),brightness*f*f);
      }`
  }))
  embers.frustumCulled = false
  scene.add(embers)
  return (t, rage) => {
    embers.material.uniforms.time.value = t
    embers.material.uniforms.rage.value = +rage
  }
}

// Curved, tapered edge with a fading wake, aligned with the damaging plane.
export function bladeWave() {
  const root = new T.Group()
  const path = new T.PlaneGeometry(1, 1, 32, 8)
  const pos = path.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const u = 2 * pos.getX(i), v = pos.getY(i) + .5
    const tongue = .88 + .14 * Math.sin(u * 12) + .08 * Math.sin(u * 37)
    pos.setXYZ(i, u * (1.1 + .25 * v), (.15 + 1.12 * v * tongue) * (1 - u * u), -u * u * .28 - v * 3.1)
  }
  const mat = lightMat(null, 0xff9131)
  mat.onBeforeCompile = s => {
    s.vertexShader = 'varying vec2 trail;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntrail=uv;')
    s.fragmentShader = 'varying vec2 trail;\n' + s.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float edge=exp(-trail.y*22.);
      float filaments=sin(67.*trail.x+sin(trail.y*6.+trail.x*11.)*3.);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.88,.06,.008),smoothstep(0.,.65,trail.y));
      diffuseColor.rgb+=vec3(4.,2.,.85)*edge;
      diffuseColor.a*=.76+.24*filaments;
      diffuseColor.a*=pow(max(0.,1.-trail.y),1.3)*(1.-pow(abs(trail.x*2.-1.),6.));
    `)
  }
  mat.forceSinglePass = true
  mesh(root, path, mat)
  const spine = mesh(root, new T.OctahedronGeometry(1), new T.MeshBasicMaterial())
  spine.scale.set(1, .056, .15)
  return {
    root, update(o) {
      root.rotation.set(0, 0, o.angle)
      root.scale.setScalar(Math.min(1, .15 + o.age * 2.6))
      mat.color.setHex(o.rage ? 0xff2406 : 0xff8c26).multiplyScalar(2.1)
      spine.material.color.setHex(o.rage ? 0xff5a22 : 0xffd07c).multiplyScalar(3)
    }
  }
}
