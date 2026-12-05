<template>
  <div class="box">
    <div class="preview">
      <video v-if="previewSrc" :src="previewSrc" class="video" controls />
      <div v-if="!previewSrc && !running" class="placeholder">生成结果将在此预览</div>

      <div v-if="running" class="preview-loading">
        <Trace :size="40" color="#ffffff" :duration="1200" />
      </div>

      <div v-if="running" class="overlay">
        <el-progress
          :percentage="store.job.progress"
          :stroke-width="5"
          :show-text="false"
          color="#409eff"
        />
      </div>
      <div v-else-if="store.job.status === 'done'" class="tag-done">已完成</div>
      <div v-else-if="store.job.status === 'error'" class="error-box">
        {{ store.job.error || '生成失败' }}
      </div>
    </div>

    <div class="joblog">
      <span class="dot" :class="statusClass" />
      <span class="joblog-stage" :title="stageText">{{ stageText }}</span>
      <span v-if="showQueueCount" class="joblog-queue">
        {{ store.job.index }}/{{ store.job.total }}
      </span>
      <span v-if="running" class="joblog-percent">{{ store.job.progress }}%</span>
      <span v-if="elapsedText" class="joblog-time">{{ elapsedText }}</span>
    </div>

    <textarea
      v-model="store.prompt"
      class="prompt"
      placeholder="在这里输入提示词，描述画面、动作、镜头与声音"
    />

    <div class="btns">
      <el-button type="info" class="btn" @click="store.showSettings = true">参数设置</el-button>
      <el-button v-if="needsAssets" type="info" class="btn" @click="store.showAssets = true">
        参考资源
        <span v-if="assetSummary.used" class="badge">{{ assetSummary.used }}</span>
      </el-button>
      <el-button type="info" class="btn" @click="store.showQueue = true">当前队列</el-button>
      <el-button type="info" class="btn" @click="store.showOutputs = true">已经完成</el-button>
    </div>

    <div class="submit-row">
      <el-button type="primary" size="large" class="submit-main" :disabled="!canSubmit" @click="start">
        {{ running ? '加入队列' : '开始生成' }}
      </el-button>
      <el-button
        v-if="hasWork"
        type="danger"
        size="large"
        plain
        class="submit-cancel"
        @click="cancelAllJobs"
      >
        全部取消
      </el-button>
    </div>
  </div>

  <SettingsDialog v-model:visible="store.showSettings" />
  <AssetsDialog v-model:visible="store.showAssets" />
  <OutputsDialog v-model:visible="store.showOutputs" />
  <QueueDialog v-model:visible="store.showQueue" />
</template>

<script setup>
  import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import { Trace } from 'loading-dev-vue'
  import AssetsDialog from './components/AssetsDialog.vue'
  import OutputsDialog from './components/OutputsDialog.vue'
  import QueueDialog from './components/QueueDialog.vue'
  import SettingsDialog from './components/SettingsDialog.vue'
  import { cancelAll, getJob, startJob } from './lib/api'
  import { assetSummary, canSubmit, findAccel, randomSeed, store } from './store'

  const running = computed(
    () => store.job.status === 'running' || store.job.status === 'cancelling',
  )
  const previewSrc = computed(() => store.job.outputUrl)
  const needsAssets = computed(() => store.settings.mode !== 't2va')
  const hasWork = computed(() => running.value || store.job.pending > 0)
  const showQueueCount = computed(
    () => (running.value || store.job.pending > 0) && store.job.total > 0,
  )

  const now = ref(Date.now())

  const statusClass = computed(() => {
    const status = store.job.status
    if (status === 'running' || status === 'cancelling') return 'running'
    if (status === 'done') return 'done'
    if (status === 'error') return 'error'
    return ''
  })

  const stageText = computed(() => {
    const job = store.job
    if (job.status === 'running' || job.status === 'cancelling') return job.message || '正在生成…'
    if (job.status === 'done') return '完成'
    if (job.status === 'error') return job.error || '生成失败'
    return '就绪'
  })

  const elapsedText = computed(() => {
    const job = store.job
    // 取消后回到就绪，不再显示上一次的耗时
    if (!job.startedAt || job.status === 'cancelled' || job.status === 'idle') return ''
    const end = job.finishedAt || now.value
    const total = Math.max(0, Math.round((end - job.startedAt) / 1000))
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
  })

  let pollTimer = null

  const stopPolling = () => {
    if (pollTimer) {
      clearInterval(pollTimer)
      pollTimer = null
    }
  }

  const applyState = state => {
    if (!state) return
    store.job.status = state.status || 'idle'
    store.job.progress = state.progress || 0
    store.job.message = state.message || ''
    store.job.error = state.error || ''
    store.job.startedAt = state.startedAt || 0
    store.job.finishedAt = state.finishedAt || 0
    store.job.index = state.index || 0
    store.job.total = state.total || 0
    store.job.pending = state.pending || 0
    if (state.output) {
      store.job.outputUrl = `output/${encodeURIComponent(state.output)}`
    }

    // 取消后彻底回到就绪：不留进度和耗时
    if (store.job.status === 'cancelled') {
      store.job.startedAt = 0
      store.job.finishedAt = 0
      store.job.progress = 0
    }

    // 队列里还有任务时不停轮询，接力后的状态还要继续收
    const settled = !['running', 'cancelling'].includes(store.job.status)
    if (settled && store.job.pending === 0) {
      stopPolling()
      if (store.job.status === 'done') ElMessage.success('生成完成')
      else if (store.job.status === 'error') ElMessage.error(store.job.error || '生成失败')
    }
  }

  const startPolling = () => {
    stopPolling()
    pollTimer = setInterval(async () => {
      now.value = Date.now()
      applyState(await getJob())
    }, 500)
  }

  const buildOptions = () => {
    const s = store.settings
    const a = store.assets
    const accel = findAccel(s.mode, s.accel)

    const loras = []
    if (accel.lora) loras.push({ path: accel.lora, scale: 1 })
    for (const item of s.loras) {
      if (item.path) loras.push({ path: item.path, scale: item.scale })
    }

    return {
      prompt: store.prompt,
      mode: s.mode,
      width: s.width,
      height: s.height,
      frames: s.frames,
      steps: s.steps,
      seed: s.seed,
      format: s.format,
      ramBudget: s.ramBudget,
      vramBudget: s.vramBudget,
      roughMode: s.roughMode,
      gpuId: s.gpuId,
      refShortEdge: s.refShortEdge,
      refVideoShortEdge: s.refVideoShortEdge,
      first: a.first?.path || '',
      last: a.last?.path || '',
      refs: a.refs.map(item => item.path).filter(Boolean),
      videos: a.videos.map(item => item.path).filter(Boolean),
      audios: a.audios.map(item => item.path).filter(Boolean),
      loras,
    }
  }

  const start = async () => {
    // 勾了「每次随机」就每次生成换一个种子，输入框里能看到本次用的值
    if (store.settings.randomSeed) store.settings.seed = randomSeed()

    const res = await startJob(buildOptions())
    if (!res.ok) {
      ElMessage.error(res.error || '无法开始生成')
      return
    }

    if (res.queued) {
      ElMessage.success(`已加入队列，排在第 ${res.index} 个`)
      startPolling()
      return
    }

    store.job.status = 'running'
    store.job.progress = 0
    store.job.message = '正在启动引擎'
    store.job.error = ''
    store.job.outputUrl = ''
    store.job.startedAt = Date.now()
    store.job.finishedAt = 0
    store.job.index = 1
    store.job.total = 1
    store.job.pending = 0
    startPolling()
  }

  const cancelAllJobs = async () => {
    const queued = store.job.pending
    const text = queued
      ? `将停止当前生成，并清空队列中的 ${queued} 个任务`
      : '将停止当前生成'

    try {
      await ElMessageBox.confirm(text, '取消生成', {
        type: 'warning',
        confirmButtonText: '全部取消',
        cancelButtonText: '继续生成',
      })
    } catch {
      return
    }

    const res = await cancelAll()
    if (!res.cancelled && !res.dropped) {
      ElMessage.info('没有进行中的任务')
      return
    }
    ElMessage.success(res.dropped ? `已取消，清空 ${res.dropped} 个排队任务` : '已取消')
  }

  onMounted(async () => {
    const state = await getJob()
    if (state && (['running', 'cancelling'].includes(state.status) || state.pending > 0)) {
      applyState(state)
      startPolling()
    }
  })

  onBeforeUnmount(stopPolling)
</script>

<style>
  #app {
    padding: 10px;
    background-color: #f2f3f5;
  }

  .el-dialog {
    --el-dialog-margin-top: 4vh;
    display: flex;
    flex-direction: column;
    max-height: 92vh;
    margin-bottom: 4vh;
  }
  .el-dialog__body {
    flex: 1;
    overflow-y: auto;
  }
</style>

<style scoped>
  .box {
    display: flex;
    flex-direction: column;
    gap: 10px;
    height: 100%;
    padding: 10px;
    border: 1px solid #dcdfe6;
    border-radius: 8px;
    background: #fff;
  }

  .preview {
    position: relative;
    flex: 1;
    min-height: 180px;
    border-radius: 6px;
    overflow: hidden;
    background: #000;
  }
  .video {
    width: 100%;
    height: 100%;
    display: block;
    object-fit: contain;
  }
  .placeholder {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 100%;
    font-size: 13px;
    color: #5c5f66;
  }

  .preview-loading {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    pointer-events: none;
    filter: drop-shadow(0 1px 6px rgba(0, 0, 0, 0.55));
  }
  /* 兜底：即使组件样式没跟上，也不会铺满预览区 */
  .preview-loading :deep(svg) {
    width: 40px;
    height: 40px;
  }

  .overlay {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    padding: 8px 12px 10px;
    background: linear-gradient(transparent, rgba(0, 0, 0, 0.72));
  }
  .error-box {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    max-height: 70%;
    overflow-y: auto;
    padding: 8px 12px;
    background: rgba(245, 108, 108, 0.94);
    color: #fff;
    font-size: 12px;
    line-height: 1.6;
    white-space: pre-wrap;
    word-break: break-word;
  }

  .tag-done {
    position: absolute;
    top: 8px;
    right: 8px;
    padding: 2px 8px;
    border-radius: 10px;
    font-size: 11px;
    color: #fff;
    background: rgba(103, 194, 58, 0.9);
  }

  .joblog {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 32px;
    flex: none;
    padding: 0 10px;
    border-radius: 6px;
    background: #f5f7fa;
    font-size: 12px;
    color: #606266;
  }
  .dot {
    width: 6px;
    height: 6px;
    flex: none;
    border-radius: 50%;
    background: #c0c4cc;
  }
  .dot.running {
    background: #409eff;
    animation: pulse 1.2s ease-in-out infinite;
  }
  .dot.done {
    background: #67c23a;
  }
  .dot.error {
    background: #f56c6c;
  }
  @keyframes pulse {
    0%,
    100% {
      opacity: 1;
    }
    50% {
      opacity: 0.3;
    }
  }
  .joblog-stage {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .joblog-queue {
    flex: none;
    padding: 1px 6px;
    border-radius: 4px;
    background: #e4e7ed;
    color: #606266;
    font-size: 11px;
  }
  .joblog-percent {
    flex: none;
    color: #409eff;
    font-variant-numeric: tabular-nums;
  }
  .joblog-time {
    flex: none;
    color: #909399;
    font-variant-numeric: tabular-nums;
  }

  .prompt {
    flex: none;
    height: 120px;
    width: 100%;
    padding: 10px;
    border: 1px solid #dcdfe6;
    border-radius: 6px;
    outline: none;
    resize: none;
    font-family: inherit;
    font-size: 13px;
    line-height: 1.6;
    color: #303133;
    transition: border-color 0.15s;
  }
  .prompt:focus {
    border-color: var(--el-color-primary);
  }

  .btns {
    display: flex;
    gap: 10px;
    flex: none;
  }
  .btn {
    flex: 1;
    margin: 0;
    padding: 8px 8px;
    white-space: nowrap;
  }
  .badge {
    margin-left: 4px;
    padding: 0 5px;
    border-radius: 8px;
    background: var(--el-color-primary);
    color: #fff;
    font-size: 11px;
    line-height: 16px;
    vertical-align: 1px;
  }

  .submit-row {
    display: flex;
    gap: 10px;
    flex: none;
  }
  .submit-main {
    flex: 1;
    margin: 0;
  }
  .submit-cancel {
    width: 104px;
    flex: none;
    margin: 0;
  }
</style>
