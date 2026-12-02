# dsh-plugin-lemo-opuscar

把 [lemo-opuscar](https://github.com/lemomo-ai/lemo-opuscar)（99 种「用代码做片子」的影片风格 + 逐帧渲染管线）接进 **DeepSeek Harness**：10 个 `opuscar_*` 工具 + 1 个内置 skill。

> 上游是给 Claude Code 写的 skill。本插件做的是**适配层**：把它的工序变成 DSH 可调用的工具，把它的指南变成 DSH 的 skill，把它的库按文件许可整包 vendored 进来（`library/`）。

## 它解决什么

| 场景 | 用这个插件 |
|---|---|
| 产品原型演示片、发布预告、15–60 秒说明片 | 选风格 → 建工程 → 出静帧 → 整片渲染 → 混音 |
| 需要一个「确定性动画」的可验收范式 | `window.render(t)` 纯函数 + 种子随机 + 多 worker 并行，任意帧可单渲染 |
| 要审「文字停得够不够久」 | `opuscar_readcheck`（中文 4.5 字/秒、其他 15 字符/秒 + 1.5s 缓冲） |
| 要把一段界面演化画成视频（不录屏） | 用 `opuscar_scaffold` 起工程，直接画 DOM/Canvas 状态流 |

## 安装

```sh
# 1) 依赖自检 + 装库内 node 依赖（playwright-core、three；不下载浏览器）
node scripts/setup.mjs
# 需要配音/配乐时再建 Python venv（numpy/scipy/soundfile…）
node scripts/setup.mjs --python

# 2) 装进一个 DSH profile
dsh plugin --profile <你的profile> add <本目录或 git 地址>
dsh --profile <你的profile> --dump-config | grep lemo-opuscar   # 应看到 "# == dsh-plugin-lemo-opuscar" 层
```

环境要求：**Node 20+、ffmpeg 7+、Python 3.11+**（3.12/3.13 最稳；3.14 的 numpy/scipy 轮子不全）。
渲染只用 `playwright-core` 驱动本机 Chrome/Chromium，不下载 Playwright 自带浏览器。

## 工具

| 工具 | 作用 |
|---|---|
| `opuscar_doctor` | 环境与库状态诊断（做片前先跑） |
| `opuscar_styles` | 搜/列 99 种风格（中文名、英文名、文件夹名、用途） |
| `opuscar_style` | 取某风格的 `STYLE.md` 全文（做片前必读） |
| `opuscar_guide` | 取 `DIRECTOR` / `TECHNIQUE` / `MY-STYLES` 指南 |
| `opuscar_scaffold` | 建工程：index.html + film.js（已实现页面契约）+ timeline.js + build.sh + notes.md |
| `opuscar_still` | 出静帧（单帧或区间接触表），审版式 |
| `opuscar_render_start` | 启动整片渲染（后台脱离进程，返回 pid + 日志） |
| `opuscar_render_status` | 轮询渲染进度（存活/日志尾部/成片大小） |
| `opuscar_readcheck` | 文字可读性自检 |
| `opuscar_mux` | 画面 + 混音合成（两遍 loudnorm 到 −14 LUFS） |
| `opuscar_core` | 白名单透传其余内核脚本：events / sheet / srt / tts / tts_zh / asr_check / sampler / pluck / gen_image |

内置 skill 名：`lemo-opuscar`（模型可用 `skill` 工具加载完整工作流）。

## 页面契约（改工程时唯一不能改的东西）

```js
window.DUR        // 片长（秒）
window.render(t)  // 画 t 秒那一帧，必须确定性（禁 Date.now/未播种随机/跨帧状态）
window.READY      // 字体图片就绪
window.EV         // 可选：音效事件
window.TEXTS(t)   // 可选：当前可见文字（readcheck 用）
```

## 许可与商用边界（重要）

上游**按文件分许可**，不是整库一个协议（原文见 `library/LICENSE` 与 `library/REUSE.toml`）：

| 内容 | 许可 | 能否进商用交付 |
|---|---|---|
| 代码（`core/`、`tools/`、`plugin/`、各 demo 代码） | MIT | ✅ 可以，保留版权声明 |
| 文档（所有 `*.md`，含 `STYLE.md` / `DIRECTOR.md` / `TECHNIQUE.md`） | CC BY-NC 4.0 | ❌ 禁止商用；只能内部参考或非商用分发 |
| demo 影片/剧照 | CC BY 4.0 | ✅ 署名可用 |
| 第三方素材（音色/样例库/字体/数据） | 各自协议 | 看各 demo 的 `CREDITS` |

**本插件自身代码是 MIT。** 它 vendored 了上游的代码 + 文档（文档保持 CC BY-NC），因此：
- 插件可以作为工具**商用**（用的是 MIT 的代码路径）；
- 但**不要把 `STYLE.md` / 指南正文搬进商用产品文案或交付物**；
- 商用做片建议走 `MY-STYLES` 流程，把风格改成自有版本（自有风格的文本是你自己的）。

## 已知限制（诚实清单）

- 上游只针对 Claude（Opus/Sonnet，effort=high）调过；**非 Claude 模型复现风格的质量未经验证**，本插件不改变这一点——它只保证「工序与工具可用」。
- 配音：中文走 edge-tts（需联网），英文走 Kokoro（离线）；ASR 回读校验需要 `--python` 装过依赖。
- 3D 风格（three.js / WebGL2）需要可用 GPU 与 Chrome；headless 下部分后处理会降级。
- 中标 ✦ 的 3 个风格需要自备生图工具（上游不含）。
- 渲染 30–60 秒的片子约需 30–60 分钟；务必用 `render_start` + `render_status`，不要同步等。

## 目录

```
dsh-plugin-lemo-opuscar/
├── package.json          # dsh.bundle.patch 指向 cordis.patch.yml
├── cordis.patch.yml      # 插入一个插件行（按包名引用）
├── lib/
│   ├── index.js          # Cordis 入口：注册工具 + 运行时 skill
│   ├── library.js        # 库定位 + 风格索引解析（解析 styles/README.md）
│   ├── runner.js         # 子进程执行（同步 / 脱离式长任务）
│   ├── tools-core.js     # styles / style / guide / doctor
│   └── tools-pipeline.js # scaffold / still / render / status / readcheck / mux
├── skills/lemo-opuscar/SKILL.md
├── scripts/setup.mjs
└── library/              # vendored 上游（代码 MIT，文档 CC BY-NC）
```

## 发布到 GitHub

本机没有 GitHub 凭据（无 gh CLI、无 token、`~/.git-credentials` 为空），所以仓库已本地初始化并提交，推送需要你补一步凭据：

```sh
cd dsh-plugin-lemo-opuscar
# 1) 在 GitHub 网页建一个空仓库（不要勾 README/gitignore）
# 2) 接上远端并推送（首次会要求账号 + Personal Access Token 作为密码）
git remote add origin https://github.com/<你的账号>/dsh-plugin-lemo-opuscar.git
git branch -M main
git push -u origin main
```

想被 DSH 插件市场索引：仓库根 `package.json` 不要加 `"private": true`（当前就没有），且要能解析到 `dsh.bundle`。

## 致谢

上游：Lemo-Opuscar — Lemomo / SecondFirst Pty Ltd (LemoLab)，<https://github.com/lemomo-ai/lemo-opuscar>。
本插件与上游无隶属关系，只是适配与打包。
