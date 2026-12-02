/**
 * library.js — 上游库（lemo-opuscar）的定位与元数据解析。
 *
 * 职责边界：只做「读」，不写任何文件；任何路径缺失都返回空结果而不是抛错，
 * 让工具层能把「库没装好」表达成可读的诊断，而不是一个崩掉的工具调用。
 *
 * 库根解析顺序：
 *   1. 环境变量 LEMO_OPUSCAR_LIB（指向 vendored library 或上游 clone）
 *   2. 本插件内置的 <plugin>/library
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
export const pluginRoot = resolve(here, '..')

/** 库根目录（不保证存在；调用方用 libraryReady() 判断）。 */
export function libraryRoot() {
  const env = process.env.LEMO_OPUSCAR_LIB
  if (env && env.trim() && existsSync(join(env.trim(), 'core', 'render', 'video.mjs'))) return resolve(env.trim())
  return join(pluginRoot, 'library')
}

/** 库是否可用：以核心渲染脚本存在为判据，不以目录存在为判据。 */
export function libraryReady() {
  return existsSync(join(libraryRoot(), 'core', 'render', 'video.mjs'))
}

function readText(path) {
  try { return readFileSync(path, 'utf8') } catch { return '' }
}

/**
 * 解析 styles/README.md 的风格索引表。
 * 上游的索引由 styleboard/build.py 生成，格式稳定：
 *   ## Edit & Documentary · 剪辑纪实
 *   | Caption News | 字幕新闻 | [`caption-news`](caption-news/STYLE.md) | *The Bee Ledger* |  |
 * 解析失败时返回空数组，由调用方降级到目录扫描。
 */
export function parseStylesIndex() {
  const text = readText(join(libraryRoot(), 'styles', 'README.md'))
  if (!text) return []
  const out = []
  let category = ''
  let categoryZh = ''
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (line.startsWith('## ')) {
      const title = line.slice(3).trim()
      const [en, zh] = title.split(' · ')
      category = (en || title).trim()
      categoryZh = (zh || '').trim()
      continue
    }
    if (!line.startsWith('|') || /^\|\s*-/.test(line) || /^\|\s*Style\s*\|/.test(line)) continue
    const cells = line.split('|').map((c) => c.trim())
    // ['', en, zh, folderCell, demo, formerly, '']
    if (cells.length < 5) continue
    const en = cells[1]
    const zh = cells[2]
    const folderCell = cells[3] || ''
    const m = folderCell.match(/\[\`([^\`]+)\`\]/) || folderCell.match(/\[([^\]]+)\]/)
    const slug = m ? m[1] : ''
    if (!slug || !en) continue
    out.push({ slug, name: en, nameZh: zh, category, categoryZh, demo: (cells[4] || '').replace(/\*/g, '').trim() })
  }
  return out
}

/** 目录扫描兜底：styles/<slug>/STYLE.md 存在即视为一个风格。 */
export function scanStyles() {
  const dir = join(libraryRoot(), 'styles')
  if (!existsSync(dir)) return []
  const out = []
  for (const slug of readdirSync(dir)) {
    const md = join(dir, slug, 'STYLE.md')
    if (!existsSync(md)) continue
    const head = readText(md).split(/\r?\n/).find((l) => l.startsWith('# ')) || ''
    const name = head.replace(/^#\s*/, '').split(' — ')[0].trim() || slug
    out.push({ slug, name, nameZh: '', category: '', categoryZh: '', demo: '' })
  }
  return out
}

/** 全部风格（索引优先，失败则扫描目录）。 */
export function listStyles() {
  const indexed = parseStylesIndex()
  return indexed.length ? indexed : scanStyles()
}

/** 一个风格的 style.json（上游用于生成索引；可能不存在）。 */
export function readStyleMeta(slug) {
  const p = join(libraryRoot(), 'styles', slug, 'style.json')
  const raw = readText(p)
  if (!raw) return null
  try { return JSON.parse(raw) } catch { return null }
}

/**
 * 按中文名 / 英文名 / 文件夹名 / 曾用名模糊定位一个风格。
 * 返回 { slug, name, ... } 或 null。匹配顺序：精确 slug > 精确名称 > 包含匹配。
 */
export function resolveStyle(query) {
  const q = String(query || '').trim().toLowerCase()
  if (!q) return null
  const all = listStyles()
  const norm = (s) => String(s || '').trim().toLowerCase()
  const exact = all.find((s) => norm(s.slug) === q)
  if (exact) return exact
  const byName = all.find((s) => norm(s.name) === q || norm(s.nameZh) === q)
  if (byName) return byName
  return all.find((s) => norm(s.name).includes(q) || norm(s.nameZh).includes(q) || norm(s.slug).includes(q)) || null
}

/** 风格提示词全文（STYLE.md），供模型直接读取。 */
export function readStylePrompt(slug) {
  return readText(join(libraryRoot(), 'styles', slug, 'STYLE.md'))
}

/** 顶层指南（DIRECTOR/TECHNIQUE/MY-STYLES）。 */
export function readGuide(name) {
  return readText(join(libraryRoot(), name))
}
