import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { defineConfig, loadEnv, type Plugin } from 'vite'

/** Emits sw.js: precaches every built and public file so the game runs offline once it has loaded online. */
const offline: Plugin = {
  name: 'offline',
  apply: 'build',
  enforce: 'post', // after Vite has added index.html to the bundle
  generateBundle(_, bundle) {
    const pub = (dir: string): string[] =>
      readdirSync(`public/${dir}`, { withFileTypes: true }).flatMap((e) =>
        e.name.startsWith('.') ? [] : e.isDirectory() ? pub(`${dir}${e.name}/`) : [`${dir}${e.name}`],
      )
    const assets = pub('').filter((f) => !f.startsWith('assets/startup/')).sort() // launch images are only read by iOS at install
    const files = ['./', ...[...Object.keys(bundle), ...assets].sort()]
    const hash = createHash('sha1').update(JSON.stringify(files))
    for (const f of assets) hash.update(readFileSync(`public/${f}`))
    for (const out of Object.values(bundle)) hash.update(out.type === 'asset' ? out.source : out.code) // index.html keeps its name
    this.emitFile({
      type: 'asset',
      fileName: 'sw.js',
      source: `const CACHE = 'puck-around-${hash.digest('hex').slice(0, 10)}'
const FILES = ${JSON.stringify(files)}
self.addEventListener('install', (e) => {
  // no-cache: check with the server, or a file the browser still holds from the last version ends up in this one
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'no-cache' })))).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('puck-around-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()))
})
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return
  e.respondWith(caches.match(e.request, { ignoreSearch: true, ignoreVary: true }).then((hit) => hit || fetch(e.request).catch(() => e.request.mode === 'navigate' ? caches.match('./') : Response.error())))
})
`,
    })
  },
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'VITE_')
  const site = (env.VITE_SITE_URL || 'https://puck-around.games.trovster.com/').replace(/\/?$/, '/')
  return {
    // Works at a domain root or a GitHub Pages repository subpath.
    base: './',
    server: { host: '0.0.0.0' },
    build: { chunkSizeWarningLimit: 800 }, // three.js
    plugins: [offline, { name: 'site-metadata', transformIndexHtml: (html: string) => html.replaceAll('__SITE_URL__', site) }],
  }
})
