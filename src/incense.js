import * as T from 'three'

const {sin,cos,PI,exp}=Math
const tau=PI*2
const smooth=T.MathUtils.smoothstep
const fract=x=>x-Math.floor(x)
const hash=i=>fract(sin(i*71.53+31)*74582.32)
const add={
  transparent:true,blending:T.AdditiveBlending,depthWrite:false,
  side:T.DoubleSide,forceSinglePass:true
}

// Every strand follows its own space curve. Work in the plane of the
// camera at each sample to avoid a folding, edge-on sheet at the bends.
function strands(root,count,steps) {
  const g=new T.BufferGeometry()
  const n=count*2*(steps+1)
  function field(name,width) {
    const b=new T.BufferAttribute(new Float32Array(n*width),width).setUsage(T.DynamicDrawUsage)
    g.setAttribute(name,b)
    return b
  }
  const pos=field('position',3), axis=field('along',3), color=field('radiance',3), edge=field('sideWidth',1)
  const indices=[]
  for(let k=0;k<count;k++)for(let j=0;j<steps;j++){
    const a=2*(k*(steps+1)+j)
    indices.push(a,a+1,a+2,a+1,a+3,a+2)
  }
  g.setIndex(indices)
  const material=new T.ShaderMaterial({
    ...add,
    uniforms:{viewport:{value:1}},
    vertexShader:`
      uniform float viewport;
      attribute vec3 along, radiance;
      attribute float sideWidth;
      centroid varying float crossway;
      centroid varying vec3 ink;
      void main(){
        vec3 p=(modelViewMatrix*vec4(position,1.)).xyz;
        vec3 dp=mat3(modelViewMatrix)*along;
        vec2 v=dp.xy*(-p.z)+p.xy*dp.z;
        vec2 normal2=vec2(-v.y,v.x)*inversesqrt(max(dot(v,v),1.e-9));
        float pixel=max(1.e-6,-p.z*2./(viewport*projectionMatrix[1][1]));
        float w=max(abs(sideWidth),1.35*pixel);
        crossway=sign(sideWidth);
        ink=radiance*(abs(sideWidth)/w);
        p.xy+=normal2*w*crossway;
        gl_Position=projectionMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      centroid varying float crossway;
      centroid varying vec3 ink;
      void main(){
        float x=clamp(crossway,-1.,1.);
        float core=exp(-7.5*x*x);
        gl_FragColor=vec4(clamp(ink,0.,4.),core);
      }`
  })
  const lines=new T.Mesh(g,material)
  root.add(lines)
  lines.frustumCulled=false
  lines.onBeforeRender=r=>{material.uniforms.viewport.value=r.getRenderTarget()?.height||r.domElement.height}
  const prev=new T.Vector3(),next=new T.Vector3()
  return {
    put(k,j,x,y,z,w,tint,brightness) {
      const a=2*(k*(steps+1)+j)
      for (let i=a;i<=a+1;i++){
        pos.setXYZ(i,x,y,z)
        color.setXYZ(i,tint.r*brightness,tint.g*brightness,tint.b*brightness)
      }
      edge.setX(a,-w)
      edge.setX(a+1,w)
    },
    commit() {
      for(let k=0;k<count;k++)for(let j=0;j<=steps;j++){
        const i=2*(k*(steps+1)+j)
        prev.fromBufferAttribute(pos,j===0?i:i-2)
        next.fromBufferAttribute(pos,j===steps?i:i+2).sub(prev)
        axis.setXYZ(i,next.x,next.y,next.z)
        axis.setXYZ(i+1,next.x,next.y,next.z)
      }
      pos.needsUpdate=axis.needsUpdate=edge.needsUpdate=color.needsUpdate=true
    }
  }
}

// Point diameter is expressed in scene units and filtered down to the last
// visible pixel. Only the largest sparks get a diffraction cross.
function cinders(root,count) {
  const g=new T.BufferGeometry()
  const pos=new T.BufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage)
  const ink=new T.BufferAttribute(new Float32Array(count*4),4).setUsage(T.DynamicDrawUsage)
  g.setAttribute('position',pos)
  g.setAttribute('spark',ink)
  const material=new T.ShaderMaterial({
    ...add,
    uniforms:{viewport:{value:1}},
    vertexShader:`
      uniform float viewport;
      attribute vec4 spark;
      varying vec3 intensity;
      varying float glint;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        float s=spark.a*viewport*projectionMatrix[1][1]/max(2.,-2.*p.z);
        gl_PointSize=clamp(s,1.6,28.);
        gl_Position=projectionMatrix*p;
        intensity=spark.rgb*min(1.,s/1.6);
        glint=smoothstep(5.,13.,s);
      }`,
    fragmentShader:`
      varying vec3 intensity;
      varying float glint;
      void main(){
        vec2 p=abs(gl_PointCoord-.5)*2.;
        float r=dot(p,p);
        float star=exp(-p.x*22.-p.y*3.)+exp(-p.y*29.-p.x*2.);
        gl_FragColor=vec4(min(intensity,vec3(5.)),(.94*exp(-9.*r)+glint*star*.54)*(1.-smoothstep(.65,1.,r)));
      }`
  })
  const points=new T.Points(g,material)
  root.add(points)
  points.frustumCulled=false
  points.onBeforeRender=r=>{material.uniforms.viewport.value=r.getRenderTarget()?.height||r.domElement.height}
  return {
    put(i,x,y,z,tint,v,size){
      pos.setXYZ(i,x,y,z)
      ink.setXYZW(i,tint.r*v,tint.g*v,tint.b*v,size)
    },
    commit(){pos.needsUpdate=ink.needsUpdate=true}
  }
}

// The inscriptions peel into five currents. At the rim the currents shed
// their individual colours into gold and spiral around the rising tripod.
export function createIncense(root,tablets) {
  const threads=9, steps=108, coils=13
  const flow=strands(root,tablets.length*threads+coils,steps)
  const drift=436,embers=1980
  const dust=cinders(root,drift*tablets.length+embers)
  const warm=new T.Color(1,.44,.075), pearl=new T.Color(1,.76,.34)
  const glow=new T.Color()
  const cursors=Array.from({length:drift*tablets.length+embers},(_,i)=>[
    hash(i),hash(i+731),hash(i+2691),hash(i+4771),hash(i+6179)
  ])
  // All filaments and their accompanying sparks sample exactly the same
  // centreline, including the curved ascent off the tablet face.
  const field=new T.Vector3()
  function path(stone,u,t,h,v,w) {
    const {x,y,z}=stone.source
    const a=stone.angle
    const arch=sin(PI*u)
    const b=1-u
    const twist=1.8*u+.25*sin(2.3*t+u*3+a)
    const radial=1.06+.32*sin(u*3+a)
    const rot=a+twist
    const near=u*u
    const far=1-near
    const lateral=arch*(.84*sin(a*8-u*4+t*.93)+1.65*w)
    const xz=radial*near
    // Stay outside the silhouette until the current dips below the bowl.
    return field.set(x*far+sin(rot)*xz+lateral*cos(a),
      y*b*b+(1.35+.26*sin(a+t*1.23)+v)*arch+(.14+h)*near+.14*sin(8*u+a-t*1.8)*arch,
      z*far+cos(rot)*xz-lateral*sin(a))
  }

  return (t,p,h)=>{
    const align=smooth(p,.32,.68), rise=smooth(p,.65,.92)
    const depart=1-smooth(p,.85,1)
    const gather=align*depart
    const height=Math.min(8,Math.max(0,h-1.32))
    tablets.forEach((stone,i)=>{
      const bloom=smooth(p,.12+i*.032,.5+i*.036)
      const lit=smooth(p,.045+i*.027,.21+i*.027)*depart
      const hue=stone.tint
      for(let k=0;k<threads;k++){
        const key=i*threads+k
        const phase=k*2.4+t*.91+i
        for(let j=0;j<=steps;j++) {
          const u=j/steps
          const angle=phase-6*u
          const spread=k<2?.014:.06+.022*k
          const {x,y,z}=path(stone,u,t,height,spread*cos(angle),spread*sin(angle))
          const envelope=smooth(u,0,.075)*(1-smooth(u,.93,1))*
            (1-smooth(u,bloom-.14,bloom+.02))*lit
          const v=.52+.48*sin(12*u-3*t+phase)
          const w=k===0?.37:k===1?.042:.009+.019*v
          const a=k===0?.22:k===1?1.12:.51
          glow.copy(hue).lerp(warm,smooth(u,.52,.98))
          flow.put(key,j,x,y,z,w*(.55+.55*sin(u*PI)),glow,envelope*a*(.36+.64*v))
        }
      }
      for(let j=0;j<drift;j++){
        const id=i*drift+j
        const [a,b,c,d,e]=cursors[id]
        const u=fract(a+t*(.18+b*.21))
        const swirl=c*tau+t*1.6-u*4
        const wide=.08+d*d*.61
        const {x,y,z}=path(stone,u,t,height,wide*cos(swirl),wide*sin(swirl))
        const fade=(1-smooth(u,bloom-.09,bloom+.015))*lit*sin(PI*u)
        glow.copy(hue).lerp(pearl,smooth(u,.48,.99))
        dust.put(id,x,y,z,glow,fade*(.32+3.65*e**3),.032+.088*e**6)
      }
    })

    for(let i=0;i<coils;i++){
      const r=i%3,phase=2.4*i
      const length=2.6+1.1*sin(i*4)
      for(let j=0;j<=steps;j++){
        const u=j/steps
        const a=phase-length*u-t*(.4+.11*r)
        const w=u*(1-u)*4
        const radius=.54+u*(1.25+1.31*(1-align))+.11*sin(3*a+t)+.075*r
        const y=.05+(height+.6)*(.5+.44*sin(phase-u*2.3+t*.75))*(1-u*.84)+.07*sin(2*a)
        const alpha=(.26+.74*gather)*w*w*depart
        flow.put(tablets.length*threads+i,j,sin(a)*radius,Math.max(.026,y),cos(a)*radius,
          i<3?.16:.016+.019*w,i%2?pearl:warm,alpha*(i<3?.26:1.27))
      }
    }
    for(let i=0;i<embers;i++){
      const id=i+drift*tablets.length
      const [a,b,c,d,e]=cursors[id]
      const u=fract(a+t*(.08+.26*b)+rise*.59)
      const theta=c*tau+.33*t+u*(.8+1.26*align)
      const radius=.39+d*(3.97-(2.28*align))+.15*sin(8*u+e*6)
      const y=.034+u*u*(.49+align*.93+rise*10)*(.55+b)
      const brightness=(.42+2.66*e**3)*(.19+.81*align)*sin(u*PI)*(.62+.38*cos(t*4+a*124))
      dust.put(id,sin(theta)*radius,y,cos(theta)*radius,i%3===0?pearl:warm,brightness,.024+.113*e**5)
    }
    dust.commit()
    flow.commit()
  }
}
