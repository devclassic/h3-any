import { spawn } from 'cross-spawn'
import { watch } from 'fs'

process.env.NODE_ENV = 'development'

const vite = spawn('vite', { stdio: 'inherit' })

let main = null
let restartTimer = null

const startMain = () => {
  const child = spawn('deno', ['-A', 'src-main/main.js'], { stdio: 'inherit' })
  main = child
  child.on('exit', code => {
    if (main !== child) return
    main = null
    if (code) console.log(`[main] 退出，代码 ${code}`)
  })
}

/** 等旧进程真正退出后再起新的，避免两个窗口叠在一起 */
const restartMain = () => {
  const child = main
  main = null

  if (!child) {
    startMain()
    return
  }

  let relaunched = false
  const relaunch = () => {
    if (relaunched) return
    relaunched = true
    startMain()
  }

  child.removeAllListeners('exit')
  child.once('exit', relaunch)
  child.kill()
  setTimeout(relaunch, 1000)
}

await new Promise(resolve => setTimeout(resolve, 1000))
startMain()

const onSourceChange = file => {
  if (file && !/\.(js|json)$/.test(file)) return
  const label = file ? file.split(/[\\/]/).pop() : '文件变更'
  clearTimeout(restartTimer)
  restartTimer = setTimeout(() => {
    console.log(`[main] ${label}，重启主进程`)
    restartMain()
  }, 200)
}

// fs.watch 的 recursive 在 Linux 上不可靠，Deno 自己的 watchFs 三平台都支持
if (typeof Deno !== 'undefined' && Deno.watchFs) {
  const watcher = Deno.watchFs('src-main', { recursive: true })
  ;(async () => {
    for await (const event of watcher) {
      onSourceChange(event.paths?.[0])
    }
  })()
} else {
  watch('src-main', { recursive: true }, (_event, file) => onSourceChange(file))
}

const shutdown = () => {
  if (main) main.kill()
  vite.kill()
  process.exit(0)
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
