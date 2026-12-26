import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { extname, resolve, sep } from 'node:path'

const root = fileURLToPath(new URL('./dist', import.meta.url))
const mime = {
  '.vtt': 'text/vtt', '.mp4': 'video/mp4', '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.avif': 'image/avif', '.png': 'image/png', '.xml': 'application/xml'
}
const port = Number(process.env.PORT ?? 4173)
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost')
    const pathname = decodeURIComponent(url.pathname).replace(/^\/velvet-planes\//, '/')
    const file = resolve(root, '.' + pathname, ...(pathname.endsWith('/') ? ['index.html'] : []))
    if (!file.startsWith(root + sep)) throw new Error('Invalid path')
    if (!extname(file)) {
      await readFile(resolve(file, 'index.html'))
      res.writeHead(308, { Location: url.pathname + '/' + url.search }).end()
      return
    }
    const body = await readFile(file)
    res.writeHead(200, { 'Content-Type': mime[extname(file)] ?? 'application/octet-stream' })
    res.end(req.method === 'HEAD' ? undefined : body)
  } catch {
    const body = await readFile(resolve(root, '404.html')).catch(() => 'Run npm run build first.')
    res.writeHead(404, { 'Content-Type': mime['.html'] })
    res.end(req.method === 'HEAD' ? undefined : body)
  }
})
server.listen(port, '127.0.0.1', () => console.log('Preview at http://127.0.0.1:' + server.address().port))
