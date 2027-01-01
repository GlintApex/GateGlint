# @glintapex/help-cli

[English](./README.md)

`glint-help`：Glint 应用内**帮助手册**与**版本更新说明**的构建与校验 CLI。读取 `docs/help/` 下的 Markdown 与 JSON，生成 `@glintapex/ui/help` 组件使用的 JSON（提交进仓库），并在 PR 与发版时检查手册是否跟得上产品。

零运行时依赖，Node ≥ 22。

## 目录约定

```
docs/help/
  help.config.json          # 配置（见下）
  manifest.json             # 只由 bump 写：docVersion、appVersion、updatedAt、contentHash、uiSurfaceHash、各章版本与更新日期
  ui-surface.snapshot.json  # bump 时的 UI 面快照（路由 + 文案 key + 角色），用于列出漂移明细
  glossary.<lang>.json      # 术语（可选）：{ "术语": "译名" }，正文写 [[术语]]
  <源语言>/                 # 例如 en/ 或 zh-CN/
    getting-started.md
    img/shot.png            # 截图；缺某语言时回退用源语言的截图
  <目标语言>/               # 文件名与源语言一一对应
  changelog/
    unreleased.md           # 未发布区：开发时追加条目
    releases.<lang>.json    # 已发布版本（stamp 追加源语言；译文由翻译流程补）
<outDir>/help/<lang>.json, help/status.json, changelog/<lang>.json, changelog/latest.json   # 生成物
```

### help.config.json

| 字段 | 说明 |
|---|---|
| `sourceLang` / `targetLangs` / `fallbackLang` | 源语言、译文语言、缺译时的回退语言（默认源语言） |
| `outDir` | 生成目录（相对配置文件），通常是应用的 `src/content` |
| `publicDir` | 可选：截图复制到 `<publicDir>/help-img/<lang>/` |
| `audience` | 可用的 `audience` 值：数组，或 `{ key: { lang: 标签 } }` |
| `messages` | `{ dir, extraDirs?, localeOf? }`：应用的 next-intl 文案目录，供 `{{ui:key}}` 取值与 UI 面快照 |
| `routesDir` | Next app 目录（如 `src/app/[locale]`），供 `{{route:}}` 与站内链接校验 |
| `roles` | `{ 角色: 文案 key }`，供 `{{role:}}` |
| `appLocales` | 应用实际支持的界面语言，检查与手册语言一致；写手册语言（`zh-CN`）或界面语言（`zh`，或 `messages.localeOf` 映射后的值）都行 |
| `linkScan` | 扫描 `<HelpLink slug anchor>` / `<HelpDrawer>` 的源码目录，核对深链目标存在 |
| `staleDays` | 过期译文在发版时阻断的天数，默认 14 |
| `requireTranslations` | 缺译是否算错误，默认 false（只警告） |
| `changelog.requireStamp` | `check --version` 时缺盖章是否算错误，默认 false |

## 章节格式

```md
---
title: 发票与账单
order: 30
audience: [owner]          # 省略或 [] = 所有人；对其它角色显示徽标而不隐藏
---
导语（可选）。

## 取消订阅 {#cancel}

在 {{route:/billing}} 打开{{ui:nav.billing}}……只有{{role:owner}}可以操作。见 [发票](billing.md#invoices)。
```

- 只用 `##` 与 `###`，每个都要写 ASCII 的 `{#id}`，**所有语言一致**（深链跨语言通用）。小节标题是纯文字：`` ` `` `*` `_` `&` `\` 可以写，按字面显示（如 `/loca-*`，不会变成强调或代码）；`[ ] < > { } #` 不行。章标题写在 frontmatter 的 `title`，值以 `[` 或 `{` 开头时要加引号。
- 不允许 HTML、`:::` 容器、Setext 标题；图片写成 `![说明](img/文件)` 且必须有说明文字。
- 标记：`{{ui:ns.key}}`（界面用词，按语言取文案）、`{{route:/path}}`、`{{role:key}}`、`[[术语]]`。在 build 时按语言替换。
- 章节版本与更新日期由 `bump` 记在 `manifest.json`，**不要**写在 frontmatter。
- 译文的 `sourceHash` / `sourceSections` / `translatedBy` / `reviewed` 由 `mark-translated` 写入，不要手改。骨架译文里写 `sourceHash: ""`（或不写）都算「未标记」，显示为过期，`mark-translated` 后恢复。

## 命令

| 命令 | 作用 |
|---|---|
| `glint-help build` | 校验并生成 JSON 与截图副本 |
| `glint-help check [--release] [--version x.y.z]` | 全部校验，不写盘（见下表） |
| `glint-help bump [major\|minor\|patch] [--app-version x.y.z] [--date YYYY-MM-DD]` | 内容变化时升手册版本（默认：只改措辞 patch，小节增删 minor），记录各章更新日期与 UI 面快照 |
| `glint-help stamp <x.y.z> [--date]` / `stamp --check <x.y.z>` | 发版盖章：`unreleased.md` → `releases.<源语言>.json`，清空未发布区（semantic-release prepare 用） |
| `glint-help mark-translated <lang> [slug…] [--by agent\|human\|agent+review] [--reviewed]` | 译文完成后记录原文 hash（过期检测依据） |
| `glint-help status` | 各语言翻译完成度 |

通用选项 `--config <path>`，默认 `docs/help/help.config.json`。退出码：有错误为 1。在 GitHub Actions 中问题会以 `::error` / `::warning` 注解输出。

### 检查口径

| 问题 | PR（默认） | `--release` |
|---|---|---|
| 生成物与源文件不一致 / 内容变了没 bump / 格式错误 / 死链 / 应用语言与手册语言不一致 | 错误 | 错误 |
| UI 面（路由、文案 key、角色）相对上次 bump 有变化 | 警告 | 错误 |
| 草稿条目（`<!-- draft -->`） | 警告 | 错误 |
| 过期译文（原文小节变了） | 警告 | 超过 `staleDays` 天为错误 |
| 缺译 | 警告（`requireTranslations` 时错误） | 同左 |
| `--version` 对应版本没有盖章 | 警告（`changelog.requireStamp` 时错误） | 同左 |

## 版本更新说明

开发时在 `changelog/unreleased.md` 追加，`kind` 为 `feature` / `improve` / `fix` / `change` / `notice`：

```md
- feature: 账单页可以下载发票 PDF（见 [账单](billing.md#invoices)）
- fix: 邀请链接过期后提示更清楚
```

写法见 [HELP-STYLE.md](./HELP-STYLE.md)。发版时 `glint-help stamp <版本>` 盖章，带 `<!-- draft -->` 的条目会被拒绝。

## 典型接入

```jsonc
// package.json
"help:build": "glint-help build",
"help:check": "glint-help check",
// semantic-release @semantic-release/exec
"prepareCmd": "glint-help stamp ${nextRelease.version} && glint-help build"
```

应用侧组件用法见 `@glintapex/ui` README 的「帮助与版本更新说明」。
