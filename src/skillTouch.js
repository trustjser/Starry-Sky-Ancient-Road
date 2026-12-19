// Mobile skill-wheel touch controller and left/right touch-zone arbitration.
// Keeps Honor-of-Kings-style right-thumb casting crisp and isolated from the
// left-thumb virtual joystick across multi-touch pointers.

export function canStartJoystick(point, viewportWidth, skillsRect = null, { splitRatio = 0.56, pad = 20 } = {}) {
  const x = point?.clientX ?? 0
  const y = point?.clientY ?? 0
  if (skillsRect && skillsRect.width > 0 && skillsRect.height > 0) {
    if (
      x >= skillsRect.left - pad &&
      x <= skillsRect.right + pad &&
      y >= skillsRect.top - pad &&
      y <= skillsRect.bottom + pad
    ) {
      return false
    }
  }
  if (viewportWidth > 0 && x > viewportWidth * splitRatio) return false
  return true
}

export function createSkillTouchController({
  buttons,
  canCast,
  getCooldown,
  onCast,
  schedule = (fn, ms) => setTimeout(fn, ms),
  cancelSchedule = id => clearTimeout(id)
}) {
  const bySkill = new Map()
  for (const btn of buttons) {
    if (btn?.dataset?.skill) bySkill.set(btn.dataset.skill, btn)
  }

  const pointerSkill = new Map()
  const skillPointers = new Map()
  const externalFirePointers = new Set()
  const prevCooling = new Map()
  const classTimers = new Map()

  function timerKey(skill, className) {
    return `${skill}:${className}`
  }

  function flashClass(skill, className, durationMs) {
    const btn = bySkill.get(skill)
    if (!btn) return
    const key = timerKey(skill, className)
    if (classTimers.has(key)) {
      cancelSchedule(classTimers.get(key))
      classTimers.delete(key)
    }
    btn.classList.remove(className)
    // Reading offsetWidth restarts CSS keyframe animations on rapid taps.
    void btn.offsetWidth
    btn.classList.add(className)
    const id = schedule(() => {
      classTimers.delete(key)
      btn.classList.remove(className)
    }, durationMs)
    classTimers.set(key, id)
  }

  function isFiring() {
    return (skillPointers.get('shot')?.size ?? 0) > 0 || externalFirePointers.size > 0
  }

  function syncShotHolding() {
    const shotBtn = bySkill.get('shot')
    if (shotBtn) shotBtn.classList.toggle('holding', isFiring())
  }

  function trackPointer(skill, pointerId) {
    if (pointerId == null) return
    releasePointer(pointerId)
    pointerSkill.set(pointerId, skill)
    let set = skillPointers.get(skill)
    if (!set) {
      set = new Set()
      skillPointers.set(skill, set)
    }
    set.add(pointerId)
  }

  function pressSkill(skill, pointerId = null) {
    if (!canCast()) return false
    const btn = bySkill.get(skill)
    if (!btn) return false
    if (skill !== 'shot' && (getCooldown(skill) ?? 0) > 0) {
      flashClass(skill, 'denied', 320)
      return false
    }
    if (pointerId != null) {
      trackPointer(skill, pointerId)
      btn.classList.add('pressed')
    }
    flashClass(skill, 'cast-pulse', skill === 'shot' ? 240 : 320)
    onCast(skill)
    syncShotHolding()
    return true
  }

  function startExternalFire(pointerId = null) {
    if (!canCast()) return false
    if (pointerId != null) externalFirePointers.add(pointerId)
    onCast('shot')
    syncShotHolding()
    return true
  }

  function releasePointer(pointerId) {
    if (pointerId == null) return
    externalFirePointers.delete(pointerId)
    const skill = pointerSkill.get(pointerId)
    if (skill) {
      pointerSkill.delete(pointerId)
      const set = skillPointers.get(skill)
      set?.delete(pointerId)
      if (!set || set.size === 0) {
        bySkill.get(skill)?.classList.remove('pressed')
      }
    }
    syncShotHolding()
  }

  function sync({ cd, active, cooldownMax }) {
    for (const [skill, btn] of bySkill) {
      const timer = cd[skill] ?? 0
      const cooling = skill !== 'shot' && timer > 0
      const max = cooldownMax[skill] || 1
      btn.style.setProperty('--cd', `${(timer / max) * 100}%`)
      btn.classList.toggle('cooling', cooling)
      btn.classList.toggle('active', Boolean(active[skill]) || (skill === 'shot' && timer > 0.08))
      const em = btn.querySelector('em')
      if (em) em.textContent = cooling ? timer.toFixed(1) : ''
      if (prevCooling.get(skill) === true && !cooling) {
        flashClass(skill, 'ready-flash', 480)
      }
      prevCooling.set(skill, cooling)
    }
    syncShotHolding()
  }

  function clear() {
    for (const id of classTimers.values()) cancelSchedule(id)
    classTimers.clear()
    pointerSkill.clear()
    skillPointers.clear()
    externalFirePointers.clear()
    prevCooling.clear()
    for (const btn of bySkill.values()) {
      btn.classList.remove('pressed', 'holding', 'cast-pulse', 'denied', 'ready-flash')
    }
  }

  return {
    pressSkill,
    startExternalFire,
    releasePointer,
    isFiring,
    sync,
    clear
  }
}
