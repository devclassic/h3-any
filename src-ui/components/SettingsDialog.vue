<template>
  <el-dialog v-model="visible" title="参数设置" width="92%" append-to-body class="settings-dialog">
    <el-form label-width="72px" label-position="left" class="form" @submit.prevent>
      <el-form-item label="内存上限">
        <el-input-number
          v-model="draft.ramBudget"
          class="grow"
          :min="0"
          :max="262144"
          :step="512"
          controls-position="right"
        />
        <span class="unit">MiB</span>
      </el-form-item>

      <el-form-item label="显存上限">
        <el-input-number
          v-model="draft.vramBudget"
          class="grow"
          :min="0"
          :max="262144"
          :step="512"
          controls-position="right"
        />
        <span class="unit">MiB</span>
      </el-form-item>

      <el-form-item label="视频尺寸">
        <el-input-number
          v-model="draft.width"
          class="grow"
          :min="32"
          :max="4096"
          :step="32"
          :controls="false"
        />
        <span class="times">×</span>
        <el-input-number
          v-model="draft.height"
          class="grow"
          :min="32"
          :max="4096"
          :step="32"
          :controls="false"
        />
        <el-button class="snap" @click="snapSize">32倍数</el-button>
      </el-form-item>

      <el-form-item label="时长">
        <div class="slider-row">
          <el-slider
            v-model="draft.frames"
            class="grow"
            :min="FRAME_MIN"
            :max="FRAME_MAX"
            :step="FRAME_STEP"
            :show-tooltip="false"
          />
          <span class="slider-value">{{ draft.frames }} 帧 · {{ secondsOf(draft.frames) }}s</span>
        </div>
      </el-form-item>

      <div class="estimate" :class="{ bad: estimateBad, busy: estimating }">
        {{ estimateText }}
      </div>

      <el-form-item label="生成模式">
        <el-select v-model="draft.mode" class="grow" placeholder="请选择生成模式">
          <el-option
            v-for="item in MODE_OPTIONS"
            :key="item.value"
            :label="item.label"
            :value="item.value"
          />
        </el-select>
      </el-form-item>

      <el-form-item label="加速模式">
        <el-select v-model="draft.accel" class="grow" placeholder="请选择加速模式">
          <el-option
            v-for="item in accelOptions"
            :key="item.value"
            :label="item.label"
            :value="item.value"
          />
        </el-select>
      </el-form-item>

      <el-form-item label="推理步数">
        <el-input-number
          v-model="draft.steps"
          class="grow"
          :min="1"
          :max="100"
          :step="1"
          :disabled="stepsLocked"
          controls-position="right"
        />
      </el-form-item>

      <el-form-item label="种子">
        <el-input-number
          v-model="draft.seed"
          class="grow"
          :min="0"
          :max="4294967295"
          :step="1"
          :controls="false"
          :disabled="draft.randomSeed"
        />
        <el-button
          class="snap"
          :disabled="draft.randomSeed"
          @click="draft.seed = randomSeed()"
        >
          随机
        </el-button>
        <el-checkbox v-model="draft.randomSeed" class="seed-toggle">每次随机</el-checkbox>
      </el-form-item>

      <el-form-item label="输出格式">
        <el-select v-model="draft.format" class="grow">
          <el-option
            v-for="item in FORMAT_OPTIONS"
            :key="item.value"
            :label="item.label"
            :value="item.value"
          />
        </el-select>
      </el-form-item>

      <el-form-item label="画质档">
        <el-select v-model="draft.roughMode" class="grow">
          <el-option
            v-for="item in ROUGH_OPTIONS"
            :key="item.value"
            :label="item.label"
            :value="item.value"
          />
        </el-select>
      </el-form-item>

      <el-form-item label="显卡">
        <el-input-number
          v-model="draft.gpuId"
          class="grow"
          :min="-1"
          :max="15"
          :step="1"
          controls-position="right"
        />
      </el-form-item>

      <template v-if="draft.mode === 'ref2va'">
        <el-form-item label="参考图短边">
          <el-input-number
            v-model="draft.refShortEdge"
            class="grow"
            :min="256"
            :max="4096"
            :step="64"
            :controls="false"
          />
        </el-form-item>

        <el-form-item label="参考视频短边">
          <el-input-number
            v-model="draft.refVideoShortEdge"
            class="grow"
            :min="256"
            :max="4096"
            :step="64"
            :controls="false"
          />
        </el-form-item>
      </template>

      <el-form-item label="LoRA">
        <div class="lora">
          <div class="lora-head">
            <el-button size="small" :loading="loadingLoras" @click="addLora">添加 LoRA</el-button>
            <span class="note">已加载 {{ activeLoras.length }} 个</span>
          </div>
          <el-table v-if="draft.loras.length" :data="draft.loras" size="small" border class="lora-table">
            <el-table-column label="名称">
              <template #default="{ row }">
                <el-select
                  v-model="row.path"
                  size="small"
                  filterable
                  placeholder="选择 LoRA"
                  class="lora-select"
                  :title="row.name"
                  @change="onLoraChange(row)"
                >
                  <el-option
                    v-for="file in optionsFor(row)"
                    :key="file.path"
                    :label="file.name"
                    :value="file.path"
                  />
                </el-select>
              </template>
            </el-table-column>
            <el-table-column label="权重" width="82">
              <template #default="{ row }">
                <el-input-number
                  v-model="row.scale"
                  size="small"
                  :min="0"
                  :max="2"
                  :step="0.05"
                  :precision="2"
                  :controls="false"
                  class="scale"
                />
              </template>
            </el-table-column>
            <el-table-column label="操作" width="52" align="center">
              <template #default="{ $index }">
                <el-button link type="danger" size="small" @click="draft.loras.splice($index, 1)">
                  删除
                </el-button>
              </template>
            </el-table-column>
          </el-table>
        </div>
      </el-form-item>
    </el-form>

    <template #footer>
      <div class="footer">
        <el-button @click="reset">恢复默认</el-button>
        <div class="footer-right">
          <el-button @click="visible = false">取消</el-button>
          <el-button type="primary" @click="confirm">确定</el-button>
        </div>
      </div>
    </template>
  </el-dialog>
</template>

<script setup>
  import { computed, reactive, ref, watch } from 'vue'
  import { ElMessage } from 'element-plus'
  import { estimateMemory, listLoras } from '../lib/api'
  import {
    FORMAT_OPTIONS,
    FRAME_MAX,
    FRAME_MIN,
    FRAME_STEP,
    MODE_OPTIONS,
    ROUGH_OPTIONS,
    accelOptionsFor,
    defaultAccelFor,
    defaults,
    findAccel,
    randomSeed,
    secondsOf,
    store,
  } from '../store'

  const visible = defineModel('visible', { type: Boolean, default: false })

  const clone = value => JSON.parse(JSON.stringify(value))

  const draft = reactive(defaults())

  const accelOptions = computed(() => accelOptionsFor(draft.mode))
  const stepsLocked = computed(() => draft.accel !== 'none')
  const activeLoras = computed(() => draft.loras.filter(row => row.path))

  const loraFiles = ref([])
  const loadingLoras = ref(false)

  // ── 内存/显存预估 ────────────────────────────────────────────────────────────
  // 直接问引擎（--estimate-memory），比自己维护一张对照表准，任何宽高帧数都能算
  const need = ref(null)
  const needError = ref('')
  const estimating = ref(false)
  let estimateTimer = null
  let estimateSeq = 0

  const estimateOptions = () => {
    const a = store.assets
    const accel = findAccel(draft.mode, draft.accel)
    const loras = []
    if (accel.lora) loras.push({ path: accel.lora, scale: 1 })
    for (const item of draft.loras) if (item.path) loras.push({ path: item.path, scale: item.scale })

    return {
      prompt: 'estimate',
      mode: draft.mode,
      width: draft.width,
      height: draft.height,
      frames: draft.frames,
      steps: draft.steps,
      seed: draft.seed,
      format: draft.format,
      ramBudget: draft.ramBudget,
      vramBudget: draft.vramBudget,
      roughMode: draft.roughMode,
      gpuId: draft.gpuId,
      refShortEdge: draft.refShortEdge,
      refVideoShortEdge: draft.refVideoShortEdge,
      first: a.first?.path || '',
      last: a.last?.path || '',
      refs: a.refs.map(item => item.path).filter(Boolean),
      videos: a.videos.map(item => item.path).filter(Boolean),
      audios: a.audios.map(item => item.path).filter(Boolean),
      loras,
    }
  }

  const runEstimate = async () => {
    const options = estimateOptions()

    if (['i2va', 'fl2va'].includes(options.mode) && !options.first) {
      need.value = null
      needError.value = '选择首帧图后可估算'
      return
    }
    if (options.mode === 'ref2va' && !options.refs.length && !options.videos.length) {
      need.value = null
      needError.value = '选择参考素材后可估算'
      return
    }

    const seq = ++estimateSeq
    estimating.value = true
    const res = await estimateMemory(options)
    if (seq !== estimateSeq) return
    estimating.value = false

    if (res.ok) {
      need.value = { ram: res.ram, vram: res.vram }
      needError.value = ''
      return
    }
    need.value = res.need || null
    needError.value = res.error || '估算失败'
  }

  const scheduleEstimate = () => {
    clearTimeout(estimateTimer)
    estimateTimer = setTimeout(runEstimate, 700)
  }

  const estimateBad = computed(() => {
    if (!need.value) return false
    const { ram, vram } = need.value
    if (draft.ramBudget && ram > draft.ramBudget) return true
    if (draft.vramBudget && vram > draft.vramBudget) return true
    return false
  })

  const estimateText = computed(() => {
    if (estimating.value) return '正在估算内存需求…'
    if (!need.value) return needError.value || ''

    const { ram, vram } = need.value
    const base = `预计需要 内存 ${ram} MiB / 显存 ${vram} MiB`

    if (!estimateBad.value) return base

    const short = []
    if (draft.ramBudget && ram > draft.ramBudget) short.push(`内存上限 ${draft.ramBudget}`)
    if (draft.vramBudget && vram > draft.vramBudget) short.push(`显存上限 ${draft.vramBudget}`)
    return `${base}，超过当前${short.join(' / ')}，请调大或填 0 自动分配`
  })

  const refreshLoras = async () => {
    loadingLoras.value = true
    try {
      loraFiles.value = await listLoras()
    } finally {
      loadingLoras.value = false
    }
  }

  watch(
    visible,
    open => {
      if (!open) {
        clearTimeout(estimateTimer)
        estimateSeq += 1
        return
      }
      Object.assign(draft, clone(store.settings))
      refreshLoras()
      scheduleEstimate()
    },
    { immediate: true },
  )

  // 宽高、时长、模式、加速、上限变化时重新估算（防抖）
  watch(
    () => [
      draft.width,
      draft.height,
      draft.frames,
      draft.mode,
      draft.accel,
      draft.ramBudget,
      draft.vramBudget,
      draft.refShortEdge,
      draft.refVideoShortEdge,
      activeLoras.value.length,
    ],
    () => {
      if (visible.value) scheduleEstimate()
    },
  )

  const snap32 = value => {
    const n = Math.round((Number(value) || 32) / 32) * 32
    return Math.min(4096, Math.max(32, n))
  }

  const snapSize = () => {
    draft.width = snap32(draft.width)
    draft.height = snap32(draft.height)
  }

  // 加速档位变化时同步推理步数（含模式切换导致的档位重置）
  watch(
    () => draft.accel,
    value => {
      const preset = findAccel(draft.mode, value)
      if (preset.value !== value) draft.accel = preset.value
      draft.steps = preset.steps
    },
  )

  watch(
    () => draft.mode,
    mode => {
      // 切模式时该档位可能不存在，落到模式默认的 2 步加速
      if (!accelOptionsFor(mode).some(item => item.value === draft.accel)) {
        draft.accel = defaultAccelFor(mode)
      }
    },
  )

  /** 下拉里排除其他行已经选中的 LoRA */
  const optionsFor = row =>
    loraFiles.value.filter(
      file => !draft.loras.some(item => item !== row && item.path === file.path),
    )

  const addLora = async () => {
    await refreshLoras()
    if (!loraFiles.value.length) {
      ElMessage.warning('runtime/lora 下没有找到 .safetensors 文件')
      return
    }
    if (!optionsFor({}).length) {
      ElMessage.info('LoRA 已全部添加')
      return
    }
    draft.loras.push({ path: '', name: '', scale: 1 })
  }

  const onLoraChange = row => {
    const hit = loraFiles.value.find(file => file.path === row.path)
    row.name = hit ? hit.name : ''
  }

  const reset = () => Object.assign(draft, defaults())

  const confirm = () => {
    snapSize()
    draft.loras = draft.loras.filter(row => row.path)
    Object.assign(store.settings, clone(draft))
    visible.value = false
  }
</script>

<style scoped>
  .form :deep(.el-form-item) {
    margin-bottom: 14px;
  }
  .form :deep(.el-form-item__label) {
    font-size: 13px;
    color: #606266;
  }

  .grow {
    flex: 1;
    width: 100%;
  }
  .unit {
    margin-left: 6px;
    font-size: 12px;
    color: #909399;
    flex: none;
  }

  .estimate {
    margin: -2px 0 10px 72px;
    font-size: 12px;
    line-height: 1.5;
    color: #909399;
  }
  .estimate.bad {
    color: #f56c6c;
  }
  .estimate.busy {
    color: #c0c4cc;
  }
  .times {
    margin: 0 6px;
    color: #909399;
    flex: none;
  }
  .snap {
    margin-left: 8px;
    flex: none;
    height: 32px;
    padding: 0 10px;
  }
  .seed-toggle {
    margin-left: 10px;
    flex: none;
    height: 32px;
    --el-checkbox-checked-bg-color: #606266;
    --el-checkbox-checked-input-border-color: #606266;
    --el-checkbox-checked-text-color: #303133;
  }

  .slider-row {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
  }
  .slider-row :deep(.el-slider) {
    flex: 1;
    margin-right: 0;
    --el-slider-main-bg-color: #606266;
  }
  .slider-value {
    flex: none;
    font-size: 12px;
    color: #909399;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .note {
    margin-left: 8px;
    font-size: 12px;
    color: #a8abb2;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .lora {
    width: 100%;
  }
  .lora-head {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 8px;
  }
  .lora-head .note {
    margin-left: 0;
  }
  .lora-table :deep(.el-table__cell) {
    padding: 4px 0;
  }
  .lora-select {
    width: 100%;
  }
  .scale {
    width: 100%;
  }

  .footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .footer-right {
    display: flex;
    gap: 8px;
  }
</style>
