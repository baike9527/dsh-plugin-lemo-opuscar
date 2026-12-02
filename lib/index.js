/**
 * index.js — 插件入口（Cordis）。
 *
 * 两件事：
 *   1) 把 10 个 opuscar_* 工具注册进 ctx.tools（服务缺失时整行不生效，不抛错）；
 *   2) 把 lemo-opuscar 的 skill 以「运行时 skill」注册进 ctx.skills，
 *      这样模型能通过 skill 工具加载完整工作流，而不是只看见一堆工具名。
 *
 * 为什么工具与 skill 都要：只有工具时模型不知道「先读风格提示词再写片子」；
 * 只有 skill 时每一步都要自己拼命令行，容易漂移。
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pluginRoot } from './library.js'
import { coreTools } from './tools-core.js'
import { pipelineTools } from './tools-pipeline.js'

export const name = 'lemo-opuscar'
export const inject = { required: ['tools'], optional: ['skills'] }

const SKILL_NAME = 'lemo-opuscar'

/** 读 skills/lemo-opuscar/SKILL.md 并拆出 frontmatter（name/description）与正文。 */
function loadSkill() {
  const path = join(pluginRoot, 'skills', SKILL_NAME, 'SKILL.md')
  let raw = ''
  try { raw = readFileSync(path, 'utf8') } catch { return null }
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/)
  if (!m) return { name: SKILL_NAME, description: 'lemo-opuscar：用代码做片子（99 种风格）', content: raw, path }
  const meta = {}
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z_-]+):\s*(.*)$/)
    if (!kv) continue
    meta[kv[1]] = kv[2].replace(/^["']|["']$/g, '')
  }
  return {
    name: meta.name || SKILL_NAME,
    description: meta.description || 'lemo-opuscar：用代码做片子（99 种风格）',
    whenToUse: meta.whenToUse,
    content: m[2].trim(),
    path,
  }
}

export function apply(ctx) {
  const disposers = []

  const tools = [...coreTools(), ...pipelineTools()]
  for (const tool of tools) {
    try {
      disposers.push(ctx.tools.register(tool))
    } catch (error) {
      ctx.logger?.warn?.('lemo-opuscar: 工具注册失败 ' + tool.name + ' — ' + (error && error.message))
    }
  }

  // skill 是可选服务：没挂 @deepseek-ai/dsh-skill 时静默跳过（工具仍可用）。
  if (ctx.skills && typeof ctx.skills.register === 'function') {
    const skill = loadSkill()
    if (skill) {
      try {
        disposers.push(ctx.skills.register({
          name: skill.name,
          description: skill.description,
          whenToUse: skill.whenToUse,
          content: skill.content,
          path: skill.path,
          source: 'runtime',
          invocation: { modelInvocable: true, userInvocable: true },
        }))
      } catch (error) {
        ctx.logger?.warn?.('lemo-opuscar: skill 注册失败 — ' + (error && error.message))
      }
    }
  }

  ctx.logger?.info?.('lemo-opuscar: ' + tools.length + ' 个工具已注册')
  return () => {
    for (const dispose of disposers) {
      try { if (typeof dispose === 'function') dispose() } catch { /* 释放失败不影响停机 */ }
    }
  }
}
