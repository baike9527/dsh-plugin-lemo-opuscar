#!/usr/bin/env node
/**
 * setup.mjs — 安装/自检 lemo-opuscar 的运行依赖（Windows / macOS / Linux 通用）。
 *
 * 只做两件事，且都可重复执行（幂等）：
 *   1) 检查系统工具（Node / ffmpeg / Python）版本是否达标；
 *   2) 装库内 node 依赖（playwright-core、three）与 python 虚拟环境（numpy/scipy/soundfile…）。
 *
 * 用法：
 *   node scripts/setup.mjs            # 检查 + 装 node 依赖（约几十 MB，playwright-core 不下浏览器）
 *   node scripts/setup.mjs --python   # 额外建 .venv 并装 requirements.txt（配音/配乐才需要）
 *   node scripts/setup.mjs --check    # 只检查，不安装
 */
import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const pluginRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const lib = process.env.LEMO_OPUSCAR_LIB ? resolve(process.env.LEMO_OPUSCAR_LIB) : join(pluginRoot, 'library')
const args = process.argv.slice(2)
const checkOnly = args.includes('--check')
const withPython = args.includes('--python')
const win = process.platform === 'win32'

function say(line) { console.log(line) }
function run(cmd, argv, cwd) {
  const r = spawnSync(cmd, argv, { cwd, stdio: 'inherit', shell: false })
  return r.status === 0
}

if (!existsSync(join(lib, 'core', 'render', 'video.mjs'))) {
  say('✗ 库目录不完整：' + lib)
  say('  请把上游库放到 library/ 或设置 LEMO_OPUSCAR_LIB。')
  process.exit(1)
}
say('库目录：' + lib)

let fatal = false
const nodeMajor = Number(process.version.slice(1).split('.')[0])
say('Node ' + process.version + (nodeMajor >= 20 ? ' ✓' : ' ✗ 需要 20+'))
if (nodeMajor < 20) fatal = true

const ff = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' })
const ffLine = ((ff.stdout || '') + (ff.stderr || '')).split(/\r?\n/)[0] || ''
const ffMajor = Number((ffLine.match(/ffmpeg version (\d+)/) || [])[1] || 0)
say('ffmpeg ' + (ffLine || '未安装') + (ffMajor >= 7 ? ' ✓' : ' ✗ 需要 7+（6.x 会让 loudnorm 时长失真）'))
if (ffMajor < 7) fatal = true

const py = win ? 'python' : 'python3'
const pyv = spawnSync(py, ['-V'], { encoding: 'utf8' })
say('Python ' + ((pyv.stdout || pyv.stderr || '未安装').trim()) + '  (命令：' + py + ')')

if (checkOnly) process.exit(fatal ? 1 : 0)
if (fatal) {
  say('')
  say('先补齐上面标 ✗ 的系统工具，再跑安装。')
  process.exit(1)
}

say('')
say('→ 安装库内 node 依赖（playwright-core / three；不下载浏览器）')
const npm = win ? 'npm.cmd' : 'npm'
if (!run(npm, ['install', '--no-audit', '--no-fund', '--registry=https://registry.npmmirror.com'], lib)) {
  say('✗ npm install 失败。可手动执行：cd ' + lib + ' && npm install --registry=https://registry.npmmirror.com')
  process.exit(1)
}

if (withPython) {
  say('')
  say('→ 建 Python 虚拟环境并装 requirements.txt（配音/配乐/README 检查需要）')
  const venv = win ? join(lib, '.venv', 'Scripts', 'python.exe') : join(lib, '.venv', 'bin', 'python')
  if (!existsSync(venv)) {
    if (!run(py, ['-m', 'venv', join(lib, '.venv')], lib)) { say('✗ 创建 .venv 失败'); process.exit(1) }
  }
  if (!run(venv, ['-m', 'pip', 'install', '-r', join(lib, 'requirements.txt')], lib)) {
    say('✗ pip install 失败（Python 3.14 可能还没有 numpy/scipy 轮子，建议 3.12/3.13）')
    process.exit(1)
  }
}

say('')
say('✓ 安装完成。下一步：')
say('  1) 用 DSH 的 opuscar_doctor 工具确认状态')
say('  2) opuscar_styles 挑风格 → opuscar_scaffold 建工程')
