/**
 * runner.js — 子进程执行封装。
 *
 * 为什么需要它：lemo-opuscar 的渲染/合成/TTS 全是独立脚本（node / python / sh），
 * 插件只负责「按契约拼参数、限时、收集输出」，不复制上游逻辑。
 *
 * 约定：
 * - run() 同步用于快命令（静帧、自检、混流）；
 * - startDetached() 用于长任务（整片渲染 30–60 分钟），立即返回 pid 与日志路径，
 *   由 opuscar_render_status 轮询，绝不阻塞 agent 回合。
 */
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, openSync, readFileSync, statSync, writeFileSync, mkdirSync, readSync, closeSync } from 'node:fs'
import { dirname, join } from 'node:path'

const MAX_CAPTURE = 12000

/** 截断长输出：保留头尾，中间标注省略量。 */
export function clip(text, max = MAX_CAPTURE) {
  const s = String(text == null ? '' : text)
  if (s.length <= max) return s
  const head = s.slice(0, Math.floor(max * 0.6))
  const tail = s.slice(-Math.floor(max * 0.3))
  return head + '\n…[省略 ' + (s.length - head.length - tail.length) + ' 字符]…\n' + tail
}

/**
 * 同步执行一条命令。超时/spawn 失败不抛错，返回 ok:false 与原因。
 * @returns {{ok:boolean, code:number, stdout:string, stderr:string, cmdline:string, ms:number}}
 */
export function run(command, args, options = {}) {
  const started = Date.now()
  const res = spawnSync(command, args, {
    cwd: options.cwd,
    env: { ...process.env, ...(options.env || {}) },
    timeout: options.timeoutMs != null ? options.timeoutMs : 180000,
    maxBuffer: 32 * 1024 * 1024,
    encoding: 'utf8',
    shell: false,
  })
  const ms = Date.now() - started
  const cmdline = [command].concat(args).join(' ')
  if (res.error) {
    return { ok: false, code: -1, stdout: '', stderr: String(res.error.message || res.error), cmdline, ms }
  }
  return {
    ok: res.status === 0,
    code: res.status == null ? -1 : res.status,
    stdout: clip(res.stdout),
    stderr: clip(res.stderr),
    cmdline,
    ms,
  }
}

/** 长任务：脱离父进程启动，stdout/stderr 追加写入日志文件。 */
export function startDetached(command, args, options = {}) {
  const logPath = options.logPath
  mkdirSync(dirname(logPath), { recursive: true })
  const fd = openSync(logPath, 'a')
  const child = spawn(command, args, {
    cwd: options.cwd,
    env: { ...process.env, ...(options.env || {}) },
    detached: true,
    stdio: ['ignore', fd, fd],
    shell: false,
  })
  child.unref()
  closeSync(fd)
  return { pid: child.pid, logPath, cmdline: [command].concat(args).join(' ') }
}

/** 读日志尾部（默认 4KB），用于轮询进度。 */
export function tailLog(path, bytes = 4096) {
  if (!existsSync(path)) return ''
  const size = statSync(path).size
  const len = Math.min(bytes, size)
  if (len <= 0) return ''
  const fd = openSync(path, 'r')
  const buf = Buffer.alloc(len)
  readSync(fd, buf, 0, len, size - len)
  closeSync(fd)
  return buf.toString('utf8')
}

/** 进程是否仍活着（本地 pid 探活；pid 复用风险对轮询场景可忽略）。 */
export function isAlive(pid) {
  try { process.kill(pid, 0); return true } catch { return false }
}

export function readJson(path, fallback = null) {
  try { return JSON.parse(readFileSync(path, 'utf8')) } catch { return fallback }
}

export function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify(value, null, 2))
}

/** 解析可用 python：库内 .venv 优先（TTS/音频脚本依赖它）。 */
export function pythonFor(libRoot) {
  const win = process.platform === 'win32'
  const inVenv = win ? join(libRoot, '.venv', 'Scripts', 'python.exe') : join(libRoot, '.venv', 'bin', 'python')
  return existsSync(inVenv) ? inVenv : (win ? 'python' : 'python3')
}

/** 解析 sh：Windows 下用 MSYS/Git Bash 的 bash。 */
export function shellFor() {
  return process.platform === 'win32' ? 'bash' : 'sh'
}
