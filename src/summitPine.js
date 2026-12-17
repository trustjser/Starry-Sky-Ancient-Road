import * as T from 'three'
import { createPineBarkPBR } from './summitTextures.js'

const { PI, sin, cos, abs } = Math
const { lerp, smoothstep } = T.MathUtils
const tau = 2 * PI
const vec = (...p) => new T.Vector3(...p)

// A needle fan stores coverage, sunlit tips and fibre brightness separately.
// Mipmaps integrate fine needles into the silhouette at long range.
function brush(random) {
  const n = 192
  const data = new Uint8Array(n*n*4)
  for (let i=0; i<130; i++) {
    const a = (random()-.5)*3.4
    const l = 42+random()*42
    const lean = .22*(random()-.5)
    const sx = 96+(random()-.5)*12
    const sy = 47+random()*28
    const value = 70+185*random()
    for(let j=0; j<130; j++){
      const t=j/130
      const x=sx+l*sin(a+lean*t)*t
      const y=sy+l*cos(a+lean*t)*t*(1.2+abs(sin(a))*.14)+10*t*t
      const b=Math.floor(x), c=Math.floor(y)
      if(b<0 || b>=n-1 || c<0 || c>=n-1)continue
      for(let dy=0; dy<2; dy++)for(let dx=0; dx<2; dx++){
        const k=4*((c+dy)*n+b+dx)
        const amount=(1-.74*t)*(1-abs(x-b-dx))*(1-abs(y-c-dy))
        data[k]=value
        data[k+1]=255*t*t
        data[k+3]=Math.min(255,data[k+3]+amount*230)
      }
    }
  }
  const tex=new T.DataTexture(data,n,n)
  tex.magFilter=T.LinearFilter
  tex.minFilter=T.LinearMipmapLinearFilter
  tex.generateMipmaps=tex.needsUpdate=true
  return tex
}

// The seed shoots sit in 3D whorls around twig tips. Their fine filaments
// follow the local wind; the base of each shoot remains fixed to the twig.
function needles(shoots,random,time,gust) {
  const g=new T.BufferGeometry()
  const positions=[],uv=[],shape=[],elements=[]
  // The arrival camera looks towards -Z throughout the final reveal.
  shoots.sort((a,b)=>a.p.z-b.p.z)
  for(const {p,size,lean,sun,seed} of shoots){
    const k=positions.length/3
    for(let j=0; j<4; j++){
      positions.push(p.x,p.y,p.z)
      uv.push(j%2,Math.floor(j/2))
      shape.push(size,lean,sun,seed)
    }
    elements.push(k,k+1,k+2,k+1,k+3,k+2)
  }
  g.setIndex(elements)
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setAttribute('shoot',new T.Float32BufferAttribute(shape,4))
  g.computeBoundingSphere()
  g.boundingSphere.radius+=.42
  const mat=new T.ShaderMaterial({
    uniforms:{atlas:{value:brush(random)},time,gust},
    transparent:true,depthWrite:false,
    vertexShader:`
      attribute vec4 shoot;
      uniform float time,gust;
      varying vec2 st;
      varying float sun,glint;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        float phase=1.56*time+position.x*1.84+position.z*2.+position.y;
        float wind=.065*sin(phase)+.044*sin(3.3*phase+shoot.w);
        wind+=gust*.32*sin(7.*time-length(position.xz));
        float a=shoot.y+wind;
        vec2 d=shoot.x*(uv-vec2(.5,.30))*vec2(1.,.88);
        p.xy+=mat2(cos(a),sin(a),-sin(a),cos(a))*d;
        st=uv;
        sun=shoot.z;
        glint=.86+.14*sin(phase+shoot.w);
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      uniform sampler2D atlas;
      varying vec2 st;
      varying float sun,glint;
      void main(){
        vec4 fibre=texture2D(atlas,st);
        float gap=1.-clamp(fibre.a,0.,1.);
        float cover=1.-gap*gap;
        float lift=smoothstep(.25,.95,st.y);
        float trans=smoothstep(.41,.98,sun)*lift;
        vec3 deep=vec3(.004,.022,.022);
        vec3 jade=vec3(.055,.186,.088);
        vec3 col=mix(deep,jade,sun*(.31+.69*lift))*(.56+fibre.r);
        col+=vec3(.88,.53,.12)*trans*glint*(.2+.85*fibre.g);
        gl_FragColor=vec4(col,cover);
      }`
  })
  const tree=new T.Mesh(g,mat)
  tree.name='苍松针簇'
  tree.renderOrder=1
  return tree
}

export function buildWelcomingPine(parent,random,time,gust) {
  const group=new T.Group()
  group.name='迎客古松'
  parent.add(group)
  const positions=[],uv=[],colors=[],indices=[],seams=[]
  const shoots=[]
  const tangent=vec(), side=vec(), across=vec(), p=vec()
  const bark=new T.Color()

  // Parallel-transported rings keep the fibres of the bark continuous
  // through elbows. Deep, twisting furrows split at the broad root flare.
  function limb(path,sides=8,steps=3,dry=false) {
    const backbone=new T.CatmullRomCurve3(path.map(v=>vec(...v)))
    const count=(path.length-1)*steps
    const width=path[0][3]
    const twist=random()*tau
    const length=backbone.getLength()
    const repeat=Math.max(1,Math.round(width*5.1))
    const furrows=Math.floor(sides*.23)
    across.set(0,0,1)
    for(let i=0;i<=count;i++){
      const t=i/count
      const h=t*(path.length-1)
      const k=Math.min(path.length-2,Math.floor(h))
      const radius=lerp(path[k][3],path[k+1][3],h-k)
      backbone.getPoint(t,p)
      backbone.getTangent(t,tangent)
      if(abs(across.dot(tangent))>.999)across.set(1,0,0)
      side.crossVectors(across,tangent).normalize()
      across.crossVectors(tangent,side)
      const first=positions.length/3
      for(let j=0;j<=sides;j++){
        const angle=j===sides?0:tau*j/sides
        const grain=twist+furrows*angle+sin(t*5.34+angle*2)+3.2*t
        const groove=sin(grain)*.11+cos(grain*2.03+angle)*.05+.085*sin(angle*3+t*9)
        const r=radius*(1+groove+.076*(random()-.5))
        const x=cos(angle)*r, z=sin(angle)*r
        const nx=x*side.x+z*across.x, ny=x*side.y+z*across.y, nz=x*side.z+z*across.z
        const idx=positions.length/3
        if(j===sides){
          // The two UVs on the wrap must share their position and normal.
          positions.push(positions[3*first],positions[3*first+1],positions[3*first+2])
          seams.push(first,idx)
        }else positions.push(p.x+nx,p.y+ny,p.z+nz)
        uv.push(j*repeat/sides+.053*sin(t*8+angle)+t*.32,t*length*.76)
        const moss=ny>.22*r && p.y<1.24
        bark.setHex(dry?0xffe6bc:moss?0x99ad69:0xdfcebf)
        const value=(.93+groove*2.4)*(.44+.66*smoothstep(p.y,-.1,1.35))*(dry?2.6:1)
        colors.push(bark.r*value,bark.g*value,bark.b*value)
        if(i<count && j<sides){
          const next=idx+sides+1
          indices.push(idx,idx+1,next,next,idx+1,next+1)
        }
      }
    }
  }

  const trunk=[
    [-4.18,-.46,-.57,.52],[-4.15,.36,-.56,.49],[-4.06,.66,-.54,.37],
    [-4.26,1.09,-.49,.287],[-4.19,1.51,-.53,.259],[-3.72,1.95,-.66,.209],
    [-3.56,2.22,-.75,.181],[-3.64,2.49,-.82,.165],[-3.32,2.79,-.92,.135],
    [-3.17,3.24,-.90,.112],[-3.28,3.49,-1,.086],[-3.12,3.77,-1.03,.054],
    [-2.79,3.91,-1.08,.021]
  ]
  limb(trunk,38,6)
  for(let i=0; i<10; i++){
    const a=i*tau/10+.21*random()
    const dx=cos(a),dz=sin(a)
    const r=.8+random()*.81
    const base=trunk[2]
    limb([base.slice(0,3).concat(.17+random()*.09),
      [-4.15+.46*dx,.53+.17*random(),-.56+.46*dz,.152],
      [-4.15+.69*dx-.16*dz,.39,-.56+.69*dz+.16*dx,.119],
      [-4.15+.86*r*dx,.06,-.56+.86*r*dz,.078],
      [-4.15+r*dx,-.55,-.56+r*dz,.02]],13,4)
  }

  // An uneven crown opens towards the sun. Each tuft terminates a woody
  // branch, with secondary shoots growing from the underside of the pad.
  function pad(origin,x,y,z,r) {
    const [sx,sy,sz]=origin
    limb([[sx,sy,sz,.055*r], [lerp(sx,x,.54),lerp(sy,y,.48)-.055,lerp(sz,z,.6),.031*r],
      [x,y,z,.009]],6,3)
    const tilt=(random()-.5)*.49
    const exposure=.68+.32*random()
    const sprigs=12+Math.round(r*16)
    for(let i=0;i<sprigs;i++){
      const a=i*2.39996, u=Math.sqrt((i+.45)/sprigs)
      const dx=r*u*cos(a), dz=r*u*sin(a)*.78
      const dy=r*(.49-.41*u*u)+tilt*dx+.165*(random()-.5)+.044*cos(9*a+3*x)
      const tip=vec(x+dx,y+dy,z+dz)
      const elbow=vec(x+.62*dx,y+.29*dy,z+.56*dz)
      limb([[x,y,z,.014], [...elbow.toArray(),.009],[...tip.toArray(),.003]],4,1)
      const light=smoothstep(.7-u*u*.42-.34*sin(a)*u+.2*dx+.08*random(),.06,.84)
      for(let j=0;j<3;j++){
        const center=tip.clone().lerp(elbow,j*.24)
        center.x+=(random()-.5)*.127
        center.y+=random()*.083-(j===2?.06:0)
        center.z+=(random()-.5)*.09
        shoots.push({p:center,size:(.163+.21*random())*(.8+r*.47),
          lean:-dx+1.28*(random()-.5),sun:light*exposure*(1-.19*j),seed:tau*random()})
      }
    }
  }

  function branch(fork,points,canopy) {
    const b=[trunk[fork].slice(0,3).concat(points[0][3]*1.28),...points]
    limb(b,13,4)
    for(const [id,...tip] of canopy)pad(b[id],...tip)
  }

  branch(3,[[-4.72,1.02,-.17,.14],[-5.13,1.19,-.13,.10],[-5.67,1.22,.07,.066],[-6.3,1.5,.23,.019]],[
    [1,-4.94,1.27,.22,.41],[2,-5.46,1.43,-.36,.55],[3,-5.74,1.43,.18,.65],[4,-6.53,1.56,.42,.71]])
  branch(4,[[-3.71,1.52,-.21,.131],[-3.19,1.68,.06,.099],[-2.78,1.61,.18,.064],[-2.24,1.79,.25,.045],[-1.9,1.86,.29,.016]],[
    [1,-3.83,1.68,.32,.33],[2,-3.27,1.89,-.22,.47],[2,-2.94,1.84,.37,.49],
    [3,-2.43,1.78,-.12,.39],[4,-2.14,1.91,.36,.53],[5,-1.74,1.96,.28,.37]])
  branch(5,[[-4.23,2.22,-.87,.097],[-4.76,2.24,-1.06,.079],[-5.31,2.46,-1.2,.043],[-5.88,2.58,-1.35,.017]],[
    [1,-4.32,2.36,-.71,.38],[2,-4.89,2.42,-1.34,.64],[3,-5.44,2.63,-.92,.63],[4,-6.02,2.67,-1.61,.72]])
  branch(6,[[-3.21,2.24,-1.21,.084],[-2.86,2.37,-1.51,.063],[-2.46,2.41,-1.64,.021]],[
    [1,-3.14,2.34,-1.41,.33],[2,-2.75,2.52,-1.59,.43],[3,-2.31,2.58,-1.69,.49]])
  branch(8,[[-3.77,2.88,-.70,.082],[-4.06,3.15,-.54,.057],[-4.62,3.26,-.47,.019]],[
    [1,-3.75,3.03,-.43,.38],[2,-4.29,3.24,-.32,.49],[3,-4.72,3.34,-.65,.57]])
  branch(9,[[-2.92,3.14,-.76,.063],[-2.51,3.2,-.54,.045],[-2.08,3.34,-.34,.017]],[
    [1,-2.84,3.25,-.56,.35],[2,-2.34,3.39,-.38,.47],[3,-1.98,3.47,-.65,.37]])
  branch(10,[[-3.62,3.68,-1.04,.052],[-4.13,3.78,-1.24,.026]],[
    [1,-3.73,3.81,-1.28,.34],[2,-4.21,3.92,-1.33,.42]])
  pad(trunk[11],-3.27,3.92,-.94,.49)
  pad(trunk[12],-2.84,4,-1.11,.53)
  pad(trunk[12],-2.39,4.02,-1.24,.31)

  // Bleached snags stand out against the shaded underside of the crown.
  limb([[-4.07,1.56,-.43,.084],[-4.33,1.87,-.1,.043],[-4.65,1.95,-.13,.024],[-4.77,2.12,-.15,.001]],8,3,true)
  limb([[-4.36,1.88,-.1,.026],[-4.42,2.07,-.12,.02],[-4.39,2.21,-.14,.001]],5,3,true)
  limb([[-3.6,2.37,-.78,.058],[-3.42,2.63,-.44,.031],[-3.17,2.67,-.36,.018],[-3.08,2.8,-.37,.001]],8,3,true)

  const g=new T.BufferGeometry()
  g.setIndex(indices)
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.computeVertexNormals()
  const normals=g.attributes.normal
  for(let i=0;i<seams.length;i+=2){
    const a=seams[i],b=seams[i+1]
    p.fromBufferAttribute(normals,a).add(side.fromBufferAttribute(normals,b)).normalize()
    normals.setXYZ(a,p.x,p.y,p.z)
    normals.setXYZ(b,p.x,p.y,p.z)
  }
  const wood=new T.Mesh(g,new T.MeshStandardMaterial({
    ...createPineBarkPBR(random),vertexColors:true,roughness:.91,
    normalScale:new T.Vector2(.51,.51)
  }))
  wood.name='盘根虬干'
  wood.castShadow=wood.receiveShadow=true
  group.add(wood,needles(shoots,random,time,gust))
}
