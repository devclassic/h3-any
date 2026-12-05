import { mkdir, stat, writeFile } from 'fs/promises'
import { join } from 'path'
import { spawn } from 'cross-spawn'
import { ENGINE_PATH, OUTPUT_DIR, RUNTIME_DIR, ensureOutputDir } from './runtime.js'

/**
 * 引擎调用与任务队列。
 *
 * 同一时间只跑一个任务，多余的进队列，前一个结束后自动接力。
 * 页面通过 getJob() 轮询当前进度和队列长度。
 */

/** 正在跑（或刚跑完）的任务对象 */
let current = null
/** 本批次的任务记录，按提交顺序；含进行中、排队、已完成 */
const tasks = []
let seq = 0
let stopping = false

const idleState = () => ({
  id: '',
  status: 'idle',
  progress: 0,
  message: '',
  output: '',
  error: '',
  startedAt: 0,
  finishedAt: 0,
})

const jobState = () => {
  if (!current) return idleState()
  const { id, status, progress, message, output, error, startedAt, finishedAt } = current
  return { id, status, progress, message, output, error, startedAt, finishedAt }
}

const pendingOf = () => tasks.filter(task => task.status === 'pending')

export const getJob = () => ({
  ...jobState(),
  // 当前任务在本批次里排第几个 / 共几个（含已完成和排队）
  index: current ? tasks.indexOf(current) + 1 : 0,
  total: tasks.length,
  pending: pendingOf().length,
})

/** 队列列表：一行一个任务，供前端弹窗展示 */
export const getQueue = () =>
  tasks.map((task, i) => ({
    uid: task.uid,
    index: i + 1,
    prompt: task.prompt,
    mode: task.mode,
    status: task.status,
    output: task.output,
    error: task.error,
  }))

/** 删除一个还没开始跑的任务 */
export const removeTask = uid => {
  const i = tasks.findIndex(task => task.uid === uid)
  if (i < 0) return { ok: false, error: '任务不存在' }
  if (!['pending', 'cancelled'].includes(tasks[i].status)) {
    return { ok: false, error: '只能删除未开始的任务' }
  }
  tasks.splice(i, 1)
  return { ok: true }
}

const isFile = async path => {
  try {
    const info = await stat(path)
    return info.isFile()
  } catch {
    return false
  }
}

const timestamp = () => {
  const d = new Date()
  const pad = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
}

const checkNumber = (value, min, max, label) => {
  const n = Number(value)
  if (!Number.isFinite(n) || n < min || n > max) {
    throw new Error(`${label} 需在 ${min} 到 ${max} 之间`)
  }
  return Math.round(n)
}

const buildArgs = (options, outputPath) => {
  const args = []
  const {
    prompt,
    mode,
    width,
    height,
    frames,
    steps,
    seed,
    ramBudget,
    vramBudget,
    roughMode,
    gpuId,
    refShortEdge,
    refVideoShortEdge,
    first,
    last,
    refs = [],
    videos = [],
    audios = [],
    loras = [],
  } = options

  if (mode === 't2va') {
    args.push('-t', 't2va')
  } else if (mode === 'i2va') {
    args.push('-t', 'fl2va', '-i', first)
  } else if (mode === 'fl2va') {
    args.push('-t', 'fl2va', '-i', first)
    if (last) args.push('--last-image', last)
  } else {
    args.push('-t', 'ref2va')
    for (const image of refs) args.push('-i', image)
    for (const video of videos) args.push('--reference-video', video)
    for (const audio of audios) args.push('--reference-audio', audio)
    if (refShortEdge && refShortEdge !== 2048) {
      args.push('--reference-short-edge', String(refShortEdge))
    }
    if (refVideoShortEdge && refVideoShortEdge !== 768) {
      args.push('--reference-video-short-edge', String(refVideoShortEdge))
    }
  }

  args.push('-p', prompt)
  args.push('-s', `${width},${height}`)
  args.push('-f', String(frames))
  // -l 数的是调度点（含收尾的 0 点），前端存的是 DiT 前向次数，所以 +1
  args.push('-l', String(steps + 1))
  args.push('-r', String(seed))
  args.push('-o', outputPath)

  if (ramBudget) args.push('--ram-budget', String(ramBudget))
  if (vramBudget) args.push('--vram-budget', String(vramBudget))
  if (roughMode) args.push('--rough-mode', String(roughMode))
  if (gpuId >= 0) args.push('-g', String(gpuId))

  for (const lora of loras) {
    args.push('--lora', lora.path)
    args.push('--lora-scale', String(lora.scale ?? 1))
  }

  return args
}

const validate = async options => {
  if (!options || typeof options !== 'object') throw new Error('参数无效')
  if (!String(options.prompt || '').trim()) throw new Error('提示词不能为空')

  const mode = options.mode
  if (!['t2va', 'i2va', 'fl2va', 'ref2va'].includes(mode)) throw new Error('生成模式无效')

  const width = checkNumber(options.width, 32, 4096, '视频宽')
  const height = checkNumber(options.height, 32, 4096, '视频高')
  if (width % 32 || height % 32) throw new Error('视频尺寸需为 32 的倍数')

  const frames = checkNumber(options.frames, 22, 345, '帧数')
  if ((frames - 5) % 17) throw new Error('帧数需为 17n+5')

  const steps = checkNumber(options.steps, 1, 100, '推理步数')
  const seed = Number(options.seed)
  if (!Number.isInteger(seed) || seed < 0) throw new Error('种子需为非负整数')

  const format = options.format === 'mkv' ? 'mkv' : 'webm'

  // 素材存在性
  const needFiles = []
  if (mode === 'i2va' || mode === 'fl2va') {
    if (!options.first) throw new Error('请先选择首帧图')
    needFiles.push(options.first)
  }
  if (mode === 'fl2va' && options.last) needFiles.push(options.last)
  if (mode === 'ref2va') {
    if (!options.refs?.length && !options.videos?.length) {
      throw new Error('全能参考至少需要一张图或一段视频')
    }
    needFiles.push(...(options.refs || []), ...(options.videos || []), ...(options.audios || []))
  }

  for (const file of needFiles) {
    if (!(await isFile(file))) throw new Error(`素材不存在：${file}`)
  }

  const loras = []
  for (const lora of options.loras || []) {
    if (!lora?.path) continue
    const abs = join(RUNTIME_DIR, lora.path)
    if (!(await isFile(abs))) throw new Error(`LoRA 不存在：${lora.path}`)
    loras.push({ path: lora.path, scale: Number(lora.scale ?? 1) })
  }

  return {
    prompt: String(options.prompt).trim(),
    mode,
    width,
    height,
    frames,
    steps,
    seed,
    format,
    ramBudget: checkNumber(options.ramBudget ?? 8192, 0, 262144, '内存上限'),
    vramBudget: checkNumber(options.vramBudget ?? 6144, 0, 262144, '显存上限'),
    roughMode: Math.min(3, Math.max(0, Number(options.roughMode) || 0)),
    gpuId: Number.isInteger(options.gpuId) ? options.gpuId : -1,
    refShortEdge: Number(options.refShortEdge) || 2048,
    refVideoShortEdge: Number(options.refVideoShortEdge) || 768,
    first: options.first || '',
    last: options.last || '',
    refs: options.refs || [],
    videos: options.videos || [],
    audios: options.audios || [],
    loras,
  }
}

/** 引擎的进度可能用 \r 原地刷新，行分隔要同时认 \r 和 \n */
const watch = (stream, onLine) => {
  if (!stream) return
  const decoder = new TextDecoder()
  let buffer = ''

  const pump = async () => {
    for await (const chunk of stream) {
      buffer += decoder.decode(chunk, { stream: true })

      let index = buffer.search(/[\r\n]/)
      while (index >= 0) {
        const line = buffer.slice(0, index)
        buffer = buffer.slice(index + 1)
        if (line.trim()) onLine(line)
        index = buffer.search(/[\r\n]/)
      }
    }
    if (buffer.trim()) onLine(buffer)
  }

  pump().catch(() => {})
}

/** 结束子进程 */
const killChild = child => {
  if (!child) return
  try {
    child.kill()
  } catch {
    // 忽略
  }
}

/** kill 没生效时的补救：直接发 SIGKILL（Windows 上同样映射为强制终止） */
const hardKill = child => {
  if (!child) return
  try {
    child.kill('SIGKILL')
  } catch {
    // 忽略
  }
}

/** 兜底：取消指令发出后若进程迟迟不退出，直接判定为已取消 */
const settleCancelled = task => {
  if (!task || task.status !== 'cancelling') return
  task.status = 'cancelled'
  task.message = ''
  task.output = ''
  task.finishedAt = Date.now()
  if (current === task) next()
}

/** 把引擎的报错翻译成能照着做的提示；认不出就返回空串 */
const explainFailure = task => {
  const text = task.log.join('\n')
  const budget = task.options || {}

  // 内存规划阶段就放弃：DiT core needs at least X MiB RAM and Y MiB VRAM
  const need = /needs at least (\d+) MiB RAM and (\d+) MiB VRAM/i.exec(text)
  if (need) {
    const ram = Number(need[1])
    const vram = Number(need[2])
    const short = []
    if (budget.ramBudget && ram > budget.ramBudget) short.push(`内存 ${budget.ramBudget} → 至少 ${ram}`)
    if (budget.vramBudget && vram > budget.vramBudget) short.push(`显存 ${budget.vramBudget} → 至少 ${vram}`)
    if (short.length) {
      return `上限不够：${short.join('，')} MiB。请在「参数设置」把上限调大，或填 0 让引擎自动分配。`
    }
  }

  if (/cannot read PNG, JPEG or WebP image dimensions/i.test(text)) {
    return '图片读不出来：引擎只支持 PNG / JPEG / WebP，且文件要完整。换一张图或另存为 PNG 再试。'
  }

  if (/image dimension too large/i.test(text)) {
    return '图片尺寸超出上限，请先缩小图片。'
  }

  if (/failed to initialize Vulkan|requested Vulkan device is unavailable/i.test(text)) {
    return 'Vulkan 初始化失败：显卡驱动异常，或显存被其它程序占满。'
  }

  return ''
}

/** 真正跑一个队列里的任务，结束后自动接力下一个 */
const execute = async task => {
  const clean = task.options
  const name = `h3-${timestamp()}.${clean.format}`
  const outputPath = join(OUTPUT_DIR, name)

  // 先同步落状态再 await，否则 current 会晚一个 tick 才生效，
  // 外界会短暂看到「空闲」，此时还能把刚启动的任务删掉
  task.id = name
  task.status = 'running'
  task.progress = 0
  task.message = '正在启动引擎'
  task.output = ''
  task.error = ''
  task.log = []
  task.outputPath = outputPath
  task.startedAt = Date.now()
  task.finishedAt = 0
  current = task

  const args = buildArgs(clean, outputPath)

  try {
    await ensureOutputDir()
  } catch (error) {
    task.status = 'error'
    task.error = `无法创建输出目录：${error.message}`
    task.finishedAt = Date.now()
    next()
    return
  }

  // 准备工作期间就被取消了，就别再启动引擎
  if (task.cancelled) {
    settleCancelled(task)
    return
  }

  let child
  try {
    // cross-spawn 的 windowsHide 会让引擎拿到一个「没有窗口」的控制台，
    // 打包成 GUI 程序后不会再弹黑框；stdio 用管道保持进度输出
    child = spawn(ENGINE_PATH, args, {
      cwd: RUNTIME_DIR,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    })
  } catch (error) {
    task.status = 'error'
    task.error = `无法启动引擎：${error.message}`
    task.finishedAt = Date.now()
    next()
    return
  }

  task.child = child

  // 进程刚起来就被取消的情况：此时才能拿到 pid
  if (task.cancelled) killChild(child)

  /**
   * 引擎日志实例：
   *   loading text_encoder/text_encoder
   *   conditioning 169.08 s
   *   loading transformer/fl2va/transformer-core
   *   DiT load 107.00 s
   *   DiT 1/1 13.51 s          ← 采样进度
   *   DiT total 13.51 s
   *   loading vae/decoder
   *   video VAE 1/1
   *   VAE and media output 10.34 s, total 379.78 s
   */
  const onLine = line => {
    if (!line.trim()) return
    task.raw = line

    // 留一份最近的输出，失败时用它说明原因
    task.log.push(line)
    if (task.log.length > 200) task.log.shift()

    const dit = line.match(/^DiT\s+(\d+)\s*\/\s*(\d+)/i)
    if (dit) {
      const done = Number(dit[1])
      const total = Math.max(1, Number(dit[2]))
      task.progress = Math.min(86, 20 + Math.round((done / total) * 66))
      task.message = `采样 ${done} / ${total}`
      return
    }

    const vae = line.match(/^video VAE\s+(\d+)\s*\/\s*(\d+)/i)
    if (vae) {
      const done = Number(vae[1])
      const total = Math.max(1, Number(vae[2]))
      task.progress = Math.min(96, 88 + Math.round((done / total) * 8))
      task.message = '解码视频'
      return
    }

    const load = line.match(/^loading\s+(.+)$/i)
    if (load) {
      if (task.progress < 20) task.progress = Math.max(task.progress, 4)
      task.message = `加载 ${load[1].split('/').pop()}`
      return
    }

    if (/^conditioning\s/i.test(line)) {
      task.progress = Math.max(task.progress, 15)
      task.message = '文本编码完成'
      return
    }

    if (/^modulation bank/i.test(line)) {
      task.progress = Math.max(task.progress, 18)
      task.message = '调制缓存就绪'
      return
    }

    if (/^DiT load/i.test(line)) {
      task.progress = Math.max(task.progress, 20)
      task.message = '模型已加载'
      return
    }

    if (/^VAE and media output/i.test(line)) {
      task.progress = Math.max(task.progress, 97)
      task.message = '封装视频'
    }
  }

  watch(child.stdout, onLine)
  watch(child.stderr, onLine)

  ;(async () => {
    const { code, signal } = await new Promise(resolve => {
      child.on('close', (code, signal) => resolve({ code, signal }))
    })
    const finished = current === task
    task.finishedAt = Date.now()

    if (task.cancelled) {
      task.status = 'cancelled'
      task.message = ''
      task.output = ''
    } else if (code === 0 && (await isFile(outputPath))) {
      task.status = 'done'
      task.progress = 100
      task.message = ''
      task.output = name
    } else if (finished) {
      task.status = 'error'
      const head = `引擎退出（${signal ? `信号 ${signal}` : `代码 ${code}`}）`
      const hint = explainFailure(task)
      const tail = task.log.slice(-4).join('\n').trim()
      task.error = [head, hint, tail].filter(Boolean).join('\n')
      task.message = ''
      // 完整输出落盘，方便排查
      try {
        await writeFile(join(OUTPUT_DIR, 'last-error.log'), `${task.log.join('\n')}\n`, 'utf8')
      } catch {
        // 忽略
      }
    }

    if (finished) next()
  })()
}

/** 队列接力：取下一个还没开始的任务 */
const next = () => {
  if (stopping) return
  const task = tasks.find(item => item.status === 'pending')
  if (task) execute(task)
}

/**
 * 只算内存规划，不跑推理。
 * 前端改宽高/时长时用它实时提示「至少需要多少内存和显存」。
 */
export const estimateMemory = async options => {
  if (current && (current.status === 'running' || current.status === 'cancelling')) {
    return { ok: false, error: '生成中，暂不估算' }
  }

  let clean
  try {
    clean = await validate(options)
  } catch (error) {
    return { ok: false, error: error.message }
  }

  await ensureOutputDir()
  const args = ['--estimate-memory', ...buildArgs(clean, join(OUTPUT_DIR, '__estimate.webm'))]

  let child
  try {
    child = spawn(ENGINE_PATH, args, {
      cwd: RUNTIME_DIR,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  } catch (error) {
    return { ok: false, error: `无法启动引擎：${error.message}` }
  }

  let text = ''
  child.stdout?.on('data', chunk => {
    text += chunk
  })
  child.stderr?.on('data', chunk => {
    text += chunk
  })

  const code = await new Promise(resolve => {
    child.on('error', () => resolve(-1))
    child.on('close', code => resolve(code))
  })

  const need = /needs at least (\d+) MiB RAM and (\d+) MiB VRAM/i.exec(text)
  if (need) {
    return {
      ok: false,
      need: { ram: Number(need[1]), vram: Number(need[2]) },
      error: '当前上限不够',
    }
  }

  const peak = /Estimated selected peak RAM (\d+) MiB, VRAM (\d+) MiB/i.exec(text)
  if (code === 0 && peak) {
    return { ok: true, ram: Number(peak[1]), vram: Number(peak[2]) }
  }

  const tail = text.trim().split('\n').slice(-3).join('\n')
  return { ok: false, error: tail || `估算失败（代码 ${code}）` }
}

/** 加入队列；空闲时立刻开始 */
export const startJob = async options => {
  if (current && current.status === 'cancelling') {
    return { ok: false, error: '正在取消，请稍候' }
  }

  let clean
  try {
    clean = await validate(options)
  } catch (error) {
    return { ok: false, error: error.message }
  }

  const busy = (current && current.status === 'running') || pendingOf().length > 0

  // 全空闲时开新的一批，上一批的记录清掉（历史成品在「已生成」里）
  if (!busy) {
    tasks.length = 0
    current = null
    stopping = false
  }

  const task = {
    uid: ++seq,
    id: '',
    prompt: clean.prompt,
    mode: clean.mode,
    status: 'pending',
    progress: 0,
    message: '',
    output: '',
    error: '',
    startedAt: 0,
    finishedAt: 0,
    options: clean,
  }
  tasks.push(task)

  if (busy) {
    return {
      ok: true,
      queued: true,
      position: pendingOf().length,
      index: tasks.indexOf(task) + 1,
      total: tasks.length,
    }
  }

  execute(task)
  return { ok: true, queued: false, index: 1, total: tasks.length }
}

/** 取消当前任务并清空队列 */
export const cancelAll = () => {
  let dropped = 0
  for (const task of tasks) {
    if (task.status === 'pending') {
      task.status = 'cancelled'
      dropped++
    }
  }
  stopping = true

  let cancelled = false
  if (current && (current.status === 'running' || current.status === 'cancelling')) {
    const target = current
    target.cancelled = true
    target.status = 'cancelling'
    target.message = '正在停止'
    killChild(target.child)
    // 进程没起来或杀不掉时，别让界面一直卡在「停止中」
    setTimeout(() => {
      if (target.status !== 'cancelling') return
      hardKill(target.child)
      settleCancelled(target)
    }, 4000)
    cancelled = true
  }

  return { cancelled, dropped }
}
