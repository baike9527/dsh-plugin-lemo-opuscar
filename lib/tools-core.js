/**
 * tools-core.js — 检索类工具：风格列表、风格提示词、指南、环境诊断。
 *
 * 纪律：失败一律返回可读中文原因 + 下一步命令，不抛错（工具抛错会让模型只看到栈）。
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { libraryRoot, libraryReady, listStyles, readStylePrompt, readGuide, resolveStyle, readStyleMeta, pluginRoot } from './library.js'
import { run, pythonFor } from './runner.js'

const TEXT = { schema: { type: 'string' }, render: (_a, v) => [{ type: 'text', text: String(v) }] }
const out = (v) => ({ schema: { type: 'string' }, render: (_a, x) => [{ type: 'text', text: String(x) }] })

function requireLibrary() {
  if (libraryReady()) return null
  return '未找到 lemo-opuscar 库：' + libraryRoot() + '\n' +
    '先执行  node scripts/setup.mjs  ，或把 LEMO_OPUSCAR_LIB 指向已克隆的库目录。'
}

export function coreTools() {
  const styles = {
    name: 'opuscar_styles',
    description: '列出/搜索 lemo-opuscar 的 99 种「用代码做片子」风格（中文名、英文名、文件夹名、用途都能匹配）。挑风格先走这里，再用 opuscar_style 读它的提示词。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        query: { type: 'string', description: '关键词：中文名/英文名/文件夹名/用途（水墨、白板、新闻、swiss…）' },
        category: { type: 'string', description: '只看某一类（如 Edit & Documentary、Graphic & Type）' },
        limit: { type: 'number', description: '最多返回条数，默认 40' },
      },
    },
    output: out(),
    async execute(args) {
      const bad = requireLibrary()
      if (bad) return bad
      let all = listStyles()
      if (args.category) {
        const c = String(args.category).toLowerCase()
        all = all.filter((s) => (s.category + ' ' + s.categoryZh).toLowerCase().includes(c))
      }
      if (args.query) {
        const q = String(args.query).toLowerCase()
        all = all.filter((s) => (s.slug + ' ' + s.name + ' ' + s.nameZh + ' ' + s.category + ' ' + s.categoryZh + ' ' + s.demo).toLowerCase().includes(q))
      }
      const limit = Number(args.limit) > 0 ? Number(args.limit) : 40
      const shown = all.slice(0, limit)
      const head = '共 ' + all.length + ' 个风格' + (all.length > shown.length ? '（显示前 ' + shown.length + ' 个）' : '') + '\n'
      const lines = shown.map((s) => s.slug.padEnd(24) + ' ' + s.name + (s.nameZh ? '/' + s.nameZh : '') + (s.category ? '  [' + s.category + ']' : ''))
      return head + lines.join('\n')
    },
  }

  const style = {
    name: 'opuscar_style',
    description: '返回某个风格的完整 STYLE.md 提示词（本质/材料与渲染/色彩逻辑/字体与字幕/运动质量/镜头语法）与 demo 说明。做片前必须读它，不要凭记忆写风格。',
    parameters: { type: 'object', additionalProperties: false, properties: { name: { type: 'string', description: '中文名/英文名/文件夹名' } }, required: ['name'] },
    output: out(),
    async execute(args) {
      const bad = requireLibrary()
      if (bad) return bad
      const s = resolveStyle(args.name)
      if (!s) return '找不到风格「' + args.name + '」。先用 opuscar_styles 搜一下。'
      const prompt = readStylePrompt(s.slug)
      const meta = readStyleMeta(s.slug)
      const head = '# ' + s.name + (s.nameZh ? ' / ' + s.nameZh : '') + '  (' + s.slug + ')'
      const cat = s.category ? '分类：' + s.category + (s.categoryZh ? ' · ' + s.categoryZh : '') : ''
      const metaLine = meta ? '元数据：' + JSON.stringify(meta).slice(0, 500) : ''
      return [head, cat, metaLine, '', prompt.slice(0, 9000)].filter(Boolean).join('\n')
    },
  }

  const guide = {
    name: 'opuscar_guide',
    description: '读上游三份指南之一：DIRECTOR（怎么导：故事/声音/节奏/镜头/自检）、TECHNIQUE（怎么建：逐帧渲染/配音/配乐/混音）、MY-STYLES（把风格改成自己的）。',
    parameters: { type: 'object', additionalProperties: false, properties: { name: { type: 'string', enum: ['DIRECTOR', 'TECHNIQUE', 'MY-STYLES'] } }, required: ['name'] },
    output: out(),
    async execute(args) {
      const bad = requireLibrary()
      if (bad) return bad
      const body = readGuide(String(args.name) + '.md')
      return body ? body.slice(0, 16000) : '指南 ' + args.name + '.md 不存在'
    },
  }

  const doctor = {
    name: 'opuscar_doctor',
    description: '诊断 lemo-opuscar 在本机能不能跑：Node / ffmpeg / Python 版本、库是否就绪、node_modules 与 .venv、内核脚本是否齐、风格数。做片前先跑。',
    parameters: { type: 'object', additionalProperties: false, properties: {} },
    output: out(),
    async execute() {
      const lib = libraryRoot()
      const lines = []
      const major = Number(process.version.slice(1).split('.')[0])
      lines.push('Node：' + process.version + (major >= 20 ? ' ✓' : ' ✗ 需要 20+'))
      // spawn 失败要分两种：二进制不存在（ENOENT）与被沙箱禁止创建子进程（EPERM）。
      // 后者不是环境缺依赖，而是宿主限制了进程派生——在真实 DSH 宿主里通常不存在。
      const blocked = (r) => /EPERM|operation not permitted/i.test(r.stderr || '')
      const ff = run('ffmpeg', ['-version'], { timeoutMs: 15000 })
      const first = ((ff.stdout || ff.stderr || '').split(/\r?\n/)[0] || '未安装').trim()
      const ffMajor = Number((first.match(/ffmpeg version (\d+)/) || [])[1] || 0)
      const ffState = ffMajor >= 7 ? ' ✓' : (blocked(ff) ? ' ⚠ 无法探测（宿主禁止创建子进程）' : (ff.ok ? ' ⚠ 需要 7+（6.x 的 loudnorm 长度不准）' : ' ✗'))
      lines.push('ffmpeg：' + first + ffState)
      // mux.sh 的预检需要 ffprobe；只装 ffmpeg 单文件的机器会在混流那一步失败。
      const fp = run('ffprobe', ['-version'], { timeoutMs: 15000 })
      lines.push('ffprobe：' + (fp.ok ? '✓' : (blocked(fp) ? '⚠ 无法探测（宿主禁止创建子进程）' : '✗ 缺失 —— opuscar_mux 会自动降级为 ffmpeg 直混')))
      const py = pythonFor(lib)
      const pyv = run(py, ['-V'], { timeoutMs: 15000 })
      const pyText = ((pyv.stdout || pyv.stderr) || '未找到').trim()
      lines.push('Python：' + pyText + '  (' + py + ')' + (blocked(pyv) ? ' ⚠ 宿主禁止创建子进程' : ''))
      lines.push('库根：' + lib + (libraryReady() ? ' ✓' : ' ✗ 缺失'))
      if (libraryReady()) {
        lines.push('node_modules：playwright-core ' + (existsSync(join(lib, 'node_modules', 'playwright-core')) ? '✓' : '✗') + ' / three ' + (existsSync(join(lib, 'node_modules', 'three')) ? '✓' : '✗'))
        const venv = process.platform === 'win32' ? join(lib, '.venv', 'Scripts', 'python.exe') : join(lib, '.venv', 'bin', 'python')
        lines.push('.venv：' + (existsSync(venv) ? '✓ ' + venv : '✗ 未创建（配音/配乐需要）'))
        lines.push('风格数：' + listStyles().length)
        lines.push('内核：video.mjs ' + (existsSync(join(lib, 'core', 'render', 'video.mjs')) ? '✓' : '✗') + ' / still.mjs ' + (existsSync(join(lib, 'core', 'render', 'still.mjs')) ? '✓' : '✗') + ' / mux.sh ' + (existsSync(join(lib, 'core', 'render', 'mux.sh')) ? '✓' : '✗'))
      }
      lines.push('')
      lines.push('下一步：缺 node_modules/.venv 时运行  node ' + join(pluginRoot, 'scripts', 'setup.mjs'))
      return lines.join('\n')
    },
  }

  return [styles, style, guide, doctor]
}
