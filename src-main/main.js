import { Application } from '@webviewjs/webview'
import { serve } from './protocol.js'
import { cancelAll, estimateMemory, getJob, getQueue, removeTask, startJob } from './engine.js'
import {
  OUTPUT_DIR,
  deleteOutput,
  downloadOutput,
  listLoras,
  listOutputs,
  readMediaThumb,
} from './runtime.js'
import { join } from 'path'

const isDev = process.env.NODE_ENV === 'development'

const app = new Application()

const win = app.createBrowserWindow({
  title: 'h3-any',
  width: 520,
  height: 760,
  visible: false,
})

win.setMinSize(460, 640)
win.center()

let url = ''

if (isDev) {
  // 开发模式由 vite 的中间件把 /output/ 映射到磁盘，播放走同源相对路径
  url = 'http://localhost:5173'
} else {
  if (typeof Bun !== 'undefined') {
    serve(win, 'app', join(import.meta.dirname, 'ui'), { output: OUTPUT_DIR })
  }

  if (typeof Deno !== 'undefined') {
    // main.js 在 src-main 下，编译后 import.meta.dirname 形如 `<exe>\src-main`
    serve(win, 'app', join(import.meta.dirname, '..', 'ui'), { output: OUTPUT_DIR })
  }

  url = 'app://localhost'
}

const view = win.createWebview({ url, enableDevtools: isDev })

view.on('page-load-finished', () => {
  win.show()
  win.focus()
})

view.expose('api', {
  hello: 'hello world',
  openFileDialog: options => win.openFileDialog(options),
  listLoras,
  listOutputs,
  deleteOutput,
  downloadOutput,
  readMediaThumb,
  startJob,
  cancelAll,
  getJob,
  getQueue,
  removeTask,
  estimateMemory,
})

app.run()
