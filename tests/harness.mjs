import { createServer } from 'vite'
export async function modules(paths) {
  // No optimising: it would overwrite the cache of a dev server that is running, which then can't load three.js.
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  const result = await Promise.all(paths.map(path => server.ssrLoadModule('/src/' + path + '.ts')))
  return { server, result }
}
