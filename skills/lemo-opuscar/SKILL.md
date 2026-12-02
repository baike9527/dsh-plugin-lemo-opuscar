---
name: lemo-opuscar
description: "用代码做片子（99 种影片风格 + 逐帧渲染管线），适合产品演示片、发布预告、原型动效、科普/说明短片。触发场景：用户要做 demo 片/宣传片/产品演示视频、要用某个视觉风格（水墨/白板/瑞士排版/像素/霓虹）做短片、要把界面原型做成一段可播放的视频、要给发布稿配 15–60 秒短片。也用于「审片」（静帧/接触表/文字可读性/响度）而不是靠肉眼猜。"
whenToUse: 需要「不靠视频生成模型、完全用代码逐帧渲染出成片」时；或者要复用一套确定性的动画验收方法（render(t) 纯函数 + 静帧审片 + 可读性检查）。
---

# lemo-opuscar：用代码做片子

一句话：**画面是一个关于时间 t 的纯函数**，headless Chrome 逐帧截图，ffmpeg 合成，配音配乐由脚本生成。没有视频生成模型，没有素材库。

这个 skill 给你的是「工序」，工具（`opuscar_*`）给你的是「手」。

## 0. 开工前先诊断（30 秒）

```
opuscar_doctor
```

输出的四行决定后面能不能跑：

| 检查项 | 要求 | 不满足时 |
|---|---|---|
| Node | 20+ | 换 Node |
| ffmpeg | 7+（6.x 的 loudnorm 会让时长失真、mux 拒收） | 装静态版 |
| Python | 3.11+（3.14 属未验证区，numpy/scipy 轮子可能缺） | 建 3.12/3.13 venv |
| 库 node_modules / .venv | playwright-core、three / numpy 等 | `node scripts/setup.mjs` |

## 1. 挑风格：先读提示词，再动手

```
opuscar_styles { query: "水墨" }          # 中文名/英文名/文件夹名都能搜
opuscar_style  { name: "ink-wash" }      # 拿 STYLE.md 全文
```

**纪律：没读过 STYLE.md 就不许开始写画面。** 每份 STYLE.md 都给了这个风格的硬规则（栅格、配色数量、允许的运动曲线、禁止的手法），凭印象做出来的东西会立刻变成「AI 味模板」。

## 2. 建工程

```
opuscar_scaffold { name: "product-launch", style: "swiss-motion", duration: 20, size: "1920x1080" }
```

生成：`index.html` / `film.js` / `timeline.js` / `build.sh` / `notes.md`。

页面契约（这是整套管线的地基，名字不能改）：

```js
window.DUR          // 片长（秒）
window.render(t)    // 画 t 秒那一帧；必须确定性
window.READY        // 字体/图片就绪后置 true
window.EV = []      // 可选：音效事件 [{t, type}]
window.TEXTS = (t) => [{ id, text, x0, y0, x1, y1 }]  // 可选：当前可见文字
```

**确定性三条**（违反任何一条，多 worker 渲染就会出花屏/闪帧）：
1. 禁 `Date.now()`、`performance.now()`；
2. 随机必须播种（模板里已给 `mulberry(seed)`）；
3. 不跨帧保存状态——任何一帧都要能单独渲染。

## 3. 写处理，再写代码

先填 `notes.md`：一句话目标、三幕、≤5 个关键镜头、声音方案。
然后才改 `film.js` 的 `CONTENT` 与 `render`。

**不要打开库里某个 demo 的源码「照着改」**：那是别人的片子，改着改着就变成复制品。只在需要某个技法时去看对应 demo（TECHNIQUE.md §12 有索引：笔刷引擎看 watercolor/ink-wash，3D 看 brick-toy/paper-popup，CRT 看 core/post/crt.js）。

## 4. 审片：静帧 → 接触表 → 自检

```
opuscar_still { times: [1.5, 4, 8] }     # 关键帧
opuscar_still { range: "0:20:2" }        # 每 2 秒一张，拼接触表
opuscar_readcheck {}                     # 文字停留够不够久（中文 4.5 字/秒）
```

验收顺序固定：**先看图能不能立住（版式/可读性），再看动效**。只看出片不审静帧，最后一帧一帧返工。

## 5. 出片（长任务，别同步等）

```
opuscar_render_start { fps: 24, workers: 3 }
opuscar_render_status {}                 # 轮询：pid 存活 / 日志尾部 / 成片大小
```

30–60 秒的片子约 30–60 分钟（取决于分辨率、worker 数、是否 3D）。**渲染期间去做别的步骤**，不要 `wait`。

出片后混音合成：

```
opuscar_mux { grain: 2 }                  # 两遍 loudnorm 到 −14 LUFS；矢量/像素风格用 grain: 0
```

## 6. 声音（可选，按需）

库内自带：`core/tts/tts.py`（Kokoro 英文离线）、`core/tts/tts_zh.py`（edge-tts 中文，**需联网**）、`core/tts/asr_check.py`（ASR 回读校验，读错字会失败）、`core/audio/sampler.py`（采样乐器）、`core/audio/sfx.py`（程序化音效）。

配音的硬规矩：**生成完必须跑 ASR 回读校验**（`asr_check.py`），听错的字不能用「听着差不多」放过；中文字幕停留 ≥ max(1.8s, 语速 + 0.6s)。

## 常见坑（都踩过）

| 现象 | 原因 | 处理 |
|---|---|---|
| 帧与帧之间画面抖动 | 用了未播种的 `Math.random()` 或读了当前时间 | 改成 `mulberry(seed)` |
| 每个 worker 出的帧不一样 | 页面前一帧的状态被带到下一帧 | `render(t)` 里每次都从零画 |
| mux 报「音频被截断」 | ffmpeg 6.x | 换 7+ |
| 中文糊成一团 | 库自带中文字体只有约 200 字形 | 按用字子集化：`https://fonts.googleapis.com/css2?family=Noto+Sans+SC&text=<用字>` 下载后本地 `@font-face` |
| 颗粒很重的片子体积爆炸 | 颗粒烧进了画面 | 颗粒交给 mux 的 ffmpeg 做，不要在 canvas 里画 |

## 许可边界（做商业交付前必读）

上游按文件分许可，**不是整库一个协议**：

- 代码（`core/`、`tools/`、`plugin/`、各 demo 的代码）：**MIT**
- 文档（所有 `*.md`，含 `STYLE.md`/`DIRECTOR.md`/`TECHNIQUE.md`）：**CC BY-NC 4.0（禁止商用）**
- demo 影片/剧照：**CC BY 4.0**
- 音色/样例库/第三方素材：各自协议，见各 demo 的 `CREDITS` 与 `REUSE.toml`

结论：**代码可以拿去做商用产品；风格提示词（文档）与 demo 影片不能直接进商用交付物。** 商用前要么换成自建风格（`opuscar_guide { name: "MY-STYLES" }` 描述了从库里挑技法底子做成自有风格的流程），要么保留非商用定位。

## 不要做的事

- 不要一次改 10 个地方再跑整片：静帧 → 单帧 → 短段（2–4 秒）→ 整片，逐级验证。
- 不要把整片渲染塞进同步调用：会把这个回合卡死 30 分钟以上。
- 不要在没读 STYLE.md 的情况下「按印象」写风格：这是最贵的返工来源。
