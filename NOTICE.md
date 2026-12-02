# NOTICE

本仓库包含两部分的代码与内容，许可不同：

## 1. 适配层（本插件自身）

- 路径：`package.json`、`cordis.patch.yml`、`lib/`、`skills/`、`scripts/`、`README.md`、`NOTICE.md`
- 许可：MIT（见 `LICENSE`）
- 作者：本仓库维护者

## 2. vendored 上游库（`library/`）

来源：Lemo-Opuscar，<https://github.com/lemomo-ai/lemo-opuscar>
版权：Copyright (c) 2026 SecondFirst Pty Ltd, trading as LemoLab（详见 `library/LICENSE`）

上游按文件分许可（`library/REUSE.toml` 为机器可读版本）：

| 路径 | 许可 |
|---|---|
| `core/`、`tools/`、`styleboard/`、`plugin/`、各 `styles/*/demo/` 代码 | MIT（`library/LICENSES/MIT.txt`） |
| 所有 `*.md`（含 `styles/*/STYLE.md`、`DEMO.md`、根指南） | CC BY-NC 4.0（`library/LICENSES/CC-BY-NC-4.0.txt`） |
| demo 影片、剧照、海报、文档配图 | CC BY 4.0（`library/LICENSES/CC-BY-4.0.txt`） |
| 字体/样例库/模型/数据/地图等第三方素材 | 各自协议，见各 demo 的 `CREDITS` 与 `library/REUSE.toml` |

**本仓库对本插件自身的改动（适配层）同样以 MIT 发布；对 `library/` 的再分发遵守上表。**

未包含：上游 Releases 中的成片 mp4、`docs/` 与 `styleboard/img/` 的大图、上游的 `films/` 目录。这些不是运行必需，需要时从上游获取。

## 3. 上游特别声明（摘录）

- 上游有两份外部贡献风格（`memphis-diorama` 由 EianLu、`crayon-world` 由 2nd1st），随上游条款一同授权。
- 六条旁白音轨（Chalkboard、Circuit Board、Tabletop App Flythrough、Isometric People Scene、Scratchboard Long Take 用 Microsoft Edge TTS；Broadcast News Package 用 Doubao TTS）不由上游许可覆盖，其复用受相应语音服务条款约束。
- "Clawd" 形象不在上游任何许可范围内。

完整条款见 `library/LICENSE`。
