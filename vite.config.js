import { createReadStream, statSync } from 'fs'
import { defineConfig } from 'vite'
import { extname, join, resolve } from 'path'
import Vue from '@vitejs/plugin-vue'

/**
 * 开发模式下把 /output/ 映射到磁盘上的 output 目录，
 * 让页面能用同源的相对路径播放生成结果（打包后由 app:// 协议承担同样职责）。
 */
const mediaMime = {
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.mp4': 'video/mp4',
  '.wav': 'audio/wav',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
}

const outputFiles = () => {
  const base = resolve('output')

  return {
    name: 'h3-output-files',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url || ''
        if (!url.startsWith('/output/')) return next()

        const name = decodeURIComponent(url.slice('/output/'.length).split('?')[0])
        if (!name || name.includes('..')) {
          res.statusCode = 403
          res.end('Forbidden')
          return
        }

        const file = join(base, name)
        let info
        try {
          info = statSync(file)
        } catch {
          res.statusCode = 404
          res.end('Not found')
          return
        }

        res.setHeader('Content-Type', mediaMime[extname(file).toLowerCase()] || 'application/octet-stream')
        res.setHeader('Accept-Ranges', 'bytes')

        const range = req.headers.range
        if (range) {
          const match = /bytes=(\d*)-(\d*)/.exec(range)
          if (match) {
            let start = match[1] ? Number(match[1]) : 0
            let end = match[2] ? Number(match[2]) : info.size - 1
            if (start < 0) start = 0
            if (end >= info.size) end = info.size - 1
            if (start > end) start = 0

            res.statusCode = 206
            res.setHeader('Content-Range', `bytes ${start}-${end}/${info.size}`)
            res.setHeader('Content-Length', end - start + 1)
            createReadStream(file, { start, end }).pipe(res)
            return
          }
        }

        res.setHeader('Content-Length', info.size)
        createReadStream(file).pipe(res)
      })
    },
  }
}

export default defineConfig({
  plugins: [Vue(), outputFiles()],
  base: './',
  build: {
    outDir: 'ui',
  },
})
