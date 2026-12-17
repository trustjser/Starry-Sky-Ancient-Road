// Register the generated Service Worker in production web contexts only.
// Skip Vite dev mode (preserve HMR) and file:// standalone offline HTML.
export function registerPwa(
  win = typeof window !== 'undefined' ? window : null,
  nav = typeof navigator !== 'undefined' ? navigator : null,
  isDev = Boolean(import.meta.env?.DEV)
) {
  if (isDev || !win || !nav || !('serviceWorker' in nav)) return false
  const { protocol, hostname } = win.location || {}
  const secure = protocol === 'https:' || (protocol === 'http:' && (hostname === 'localhost' || hostname === '127.0.0.1'))
  if (!secure) return false

  const register = () => {
    nav.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {})
  }
  if (win.document?.readyState === 'complete') register()
  else win.addEventListener?.('load', register, { once: true })
  return true
}
