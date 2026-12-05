<template>
  <el-dialog v-model="visible" title="参考资源" width="92%" append-to-body class="assets-dialog">
    <div class="bar">
      <span class="bar-label">当前模式</span>
      <el-tag size="small" type="primary" effect="light">{{ MODE_LABEL[mode] }}</el-tag>
      <el-button link type="primary" size="small" class="bar-action" @click="switchMode">
        切换模式
      </el-button>
    </div>

    <el-empty
      v-if="mode === 't2va'"
      description="文生视频不需要参考资源"
      :image-size="70"
      class="empty"
    />

    <template v-else-if="mode === 'i2va'">
      <AssetSlot v-model="assets.first" kind="image" label="首帧图" hint="作为视频第一帧" />
    </template>

    <template v-else-if="mode === 'fl2va'">
      <AssetSlot v-model="assets.first" kind="image" label="首帧图" hint="必填" />
      <AssetSlot v-model="assets.last" kind="image" label="尾帧图" hint="可留空，仅用首帧" />
    </template>

    <template v-else>
      <section class="section">
        <div class="section-head">
          <span class="section-title">参考图</span>
          <span class="section-count">{{ assets.refs.length }} / {{ REF_LIMITS.images }}</span>
        </div>
        <div class="grid">
          <div v-for="(ref, i) in assets.refs" :key="i" class="cell">
            <img v-if="ref.url" :src="ref.url" alt="" />
            <div v-else class="cell-fallback">{{ ref.name }}</div>
            <button class="cell-remove" title="移除" @click="assets.refs.splice(i, 1)">✕</button>
          </div>
          <button
            v-if="assets.refs.length < REF_LIMITS.images"
            class="add"
            @click="addRefs"
          >
            <span class="plus">+</span>
            <span class="add-text">添加参考图</span>
          </button>
        </div>
      </section>

      <section class="section">
        <div class="section-head">
          <span class="section-title">参考视频</span>
          <span class="section-count">{{ assets.videos.length }} / {{ REF_LIMITS.videos }}</span>
        </div>
        <div v-for="(item, i) in assets.videos" :key="i" class="row">
          <span class="row-icon">🎬</span>
          <span class="row-name" :title="item.name">{{ item.name }}</span>
          <button class="row-remove" title="移除" @click="assets.videos.splice(i, 1)">✕</button>
        </div>
        <button
          v-if="assets.videos.length < REF_LIMITS.videos"
          class="row-add"
          @click="addVideos"
        >
          <span class="plus">+</span>
          <span>添加参考视频</span>
        </button>
      </section>

      <section class="section">
        <div class="section-head">
          <span class="section-title">参考音频</span>
          <span class="section-count">{{ assets.audios.length }} / {{ REF_LIMITS.audios }}</span>
        </div>
        <div v-for="(item, i) in assets.audios" :key="i" class="row">
          <span class="row-icon">🎵</span>
          <span class="row-name" :title="item.name">{{ item.name }}</span>
          <button class="row-remove" title="移除" @click="assets.audios.splice(i, 1)">✕</button>
        </div>
        <button
          v-if="assets.audios.length < REF_LIMITS.audios"
          class="row-add"
          @click="addAudios"
        >
          <span class="plus">+</span>
          <span>添加参考音频</span>
        </button>
      </section>
    </template>

    <template #footer>
      <div class="footer">
        <el-button :disabled="!hasAny" @click="clearAll">清空全部</el-button>
        <el-button type="primary" @click="visible = false">关闭</el-button>
      </div>
    </template>
  </el-dialog>
</template>

<script setup>
  import { computed } from 'vue'
  import AssetSlot from './AssetSlot.vue'
  import { pickFiles } from '../lib/picker'
  import { MODE_LABEL, REF_LIMITS, store } from '../store'

  const visible = defineModel('visible', { type: Boolean, default: false })

  const assets = store.assets
  const mode = computed(() => store.settings.mode)

  const hasAny = computed(() => {
    const a = store.assets
    return !!(
      a.first ||
      a.last ||
      a.refs.length ||
      a.videos.length ||
      a.audios.length
    )
  })

  const append = async (kind, list, max) => {
    const picked = await pickFiles(kind, { multiple: true })
    list.push(...picked.slice(0, Math.max(0, max - list.length)))
  }

  const addRefs = () => append('image', store.assets.refs, REF_LIMITS.images)
  const addVideos = () => append('video', store.assets.videos, REF_LIMITS.videos)
  const addAudios = () => append('audio', store.assets.audios, REF_LIMITS.audios)

  const clearAll = () => {
    Object.assign(store.assets, { first: null, last: null, refs: [], videos: [], audios: [] })
  }

  const switchMode = () => {
    visible.value = false
    store.showSettings = true
  }
</script>

<style scoped>
  .bar {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 12px;
  }
  .bar-label {
    font-size: 12px;
    color: #909399;
  }
  .bar-action {
    margin-left: auto;
  }
  .empty {
    padding: 8px 0 18px;
  }

  .section + .section {
    margin-top: 14px;
  }
  .section-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    margin-bottom: 8px;
  }
  .section-title {
    font-size: 13px;
    font-weight: 500;
    color: #303133;
  }
  .section-count {
    font-size: 12px;
    color: #a8abb2;
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
  }
  .cell {
    position: relative;
    aspect-ratio: 1;
    border-radius: 6px;
    overflow: hidden;
    background: #000;
  }
  .cell img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .cell-fallback {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 100%;
    padding: 4px;
    font-size: 10px;
    line-height: 1.3;
    color: #ccc;
    text-align: center;
    word-break: break-all;
  }
  .cell-remove {
    position: absolute;
    top: 3px;
    right: 3px;
    width: 18px;
    height: 18px;
    border: none;
    border-radius: 50%;
    background: rgba(0, 0, 0, 0.5);
    color: #fff;
    font-size: 10px;
    line-height: 1;
    cursor: pointer;
  }
  .cell-remove:hover {
    background: var(--el-color-danger);
  }
  .add {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    aspect-ratio: 1;
    border: 1px dashed #c0c4cc;
    border-radius: 6px;
    background: #fafafa;
    color: #909399;
    cursor: pointer;
    transition:
      border-color 0.15s,
      background 0.15s;
  }
  .add:hover {
    border-color: var(--el-color-primary);
    background: #f2f7ff;
  }
  .plus {
    font-size: 20px;
    line-height: 1;
  }
  .add-text {
    font-size: 11px;
  }

  .row {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 36px;
    padding: 0 8px;
    border: 1px solid #e4e7ed;
    border-radius: 6px;
    background: #fff;
  }
  .row + .row,
  .row + .row-add {
    margin-top: 6px;
  }
  .row-icon {
    font-size: 14px;
    flex: none;
  }
  .row-name {
    flex: 1;
    min-width: 0;
    font-size: 12px;
    color: #303133;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .row-remove {
    flex: none;
    width: 18px;
    height: 18px;
    border: none;
    border-radius: 50%;
    background: transparent;
    color: #c0c4cc;
    font-size: 10px;
    line-height: 1;
    cursor: pointer;
  }
  .row-remove:hover {
    background: var(--el-color-danger);
    color: #fff;
  }
  .row-add {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    width: 100%;
    height: 36px;
    border: 1px dashed #c0c4cc;
    border-radius: 6px;
    background: #fafafa;
    color: #909399;
    font-size: 12px;
    cursor: pointer;
    transition:
      border-color 0.15s,
      background 0.15s;
  }
  .row-add:hover {
    border-color: var(--el-color-primary);
    background: #f2f7ff;
  }
  .row-add .plus {
    font-size: 14px;
  }

  .footer {
    display: flex;
    justify-content: space-between;
  }
</style>
