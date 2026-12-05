import { readFile } from 'fs/promises'
import { resolve, relative, extname } from 'path'

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.mp4': 'video/mp4',
  '.wav': 'audio/wav',
}

/**
 * 静态资源协议。
 * 默认从 root（打包后的 ui 目录）读；`output/` 前缀映射到生成结果目录，
 * 这样打包后页面用相对路径 output/xxx.webm 就能播放，与开发模式的 vite 中间件保持一致。
 */
export const serve = (win, scheme, root, extraRoots = {}) => {
  const base = resolve(root)

  const pickRoot = path => {
    for (const [prefix, dir] of Object.entries(extraRoots)) {
      if (path.startsWith(`${prefix}/`)) {
        return { dir: resolve(dir), path: path.slice(prefix.length + 1) }
      }
    }
    return { dir: base, path }
  }

  win.registerProtocol(scheme, async req => {
    const url = new URL(req.url)
    const path = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html'

    const { dir, path: sub } = pickRoot(path)
    const file = resolve(dir, sub)
    if (relative(dir, file).startsWith('..')) {
      return { statusCode: 403, body: Buffer.from('Forbidden'), mimeType: 'text/plain' }
    }

    let body
    try {
      body = await readFile(file)
    } catch {
      return { statusCode: 404, body: Buffer.from('Not found'), mimeType: 'text/plain' }
    }

    const type = mime[extname(file).toLowerCase()] || 'application/octet-stream'
    const total = body.length
    const range = req.headers.get('range')

    // 视频需要 Range，否则无法拖动进度条
    if (range) {
      const match = /bytes=(\d*)-(\d*)/.exec(range)
      if (match) {
        let start = match[1] ? Number(match[1]) : 0
        let end = match[2] ? Number(match[2]) : total - 1
        if (Number.isNaN(start) || start < 0) start = 0
        if (Number.isNaN(end) || end >= total) end = total - 1
        if (start > end) start = 0
        const chunk = body.subarray(start, end + 1)
        return {
          statusCode: 206,
          mimeType: type,
          headers: [
            { key: 'Content-Range', value: `bytes ${start}-${end}/${total}` },
            { key: 'Content-Length', value: String(chunk.length) },
            { key: 'Accept-Ranges', value: 'bytes' },
          ],
          body: chunk,
        }
      }
    }

    return {
      statusCode: 200,
      mimeType: type,
      headers: [
        { key: 'Content-Length', value: String(total) },
        { key: 'Accept-Ranges', value: 'bytes' },
      ],
      body,
    }
  })
}
