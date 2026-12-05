/**
 * 在 Worker 里弹保存对话框，避免阻塞主线程。
 * GetSaveFileNameW 会一直阻塞到对话框关闭，跑在主线程会让 WebView2 窗口卡住。
 */

import { showSaveDialogFfi } from './save-ffi.js'

self.onmessage = event => {
  try {
    self.postMessage({ path: showSaveDialogFfi(event.data) })
  } catch (error) {
    self.postMessage({ error: error.message })
  }
}
