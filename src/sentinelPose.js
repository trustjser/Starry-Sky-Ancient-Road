import { MathUtils, Quaternion, Vector3 } from 'three'
import { MELEE_CONTACT, MELEE_REACH } from './sentinel.js'

const { smoothstep:smooth, clamp } = MathUtils
const shoulder=new Vector3(), elbow=new Vector3(), wrist=new Vector3()
const target=new Vector3(), axis=new Vector3(), pole=new Vector3()
const local=new Vector3(), rotation=new Quaternion()

// Aim a bone at a world-space point while preserving the GLB's authored twist.
// The animator restores all three rotations from the bind pose on every frame.
function aim(bone,childOffset,point,weight) {
  bone.parent.worldToLocal(local.copy(point)).sub(bone.position).normalize()
  axis.copy(childOffset).normalize().applyQuaternion(bone.quaternion)
  rotation.setFromUnitVectors(axis,local).multiply(bone.quaternion)
  bone.quaternion.slerp(rotation,weight)
}

export function meleePose(model,m) {
  if(!m || m.phase==='windup')return
  const ready=m.phase==='rush', returning=m.phase==='recover'
  const weight=ready?smooth(m.u,.15,1):returning?1-smooth(m.u,0,.85):1
  if(!weight)return
  const sweep=m.move===0, left=sweep && m.side>0
  const {nodes}=model
  const upper=left?nodes.ArmUpperL:nodes.ArmUpperR
  const fore=left?nodes.ForearmUpperL:nodes.ForearmUpperR
  const weapon=left?nodes.WeaponGe:nodes.WeaponHalberd
  const edge=left?nodes.GeMoltenEdge:nodes.HalberdMoltenEdge
  if(!upper || !fore || !weapon || !edge?.geometry)return
  if(!edge.geometry.boundingSphere)edge.geometry.computeBoundingSphere()
  const blade=edge.geometry.boundingSphere.center
  const reach=MELEE_REACH[m.move]
  const u=m.contact==='parry' ? MELEE_CONTACT-.28*smooth(m.contactAge,0,.19) :
    ready?0:returning?1:m.u
  const cut=2*smooth(u,MELEE_CONTACT-.36,MELEE_CONTACT+.36)-1
  // The cut follows the same curved plane as the travelling edge. During
  // the approach, draw the weapon up alongside the advancing torso.
  const scale=weapon.getWorldScale(axis).x
  const lead=Math.min(0,model.root.parent.position.z+5.15)
  const tip=cut*reach
  target.set(m.aimX+(sweep?tip*m.side:0),m.aimY-(sweep?0:tip)+Math.max(0,-cut)*(sweep?1:3),
    lead+reach*(Math.sqrt(1.44-cut*cut)-1.2))
  wrist.set(sweep?-.79*m.side:.58,sweep?-.16:.65,-.59)
    .setLength(blade.length()*scale).add(target)

  // Two rigid links, with an outward elbow pole to keep the blade clear
  // of the mask. Clamp extension as the weapon reaches the ends of its arc.
  upper.getWorldPosition(shoulder)
  axis.subVectors(wrist,shoulder)
  const a=fore.position.length()*scale, b=weapon.position.length()*scale
  const d=clamp(axis.length(),Math.abs(a-b)+.01,a+b-.01)
  axis.normalize()
  wrist.copy(shoulder).addScaledVector(axis,d)
  const along=(a*a-b*b+d*d)/(2*d)
  pole.set(left?-1:1,sweep?-.32:-.58,-.45)
  pole.addScaledVector(axis,-pole.dot(axis)).normalize()
  elbow.copy(shoulder).addScaledVector(axis,along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)))
  aim(upper,fore.position,elbow,weight)
  aim(fore,weapon.position,wrist,weight)
  aim(weapon,blade,target,weight)
}
