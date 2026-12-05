import { readFile, unlink, writeFile } from 'fs/promises'
import { randomUUID } from 'crypto'
import { tmpdir } from 'os'
import { join } from 'path'
import { showSaveDialogFfi } from './save-ffi.js'

/**
 * 保存对话框。
 *
 * @webviewjs/webview 只包装了 openFileDialog，没有保存面板，所以按平台自己接：
 * - Windows: Deno FFI 调 comdlg32.GetSaveFileNameW（在 Worker 里跑，避免卡住主线程）
 * - macOS:   osascript 的 choose file name
 * - Linux:   zenity / kdialog
 *
 * 统一返回目标路径；用户取消返回空字符串。
 */

const isWindows = process.platform === 'win32'
const isMac = process.platform === 'darwin'

const TITLE = '保存视频'

const describeFilter = fileName => {
  const lower = fileName.toLowerCase()
  if (lower.endsWith('.mkv')) return { label: 'Matroska 视频', pattern: '*.mkv', ext: 'mkv' }
  if (lower.endsWith('.mp4')) return { label: 'MP4 视频', pattern: '*.mp4', ext: 'mp4' }
  return { label: 'WebM 视频', pattern: '*.webm', ext: 'webm' }
}

// ── Windows ──────────────────────────────────────────────────────────────────

/**
 * 在自己的进程里弹原生对话框。
 * 不能借 powershell.exe：它的 manifest 把进程 UI 语言固定成 en-US，
 * 弹出来的按钮永远是 Save / Cancel。
 */
const saveWithWorker = options =>
  new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./save-worker.js', import.meta.url), { type: 'module' })

    let settled = false
    let timer = null

    const settle = (fn, value) => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      try {
        worker.terminate()
      } catch {
        // 忽略
      }
      fn(value)
    }

    timer = setTimeout(() => settle(reject, new Error('保存对话框超时')), 10 * 60 * 1000)

    worker.onmessage = event => {
      if (event.data?.error) settle(reject, new Error(event.data.error))
      else settle(resolve, event.data?.path || '')
    }

    worker.onerror = event => {
      settle(reject, new Error(event.data?.message || '保存对话框 Worker 异常'))
    }

    worker.postMessage(options)
  })

const saveOnWindows = async (fileName, initialDir) => {
  const filter = describeFilter(fileName)
  const options = {
    fileName,
    initialDir,
    title: TITLE,
    filterLabel: filter.label,
    filterPattern: filter.pattern,
    defaultExt: filter.ext,
  }

  // 优先 Worker，主线程不被阻塞
  try {
    return await saveWithWorker(options)
  } catch (error) {
    console.warn('[save] Worker 不可用，改在主线程弹窗：', error.message)
  }

  // 打包后 Worker 可能取不到文件，退回主线程直接调（会短暂卡住窗口）
  try {
    return showSaveDialogFfi(options)
  } catch (error) {
    console.warn('[save] FFI 对话框失败，回退 PowerShell：', error.message)
  }

  return saveWithPowerShell(fileName, initialDir, filter)
}

const WIN_SCRIPT = `param(
  [string]$FileName,
  [string]$InitialDir,
  [string]$OutFile,
  [string]$Filter,
  [string]$Title
)
Add-Type -AssemblyName System.Windows.Forms | Out-Null
$dlg = New-Object System.Windows.Forms.SaveFileDialog
$dlg.Title = $Title
$dlg.FileName = $FileName
if ($InitialDir -and (Test-Path -LiteralPath $InitialDir)) { $dlg.InitialDirectory = $InitialDir }
$dlg.Filter = $Filter
$dlg.AddExtension = $true
$dlg.OverwritePrompt = $true
if ($dlg.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
  [System.IO.File]::WriteAllText($OutFile, $dlg.FileName, [System.Text.Encoding]::UTF8)
}
`

const saveWithPowerShell = async (fileName, initialDir, filter) => {
  const id = randomUUID()
  const scriptPath = join(tmpdir(), `h3-save-${id}.ps1`)
  const outPath = join(tmpdir(), `h3-save-${id}.txt`)

  // PowerShell 5.1 需要 BOM 才能把脚本里的中文按 UTF-8 解析
  await writeFile(scriptPath, `\ufeff${WIN_SCRIPT}`, 'utf8')

  try {
    const command = new Deno.Command('powershell.exe', {
      args: [
        '-NoProfile',
        '-STA',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        scriptPath,
        fileName,
        initialDir,
        outPath,
        `${filter.label} (${filter.pattern})|${filter.pattern}|所有文件 (*.*)|*.*`,
        TITLE,
      ],
      stdout: 'piped',
      stderr: 'piped',
    })

    const { code, stderr } = await command.output()
    if (code !== 0) {
      const text = new TextDecoder().decode(stderr).trim()
      throw new Error(text || `保存对话框异常退出（${code}）`)
    }

    try {
      return (await readFile(outPath, 'utf8')).trim()
    } catch {
      return '' // 用户取消
    }
  } finally {
    await cleanup([scriptPath, outPath])
  }
}

// ── macOS ────────────────────────────────────────────────────────────────────

const MAC_SCRIPT = `on run argv
  set theName to item 1 of argv
  set theDir to item 2 of argv
  set theTitle to item 3 of argv
  try
    set theFile to choose file name with prompt theTitle default name theName default location (POSIX file theDir)
    return POSIX path of theFile
  on error number -128
    return ""
  end try
end run
`

const saveOnMac = async (fileName, initialDir) => {
  const id = randomUUID()
  const scriptPath = join(tmpdir(), `h3-save-${id}.applescript`)

  await writeFile(scriptPath, MAC_SCRIPT, 'utf8')

  try {
    const command = new Deno.Command('osascript', {
      args: [scriptPath, fileName, initialDir, TITLE],
      stdout: 'piped',
      stderr: 'piped',
    })

    const { code, stdout, stderr } = await command.output()
    if (code !== 0) {
      const text = new TextDecoder().decode(stderr).trim()
      throw new Error(text || `保存对话框异常退出（${code}）`)
    }

    return new TextDecoder().decode(stdout).trim()
  } finally {
    await cleanup([scriptPath])
  }
}

// ── Linux ────────────────────────────────────────────────────────────────────

const runQuiet = async (cmd, args) => {
  try {
    return await new Deno.Command(cmd, { args, stdout: 'piped', stderr: 'piped' }).output()
  } catch {
    return null // 命令不存在
  }
}

const saveOnLinux = async (fileName, initialDir) => {
  const filter = describeFilter(fileName)
  const target = join(initialDir, fileName)

  const zenity = await runQuiet('zenity', [
    '--file-selection',
    '--save',
    '--confirm-overwrite',
    `--title=${TITLE}`,
    `--filename=${target}`,
    `--file-filter=${filter.label} | ${filter.pattern}`,
  ])

  if (zenity) {
    if (zenity.code === 0) return new TextDecoder().decode(zenity.stdout).trim()
    if (zenity.code === 1) return ''
    throw new Error(new TextDecoder().decode(zenity.stderr).trim() || `zenity 异常退出（${zenity.code}）`)
  }

  const kdialog = await runQuiet('kdialog', [
    '--getsavefilename',
    target,
    `${filter.label} (${filter.pattern})`,
  ])

  if (kdialog) {
    if (kdialog.code === 0) return new TextDecoder().decode(kdialog.stdout).trim()
    if (kdialog.code === 1) return ''
    throw new Error(new TextDecoder().decode(kdialog.stderr).trim() || `kdialog 异常退出（${kdialog.code}）`)
  }

  throw new Error('没有找到 zenity 或 kdialog，无法弹出保存对话框')
}

const cleanup = async files => {
  for (const file of files) {
    try {
      await unlink(file)
    } catch {
      // 忽略清理失败
    }
  }
}

export const showSaveDialog = async ({ fileName, initialDir }) => {
  if (typeof Deno === 'undefined') throw new Error('保存对话框需要 Deno 运行时')

  if (isWindows) return saveOnWindows(fileName, initialDir)
  if (isMac) return saveOnMac(fileName, initialDir)
  return saveOnLinux(fileName, initialDir)
}
