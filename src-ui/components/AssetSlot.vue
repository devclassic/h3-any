<template>
  <div class="slot" :class="{ filled: !!modelValue }" @click="choose">
    <template v-if="modelValue">
      <img v-if="kind === 'image'" class="thumb" :src="modelValue.url" alt="" @error="onError" />
      <div v-else class="icon">{{ ICONS[kind] }}</div>
      <div class="meta">
        <div class="name" :title="modelValue.name">{{ modelValue.name }}</div>
        <div class="hint">点击替换</div>
      </div>
      <button class="remove" title="移除" @click.stop="modelValue = null">✕</button>
    </template>
    <template v-else>
      <div class="plus">+</div>
      <div class="label">{{ label }}</div>
      <div v-if="hint" class="hint">{{ hint }}</div>
    </template>
  </div>
</template>

<script setup>
  import { pickFiles } from '../lib/picker'

  const props = defineProps({
    kind: { type: String, default: 'image' },
    label: { type: String, required: true },
    hint: { type: String, default: '' },
  })

  const modelValue = defineModel({ type: Object, default: null })

  const ICONS = { image: '🖼', video: '🎬', audio: '🎵' }

  const choose = async () => {
    const [asset] = await pickFiles(props.kind)
    if (asset) modelValue.value = asset
  }

  const onError = e => {
    // 预览协议未就绪时退化：隐藏图片，只保留文件名
    e.target.style.display = 'none'
  }
</script>

<style scoped>
  .slot {
    position: relative;
    display: flex;
    align-items: center;
    gap: 10px;
    height: 84px;
    padding: 10px 12px;
    border: 1px dashed #c0c4cc;
    border-radius: 8px;
    background: #fafafa;
    cursor: pointer;
    overflow: hidden;
    transition:
      border-color 0.15s,
      background 0.15s;
  }
  .slot:hover {
    border-color: var(--el-color-primary);
    background: #f2f7ff;
  }
  .slot.filled {
    border-style: solid;
    background: #fff;
  }
  .slot + .slot {
    margin-top: 10px;
  }

  .plus {
    width: 44px;
    height: 44px;
    flex: none;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 6px;
    background: #eceff5;
    color: #909399;
    font-size: 22px;
    line-height: 1;
  }
  .label {
    font-size: 13px;
    color: #303133;
    font-weight: 500;
  }

  .thumb {
    width: 64px;
    height: 64px;
    flex: none;
    border-radius: 6px;
    object-fit: cover;
    background: #000;
  }
  .icon {
    width: 64px;
    height: 64px;
    flex: none;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 6px;
    background: #eceff5;
    font-size: 26px;
  }
  .meta {
    min-width: 0;
    flex: 1;
  }
  .name {
    font-size: 13px;
    color: #303133;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .hint {
    margin-top: 4px;
    font-size: 12px;
    color: #909399;
  }
  .remove {
    position: absolute;
    top: 6px;
    right: 6px;
    width: 20px;
    height: 20px;
    border: none;
    border-radius: 50%;
    background: rgba(0, 0, 0, 0.45);
    color: #fff;
    font-size: 11px;
    line-height: 1;
    cursor: pointer;
  }
  .remove:hover {
    background: var(--el-color-danger);
  }
</style>
