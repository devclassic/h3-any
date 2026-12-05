import { computed, reactive } from 'vue'

export const FPS = 24

export const MODE_OPTIONS = [
  { value: 't2va', label: '文生视频' },
  { value: 'i2va', label: '图生视频' },
  { value: 'fl2va', label: '首尾帧' },
  { value: 'ref2va', label: '全能参考' },
]

export const MODE_LABEL = Object.fromEntries(MODE_OPTIONS.map(o => [o.value, o.label]))

/**
 * 加速档位：fl2va 系列用 pi-H3 适配器，ref2va 用 pika turbo。
 * steps 是选择该档位后回填的推理步数，lora 是相对 runtime/ 的权重路径。
 */
export const ACCEL_PRESETS = {
  pi: [
    { value: 'none', label: '无加速', steps: 50, lora: null },
    {
      value: 'pi2',
      label: 'pi-H3 2 步',
      steps: 2,
      lora: 'accelerate/fl2va/pi_h3_1_5_2step_adapter/diffusion_pytorch_model.safetensors',
    },
    {
      value: 'pi4',
      label: 'pi-H3 4 步',
      steps: 4,
      lora: 'accelerate/fl2va/pi_h3_1_5_4step_adapter/diffusion_pytorch_model.safetensors',
    },
  ],
  pika: [
    { value: 'none', label: '无加速', steps: 50, lora: null },
    {
      value: 'pika2',
      label: 'pika 2 步 草稿',
      steps: 2,
      lora: 'accelerate/ref2va/pika_h3_flex_turbo_2step_draft_ref2va.safetensors',
    },
    {
      value: 'pika4',
      label: 'pika 4 步',
      steps: 4,
      lora: 'accelerate/ref2va/pika_h3_flex_turbo_4step_ref2va.safetensors',
    },
    {
      value: 'pika8',
      label: 'pika 8 步 HD',
      steps: 8,
      lora: 'accelerate/ref2va/pika_h3_flex_turbo_8step_hd_ref2va.safetensors',
    },
  ],
}

export const accelOptionsFor = mode => ACCEL_PRESETS[mode === 'ref2va' ? 'pika' : 'pi']

export const findAccel = (mode, value) =>
  accelOptionsFor(mode).find(o => o.value === value) || accelOptionsFor(mode)[0]

/** 每个模式默认的加速档位：pi 系走 pi-H3，ref2va 走 pika */
export const defaultAccelFor = mode => (mode === 'ref2va' ? 'pika2' : 'pi2')

/** 0 ~ 2^32-1 的随机种子 */
export const randomSeed = () => Math.floor(Math.random() * 4294967295)

export const defaults = () => ({
  ramBudget: 8192,
  vramBudget: 6144,
  width: 352,
  height: 640,
  frames: 124,
  seed: randomSeed(),
  randomSeed: true,
  format: 'webm',
  gpuId: -1,
  roughMode: 0,
  refShortEdge: 2048,
  refVideoShortEdge: 768,
  mode: 't2va',
  accel: 'pi2',
  steps: 2,
  loras: [],
})

/** 引擎帧数只接受 17n+5，22 到 345 共 20 档 */
export const FRAME_MIN = 22
export const FRAME_MAX = 345
export const FRAME_STEP = 17

export const framesToSeconds = frames => frames / FPS

export const secondsOf = frames => (frames / FPS).toFixed(2)

export const ROUGH_OPTIONS = [
  { value: 0, label: '精确' },
  { value: 1, label: '交替文本' },
  { value: 2, label: '交替全量' },
  { value: 3, label: '冻结全量' },
]

export const FORMAT_OPTIONS = [
  { value: 'webm', label: 'WebM 有损' },
  { value: 'mkv', label: 'MKV 无损' },
]

/** Ref2VA 单次生成的上限 */
export const REF_LIMITS = { images: 9, videos: 3, audios: 3 }

const emptyAssets = () => ({
  first: null,
  last: null,
  refs: [],
  videos: [],
  audios: [],
})

export const store = reactive({
  prompt: '',
  settings: defaults(),
  assets: emptyAssets(),
  showSettings: false,
  showAssets: false,
  showOutputs: false,
  showQueue: false,
  job: {
    status: 'idle',
    progress: 0,
    message: '',
    error: '',
    outputUrl: '',
    startedAt: 0,
    finishedAt: 0,
    index: 0,
    total: 0,
    pending: 0,
  },
})

/** 当前模式下已上传的素材数量与期望数量（total 为 0 表示不限数量） */
export const assetSummary = computed(() => {
  const a = store.assets
  switch (store.settings.mode) {
    case 'i2va':
      return { used: a.first ? 1 : 0, total: 1 }
    case 'fl2va':
      return { used: (a.first ? 1 : 0) + (a.last ? 1 : 0), total: 2 }
    case 'ref2va':
      return {
        used: a.refs.length + a.videos.length + a.audios.length,
        total: REF_LIMITS.images + REF_LIMITS.videos + REF_LIMITS.audios,
      }
    default:
      return { used: 0, total: 0 }
  }
})

export const canSubmit = computed(() => {
  const s = store.settings
  const a = store.assets
  const status = store.job.status
  if (status === 'cancelling') return false
  if (status === 'running') return true // 生成中可以继续排队
  if (!store.prompt.trim()) return false
  if (s.mode === 'i2va') return !!a.first
  if (s.mode === 'fl2va') return !!a.first
  if (s.mode === 'ref2va') return a.refs.length > 0 || a.videos.length > 0
  return true
})
