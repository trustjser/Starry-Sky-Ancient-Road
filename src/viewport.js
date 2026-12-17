export const VIEWPORT_CONTENT =
  'width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover'

const VIEWPORT_RESET_CONTENT =
  'width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1.0001, user-scalable=no, viewport-fit=cover'

export function viewportSize(app, win = window, doc = document) {
  const vv = win.visualViewport
  const root = doc.documentElement
  const width = Math.round(app?.clientWidth || root?.clientWidth || vv?.width || win.innerWidth || 1)
  const height = Math.round(app?.clientHeight || root?.clientHeight || vv?.height || win.innerHeight || 1)
  return { width: Math.max(1, width), height: Math.max(1, height) }
}

const insideDialog = target => Boolean(target && typeof target.closest === 'function' && target.closest('dialog'))
const isDialogControl = target =>
  Boolean(target && typeof target.closest === 'function' && target.closest('dialog, input, select, button:not([data-skill])'))

// Lock iOS Safari / Chrome (WKWebView) against accidental pinch-zoom, double-tap
// zoom, focus zoom, and stale zoomed viewports across loads or rotations.
export function setupViewportGuard(onResize, app, win = window, doc = document) {
  let lastTouchEnd = 0
  let lastResetAt = 0
  let resetAttempts = 0
  let settleTimers = []
  let rafId = 0

  function resetScroll() {
    if (win.scrollX || win.scrollY) win.scrollTo(0, 0)
  }

  function resetZoomIfNeeded() {
    resetScroll()
    const scale = win.visualViewport?.scale ?? 1
    if (Math.abs(scale - 1) <= 0.01) {
      resetAttempts = 0
      return false
    }
    const now = Date.now()
    if (now - lastResetAt < 220 || resetAttempts >= 3) return false
    lastResetAt = now
    resetAttempts++
    const meta = doc.querySelector('meta[name="viewport"]')
    if (meta) {
      meta.setAttribute('content', VIEWPORT_RESET_CONTENT)
      // Force layout read so WKWebView registers the temporary viewport update
      // before snapping back to scale=1.
      void doc.documentElement?.offsetWidth
      meta.setAttribute('content', VIEWPORT_CONTENT)
    }
    resetScroll()
    return true
  }

  function sync() {
    resetZoomIfNeeded()
    const size = viewportSize(app, win, doc)
    onResize(size)
  }

  function scheduleSettle() {
    sync()
    for (const id of settleTimers) win.clearTimeout(id)
    settleTimers = [120, 320].map(ms => win.setTimeout(sync, ms))
    if (rafId) win.cancelAnimationFrame?.(rafId)
    rafId = win.requestAnimationFrame ? win.requestAnimationFrame(() => { rafId = 0; sync() }) : 0
  }

  const blockGesture = e => {
    e.preventDefault()
    resetZoomIfNeeded()
  }

  const onTouchStart = e => {
    if (e.touches && e.touches.length > 1) e.preventDefault()
  }

  const onTouchMove = e => {
    if ((e.touches && e.touches.length > 1) || !insideDialog(e.target)) {
      e.preventDefault()
    }
  }

  const onTouchEnd = e => {
    const now = Date.now()
    const isDoubleTap = now - lastTouchEnd < 350
    lastTouchEnd = now
    if (isDoubleTap && (!e.touches || e.touches.length === 0) && !isDialogControl(e.target)) {
      e.preventDefault()
    }
    resetScroll()
  }

  const onDblClick = e => {
    if (!insideDialog(e.target)) e.preventDefault()
  }

  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
    doc.addEventListener(type, blockGesture, { passive: false })
  }
  doc.addEventListener('touchstart', onTouchStart, { passive: false })
  doc.addEventListener('touchmove', onTouchMove, { passive: false })
  doc.addEventListener('touchend', onTouchEnd, { passive: false })
  doc.addEventListener('dblclick', onDblClick)

  win.addEventListener('resize', sync)
  win.addEventListener('orientationchange', scheduleSettle)
  win.addEventListener('pageshow', scheduleSettle)
  win.addEventListener('load', scheduleSettle)
  win.visualViewport?.addEventListener('resize', sync)
  win.visualViewport?.addEventListener('scroll', resetScroll)

  scheduleSettle()

  return {
    sync,
    resetZoomIfNeeded,
    dispose() {
      for (const id of settleTimers) win.clearTimeout(id)
      if (rafId) win.cancelAnimationFrame?.(rafId)
      for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
        doc.removeEventListener(type, blockGesture)
      }
      doc.removeEventListener('touchstart', onTouchStart)
      doc.removeEventListener('touchmove', onTouchMove)
      doc.removeEventListener('touchend', onTouchEnd)
      doc.removeEventListener('dblclick', onDblClick)
      win.removeEventListener('resize', sync)
      win.removeEventListener('orientationchange', scheduleSettle)
      win.removeEventListener('pageshow', scheduleSettle)
      win.removeEventListener('load', scheduleSettle)
      win.visualViewport?.removeEventListener('resize', sync)
      win.visualViewport?.removeEventListener('scroll', resetScroll)
    }
  }
}
