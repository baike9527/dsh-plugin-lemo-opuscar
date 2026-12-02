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

## 2.5 真实出片（2026-12-02 根沙箱放开后实测）

环境：Windows + 系统 Chrome 152（`PLAYWRIGHT_CHROME` 指向 chrome.exe，不下载 Playwright 浏览器）。

```sh
PLAYWRIGHT_CHROME=... node core/render/still.mjs <project> 1.5     # → stills/t_1.5.jpg 236ms
PLAYWRIGHT_CHROME=... node core/render/readcheck.mjs <project>     # OK title 31 chars need 5.28s got 10.00s
PLAYWRIGHT_CHROME=... node core/render/video.mjs <project> --fps 24 --workers 3
# → done out/video.mp4 240 frames 6s
```

实测结果：

| 项 | 值 |
|---|---|
| 静帧 | 1920×1080 JPEG，236ms/张 |
| 可读性检查 | 通过（31 字符需要 5.28s，实际停留 10.00s） |
| 整片渲染 | 240 帧 / 10.00s / 24fps / h264 / 221KB，6 秒跑完（3 worker） |
| 混流（ffprobe 缺失 → 插件降级为 ffmpeg 直混） | 10.00s / 1920×1080 / h264 + aac 48kHz / 0.4MB |

过程中修掉两个真实缺陷：

1. **首版 scaffold 模板标题超宽被裁**（中英混排 31 字符直接画出画面外）——已加按宽度自适应缩字号（`measureText` 循环），修后静帧完整。
2. **mux.sh 依赖 ffprobe**，而本机 ffmpeg 是单文件构建（无 ffprobe）→ `ffmpeg and ffprobe are needed` 直接失败。已在 `opuscar_mux` 加降级路径：检测不到 ffprobe 时用 ffmpeg 直混（单遍 loudnorm −14 LUFS / TP −1.2、固定 48kHz），并在 `opuscar_doctor` 里显式报 ffprobe 状态。

## 3. 未验证项（诚实清单）

| 项 | 状态 | 原因 |
|---|---|---|
| 配音（TTS/ASR）与配乐（sampler/pluck） | **未验证** | 需要 `node scripts/setup.mjs --python` 建 .venv（numpy/scipy + faster-whisper），本机 Python 3.14 轮子风险未排除；中文 TTS 还需联网 edge-tts。 |
| 3D 风格（three.js / WebGL2 后处理） | **未验证** | 本轮只跑了 2D Canvas 模板；系统 Chrome 的 GPU 后端与 headless shell 行为不同。 |
| 在真实 DSH 会话里由模型调用工具 | **未验证** | `dsh --profile lemo-test headless …` 无 LLM 层，启动后挂住超过 120 秒，已按两次熔断放弃。 |
| 非 Claude 模型复现风格质量 | **未验证** | 上游自己声明只对 Claude（effort=high）调过。 |
| GitHub 推送 | **未执行** | 本机无 GitHub 凭据（无 gh CLI、无 token、无 credential.helper、`~/.ssh/config` 读取被安全网拦）。 |

## 4. 上游许可核对

依据 `library/LICENSE` 与 `library/REUSE.toml`：代码 MIT、文档 CC BY-NC 4.0、demo 影片 CC BY 4.0、第三方素材各自协议。本项目按此分区打包，未包含上游 Releases 的 mp4 与 docs 大图。
