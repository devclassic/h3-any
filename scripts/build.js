import { spawnSync } from 'cross-spawn'
import fse from 'fs-extra'
import os from 'os'

process.env.NODE_ENV = 'production'

spawnSync('vite', ['build'], { stdio: 'inherit' })

fse.removeSync('dist')

const isWin = os.platform() === 'win32'

spawnSync(
  'deno',
  [
    'compile',
    '-A',
    '--node-modules-dir=none',
    '--exclude-unused-npm',
    isWin ? '--no-terminal' : false,
    isWin ? '--icon=icons/icon.ico' : false,
    '--engine=quickjs',
    '--include=ui',
    `-o=dist/hello`,
    'src-main/main.js',
  ].filter(Boolean),
  { stdio: 'inherit' },
)

console.log('done!')
