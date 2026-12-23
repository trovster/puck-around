import './style.css'
import { Game } from './view/Game.ts'

// iOS home-screen apps under the translucent status bar can lay out one status bar short of the screen, leaving a strip at the
// bottom, and report it inconsistently. A full-screen app is the size of the screen, so when the window is full width, size the
// game from the screen (--app-h) instead of the viewport.
if ((navigator as Navigator & { standalone?: boolean }).standalone) {
  const root = document.documentElement
  root.classList.add('standalone')
  const fit = () => {
    const short = Math.min(screen.width, screen.height), long = Math.max(screen.width, screen.height), w = root.clientWidth
    root.style.setProperty('--app-h', w === short ? `${long}px` : w === long ? `${short}px` : '100%')
  }
  new ResizeObserver(fit).observe(root)
  addEventListener('load', fit)
}
// iPad Safari pinch-zooms the page whatever the viewport tag says.
for (const type of ['gesturestart', 'gesturechange']) addEventListener(type, (e) => e.preventDefault(), { passive: false })

const splash = document.getElementById('splash')!
try {
  const bar = splash.querySelector('progress')!
  const game = await Game.create(document.getElementById('app')!, (part) => { bar.value = part }, () => splash.classList.add('done'))
  if (import.meta.env.DEV) Object.assign(window, { game })
  if (import.meta.hot) import.meta.hot.dispose(() => game.dispose())
} catch (error) {
  splash.textContent = /WebGL/.test(String(error)) ? 'Puck Around needs WebGL 2. Turn on graphics acceleration, then reload.' : 'Puck Around didn\'t finish loading. Check your connection, then reload.'
  splash.setAttribute('role', 'alert')
  console.error(error)
}

// Offline: sw.js (emitted by the build) precaches the whole game. Needs https or localhost.
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`)
