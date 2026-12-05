<template>
  <el-dialog v-model="visible" title="已经完成" width="92%" append-to-body class="outputs-dialog">
    <div class="preview">
      <video
        v-if="current"
        :key="current.name"
        :src="current.url"
        class="video"
        controls
        autoplay
      />
      <div v-else class="placeholder">选择一个视频预览</div>
    </div>

    <div v-if="items.length" class="list">
      <div
        v-for="item in items"
        :key="item.name"
        class="item"
        :class="{ active: current && current.name === item.name }"
        @click="current = item"
      >
        <div class="info">
          <div class="name" :title="item.name">{{ item.name }}</div>
          <div class="meta">{{ formatSize(item.size) }} · {{ formatTime(item.mtime) }}</div>
        </div>
        <div class="actions">
          <el-button
            link
            type="primary"
            size="small"
            :loading="busy === item.name"
            :disabled="!!busy && busy !== item.name"
            @click.stop="download(item)"
          >
            下载
          </el-button>
          <el-button
            link
            type="danger"
            size="small"
            :disabled="!!busy"
            @click.stop="remove(item)"
          >
            删除
          </el-button>
        </div>
      </div>
    </div>
    <el-empty v-else description="暂无已完成的视频" :image-size="60" class="empty" />

    <template #footer>
      <div class="footer">
        <span class="count">共 {{ items.length }} 个视频</span>
        <el-button type="primary" @click="visible = false">关闭</el-button>
      </div>
    </template>
  </el-dialog>
</template>

<script setup>
  import { ref, watch } from 'vue'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import { deleteOutput, downloadOutput, listOutputs } from '../lib/api'

  const visible = defineModel('visible', { type: Boolean, default: false })

  const items = ref([])
  const current = ref(null)
  const busy = ref('')

  const urlOf = name => `output/${encodeURIComponent(name)}`

  const refresh = async () => {
    const list = await listOutputs()
    items.value = list.map(item => ({ ...item, url: urlOf(item.name) }))
    if (current.value) {
      current.value = items.value.find(item => item.name === current.value.name) || null
    }
  }

  const onOpen = () => {
    current.value = null
    refresh()
  }

  watch(
    visible,
    open => {
      if (open) onOpen()
    },
    { immediate: true },
  )

  const formatSize = bytes => {
    if (!bytes) return '0 B'
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 ** 2) return `${Math.round(bytes / 1024)} KB`
    if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
    return `${(bytes / 1024 ** 3).toFixed(2)} GB`
  }

  const formatTime = ms => {
    const d = new Date(ms)
    const pad = n => String(n).padStart(2, '0')
    return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
  }

  const download = async item => {
    if (busy.value) return
    busy.value = item.name
    try {
      const res = await downloadOutput(item.name)
      if (res.canceled) return
      if (!res.ok) {
        ElMessage.error(res.error || '保存失败')
        return
      }
      ElMessage.success('已保存')
    } finally {
      busy.value = ''
    }
  }

  const remove = async item => {
    try {
      await ElMessageBox.confirm(`删除 ${item.name}？`, '删除视频', {
        type: 'warning',
        confirmButtonText: '删除',
        cancelButtonText: '取消',
      })
    } catch {
      return
    }

    const res = await deleteOutput(item.name)
    if (!res.ok) {
      ElMessage.error(res.error || '删除失败')
      return
    }
    if (current.value && current.value.name === item.name) current.value = null
    await refresh()
  }
</script>

<style scoped>
  .preview {
    height: 190px;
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

  .list {
    margin-top: 10px;
    max-height: 240px;
    overflow-y: auto;
  }
  .item {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 8px;
    border-radius: 6px;
    cursor: pointer;
    transition: background 0.12s;
  }
  .item:hover {
    background: #f5f7fa;
  }
  .item.active {
    background: #ecf5ff;
  }
  .info {
    flex: 1;
    min-width: 0;
  }
  .actions {
    display: flex;
    align-items: center;
    flex: none;
  }
  .name {
    font-size: 13px;
    color: #303133;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .meta {
    margin-top: 2px;
    font-size: 12px;
    color: #a8abb2;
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
  }
</style>
