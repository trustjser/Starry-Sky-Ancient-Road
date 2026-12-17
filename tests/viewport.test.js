import test from 'node:test'
import assert from 'node:assert/strict'
import { VIEWPORT_CONTENT, setupViewportGuard, viewportSize } from '../src/viewport.js'

function emitter() {
  const listeners = new Map()
  return {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set())
      listeners.get(type).add(fn)
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn)
    },
    emit(type, event = {}) {
      let prevented = false
      const payload = { ...event, preventDefault() { prevented = true } }
      for (const fn of listeners.get(type) ?? []) fn(payload)
      return prevented
    }
  }
}

function fakeEnv(scale = 1) {
  const metaUpdates = []
  const scrolls = []
  const meta = {
    content: VIEWPORT_CONTENT,
    setAttribute(name, value) {
      if (name === 'content') {
        this.content = value
        metaUpdates.push(value)
      }
    }
  }
  const vv = { ...emitter(), width: 390, height: 844, scale }
  const win = {
    ...emitter(),
    innerWidth: 390,
    innerHeight: 844,
    scrollX: 0,
    scrollY: 0,
    visualViewport: vv,
    scrollTo(x, y) {
      this.scrollX = x
      this.scrollY = y
      scrolls.push([x, y])
    },
    setTimeout() { return 1 },
    clearTimeout() {},
    requestAnimationFrame() { return 0 },
    cancelAnimationFrame() {}
  }
  const doc = {
    ...emitter(),
    documentElement: { clientWidth: 390, clientHeight: 844, offsetWidth: 390 },
    querySelector(sel) {
      return sel === 'meta[name="viewport"]' ? meta : null
    }
  }
  return { win, doc, vv, meta, metaUpdates, scrolls }
}

test('viewportGuard blocks pinch, multi-touch, canvas scroll, and gameplay double-tap while allowing dialog scroll', () => {
  const { win, doc } = fakeEnv(1)
  const app = { clientWidth: 390, clientHeight: 844 }
  const sizes = []
  const guard = setupViewportGuard(size => sizes.push(size), app, win, doc)

  const canvasTarget = { closest: () => null }
  const dialogTarget = { closest: sel => sel.includes('dialog') ? {} : null }
  const menuButton = { closest: sel => sel.includes('button:not([data-skill])') ? {} : null }
  const skillButton = { closest: () => null }

  assert.equal(doc.emit('gesturestart'), true)
  assert.equal(doc.emit('gesturechange'), true)
  assert.equal(doc.emit('gestureend'), true)

  // Single-finger touchstart passes through; multi-touch pinch is prevented.
  assert.equal(doc.emit('touchstart', { touches: [{}], target: canvasTarget }), false)
  assert.equal(doc.emit('touchstart', { touches: [{}, {}], target: canvasTarget }), true)

  // Gameplay touchmove is prevented; single-finger scroll inside dialog is allowed; 2-finger pinch inside dialog is prevented.
  assert.equal(doc.emit('touchmove', { touches: [{}], target: canvasTarget }), true)
  assert.equal(doc.emit('touchmove', { touches: [{}], target: dialogTarget }), false)
  assert.equal(doc.emit('touchmove', { touches: [{}, {}], target: dialogTarget }), true)

  // Double-tap on gameplay controls is prevented; first tap and regular menu buttons are not swallowed.
  assert.equal(doc.emit('touchend', { touches: [], target: skillButton }), false)
  assert.equal(doc.emit('touchend', { touches: [], target: skillButton }), true)
  assert.equal(doc.emit('touchend', { touches: [], target: menuButton }), false)

  // Double-click blocked outside dialog, allowed inside dialog.
  assert.equal(doc.emit('dblclick', { target: canvasTarget }), true)
  assert.equal(doc.emit('dblclick', { target: dialogTarget }), false)

  assert.deepEqual(sizes.at(-1), { width: 390, height: 844 })
  guard.dispose()
})

test('viewportGuard self-heals stuck zoomed visualViewport and resets stray scroll without looping', () => {
  const { win, doc, vv, meta, metaUpdates, scrolls } = fakeEnv(1.65)
  win.scrollX = 120
  win.scrollY = 45
  const app = { clientWidth: 844, clientHeight: 390 }
  const guard = setupViewportGuard(() => {}, app, win, doc)

  // Initial settle detected scale=1.65, reset scroll to (0,0), and toggled viewport meta back to VIEWPORT_CONTENT.
  assert.deepEqual(scrolls.at(-1), [0, 0])
  assert.equal(meta.content, VIEWPORT_CONTENT)
  assert.equal(metaUpdates.length, 2)
  assert.notEqual(metaUpdates[0], VIEWPORT_CONTENT)
  assert.equal(metaUpdates[1], VIEWPORT_CONTENT)

  // When visualViewport returns to scale=1, retry counter resets cleanly.
  vv.scale = 1
  assert.equal(guard.resetZoomIfNeeded(), false)
  assert.deepEqual(viewportSize(app, win, doc), { width: 844, height: 390 })
  guard.dispose()
})
