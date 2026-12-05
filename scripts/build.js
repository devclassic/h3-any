import { spawnSync } from 'cross-spawn'
import fse from 'fs-extra'
import os from 'os'

process.env.NODE_ENV = 'production'

spawnSync('vite', ['build'], { stdio: 'inherit' })

fse.removeSync('dist')

const platform = os.platform()
const isWin = platform === 'win32'
const isMac = platform === 'darwin'

// Windows 只认 .ico，macOS 只认 .icns；没有对应图标就不传，避免 compile 直接失败
const iconFile = isWin ? 'icons/icon.ico' : isMac ? 'icons/icon.icns' : null
const icon = iconFile && fse.existsSync(iconFile) ? `--icon=${iconFile}` : false

spawnSync(
  'deno',
  [
    'compile',
    '-A',
    '--node-modules-dir=none',
    '--exclude-unused-npm',
    // cross-spawn 的类型声明引用了 @types/node，项目里没有这份类型，跳过检查
    '--no-check',
    isWin ? '--no-terminal' : false,
    icon,
    '--engine=quickjs',
    '--include=ui',
    // Worker 是通过 new URL 动态解析的，compile 不会自动收进模块图
    '--include=src-main/save-worker.js',
    `-o=dist/h3-any`,
    'src-main/main.js',
  ].filter(Boolean),
  { stdio: 'inherit' },
)

console.log('done!')
