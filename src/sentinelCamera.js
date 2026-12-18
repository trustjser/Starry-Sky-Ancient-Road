import * as T from 'three'
import { SENTINEL_DURATION } from './sentinel.js'

const { smoothstep: smooth, lerp, clamp } = T.MathUtils
const position = new T.Vector3(), focus = new T.Vector3(), flightAim = new T.Vector3()
export const figureScale = aspect => Math.min(1, aspect * 1.16)

// Shared cue sheet. Use the simulation clock so pauses, slow frames and replay
// never de-sync the lighting, cut, model, screen effects or title.
export function sequence(b) {
  const u = clamp(b.time / (SENTINEL_DURATION[b.state] || 1), 0, 1)
  const rise = b.state === 'rise' ? 1 - smooth(u, 0, .73) : 0
  const ignite = b.state === 'ignite' ? Math.sin(Math.PI*u) : 0
  const fall = b.state === 'fall' ? u : 0
  const wrath = b.rage ? (b.state === 'ignite' ? smooth(u,.21,.55) : 1) : 0
  const reveal = b.state === 'rise' ? smooth(u,.38,.56) : 1
  const blast = b.state === 'rise' ? smooth(u,.48,.55)*(1-smooth(u,.55,.95))
    : b.state === 'ignite' ? smooth(u,.32,.46)*(1-smooth(u,.46,.94))
    : fall ? smooth(fall,.21,.31)*(1-smooth(fall,.31,.82)) : 0
  return { u, rise, ignite, fall, wrath, reveal, blast }
}

// Keep both combatants in shot. Solve for the camera offset from the line
// through the rider and the furnace, instead of chasing the boss's horizontal
// movement with the lens. Move across the rider during the overhead windup.
export function lockCamera(camera, sim, shake, shaking, cue = sequence(sim.boss)) {
  const b = sim.boss
  const { u, rise, fall } = cue
  const wide = smooth(camera.aspect, .55, 1.58)
  const size = figureScale(camera.aspect)
  const x = sim.x, y = sim.y
  const dx = x-b.x, dy = y-b.y
  const recoil = shaking ? (b.hit/.14)*(b.heavy ? .32 : .045) : 0
  const lunge = smooth(b.z,-21,-13)
  const z = 12.6 - wide*1.2 + sim.dash*.8 - recoil
  const portrait = 1-smooth(camera.aspect,.55,1.14)
  const tilt = 3.25 + .6*wide + portrait*2.45
  const shoulder = .92 + 3.05*wide
  const offset = z / Math.max(19,-b.z)
  const framing = .17*wide + .045
  position.set(x+shoulder+dx*offset-x*.29*wide+shake(),y+tilt+dy*offset-y*.35+shake(),z)
  focus.set(b.x-framing*5,b.y-1.45*size-3.35*portrait,b.z)
  let fov = 48 + 11*(1-wide) + 6*lunge + sim.dash*2 - 3*recoil
  let bank = 0
  const near = smooth(b.z,-18,-5)
  if (near) {
    // Settle low on the rider's shoulder as the distance closes. Allow more
    // room when the rider slips under the weapon or dodges to the far rail.
    const m = b.melee
    const heavy = m?.move===2
    const rush = m?.phase==='rush' ? smooth(m.u,0,1) :
      m?.phase==='swing' ? 1-smooth(m.u,0,.62) : 0
    const pull = Math.max(0,Math.abs(dx)-3)*(.29+portrait*1.3)+Math.max(0,Math.abs(dy)-3)*.58
    const hit = m?.contact==='hit', parry = m?.contact==='parry'
    const force = hit ? 1 : parry ? .75 : m?.contact==='block' ? .42 : .12
    const kick = shaking && m?.contact ? force*Math.exp(-9*m.contactAge)*Math.cos(17*m.contactAge) : 0
    const side = b.side
    const shoulderSide = heavy && m.phase==='windup' ? 1-2*smooth(m.u,.02,.95) : side
    const arc = shoulderSide*(shoulder+wide*2.7)
    position.x += near*(x+arc+dx*.22+shake()-position.x)
    position.y += near*(y+1.85+dy*.19+portrait*1.2+shake()-position.y)
    position.z += near*(pull-1.1*rush+kick*(parry?-.95:1.15))
    focus.x += near*(b.x+dx*(.48+portrait*.1)-.28*wide*shoulderSide-focus.x)
    focus.y += near*(b.y+dy*.34+size*1.76+portrait*.45-focus.y)
    focus.z += near*(-b.z*.26)
    fov += near*(4+4*rush+kick*2.5)
    bank = near*(heavy?.016:-side*.034)*rush
    if(heavy) focus.y-=near*kick*1.08
    else {
      focus.x+=near*kick*side*.76
      bank+=near*kick*side*.064
    }
  }
  // The first cut rides the edge of the furnace. The second follows the
  // mask as it lifts. A final crane back reveals the scale of the rider.
  if (b.state === 'rise' || b.state === 'ignite') {
    const awakening = b.state === 'rise'
    const base = b.y-6*rise, depth = b.z-7*rise
    const until = awakening ? .59 : .45
    if (u < until) {
      const chest = awakening && u<.315
      if(chest){
        const a = u/.315
        position.set(b.x+size*(-7.8+4.3*a),base+size*(-3+3.6*a),depth+size*12.6)
        focus.set(b.x,base+size*(.1+1.2*a),depth)
        fov = 42+10*(1-wide)
        bank = -.11+.09*a
      }else{
        const a = awakening ? (u-.315)/.275 : u/.45
        position.set(b.x+size*(awakening?3.6-3*a:-5+3*a),base+size*(3.5-.65*a),depth+size*(awakening?11.5-1.4*a:13-3*a))
        focus.set(b.x,base+size*(awakening?4.85:3.4+1.6*a),depth)
        fov = (awakening ? 38 : 43)+14*(1-wide)
        bank = .035*(1-a)
      }
    }else{
      const pull = 1-smooth(u,until,1)
      position.x += pull*wide*2.8
      position.y -= pull*(3.1-portrait*2.6)
      position.z += pull*3
      fov += pull*7
    }
  }else if(fall){
    // Hold the fracture in close-up, then cut wide before the wave expands.
    if(fall<.30){
      position.set(b.x+size*(6-4*fall),b.y+size*2,b.z+size*(12+8*fall))
      focus.set(b.x,b.y+size*1.6,b.z)
      fov=40+14*(1-wide)
      bank=-.07
    }else{
      const back=smooth(fall,.54,1)
      position.z+=3*(1-back)
      position.lerp(camera.position,back)
      flightAim.set(camera.position.x,1+y*.56,-10)
      focus.lerp(flightAim,back)
      fov=lerp(fov+4,camera.fov,back)
    }
  }
  camera.position.copy(position)
  camera.lookAt(focus)
  camera.rotateZ(bank)
  camera.fov=fov
  camera.updateProjectionMatrix()
}
