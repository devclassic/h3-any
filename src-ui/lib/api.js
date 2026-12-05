const bridge = () => globalThis.api

/** 扫描 runtime/lora 下的 LoRA 权重，返回 [{ name, path }] */
export const listLoras = async () => {
  const fn = bridge()?.listLoras
  if (typeof fn !== 'function') return []
  try {
    const list = await fn()
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

/** output 下已生成的视频，返回 [{ name, size, mtime }] */
export const listOutputs = async () => {
  const fn = bridge()?.listOutputs
  if (typeof fn !== 'function') return []
  try {
    const list = await fn()
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

/** 删除 output 下的某个视频，返回 { ok, error } */
export const deleteOutput = async name => {
  const fn = bridge()?.deleteOutput
  if (typeof fn !== 'function') return { ok: false, error: '主进程缺少 deleteOutput 接口，请重启应用' }
  try {
    return { ok: !!(await fn(name)) }
  } catch (error) {
    return { ok: false, error: describe(error) }
  }
}

/** 弹保存对话框把 output 下的视频另存到用户选择的位置 */
export const downloadOutput = async name => {
  const fn = bridge()?.downloadOutput
  if (typeof fn !== 'function') return { ok: false, error: '主进程缺少 downloadOutput 接口，请重启应用' }
  try {
    const path = await fn(name)
    if (!path) return { ok: false, canceled: true }
    return { ok: true, path }
  } catch (error) {
    return { ok: false, error: describe(error) }
  }
}

const describe = error => {
  const text = error?.message || String(error)
  return text.replace(/^Error:\s*/, '')
}

/** 读取图片生成 data URL 缩略图，失败返回空串 */
export const readMediaThumb = async path => {
  const fn = bridge()?.readMediaThumb
  if (typeof fn !== 'function' || !path) return ''
  try {
    return (await fn(path)) || ''
  } catch {
    return ''
  }
}

/** 启动生成任务 */
export const startJob = async options => {
  const fn = bridge()?.startJob
  if (typeof fn !== 'function') return { ok: false, error: '主进程缺少 startJob 接口，请重启应用' }
  try {
    return await fn(options)
  } catch (error) {
    return { ok: false, error: describe(error) }
  }
}

/** 取消当前任务并清空队列 */
export const cancelAll = async () => {
  const fn = bridge()?.cancelAll
  if (typeof fn !== 'function') return { cancelled: false, dropped: 0 }
  try {
    return (await fn()) || { cancelled: false, dropped: 0 }
  } catch {
    return { cancelled: false, dropped: 0 }
  }
}

/** 当前任务状态 */
export const getJob = async () => {
  const fn = bridge()?.getJob
  if (typeof fn !== 'function') return null
  try {
    return await fn()
  } catch {
    return null
  }
}

/** 本批次的任务列表 */
export const getQueue = async () => {
  const fn = bridge()?.getQueue
  if (typeof fn !== 'function') return []
  try {
    const list = await fn()
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

/** 只算内存规划，返回 { ok, ram, vram } 或 { ok:false, need:{ram,vram}, error } */
export const estimateMemory = async options => {
  const fn = bridge()?.estimateMemory
  if (typeof fn !== 'function') return { ok: false, error: '主进程缺少 estimateMemory 接口，请重启应用' }
  try {
    return (await fn(options)) || { ok: false, error: '估算没有返回结果' }
  } catch (error) {
    return { ok: false, error: describe(error) }
  }
}

/** 删除一个还没开始的任务 */
export const removeTask = async uid => {
  const fn = bridge()?.removeTask
  if (typeof fn !== 'function') return { ok: false, error: '主进程缺少 removeTask 接口，请重启应用' }
  try {
    return (await fn(uid)) || { ok: false, error: '未知错误' }
  } catch (error) {
    return { ok: false, error: describe(error) }
  }
}
