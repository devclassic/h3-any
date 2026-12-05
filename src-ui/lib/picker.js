import { readMediaThumb } from './api'

const FILTERS = {
  image: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
  video: [{ name: '视频', extensions: ['webm', 'mkv'] }],
  audio: [{ name: '音频', extensions: ['wav', 'webm', 'mkv'] }],
  lora: [{ name: 'LoRA', extensions: ['safetensors'] }],
}

const ACCEPT = {
  image: 'image/png,image/jpeg,image/webp',
  video: 'video/webm,.mkv',
  audio: 'audio/wav,.wav,.webm,.mkv',
  lora: '.safetensors',
}

const IMAGE_EXT = /\.(png|jpe?g|webp)$/i

const basename = p => String(p).replace(/\\/g, '/').split('/').pop()

const makeAsset = ({ path = null, name = '', url = '' }) => ({ path, name, url })

const pickViaInput = (kind, multiple) =>
  new Promise(resolve => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = ACCEPT[kind] || ''
    input.multiple = multiple
    input.style.display = 'none'
    document.body.appendChild(input)

    const done = assets => {
      input.remove()
      resolve(assets)
    }

    input.addEventListener('change', () => {
      const assets = [...(input.files || [])].map(f =>
        makeAsset({ name: f.name, url: URL.createObjectURL(f) }),
      )
      done(assets)
    })
    input.addEventListener('cancel', () => done([]))
    input.click()
  })

/**
 * 选择本地素材，返回 [{ path, name, url }]。
 * 图片缩略图由主进程读成 data URL —— 自定义协议在 WebView2 里取跨源资源不可靠，
 * 走 base64 两端（开发/打包）都能显示。
 */
export const pickFiles = async (kind, { multiple = false } = {}) => {
  const bridge = globalThis.api
  if (typeof bridge?.openFileDialog !== 'function') return pickViaInput(kind, multiple)

  const paths = await bridge.openFileDialog({ multiple, filters: FILTERS[kind] })
  const list = Array.isArray(paths) ? paths : []

  return Promise.all(
    list.map(async path => {
      const name = basename(path)
      const url = kind === 'image' || IMAGE_EXT.test(path) ? await readMediaThumb(path) : ''
      return makeAsset({ path, name, url })
    }),
  )
}
