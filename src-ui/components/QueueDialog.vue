<template>
  <el-dialog v-model="visible" title="当前队列" width="92%" append-to-body class="queue-dialog" @open="onOpen">
    <div v-if="tasks.length" class="list">
      <div v-for="task in tasks" :key="task.uid" class="item">
        <span class="no">{{ task.index }}</span>

        <el-tooltip
          :content="task.prompt"
          placement="top"
          :show-after="200"
          popper-class="queue-tip"
        >
          <span class="text">{{ task.prompt }}</span>
        </el-tooltip>

        <span class="tag" :class="task.status">{{ labelOf(task.status) }}</span>

        <span class="act">
          <el-button
            v-if="deletable(task)"
            link
            type="danger"
            size="small"
            :loading="busy === task.uid"
            @click="remove(task)"
          >
            删除
          </el-button>
        </span>
      </div>
    </div>
    <el-empty v-else description="队列为空" :image-size="60" class="empty" />

    <template #footer>
      <div class="footer">
        <span class="count">已完成 {{ doneCount }} · 共 {{ tasks.length }}</span>
        <el-button type="primary" @click="visible = false">关闭</el-button>
      </div>
    </template>
  </el-dialog>
</template>

<script setup>
  import { computed, onBeforeUnmount, ref, watch } from 'vue'
  import { ElMessage } from 'element-plus'
  import { getQueue, removeTask } from '../lib/api'

  const visible = defineModel('visible', { type: Boolean, default: false })

  const tasks = ref([])
  const busy = ref(0)
  let timer = null

  const LABELS = {
    pending: '排队中',
    running: '进行中',
    cancelling: '停止中',
    done: '已完成',
    error: '失败',
    cancelled: '已取消',
  }

  const labelOf = status => LABELS[status] || status

  const deletable = task => ['pending', 'cancelled'].includes(task.status)

  const doneCount = computed(() => tasks.value.filter(task => task.status === 'done').length)

  const refresh = async () => {
    tasks.value = await getQueue()
  }

  const stop = () => {
    if (timer) {
      clearInterval(timer)
      timer = null
    }
  }

  const onOpen = () => {
    refresh()
    stop()
    timer = setInterval(refresh, 1000)
  }

  watch(
    visible,
    open => {
      if (open) onOpen()
      else stop()
    },
    { immediate: true },
  )

  onBeforeUnmount(stop)

  const remove = async task => {
    busy.value = task.uid
    try {
      const res = await removeTask(task.uid)
      if (!res.ok) {
        ElMessage.error(res.error || '删除失败')
        return
      }
      await refresh()
    } finally {
      busy.value = 0
    }
  }
</script>

<style scoped>
  .list {
    max-height: 300px;
    overflow-y: auto;
  }
  .item {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 4px;
    border-bottom: 1px solid #f2f3f5;
  }
  .item:last-child {
    border-bottom: none;
  }
  .no {
    flex: none;
    width: 18px;
    text-align: right;
    font-size: 12px;
    color: #a8abb2;
    font-variant-numeric: tabular-nums;
  }
  .text {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 13px;
    color: #303133;
  }
  .tag {
    flex: none;
    width: 44px;
    padding: 0;
    border-radius: 4px;
    font-size: 11px;
    line-height: 18px;
    text-align: center;
    background: #f0f2f5;
    color: #909399;
  }
  .tag.running {
    background: #ecf5ff;
    color: #409eff;
  }
  .tag.done {
    background: #f0f9eb;
    color: #67c23a;
  }
  .tag.error {
    background: #fef0f0;
    color: #f56c6c;
  }
  .act {
    flex: none;
    width: 40px;
    display: flex;
    justify-content: flex-end;
  }
  .empty {
    padding: 16px 0 8px;
  }
  .footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .count {
    font-size: 12px;
    color: #a8abb2;
    font-variant-numeric: tabular-nums;
  }
</style>

<style>
  .queue-tip {
    max-width: 280px;
    line-height: 1.6;
    word-break: break-word;
  }
</style>
