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
# 直接从 GitHub 装（推荐）
dsh plugin --profile <你的profile> add https://github.com/baike9527/dsh-plugin-lemo-opuscar
```

本地目录安装：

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

## 仓库

- GitHub：<https://github.com/baike9527/dsh-plugin-lemo-opuscar>
- 版本：v0.1.1（tag 已推送）
- 发布包：Releases 的 `v0.1.1` 附件 `dsh-plugin-lemo-opuscar-0.1.1.zip`（`git archive` 产物，9.6MB）

## 插件市场（Discover）

DSH **不内置任何索引源**：市场里的内容来自你手动添加的 index.json。本仓库已生成并托管符合 format 1 的索引：

```
https://baike9527.github.io/dsh-plugin-lemo-opuscar/index.json
```

用法：插件页 → **实验性插件** → 打开 **自定义插件索引** → **发现** → **添加索引源** → 填上面的 URL → 搜 `lemo-opuscar` 安装。

索引里这条 `source` 是 git + commit（`c38cb15…`，与 tag v0.1.1 一致），DSH 按 `git+<url>.git#<commit>` 安装。
仓库满足收录条件：public、`package.json` 非 `private`、声明 `dsh.bundle`、有 `vX.Y.Z` 标签、`engines.dsh` 在支持区间。

**本机注意**：这台机器匿名 `git clone` 到 GitHub 不稳定（实测 `fatal: early EOF`），在本机点市场安装可能拉不下来；本地 link 安装不受影响。想彻底摆脱就把包发到 npm，索引改成 `"source": { "type": "npm" }`（npm 源本机实测可达）。社区市场 `dsh-plugin`（23000+ 索引）只收 npm 包，不发 npm 不会出现在那里。

## 致谢

上游：Lemo-Opuscar — Lemomo / SecondFirst Pty Ltd (LemoLab)，<https://github.com/lemomo-ai/lemo-opuscar>。
本插件与上游无隶属关系，只是适配与打包。
