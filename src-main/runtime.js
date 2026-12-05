import { copyFile, mkdir, readFile, readdir, stat, unlink } from 'fs/promises'
import { basename, dirname, join, resolve, sep } from 'path'
import { showSaveDialog } from './dialog.js'

/**
 * 应用目录（放 runtime / output 的地方）。
 *
 * 编译成 exe 后 `import.meta.dirname` 指向 `<exe>\src-main` 这个内嵌虚拟路径，
 * 读不到磁盘上的 runtime，所以这里用 Deno.execPath() 的真实目录。
 * 优先找 exe 同级的 runtime，没有再退回上一级。
 */
const resolveAppDir = () => {
  if (process.env.NODE_ENV === 'development') return join(import.meta.dirname, '..')
  if (typeof Deno === 'undefined') return import.meta.dirname

  const execPath = Deno.execPath()

  // 没 compile 时 execPath 是 deno 本体，此时按源码位置推算
  if (/(^|[\\/])deno(\.exe)?$/i.test(execPath)) return join(import.meta.dirname, '..')

  const exeDir = dirname(execPath)
  const hasRuntime = dir => {
    try {
      return Deno.statSync(join(dir, 'runtime')).isDirectory
    } catch {
      return false
    }
  }

  if (hasRuntime(exeDir)) return exeDir
  const parent = join(exeDir, '..')
  if (hasRuntime(parent)) return parent
  return exeDir
}

export const ROOT_DIR = resolveAppDir()

export const RUNTIME_DIR = join(ROOT_DIR, 'runtime')

export const ENGINE_PATH = join(
  RUNTIME_DIR,
  'engine',
  process.platform === 'win32' ? 'h3-ncnn-vulkan.exe' : 'h3-ncnn-vulkan',
)

export const LORA_DIR = join(RUNTIME_DIR, 'lora')

/** 生成结果统一放在应用目录下的 output */
export const OUTPUT_DIR = join(ROOT_DIR, 'output')

const MEDIA_EXT = /\.(webm|mkv|mp4)$/i

const toPosix = p => p.split(sep).join('/')

/**
 * 扫描 runtime/lora 下的 .safetensors。
 * path 是相对 runtime 的路径（直接能喂给引擎的 --lora），name 是文件名。
 */
export const listLoras = async () => {
  const found = []

  const walk = async (dir, prefix, depth) => {
    if (depth > 3) return
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name
      if (entry.isDirectory()) {
        await walk(join(dir, entry.name), rel, depth + 1)
      } else if (entry.name.toLowerCase().endsWith('.safetensors')) {
        found.push({ name: entry.name, path: toPosix(join('lora', rel)) })
      }
    }
  }

  await walk(LORA_DIR, '', 0)
  return found.sort((a, b) => a.path.localeCompare(b.path))
}

export const ensureOutputDir = () => mkdir(OUTPUT_DIR, { recursive: true })

/** 列出 output 下已生成的视频，按修改时间倒序 */
export const listOutputs = async () => {
  await ensureOutputDir()

  let entries = []
  try {
    entries = await readdir(OUTPUT_DIR, { withFileTypes: true })
  } catch {
    return []
  }

  const items = []
  for (const entry of entries) {
    if (!entry.isFile() || !MEDIA_EXT.test(entry.name)) continue
    try {
      const info = await stat(join(OUTPUT_DIR, entry.name))
      items.push({ name: entry.name, size: info.size, mtime: info.mtimeMs })
    } catch {
      // 文件可能在扫描期间被删除，跳过
    }
  }

  return items.sort((a, b) => b.mtime - a.mtime)
}

/** 读取图片并转成 data URL，供页面显示素材缩略图 */
export const readMediaThumb = async path => {
  if (typeof path !== 'string' || !path) return ''
  if (!/\.(png|jpe?g|webp|gif|bmp)$/i.test(path)) return ''

  try {
    const info = await stat(path)
    if (!info.isFile() || info.size > 8 * 1024 * 1024) return ''
    const data = await readFile(path)
    const ext = path.split('.').pop().toLowerCase()
    const type = ext === 'jpg' ? 'jpeg' : ext
    return `data:image/${type};base64,${data.toString('base64')}`
  } catch {
    return ''
  }
}

/** 删除已生成的视频，只接受 output 目录下的纯文件名 */
export const deleteOutput = async name => {
  if (typeof name !== 'string' || !name || name !== basename(name)) {
    throw new Error('非法的文件名')
  }
  if (!MEDIA_EXT.test(name)) throw new Error('不支持的文件类型')

  await unlink(join(OUTPUT_DIR, name))
  return true
}

/** 弹出保存对话框，把生成结果另存到用户选择的位置
 * 返回目标路径；用户取消返回空字符串
 */
export const downloadOutput = async name => {
  if (typeof name !== 'string' || !name || name !== basename(name)) {
    throw new Error('非法的文件名')
  }
  if (!MEDIA_EXT.test(name)) throw new Error('不支持的文件类型')

  const source = join(OUTPUT_DIR, name)
  await stat(source)

  const target = await showSaveDialog({ fileName: name, initialDir: OUTPUT_DIR })
  if (!target) return ''
  if (resolve(target) === resolve(source)) return target

  await copyFile(source, target)
  return target
}
