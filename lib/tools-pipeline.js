/**
 * tools-pipeline.js — 工程与渲染管线工具。
 *
 * 长任务纪律：整片渲染必须走 startDetached + status 轮询，同步等待会把 agent 回合掐死在
 * 30–60 分钟的黑箱里。快命令（静帧/自检/混流）才允许同步。
 */
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { libraryRoot, libraryReady, resolveStyle } from './library.js'
import { run, startDetached, tailLog, isAlive, readJson, writeJson, shellFor } from './runner.js'

const out = () => ({ schema: { type: 'string' }, render: (_a, x) => [{ type: 'text', text: String(x) }] })

function cwdOf(exec) {
  return (exec && exec.agent && exec.agent.session && exec.agent.session.header && exec.agent.session.header.cwd) || process.cwd()
}

function requireLibrary() {
  if (libraryReady()) return null
  return '未找到 lemo-opuscar 库：' + libraryRoot() + '\n先执行  node scripts/setup.mjs  。'
}

function filmJs(title, dur) {
  return [
    '/**',
    ' * film.js — 这支片子的全部画面逻辑（改这里，不改库）。',
    ' *',
    ' * 页面契约（core/render/* 依赖，别改名字）：',
    ' *   window.DUR       片长（秒）',
    ' *   window.render(t) 画出 t 秒那一帧；必须确定性：不读 Date.now()，随机先播种',
    ' *   window.READY     字体/图片就绪后置 true',
    ' *   window.EV        可选：音效事件 [{t, type}]',
    ' *   window.TEXTS(t)  可选：当前可见文字（readcheck 用）',
    ' */',
    'const CONTENT = {',
    '  title: ' + JSON.stringify(title) + ',',
    "  subtitle: '把主题、旁白、关键镜头写在这里',",
    '}',
    '',
    "const canvas = document.getElementById('c')",
    "const ctx = canvas.getContext('2d')",
    '',
    '/** 确定性随机：同 seed 同序列 —— 多 worker 任意顺序渲染同一帧必须一致。 */',
    'function mulberry(seed) {',
    '  let a = seed >>> 0',
    '  return () => {',
    '    a = (a + 0x6d2b79f5) >>> 0',
    '    let t = a',
    '    t = Math.imul(t ^ (t >>> 15), t | 1)',
    '    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)',
    '    return ((t ^ (t >>> 14)) >>> 0) / 4294967296',
    '  }',
    '}',
    '',
    'window.DUR = ' + dur,
    'window.EV = []',
    'window.READY = false',
    '',
    'function layout() {',
    '  canvas.width = window.innerWidth',
    '  canvas.height = window.innerHeight',
    '}',
    '',
    'window.render = (t) => {',
    '  const W = canvas.width',
    '  const H = canvas.height',
    "  ctx.fillStyle = '#0c0a09'",
    '  ctx.fillRect(0, 0, W, H)',
    '',
    '  // 先立版式：安全区 + 12 列栅格（swiss-motion 的硬规则：一切落在栅格上）',
    '  const m = Math.round(W * 0.06)',
    "  ctx.strokeStyle = 'rgba(255,255,255,0.08)'",
    '  ctx.lineWidth = 1',
    '  for (let i = 1; i < 12; i++) {',
    '    const x = m + ((W - m * 2) * i) / 12',
    '    ctx.beginPath(); ctx.moveTo(x, m); ctx.lineTo(x, H - m); ctx.stroke()',
    '  }',
    '',
    '  // 入场只做 clip-reveal，不做淡入（淡入是「模板感」的主要来源）',
    '  const intro = Math.min(1, t / 1.2)',
    '  let fs = Math.round(H * 0.09)',
    '  // 标题必须装得下：中英混排经常超宽，硬画会直接被裁掉（首版就踩过）',
    "  const fontOf = (size) => '700 ' + size + 'px system-ui, sans-serif'",
    '  ctx.font = fontOf(fs)',
    '  while (fs > 24 && ctx.measureText(CONTENT.title).width > W - m * 2) { fs -= 4; ctx.font = fontOf(fs) }',
    "  ctx.fillStyle = '#f2f0ea'",
    '  ctx.save()',
    '  ctx.beginPath()',
    '  ctx.rect(m, m, (W - m * 2) * intro, H)',
    '  ctx.clip()',
    '  ctx.fillText(CONTENT.title, m, m + fs)',
    '  ctx.restore()',
    '',
    '  // 副标题',
    "  ctx.font = '400 ' + Math.round(fs * 0.28) + 'px system-ui, sans-serif'",
    "  ctx.fillStyle = 'rgba(242,240,234,0.55)'",
    '  if (t > 1.2) ctx.fillText(CONTENT.subtitle, m, m + fs * 1.5)',
    '',
    '  // 时间码：任何一帧都要能读出 t（自检与对拍用）',
    "  ctx.fillStyle = '#ff5a00'",
    "  ctx.fillText(t.toFixed(2) + 's / ' + window.DUR.toFixed(1) + 's', m, H - m)",
    '',
    '  // 进度条',
    "  ctx.fillStyle = '#ff5a00'",
    '  ctx.fillRect(m, H - m + Math.round(fs * 0.3), (W - m * 2) * (t / window.DUR), 3)',
    '}',
    '',
    'window.TEXTS = (t) => {',
    '  const fs = Math.round(canvas.height * 0.09)',
    '  return [{ id: "title", text: CONTENT.title, x0: 0, y0: 0, x1: canvas.width * 0.5, y1: fs * 1.4 }]',
    '}',
    '',
    'layout()',
    "window.addEventListener('resize', layout)",
    'document.fonts.ready.then(() => { window.READY = true })',
    '',
  ].join('\n')
}

function buildSh(lib, name, fps, size) {
  const libPosix = lib.split('\\').join('/')
  return [
    '#!/bin/sh',
    '# 一键出片：事件 → 逐帧渲染 → 混流（需要 ffmpeg 7+ 与库内 node_modules）',
    '# 想换库：LIB=/path/to/library sh build.sh',
    'set -e',
    'HERE=$(cd "$(dirname "$0")" && pwd)',
    'LIB="' + libPosix + '"',
    '[ -f "$LIB/core/render/video.mjs" ] || { echo "库路径不对：$LIB"; exit 1; }',
    'cd "$LIB"',
    'node core/render/events.mjs "$HERE"',
    'node core/render/video.mjs "$HERE" --fps ' + fps + ' --workers 3 --out "$HERE/out/video.mp4" --size ' + size,
    'if [ -f "$HERE/out/mix.wav" ]; then',
    '  sh core/render/mux.sh "$HERE/out/video.mp4" "$HERE/out/mix.wav" "$HERE/' + name + '.mp4" ' + fps,
    'else',
    '  echo "没有 out/mix.wav：只出画面，音频后面补（opuscar_mux 需要 mix.wav）"',
    'fi',
    'echo "done: $HERE/' + name + '.mp4"',
    '',
  ].join('\n')
}

export function pipelineTools() {
  const scaffold = {
    name: 'opuscar_scaffold',
    description: '在会话目录新建一支片子的工程：index.html + film.js（已实现 render(t)/DUR/READY/EV/TEXTS 契约）+ timeline.js + build.sh + notes.md，可直接出帧。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        name: { type: 'string', description: '工程目录名' },
        style: { type: 'string', description: '风格名（写进 notes.md）' },
        duration: { type: 'number', description: '片长秒数，默认 12' },
        size: { type: 'string', description: '画幅 1920x1080 / 1080x1920，默认 1920x1080' },
        fps: { type: 'number', description: '帧率默认 24' },
        dir: { type: 'string', description: '父目录（默认会话 cwd）' },
      },
    },
    output: out(),
    async execute(args, exec) {
      const bad = requireLibrary()
      if (bad) return bad
      const parent = args.dir ? resolve(cwdOf(exec), String(args.dir)) : cwdOf(exec)
      const rawName = args.name ? String(args.name) : 'film-' + Date.now().toString(36)
      const name = rawName.replace(/[^A-Za-z0-9._-]+/g, '-')
      const project = join(parent, name)
      if (existsSync(project)) return '目录已存在：' + project + '（换一个 name）'
      mkdirSync(join(project, 'out'), { recursive: true })
      const dur = Number(args.duration) > 0 ? Number(args.duration) : 12
      const size = String(args.size || '1920x1080')
      const fps = Number(args.fps) > 0 ? Number(args.fps) : 24
      const s = args.style ? resolveStyle(args.style) : null
      const title = s ? s.name + (s.nameZh ? ' · ' + s.nameZh : '') + ' 风格的片子' : '一支用代码做的片子'
      const lib = libraryRoot()

      writeFileSync(join(project, 'index.html'), [
        '<!doctype html>',
        '<html lang="zh-CN">',
        '<head>',
        '<meta charset="utf-8">',
        '<title>' + name + '</title>',
        '<style>html,body{margin:0;background:#0c0a09;overflow:hidden}canvas{display:block}</style>',
        '</head>',
        '<body>',
        '<canvas id="c"></canvas>',
        '<script type="module" src="./film.js"></script>',
        '</body>',
        '</html>',
        '',
      ].join('\n'))

      writeFileSync(join(project, 'film.js'), filmJs(title, dur))
      writeFileSync(join(project, 'build.sh'), buildSh(lib, name, fps, size))
      writeFileSync(join(project, 'timeline.js'), [
        '// 时间轴：唯一真相源。分镜、配乐、字幕、检查都读它。',
        'export const SECS = [',
        "  { id: 'open', t: 0, beats: 8 },",
        "  { id: 'body', t: 4, beats: 12 },",
        "  { id: 'close', t: " + Math.max(6, dur - 4) + ", beats: 8 },",
        ']',
        '',
        'export const HIT = {}',
        '',
      ].join('\n'))

      writeFileSync(join(project, 'notes.md'), [
        '# ' + name,
        '',
        '- 风格：' + (s ? s.name + (s.nameZh ? ' / ' + s.nameZh : '') + ' (' + s.slug + ')' : '未指定（先 opuscar_styles 挑）'),
        '- 片长：' + dur + 's    帧率：' + fps + '    画幅：' + size,
        '- 时间轴：timeline.js（唯一真相源）',
        '',
        '## 处理（先写这个，再写代码）',
        '- 一句话：谁看完会做什么？',
        '- 三幕：',
        '- 关键镜头（≤5）：',
        '- 声音：旁白 / 配乐 / 音效',
        '',
        '## 命令',
        '- 静帧审片：node "' + lib + '/core/render/still.mjs" . 1.5 4 8 --size ' + size,
        '- 整片渲染：sh build.sh',
        '- 可读性自检：node "' + lib + '/core/render/readcheck.mjs" .',
        '',
        '## 风格提示词（把 opuscar_style 的输出贴这里，不要凭记忆）',
        '',
      ].join('\n'))

      return [
        '已创建工程：' + project,
        '文件：index.html / film.js / timeline.js / build.sh / notes.md',
        '下一步：1) opuscar_still 出静帧看版式  2) 写 notes.md 的处理  3) 改 film.js  4) opuscar_render_start 出片',
      ].join('\n')
    },
  }

  const still = {
    name: 'opuscar_still',
    description: '渲染工程在指定时刻的静帧（JPEG），审版式用；上游 still.mjs。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        project: { type: 'string', description: '工程目录（默认会话 cwd）' },
        times: { type: 'array', items: { type: 'number' }, description: '秒数列表，如 [1.5, 4, 8]' },
        range: { type: 'string', description: '或给区间 a:b:step（如 0:12:2）' },
        size: { type: 'string', description: '画幅' },
      },
    },
    output: out(),
    async execute(args, exec) {
      const bad = requireLibrary()
      if (bad) return bad
      const lib = libraryRoot()
      const project = args.project ? resolve(cwdOf(exec), String(args.project)) : cwdOf(exec)
      const times = Array.isArray(args.times) && args.times.length ? args.times.map(String) : ['1.5']
      const extra = args.range ? ['--range', String(args.range)] : []
      const sizeArg = args.size ? ['--size', String(args.size)] : []
      const r = run(process.execPath, [join(lib, 'core', 'render', 'still.mjs'), project].concat(times, extra, sizeArg), { cwd: lib, timeoutMs: 300000 })
      return [r.ok ? '静帧完成' : '静帧失败（退出码 ' + r.code + '）', '命令：' + r.cmdline, '耗时：' + r.ms + 'ms', r.stdout, r.stderr].filter(Boolean).join('\n')
    },
  }

  const renderStart = {
    name: 'opuscar_render_start',
    description: '启动整片渲染（后台脱离进程，30–60 分钟量级），立即返回 pid 与日志路径；用 opuscar_render_status 轮询。不要同步等。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        project: { type: 'string', description: '工程目录（默认会话 cwd）' },
        fps: { type: 'number', description: '帧率默认 24' },
        workers: { type: 'number', description: '并行 worker，默认 3，上限 6' },
        size: { type: 'string', description: '画幅' },
      },
    },
    output: out(),
    async execute(args, exec) {
      const bad = requireLibrary()
      if (bad) return bad
      const lib = libraryRoot()
      const project = args.project ? resolve(cwdOf(exec), String(args.project)) : cwdOf(exec)
      if (!existsSync(join(project, 'index.html'))) return '不是工程目录（缺 index.html）：' + project
      const outPath = join(project, 'out', 'video.mp4')
      const logPath = join(project, 'out', 'render.log')
      const fps = Number(args.fps) > 0 ? Number(args.fps) : 24
      const workers = Math.min(6, Number(args.workers) > 0 ? Number(args.workers) : 3)
      const sizeArg = args.size ? ['--size', String(args.size)] : []
      const started = startDetached(process.execPath, [join(lib, 'core', 'render', 'video.mjs'), project, '--fps', String(fps), '--workers', String(workers), '--out', outPath].concat(sizeArg), { cwd: lib, logPath })
      writeJson(join(project, 'out', 'job.json'), { pid: started.pid, logPath, out: outPath, cmdline: started.cmdline, startedAt: new Date().toISOString() })
      return ['已启动渲染 pid=' + started.pid, '命令：' + started.cmdline, '输出：' + outPath, '日志：' + logPath, '用 opuscar_render_status 轮询。'].join('\n')
    },
  }

  const renderStatus = {
    name: 'opuscar_render_status',
    description: '查看后台渲染进度：进程存活、日志尾部、成片是否写出及大小。',
    parameters: { type: 'object', additionalProperties: false, properties: { project: { type: 'string', description: '工程目录（默认会话 cwd）' } } },
    output: out(),
    async execute(args, exec) {
      const project = args.project ? resolve(cwdOf(exec), String(args.project)) : cwdOf(exec)
      const job = readJson(join(project, 'out', 'job.json'))
      if (!job) return '没有渲染任务记录：' + join(project, 'out', 'job.json')
      const alive = isAlive(Number(job.pid))
      const bytes = existsSync(job.out) ? statSync(job.out).size : 0
      const log = tailLog(job.logPath, 2500)
      return ['pid=' + job.pid + ' ' + (alive ? '运行中' : '已结束'),
        '成片：' + job.out + ' ' + (bytes ? (bytes / 1048576).toFixed(1) + ' MB' : '尚未写出'),
        '日志尾部：', log || '(空)'].join('\n')
    },
  }

  const readcheck = {
    name: 'opuscar_readcheck',
    description: '文字可读性自检：读 window.TEXTS(t)，校验每段文字停够时间（中文 4.5 字/秒、其他 15 字符/秒 + 1.5s 缓冲）。字幕一闪而过会在这里被抓出来。',
    parameters: { type: 'object', additionalProperties: false, properties: { project: { type: 'string', description: '工程目录' }, size: { type: 'string', description: '画幅' } } },
    output: out(),
    async execute(args, exec) {
      const bad = requireLibrary()
      if (bad) return bad
      const lib = libraryRoot()
      const project = args.project ? resolve(cwdOf(exec), String(args.project)) : cwdOf(exec)
      const sizeArg = args.size ? ['--size', String(args.size)] : []
      const r = run(process.execPath, [join(lib, 'core', 'render', 'readcheck.mjs'), project].concat(sizeArg), { cwd: lib, timeoutMs: 300000 })
      return [r.ok ? '可读性检查通过' : '可读性检查有问题（退出码 ' + r.code + '）', r.stdout, r.stderr].filter(Boolean).join('\n')
    },
  }

  const mux = {
    name: 'opuscar_mux',
    description: '画面 + 混音合成为成片：两遍 loudnorm 到 −14 LUFS、真峰限幅、可选胶片颗粒（上游 mux.sh）。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        project: { type: 'string', description: '工程目录' },
        video: { type: 'string', description: '画面（默认 out/video.mp4）' },
        audio: { type: 'string', description: '音频（默认 out/mix.wav）' },
        out: { type: 'string', description: '成片（默认 <工程名>.mp4）' },
        fps: { type: 'number', description: '帧率默认 24' },
        grain: { type: 'number', description: '颗粒 0–，默认 2；矢量/像素风格用 0' },
      },
    },
    output: out(),
    async execute(args, exec) {
      const bad = requireLibrary()
      if (bad) return bad
      const lib = libraryRoot()
      const project = args.project ? resolve(cwdOf(exec), String(args.project)) : cwdOf(exec)
      const video = args.video ? resolve(project, String(args.video)) : join(project, 'out', 'video.mp4')
      const audio = args.audio ? resolve(project, String(args.audio)) : join(project, 'out', 'mix.wav')
      const target = args.out ? resolve(project, String(args.out)) : join(project, basename(project) + '.mp4')
      if (!existsSync(video)) return '画面文件不存在：' + video
      if (!existsSync(audio)) return '音频文件不存在：' + audio
      const fps = String(Number(args.fps) || 24)
      const grain = String(args.grain == null ? 2 : args.grain)

      // mux.sh 依赖 ffprobe 做预检；Windows 上常见「只有 ffmpeg 单文件」的构建，
      // 这时直接跑 mux.sh 会以「ffmpeg and ffprobe are needed」退出。降级为 ffmpeg 直混：
      // 单遍 loudnorm（−14 LUFS / TP −1.2）+ 固定 48kHz 输出 + 视频轨直拷。
      const hasProbe = run('ffprobe', ['-version'], { timeoutMs: 15000 }).ok
      if (hasProbe) {
        const r = run(shellFor(), [join(lib, 'core', 'render', 'mux.sh'), video, audio, target, fps, grain], { cwd: lib, timeoutMs: 600000 })
        return [r.ok ? '混流完成（mux.sh，两遍 loudnorm）' : '混流失败（退出码 ' + r.code + '）', '输出：' + target, r.stdout, r.stderr].filter(Boolean).join('\n')
      }
      const r = run('ffmpeg', [
        '-hide_banner', '-loglevel', 'error', '-y',
        '-i', video, '-i', audio,
        '-filter_complex', '[1:a]loudnorm=I=-14:TP=-1.2:LRA=11[a]',
        '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-shortest',
        target,
      ], { cwd: lib, timeoutMs: 600000 })
      const size = existsSync(target) ? (statSync(target).size / 1048576).toFixed(1) + ' MB' : '未写出'
      return [
        r.ok ? '混流完成（ffprobe 缺失，已降级为 ffmpeg 直混：单遍 loudnorm，响度可能有 ~0.5 LU 偏差）' : '混流失败（退出码 ' + r.code + '）',
        '输出：' + target + '  ' + size,
        r.stdout, r.stderr,
      ].filter(Boolean).join('\n')
    },
  }

  // 其余内核脚本走白名单透传：events / sheet / srt / tts / asr_check / sampler / sfx / gen_image。
  // 白名单是硬边界：模型只能点名这些脚本，不能拿它当任意命令执行器。
  const CORE_SCRIPTS = {
    events: { path: 'core/render/events.mjs', kind: 'node', desc: '导出 DUR + EV 到 events.json（配乐/音效的时间源）' },
    readcheck: { path: 'core/render/readcheck.mjs', kind: 'node', desc: '文字可读性自检（同 opuscar_readcheck）' },
    sheet: { path: 'core/render/sheet.py', kind: 'python', desc: '把多张静帧拼成接触表：sheet.py out.jpg img1 img2 … [--cols 4]' },
    srt: { path: 'core/render/srt.py', kind: 'python', desc: '由 cues 生成 .srt 字幕：srt.py cues.json out.srt' },
    tts: { path: 'core/tts/tts.py', kind: 'python', desc: 'Kokoro 英文配音（离线）：tts.py lines.json out_dir' },
    tts_zh: { path: 'core/tts/tts_zh.py', kind: 'python', desc: 'edge-tts 中文配音（联网）：tts_zh.py lines.json out_dir [--voice …]' },
    asr_check: { path: 'core/tts/asr_check.py', kind: 'python', desc: '配音回读校验：asr_check.py lines.json voices_dir [--lang zh]' },
    sampler: { path: 'core/audio/sampler.py', kind: 'python', desc: '采样乐器渲染配乐：sampler.py your_mix.py' },
    pluck: { path: 'core/audio/pluck.py', kind: 'python', desc: '拨弦物理建模（古琴/琵琶/三味线…）' },
    gen_image: { path: 'core/image/gen_image.py', kind: 'python', desc: '生图检查/调用：gen_image.py --check' },
  }

  const core = {
    name: 'opuscar_core',
    description: '调用库内其余内核脚本（白名单）：events / readcheck / sheet / srt / tts / tts_zh / asr_check / sampler / pluck / gen_image。配音、配乐、字幕、接触表都从这里走。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        script: { type: 'string', enum: Object.keys(CORE_SCRIPTS), description: '白名单脚本名' },
        args: { type: 'array', items: { type: 'string' }, description: '参数数组（相对路径以工程目录为基准时可写绝对路径）' },
        project: { type: 'string', description: '工程目录（提供后可省掉参数里的绝对路径）' },
        timeout: { type: 'number', description: '超时毫秒，默认 300000' },
      },
      required: ['script'],
    },
    output: out(),
    async execute(args, exec) {
      const bad = requireLibrary()
      if (bad) return bad
      const spec = CORE_SCRIPTS[String(args.script)]
      if (!spec) return '不支持的脚本：' + args.script + '（可选：' + Object.keys(CORE_SCRIPTS).join(' / ') + '）'
      const lib = libraryRoot()
      const script = join(lib, spec.path)
      if (!existsSync(script)) return '库内缺脚本：' + script
      const project = args.project ? resolve(cwdOf(exec), String(args.project)) : ''
      const argv = (Array.isArray(args.args) ? args.args : []).map(String)
      const head = spec.kind === 'node'
        ? { cmd: process.execPath, argv: [script].concat(argv) }
        : { cmd: pythonFor(lib), argv: [script].concat(argv) }
      const r = run(head.cmd, head.argv, { cwd: project || lib, timeoutMs: Number(args.timeout) > 0 ? Number(args.timeout) : 300000 })
      return [
        (r.ok ? '完成' : '失败（退出码 ' + r.code + '）') + ' — ' + spec.desc,
        '命令：' + r.cmdline,
        '耗时：' + r.ms + 'ms',
        r.stdout, r.stderr,
      ].filter(Boolean).join('\n')
    },
  }

  return [scaffold, still, renderStart, renderStatus, readcheck, mux, core]
}
