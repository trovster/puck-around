// Regenerates the brand artwork from brand/ and the running game: node scripts/artwork.mjs [URL]  (npm run artwork).
// Needs `npm run dev` running (default http://127.0.0.1:5173/), ImageMagick, and Playwright's headless Chromium or Chrome. See docs/artwork.md.
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const ROOT = resolve(import.meta.dirname, '..')
const URL_ = process.argv[2] ?? process.env.ARTWORK_URL ?? 'http://127.0.0.1:5173/'
const cache = join(homedir(), 'Library/Caches/ms-playwright')
const BIN = [process.env.CHROME_BIN, ...(existsSync(cache) ? readdirSync(cache).filter(d => d.startsWith('chromium_headless_shell-')).map(d => join(cache, d, 'chrome-headless-shell-mac-arm64/chrome-headless-shell')) : []), '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p => p && existsSync(p))
if (!BIN) throw new Error('No Chrome found: set CHROME_BIN')
const profile = mkdtempSync(join(tmpdir(), 'artwork-')), portFile = join(profile, 'DevToolsActivePort')
const chrome = spawn(BIN, ['--headless', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--mute-audio', '--allow-file-access-from-files', 'about:blank'], { stdio: 'ignore' })
const sleep = ms => new Promise(r => setTimeout(r, ms))
const magick = (...args) => execFileSync('magick', args, { cwd: ROOT })

try {
  for (let t = 0; !existsSync(portFile) || !readFileSync(portFile, 'utf8').includes('\n'); t++) {
    if (t > 100) throw new Error('Chrome did not start')
    await sleep(100)
  }
  const port = readFileSync(portFile, 'utf8').split('\n')[0]
  const target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page')
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej })
  let id = 0
  const pending = new Map()
  ws.onmessage = ({ data }) => {
    const msg = JSON.parse(data), call = pending.get(msg.id)
    if (!call) return
    pending.delete(msg.id); msg.error ? call.rej(new Error(msg.error.message)) : call.res(msg.result)
  }
  const send = (method, params = {}) => new Promise((res, rej) => { const n = ++id; pending.set(n, { res, rej }); ws.send(JSON.stringify({ id: n, method, params })) })
  const run = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
    return r.result.value
  }
  const open = async (url, width, height, scale = 1, transparent = false) => {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false })
    await send('Emulation.setDefaultBackgroundColorOverride', transparent ? { color: { r: 0, g: 0, b: 0, a: 0 } } : {})
    await send('Page.navigate', { url })
    await sleep(300)
  }
  const until = async (test, problem) => { for (let t = 0; !(await run(test)); t++) { if (t > 150) throw new Error(problem); await sleep(100) } }
  const shot = async (file, options = {}) => {
    writeFileSync(join(ROOT, file), Buffer.from((await send('Page.captureScreenshot', { format: 'png', ...options })).data, 'base64'))
    console.log(file)
  }
  await send('Page.enable')
  for (const d of ['ui', 'img']) mkdirSync(join(ROOT, 'public/assets', d), { recursive: true })

  // 1. Icons, square and full-bleed: iOS and Android cut their own corners.
  const icon = readFileSync(join(ROOT, 'brand/icon.svg'), 'utf8')
  for (const [name, size] of [['favicon-32', 32], ['apple-touch-icon', 180], ['icon-192', 192], ['icon-512', 512]]) {
    await open('data:text/html;base64,' + Buffer.from(`<body style="margin:0">${icon.replace('<svg ', '<svg style="display:block;width:100vw" ')}`).toString('base64'), size, size)
    await shot(`public/assets/ui/${name}.png`)
    magick(`public/assets/ui/${name}.png`, '-alpha', 'off', '-strip', `public/assets/ui/${name}.png`)
  }

  // 2. The logo, on a transparent background.
  await open(pathToFileURL(join(ROOT, 'brand/logo.html')).href, 1200, 720, 1, true)
  await until(`document.body.className === 'ready'`, 'The logo did not load: run npm install first')
  await shot('brand/logo.png')
  magick('brand/logo.png', '-define', 'webp:lossless=true', 'public/assets/ui/logo.webp')

  // 3. The social card: the same moment every time. The red one has just hit it off the rail, over the logo, and the blue one is worried.
  await open(URL_ + '?score=2-3&level=hard', 1200, 630, 2)
  await until(`!!window.game && !!document.querySelector('#splash.done') && document.fonts.status === 'loaded'`, `The game did not load from ${URL_} (it must be the dev server)`)
  await run(`(async () => {
    const g = game, { table } = g.match, set = (body, x, y, vx = 0, vy = 0) => Object.assign(body, { x, y, vx, vy })
    document.querySelectorAll('#hud, .top, #splash').forEach(e => { e.style.display = 'none' })
    await new Promise(r => setTimeout(r, 900)); cancelAnimationFrame(g.frame)
    g.match.move = () => {}; g.dropped = 9; g.effects.clear(); g.table.score(); g.jolt = 0
    set(table.mallets[0], -0.06, -0.73); set(table.mallets[1], -0.12, 0.73); set(table.puck, 0.3, 0.02, 1.35, -2.6); g.owed = 0; g.remember()
    for (let i = 0; i < 26; i++) g.tick(1 / 120)
    const logo = new Image(); logo.src = document.querySelector('link[rel=icon]').href.replace('favicon-32.png', 'logo.webp?' + Date.now())
    logo.style.cssText = 'position:absolute;left:50%;top:51%;translate:-50% -50%;width:610px;height:auto;filter:drop-shadow(0 12px 22px rgb(0 0 0 / 0.5))'
    document.getElementById('app').append(logo)
    await logo.decode()
  })()`)
  await sleep(300)
  await shot('public/assets/img/og-image.jpg', { format: 'jpeg', quality: 88, clip: { x: 0, y: 0, width: 1200, height: 630, scale: 0.5 } })
  ws.close()
} finally {
  chrome.kill('SIGKILL')
  rmSync(profile, { recursive: true, force: true, maxRetries: 4 })
}
