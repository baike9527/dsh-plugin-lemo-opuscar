# 验证记录

日期：2026-12-02 · 环境：Windows + MSYS bash，Node v24.22.2，ffmpeg 9.0.2，Python 3.14.0，DSH 0.2.2-rc.5

## 1. 契约测试（可复现）

```sh
cd dsh-plugin-lemo-opuscar && node scripts/smoke.mjs
```

实测输出：

```
✓ 工具数 = 11 — opuscar_styles, opuscar_style, opuscar_guide, opuscar_doctor, opuscar_scaffold,
  opuscar_still, opuscar_render_start, opuscar_render_status, opuscar_readcheck, opuscar_mux, opuscar_core
✓ 工具名齐全 — all present
✓ 每个工具有 parameters/output/execute
✓ skill 已注册 — 3343 chars
✓ 风格索引条数 = 99 — 99 条
✓ 按中文名解析风格 — # Swiss Motion Graphics / 瑞士动态排版  (swiss-motion)
✓ doctor 输出含库状态
✓ scaffold 生成 5 个文件
✓ film.js 实现页面契约（render/DUR/READY/TEXTS）
✓ film.js 无未播种随机（无 Math.random）
✓ 非法脚本被白名单拦下
✓ dispose 后工具全部注销

全部通过（11 个工具 + 1 个 skill）
```

## 2. DSH 安装与层合并

```sh
dsh plugin --profile lemo-test add ./dsh-plugin-lemo-opuscar
dsh --profile lemo-test --dump-config | grep -A2 lemo-opuscar
```

实测：

```
dsh: initialized profile lemo-test at H:\dsh\home\profiles\lemo-test
dependencies:
+ dsh-plugin-lemo-opuscar link:H:/trae/其他杂事/dsh-plugin-lemo-opuscar
Done in 369ms using pnpm v10.13.1
```

dump-config 输出末尾：

```
# == dsh-plugin-lemo-opuscar
- id: lemo-opuscar
  name: dsh-plugin-lemo-opuscar
```

同一份 bundle 已装进 `web` profile（247 个插件条目，我们的层追加在末尾，未破坏原有层）。

## 3. 未验证项（诚实清单）

| 项 | 状态 | 原因 |
|---|---|---|
| 真实出片（still / render / mux / tts） | **未验证** | 本会话沙箱禁止 Node 再派生进程：`spawnSync ffmpeg EPERM`、`spawnSync node EPERM`（`ops_bash` 能跑外部命令，Node 子进程不能）。工具代码在真实宿主上才可执行。 |
| 在真实 DSH 会话里由模型调用工具 | **未验证** | `dsh --profile lemo-test headless …` 无 LLM 层，启动后挂住超过 120 秒，已按两次熔断放弃。 |
| 非 Claude 模型复现风格质量 | **未验证** | 上游自己声明只对 Claude（effort=high）调过。 |
| GitHub 推送 | **未执行** | 本机无 GitHub 凭据（无 gh CLI、无 token、无 credential.helper、`~/.ssh/config` 读取被安全网拦）。 |

## 4. 上游许可核对

依据 `library/LICENSE` 与 `library/REUSE.toml`：代码 MIT、文档 CC BY-NC 4.0、demo 影片 CC BY 4.0、第三方素材各自协议。本项目按此分区打包，未包含上游 Releases 的 mp4 与 docs 大图。
