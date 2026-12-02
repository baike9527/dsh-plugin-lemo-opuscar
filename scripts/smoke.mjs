#!/usr/bin/env node
/**
 * smoke.mjs — 不依赖 DSH 宿主的契约测试。
 *
 * 用一个最小 Cordis 形状的 ctx 加载插件，验证：
 *   1) 11 个工具都注册成功，名字与集合稳定；
 *   2) 内置 skill 注册（name/description/content 非空）；
 *   3) 纯 JS 路径真的能跑：风格索引 99 条、风格提示词非空、scaffold 产出 5 个文件；
 *   4) dispose 之后工具全部注销（不留悬空注册）。
 *
 * 注意：需要子进程的路径（still/render/mux/tts）不在这里测——它们依赖本机 Chrome/ffmpeg/Python，
 * 且某些沙箱会禁止从 Node 再派生进程（EPERM）。那部分用 opuscar_doctor 在真实宿主上验。
 *
 * 用法：node scripts/smoke.mjs
 */
import { existsSync, rmSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'

const pluginRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const failures = []
const check = (label, ok, detail) => {
  console.log((ok ? '✓ ' : '✗ ') + label + (detail ? ' — ' + detail : ''))
  if (!ok) failures.push(label)
}

const plugin = await import('file://' + join(pluginRoot, 'lib', 'index.js').split('\\').join('/'))
const tools = new Map()
const skills = []
const ctx = {
  logger: { info() {}, warn(...a) { console.log('[warn]', ...a) } },
  tools: { register: (t) => { tools.set(t.name, t); return () => tools.delete(t.name) } },
  skills: { register: (s) => { skills.push(s); return () => {} } },
}
const dispose = plugin.apply(ctx)

const EXPECTED = ['opuscar_styles', 'opuscar_style', 'opuscar_guide', 'opuscar_doctor', 'opuscar_scaffold', 'opuscar_still', 'opuscar_render_start', 'opuscar_render_status', 'opuscar_readcheck', 'opuscar_mux', 'opuscar_core']
check('工具数 = 11', tools.size === EXPECTED.length, [...tools.keys()].join(', '))
check('工具名齐全', EXPECTED.every((n) => tools.has(n)), EXPECTED.filter((n) => !tools.has(n)).join(',') || 'all present')
check('每个工具有 parameters/output/execute', [...tools.values()].every((t) => t.parameters && t.output && typeof t.execute === 'function'))
check('skill 已注册', skills.length === 1 && skills[0].name === 'lemo-opuscar' && skills[0].content.length > 500, skills[0] && (skills[0].content.length + ' chars'))

const exec = { agent: { session: { header: { cwd: join(pluginRoot, '.smoke') } } } }
const call = (name, args) => tools.get(name).execute(args || {}, exec)

const styles = await call('opuscar_styles', { limit: 200 })
const count = Number((styles.match(/^共 (\d+) 个风格/m) || [])[1] || 0)
check('风格索引条数 = 99', count === 99, count + ' 条')

const swiss = await call('opuscar_style', { name: '瑞士动态排版' })
check('按中文名解析风格', /swiss-motion/.test(swiss) && swiss.length > 2000, swiss.split('\n')[0])

const doctor = await call('opuscar_doctor')
check('doctor 输出含库状态', /库根：.*✓/.test(doctor) && /风格数：99/.test(doctor))

const dir = join(pluginRoot, '.smoke')
rmSync(dir, { recursive: true, force: true })
const scaffold = await call('opuscar_scaffold', { name: 'smoke-film', style: 'swiss-motion', duration: 8, dir })
const project = join(dir, 'smoke-film')
const files = ['index.html', 'film.js', 'timeline.js', 'build.sh', 'notes.md']
check('scaffold 生成 5 个文件', files.every((f) => existsSync(join(project, f))), scaffold.split('\n')[0])
const film = readFileSync(join(project, 'film.js'), 'utf8')
check('film.js 实现页面契约', /window\.render/.test(film) && /window\.DUR/.test(film) && /window\.READY/.test(film) && /window\.TEXTS/.test(film))
check('film.js 无未播种随机', !/Math\.random\(/.test(film))
rmSync(dir, { recursive: true, force: true })

check('非法脚本被白名单拦下', /不支持的脚本/.test(await call('opuscar_core', { script: 'rm -rf /' })))

if (typeof dispose === 'function') dispose()
check('dispose 后工具全部注销', tools.size === 0)

console.log('')
if (failures.length) {
  console.log('失败项：' + failures.join(' / '))
  process.exit(1)
}
console.log('全部通过（' + EXPECTED.length + ' 个工具 + 1 个 skill）')
