import test from 'node:test'
import assert from 'node:assert/strict'
import { canStartJoystick, createSkillTouchController } from '../src/skillTouch.js'

function createFakeButton(skill) {
  const classes = new Set()
  const styles = new Map()
  const em = { textContent: '' }
  return {
    dataset: { skill },
    classList: {
      add(...names) { for (const n of names) classes.add(n) },
      remove(...names) { for (const n of names) classes.delete(n) },
      toggle(name, force) {
        if (force === undefined) {
          if (classes.has(name)) { classes.delete(name); return false }
          classes.add(name); return true
        }
        if (force) classes.add(name)
        else classes.delete(name)
        return Boolean(force)
      },
      contains(name) { return classes.has(name) }
    },
    style: {
      setProperty(k, v) { styles.set(k, v) },
      getPropertyValue(k) { return styles.get(k) ?? '' }
    },
    querySelector(sel) {
      return sel === 'em' ? em : null
    },
    em,
    classes,
    styles
  }
}

test('canStartJoystick allows left-side touch and rejects right-side or padded skill wheel hits', () => {
  const skillsRect = { left: 210, top: 640, right: 378, bottom: 820, width: 168, height: 180 }

  // Left half well away from skill wheel: allowed
  assert.equal(canStartJoystick({ clientX: 90, clientY: 700 }, 390, skillsRect), true)
  // Edge of left zone still outside padded skill rect (left=210, pad=20 => 190): allowed
  assert.equal(canStartJoystick({ clientX: 180, clientY: 700 }, 390, skillsRect), true)
  // Just outside skill wheel left edge (inside 20px forgiveness padding): rejected
  assert.equal(canStartJoystick({ clientX: 196, clientY: 720 }, 390, skillsRect), false)
  // Inside gap between skill buttons in wheel rect: rejected
  assert.equal(canStartJoystick({ clientX: 290, clientY: 730 }, 390, skillsRect), false)
  // Right half of screen even above skill wheel: rejected so right thumb never hijacks joystick
  assert.equal(canStartJoystick({ clientX: 280, clientY: 300 }, 390, skillsRect), false)
})

test('pressing shot starts continuous firing immediately and stops only when its pointer releases', () => {
  const buttons = ['heal', 'nova', 'dash', 'shield', 'shot'].map(createFakeButton)
  const casts = []
  const ctrl = createSkillTouchController({
    buttons,
    canCast: () => true,
    getCooldown: () => 0,
    onCast: s => casts.push(s)
  })

  ctrl.pressSkill('shot', 11)
  assert.deepEqual(casts, ['shot'])
  assert.equal(ctrl.isFiring(), true)
  assert.equal(buttons[4].classList.contains('pressed'), true)
  assert.equal(buttons[4].classList.contains('holding'), true)

  // Releasing a different pointer (e.g. left joystick or another skill) does not stop shot
  ctrl.releasePointer(22)
  assert.equal(ctrl.isFiring(), true)

  // Releasing shot pointer stops continuous firing and clears pressed/holding states
  ctrl.releasePointer(11)
  assert.equal(ctrl.isFiring(), false)
  assert.equal(buttons[4].classList.contains('pressed'), false)
  assert.equal(buttons[4].classList.contains('holding'), false)
})

test('instant skills cast immediately on press without interrupting held shot across multi-touch pointers', () => {
  const buttons = ['heal', 'nova', 'dash', 'shield', 'shot'].map(createFakeButton)
  const casts = []
  const cd = { shot: 0, shield: 0, dash: 0, nova: 0, heal: 0 }
  const ctrl = createSkillTouchController({
    buttons,
    canCast: () => true,
    getCooldown: s => cd[s],
    onCast: s => {
      casts.push(s)
      if (s === 'dash') cd.dash = 5
    }
  })

  ctrl.pressSkill('shot', 1)
  ctrl.pressSkill('dash', 2)

  assert.deepEqual(casts, ['shot', 'dash'])
  assert.equal(ctrl.isFiring(), true)
  assert.equal(buttons[2].classList.contains('pressed'), true)
  assert.equal(buttons[2].classList.contains('cast-pulse'), true)

  // Releasing dash finger leaves shot firing intact
  ctrl.releasePointer(2)
  assert.equal(buttons[2].classList.contains('pressed'), false)
  assert.equal(ctrl.isFiring(), true)
  assert.equal(buttons[4].classList.contains('holding'), true)
})

test('pressing a skill while on cooldown triggers denied feedback instead of casting', () => {
  const buttons = ['heal', 'nova', 'dash', 'shield', 'shot'].map(createFakeButton)
  const casts = []
  const timers = []
  const ctrl = createSkillTouchController({
    buttons,
    canCast: () => true,
    getCooldown: s => (s === 'shield' ? 3.2 : 0),
    onCast: s => casts.push(s),
    schedule: (fn, ms) => { timers.push({ fn, ms }); return timers.length },
    cancelSchedule: () => {}
  })

  ctrl.pressSkill('shield', 7)
  assert.deepEqual(casts, [])
  assert.equal(buttons[3].classList.contains('denied'), true)

  // Running scheduled timeout clears the transient denied class
  for (const t of timers) t.fn()
  assert.equal(buttons[3].classList.contains('denied'), false)
})

test('syncCooldowns updates progress, text, active state, and flashes ready once cooldown finishes', () => {
  const buttons = ['heal', 'nova', 'dash', 'shield', 'shot'].map(createFakeButton)
  const cooldownMax = { shot: 0.26, shield: 9, dash: 5, nova: 12, heal: 16 }
  const timers = []
  const ctrl = createSkillTouchController({
    buttons,
    canCast: () => true,
    getCooldown: () => 0,
    onCast: () => {},
    schedule: (fn, ms) => { timers.push({ fn, ms }); return timers.length },
    cancelSchedule: () => {}
  })

  // Initial sync while all skills ready should NOT flash ready
  ctrl.sync({
    cd: { shot: 0, shield: 0, dash: 0, nova: 0, heal: 0 },
    active: { shot: false, shield: false, dash: false, nova: false, heal: false },
    cooldownMax
  })
  assert.equal(buttons[2].classList.contains('ready-flash'), false)

  // Dash enters cooldown
  ctrl.sync({
    cd: { shot: 0, shield: 0, dash: 2.5, nova: 0, heal: 0 },
    active: { shot: false, shield: false, dash: true, nova: false, heal: false },
    cooldownMax
  })
  assert.equal(buttons[2].classList.contains('cooling'), true)
  assert.equal(buttons[2].classList.contains('active'), true)
  assert.equal(buttons[2].em.textContent, '2.5')
  assert.equal(buttons[2].style.getPropertyValue('--cd'), '50%')

  // Dash finishes cooldown -> triggers ready-flash once
  ctrl.sync({
    cd: { shot: 0, shield: 0, dash: 0, nova: 0, heal: 0 },
    active: { shot: false, shield: false, dash: false, nova: false, heal: false },
    cooldownMax
  })
  assert.equal(buttons[2].classList.contains('cooling'), false)
  assert.equal(buttons[2].em.textContent, '')
  assert.equal(buttons[2].classList.contains('ready-flash'), true)

  // Timer expires and clears ready-flash
  for (const t of timers) t.fn()
  assert.equal(buttons[2].classList.contains('ready-flash'), false)
})

test('clear resets active pointers, external fire, transient feedback classes, and cooldown memory', () => {
  const buttons = ['heal', 'nova', 'dash', 'shield', 'shot'].map(createFakeButton)
  const cooldownMax = { shot: 0.26, shield: 9, dash: 5, nova: 12, heal: 16 }
  const ctrl = createSkillTouchController({
    buttons,
    canCast: () => true,
    getCooldown: () => 0,
    onCast: () => {}
  })

  ctrl.pressSkill('shot', 5)
  ctrl.startExternalFire(99)
  ctrl.sync({
    cd: { shot: 0, shield: 4, dash: 0, nova: 0, heal: 0 },
    active: { shot: false, shield: false, dash: false, nova: false, heal: false },
    cooldownMax
  })

  ctrl.clear()
  assert.equal(ctrl.isFiring(), false)
  assert.equal(buttons[4].classList.contains('pressed'), false)
  assert.equal(buttons[4].classList.contains('holding'), false)

  // After clear (e.g. restarting game), syncing 0 cooldown must not falsely trigger ready-flash
  ctrl.sync({
    cd: { shot: 0, shield: 0, dash: 0, nova: 0, heal: 0 },
    active: { shot: false, shield: false, dash: false, nova: false, heal: false },
    cooldownMax
  })
  assert.equal(buttons[3].classList.contains('ready-flash'), false)
})

test('ignores presses when canCast is false and does not stick pressed state for keyless clicks', () => {
  const buttons = ['heal', 'nova', 'dash', 'shield', 'shot'].map(createFakeButton)
  let allow = false
  const casts = []
  const ctrl = createSkillTouchController({
    buttons,
    canCast: () => allow,
    getCooldown: () => 0,
    onCast: s => casts.push(s)
  })

  assert.equal(ctrl.pressSkill('dash', 3), false)
  assert.deepEqual(casts, [])
  assert.equal(buttons[2].classList.contains('pressed'), false)

  allow = true
  assert.equal(ctrl.pressSkill('dash'), true)
  assert.deepEqual(casts, ['dash'])
  assert.equal(buttons[2].classList.contains('pressed'), false)
  assert.equal(buttons[2].classList.contains('cast-pulse'), true)
})
