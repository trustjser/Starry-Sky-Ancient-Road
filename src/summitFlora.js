import * as T from 'three'

const { sin, cos, PI } = Math
const tau = 2 * PI
const goldenAngle = 2.39996323

// A shared displacement field keeps the leaves attached to the stems, including
// the shadow pass. The landing gust travels out from the centre of the terrace.
function wind(material, time, gust) {
  material.onBeforeCompile = shader => {
    shader.uniforms.floraTime = time
    shader.uniforms.landingGust = gust
    shader.vertexShader = `
      uniform float floraTime, landingGust;
      attribute float flex;
    ` + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      float radius = length(position.xz);
      float phase = 1.85*floraTime + dot(position.xz, vec2(1.53,-.81));
      float wave = landingGust * (.39+.13*cos(6.8*floraTime-2.35*radius));
      vec2 breeze = vec2(-.094+.082*sin(phase)+.042*sin(phase*2.13), .075*sin(phase*.9));
      transformed.xz += flex * (breeze + wave*position.xz/max(radius,.01));
      transformed.y -= flex * (.33*wave + dot(breeze,breeze));
    `)
    if (material.isMeshLambertMaterial) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        // Transmitted light through leaf tips and the silk of the seed heads.
        vec3 source = normalize(mat3(viewMatrix)*vec3(2.2,4.4,-10.5));
        float through = smoothstep(.4,1.,dot(source,-normalize(vViewPosition)));
        outgoingLight += diffuseColor.rgb * vec3(.88,.65,.34) * through;
        #include <opaque_fragment>
      `)
    }
  }
  return material
}

// Each tuft occupies its own patch of rock. Work in units of plant height so
// the leaf curvature, taper and stiffness scale together across the cliff.
export function buildFlora(parent, random, time, gust, sites) {
  if (!sites.length) return
  const positions = [], colors = [], flex = [], indices = []
  const color = new T.Color()
  let site

  function vertex(x,y,z,tint,light) {
    const s=site.size
    positions.push(site.x+x*s,site.y+y*s,site.z+z*s)
    color.setHex(tint)
    colors.push(light*color.r,light*color.g,light*color.b)
    flex.push(s*Math.max(0,y)**1.6)
  }

  // Sweep two edges with independent exposure to suggest the fold of a blade.
  function blade(curve, steps, angle, width, tint, end, twist=0) {
    const start=flex.length
    for(let j=0;j<=steps;j++){
      const u=j/steps
      const [x,y,z]=curve(u)
      const w=width*(.45+.68*sin(PI*u))*(1-.95*u*u)
      const sx=cos(angle+twist*u)*w, sz=sin(angle+twist*u)*w
      const shade=(.24+.76*Math.min(1,Math.max(0,y)*1.42))*(.74+.32*u)
      const tone=j===steps?end:tint
      vertex(x+sx,y,z+sz,tone,shade)
      vertex(x-sx,y,z-sz,tone,shade*.66)
      if (j===0) continue
      const k=start+2*j
      indices.push(k-2,k-1,k,k,k-1,k+1)
    }
  }

  // Short tapered leaflets used in opposite pairs along the fern rachis.
  function leaflet(x,y,z, dx,dy,dz, w,tint,end,shade) {
    const k=flex.length
    const scale=w/Math.max(.001,Math.hypot(dx,dz))
    const cx=x+dx*.45, cy=y+dy*.55+w*.67, cz=z+dz*.45
    vertex(x,y,z,tint,shade*.56)
    vertex(cx+dz*scale,cy,cz-dx*scale,tint,shade*.88)
    vertex(cx-dz*scale,cy-w*.32,cz+dx*scale,tint,shade)
    vertex(x+dx,y+dy,z+dz,end,shade)
    indices.push(k,k+1,k+2,k+2,k+1,k+3)
  }

  function fern(a) {
    const x=cos(a), z=sin(a)
    const reach=.52+.5*random(), height=.47+.44*random()
    const axis=u=>[x*reach*u*u, height*u*(2.15-1.46*u)-.052, z*reach*u*u]
    blade(axis,8,a+PI/2,.022,0x488373,0xb0c76b)
    for(let i=0;i<7;i++){
      const u=.28+i*.105
      const [px,py,pz]=axis(u)
      const length=.072+.135*sin(PI*u)
      for(const sign of [-1,1]){
        const l=sign*length*(.74+.33*random())
        leaflet(px,py,pz,x*.08-z*l,.09-.105*u,z*.08+x*l,
          .031-.012*u,0x286453,0x99bc6b,.45+.57*u)
      }
    }
  }

  function stalk(a, bloom, petals) {
    const reach=.27+.42*random(), h=.73+.30*random()
    const x=cos(a)*reach, z=sin(a)*reach
    const axis=u=>[x*u*u-.17*u,h*u-.06,z*u*u]
    blade(axis,6,0,.018,0x799152,0xffdc8b)
    if(bloom){
      const [px,py,pz]=axis(1)
      for(let i=0;i<5;i++){
        const b=a+i*tau/5
        leaflet(px,py,pz,.089*cos(b),.04+.034*sin(b),.089*sin(b),.034,petals,0xffeccc,1.22)
      }
      leaflet(px,py,pz,.011,.048,.008,.025,0xe98d23,0xffda6e,1.6)
    }else{
      for(let i=0;i<15;i++){
        const u=.69+.019*i, b=a+i*goldenAngle
        const r=.047*(1-i/20)
        leaflet(...axis(u),cos(b)*r+.081*x-.012,.089+.04*random(),sin(b)*r+.081*z,
          .016,0xca9950,0xffeac0,1.36)
      }
    }
  }

  for(const patch of sites){
    site=patch
    const yaw=tau*random()
    const lush=sin(site.x*3.83-site.z*2.46)+.63*cos(site.z*4.12)>.7
    const pick=random()
    const count=Math.floor(10+8*random())
    for(let i=0;i<count;i++){
      const a=yaw+i*goldenAngle
      const spread=random()
      const reach=.12+.72*spread
      const h=(.59+.49*random())*(1-.45*spread)
      const x=cos(a)*reach,z=sin(a)*reach
      const tint=pick<.14?0x879047:random()<.52?0x397760:0x4e8356
      const tip=random()<.23?0xd3c16c:0x8eb875
      blade(u=>{
        const r=.08+.32*u+.6*u*u
        return [x*r-.13*u,h*u*(1.51-.51*u)-.21*spread*u**3-.082,z*r]
      },4,a+PI/2,.022+.038*random(),tint,tip,.77*sin(a))
    }
    if(lush && site.size>.17){
      for(let i=0;i<4;i++)fern(yaw+i*goldenAngle)
    }else if(pick<.26 && site.size>.15){
      const petals=random()<.55?0xd64436:0xfff1c9
      const n=2+Math.floor(3*random())
      for(let i=0;i<n;i++)stalk(yaw+i*goldenAngle,pick>.14,petals)
    }
  }

  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geometry.setAttribute('flex',new T.Float32BufferAttribute(flex,1))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const leaves=new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true})
  const plants=new T.Mesh(geometry,wind(leaves,time,gust))
  const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,side:T.DoubleSide})
  plants.customDepthMaterial=wind(depth,time,gust)
  plants.name='山蕨与芒草'
  parent.add(plants)
}
