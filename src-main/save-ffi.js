/**
 * Windows 原生保存对话框（同步）。
 *
 * 必须在自己的进程里调用 —— powershell.exe 的 manifest 把进程 UI 语言写死成
 * en-US，借它弹出来的按钮永远是 Save / Cancel。
 *
 * 这个函数会阻塞到对话框关闭，所以正常流程放在 Worker 里跑（save-worker.js）；
 * 打包后 Worker 不可用时，退回主线程直接调用。
 */

const OFN_OVERWRITEPROMPT = 0x00000002
const OFN_NOCHANGEDIR = 0x00000008
const OFN_PATHMUSTEXIST = 0x00000800
const OFN_EXPLORER = 0x00080000

const STRUCT_SIZE = 152 // OPENFILENAMEW 在 x64 下的大小
const FILE_CHARS = 32768

const utf16 = text => {
  const buffer = new Uint8Array((text.length + 1) * 2)
  const view = new DataView(buffer.buffer)
  for (let i = 0; i < text.length; i += 1) view.setUint16(i * 2, text.charCodeAt(i), true)
  view.setUint16(text.length * 2, 0, true)
  return buffer
}

const readUtf16 = (buffer, maxChars) => {
  const view = new DataView(buffer.buffer)
  let end = 0
  while (end < maxChars && view.getUint16(end * 2, true) !== 0) end += 1
  let text = ''
  for (let i = 0; i < end; i += 1) text += String.fromCharCode(view.getUint16(i * 2, true))
  return text
}

const toBig = value => {
  if (!value) return 0n
  return typeof value === 'bigint' ? value : Deno.UnsafePointer.value(value)
}

let libs = null

const loadLibs = () => {
  if (libs) return libs
  libs = {
    comdlg: Deno.dlopen('comdlg32.dll', {
      GetSaveFileNameW: { parameters: ['pointer'], result: 'i32' },
      CommDlgExtendedError: { parameters: [], result: 'u32' },
    }),
    user32: Deno.dlopen('user32.dll', {
      GetForegroundWindow: { parameters: [], result: 'pointer' },
    }),
  }
  return libs
}

/**
 * @returns {string} 目标路径；用户取消返回空字符串
 */
export const showSaveDialogFfi = ({
  fileName,
  initialDir,
  title,
  filterLabel,
  filterPattern,
  defaultExt,
}) => {
  const { comdlg, user32 } = loadLibs()

  const filterBuf = utf16(
    `${filterLabel} (${filterPattern})\u0000${filterPattern}\u0000所有文件 (*.*)\u0000*.*\u0000\u0000`,
  )

  const fileBuf = new Uint8Array(FILE_CHARS * 2)
  // lpstrInitialDir 在新式对话框里经常被忽略，把完整路径塞进 lpstrFile 才稳
  const separator = initialDir && !/[\\/]$/.test(initialDir) ? '\\' : ''
  const startPath = initialDir ? `${initialDir}${separator}${fileName}` : fileName
  const nameBuf = utf16(startPath)
  fileBuf.set(nameBuf.subarray(0, Math.min(nameBuf.length, fileBuf.length)))

  const dirBuf = utf16(initialDir || '')
  const titleBuf = utf16(title || '')
  const extBuf = utf16(defaultExt || '')

  const struct = new ArrayBuffer(STRUCT_SIZE)
  const view = new DataView(struct)
  const ptr = value => toBig(Deno.UnsafePointer.of(value))

  view.setUint32(0, STRUCT_SIZE, true)
  view.setBigUint64(8, toBig(user32.symbols.GetForegroundWindow()), true) // hwndOwner
  view.setBigUint64(16, 0n, true) // hInstance
  view.setBigUint64(24, ptr(filterBuf), true) // lpstrFilter
  view.setBigUint64(32, 0n, true) // lpstrCustomFilter
  view.setUint32(40, 0, true) // nMaxCustFilter
  view.setUint32(44, 1, true) // nFilterIndex
  view.setBigUint64(48, ptr(fileBuf), true) // lpstrFile
  view.setUint32(56, FILE_CHARS, true) // nMaxFile
  view.setBigUint64(64, 0n, true) // lpstrFileTitle
  view.setUint32(72, 0, true) // nMaxFileTitle
  view.setBigUint64(80, ptr(dirBuf), true) // lpstrInitialDir
  view.setBigUint64(88, ptr(titleBuf), true) // lpstrTitle
  view.setUint32(96, OFN_EXPLORER | OFN_PATHMUSTEXIST | OFN_OVERWRITEPROMPT | OFN_NOCHANGEDIR, true)
  view.setBigUint64(104, ptr(extBuf), true) // lpstrDefExt

  const ok = comdlg.symbols.GetSaveFileNameW(Deno.UnsafePointer.of(new Uint8Array(struct)))

  if (ok) return readUtf16(fileBuf, FILE_CHARS)

  const code = comdlg.symbols.CommDlgExtendedError()
  if (code) throw new Error(`保存对话框错误 0x${code.toString(16)}`)
  return ''
}
