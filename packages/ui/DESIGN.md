# Glint 设计规范（@glintapex/ui）

适用于所有 Glint Web 应用（Next + antd 6）。本文件随包发布（`@glintapex/ui/DESIGN.md`），demo 的「规范」页会渲染它。
规范的权威是代码：数值全部在 `packages/ui/src/theme/tokens.ts`，改数值只改那里。

## 1. 设计原则

1. **克制**：中性底 + 一个强调色。强调色只用于主操作、选中态、链接；不拿颜色做装饰。
2. **一致**：同一件事全系列同一种做法（确认、空态、错误、头像、组织切换）。能用 `@glintapex/ui` 的部件就不自写。
3. **可预期**：关键操作始终可见（不依赖悬停）；破坏性操作必须二次确认；加载、空、出错、正常四种状态都要有。
4. **无障碍**：文字对比度 ≥ 4.5:1（正文主色 ≥ 7:1）；所有交互可键盘操作；图标按钮必须有 `aria-label`；尊重 `prefers-reduced-motion`。

## 2. token 速查表

### 2.1 中性色（slate）

| token | 用途 | 亮色 | 暗色 |
|---|---|---|---|
| `bg` | 页面底 | `#ffffff` | `#0b1120` |
| `bgSubtle` | 侧栏 / 次级底 | `#f8fafc` | `#111827` |
| `border` | 分隔线、卡片边框 | `#e2e8f0` | `#1f2937` |
| `borderStrong` | 输入框边框 | `#cbd5e1` | `#374151` |
| `text` | 主文字 | `#0f172a` | `#e5e7eb` |
| `textSecondary` | 次文字 | `#64748b` | `#9ca3af` |
| `textTertiary` | 弱文字（**仅限占位符与禁用态**，不用于有信息量的文字） | `#94a3b8` | `#6b7280` |
| `hover` | 悬停底 | `#f1f5f9` | `#172033` |

### 2.2 语义色（全系列共用，不随强调色变化）

成功 `#14915b`、警告 `#b3781a`、错误 `#d92d3c`、信息 `#2b74e6`。

### 2.3 尺寸、排版、动效

| 项 | 规定 | token |
|---|---|---|
| 圆角 | 控件 6；卡片 / 表格 10；组织 logo 6；头像圆形 | `radius.control / card / logo` |
| 间距 | 4 / 8 / 12 / 16 / 24 / 32；页面内边距 24，卡片内边距 16 | `space` |
| 字号 | 正文 14、次要 12、标题 16 / 20 / 24 | `fontSize.body / small / h3 / h2 / h1` |
| 字体 | Inter（App 用 `next/font` 加载，变量 `--glint-font-inter`，见 README）+ 系统中文字体回退；数字使用等宽数字（`tabular-nums`：`StatCard`、`ListPage` 表格已内置，自写表格的数字列需自行加上并右对齐） | `fontFamily` |
| 密度 | 紧凑：控件高 36，表格行高 40，表单项间距 16 | `density`，由 `createGlintTheme` 注入 |
| 阴影 | 仅浮层（下拉、弹窗、抽屉）；卡片用边框分层 | antd 默认浮层阴影 |
| 动效 | 160ms，`cubic-bezier(0.2, 0, 0, 1)` | `motion` |

### 2.4 强调色与 APP_ACCENTS

强调色经 `deriveAccent(accent, mode)` 派生 `primary / selectedBg / selectedText / onPrimary / link / linkHover / linkActive`，并保证：选中态文字对选中底 ≥ 4.5:1，主按钮文字对主色 ≥ 4.5:1，主色对页面底 ≥ 3:1，链接色（含悬停 / 按下）对 `bg`、`bgSubtle` 与 `hover`（表格悬停行；排序列底介于 `bg` 与 `hover` 之间）≥ 4.5:1。`createGlintTheme` 把链接色注入 antd 的 `colorLink*`，所以 `Typography.Link`、表格里的链接都是强调色而不是信息蓝。
亮色优先保持品牌色原值，不达标才加深（上表「亮色实际主色」为 `deriveAccent` 的结果）；暗色向白提亮。应用**只传 accent，不手写派生色**。

| App | 键 | 强调色 | 亮色实际主色 |
|---|---|---|---|
| GateGlint | `gate` | `#4f46e5` | `#4f46e5` |
| LocaGlint | `loca` | `#0d9488` | `#0d9488` |
| LensGlint | `lens` | `#0284c7` | `#027cbb` |
| DeskGlint | `desk` | `#65a30d` | `#65a30d` |
| 示例 App | `demo` | `#b319a1` | `#b319a1` |

上表是内置的强调色，与 `PRODUCT_ICONS` 一致（单测守护）。其它 App 直接把自己的颜色传给 `accent`，不需要登记。选色时建议遵守同样的规则（内置颜色由 `contrast.test.ts` 守护）：与错误色 `semantic.error` 的 CIEDE2000 色差 ≥ 10（强调色铺满主按钮、链接、选中态，与错误色太近会让整个 App 看起来处处在报错）；与其它 App 的强调色色相差 ≥ 25°。

### 2.5 如何取用

- antd 组件：`<ThemeModeProvider accent={APP_ACCENTS.loca}>`（或 `GlintClientProviders accent=`）已注入 `createGlintTheme` 的结果，不要再嵌套自己的 `ConfigProvider theme`。
- 首帧变量：`ThemeModeProvider` 已在 SSR 首帧以 `<style>:root{…}</style>` 输出 `--glint-*`（默认亮色），挂载后随明暗 / 强调色整体替换，**无需额外注入**。不要在 `<html style>` 上写 `--glint-*` 内联变量：内联声明优先级高于 `:root` 规则，会让暗色变量失效。
- 自定义样式：用 CSS 变量 `var(--glint-primary)`、`var(--glint-border)`、`var(--glint-radius-card)` 等（`glintCssVars` 输出，随明暗与强调色实时更新）。**作文字用的强调色**（链接、选中项文字）用 `var(--glint-link)` 或 `var(--glint-selected-text)`，不要用 `--glint-primary`：暗色下主色只保证对页面底 ≥ 3:1（非文本）。
- antd 的算法会按种子重新生成色板（暗色下主色、链接色、危险色、容器底色都会被改写），`createGlintTheme` 在算法链末尾把它们钉回设计 token 的派生值；测试按 `theme.getDesignToken` 的**实际生效值**检查对比度。
- `Tag` 的预设色（`purple`、`magenta` 等）在暗色下对比度不足 4.5：状态用 `StatusTag`、角色用 `RoleTag`，其它用不带 `color` 的默认 `Tag`。
- 服务端组件（如根布局）：token / 常量**一律**从 `@glintapex/ui/next` 取（`neutral`、`APP_ACCENTS`、`deriveAccent`、`glintCssVars` 等），该入口不依赖 antd。不要从主入口 `@glintapex/ui` 取值：它带 `"use client"`，服务端拿到的只是客户端引用（例如 `APP_ACCENTS.gate` 不是颜色字符串）。

### 2.6 产品图标

每个产品的 favicon、apple-touch-icon、manifest、侧栏 logo、登录页、头像位都从同一份 `ProductIconData`（`name`、`accent`、`iconSvg`、`avatarSvg`）取，不要在各处另存 logo 文件或手写色值。

- 内置产品（`gate`、`desk`、`loca`、`lens`）传 id：`<ProductIcon id="desk" size={32} />`；其它产品传数据：`<ProductIcon icon={data} size={32} />`。
- `variant="avatar"` 为满铺头像版（头像位等会被裁圆角的场景）；旁边已有产品名文字时传 `decorative`。
- 数据：`PRODUCT_IDS`、`PRODUCT_ICONS`、`BRAND_VERSION` 与类型 `ProductIconData`，从 `@glintapex/ui/brand`、`@glintapex/ui/next` 或主入口取。
- Next：`createGlintMetadata({ product })`、`glintViewport(product)`、`glintManifest({ product })`、`glintIconRoutes({ product })`，`product` 为内置 id 或 `ProductIconData`（见 README「Next：metadata 与图标」）。apple-touch-icon 用头像版铺满：iOS 会把透明区域填黑，而图标版的切角是透明的。

## 3. 页面结构

- 所有登录后页面包在 `AuthGate` → `AppShell` 内。`AppShell` 提供：侧栏（顶部 `OrgSwitcher`、中部菜单、底部 `UserMenu`）、顶栏（收起按钮、面包屑、`CommandPalette` 入口，右侧依次 `topbarExtra`、`NotificationCenter`、语言选择、`ThemeToggle`、头像），窄屏（< 768px）侧栏变抽屉。
- **右上角入口**（默认开启，不可关闭）：语言选择 + 头像简单下拉（姓名 / 邮箱、账号设置、退出登录）。它与左下角完整 `UserMenu`（账号设置、主题、语言、关于、退出）**有意并存**，两处行为同源（同一 `accountHref`、退出、`locales` 与语言切换逻辑）；App 不要在 `topbarExtra` 再放语言切换或头像。窄屏只留头像（语言、主题在左下角菜单）；未登录只留语言选择。
- 菜单项为 `ShellMenuItem { key, path, label, icon, group? }`，**`icon` 必填**（lucide 图标）；收起后只显示图标。
- 菜单项的待办数用 `AppShell` 的 `menuBadges`（键 = 菜单项 key），不要把数字拼进菜单文字（拼进 `label` 会改变菜单签名、让 ⌘K 命令随数字重注册，且收起后看不到）。
- **导航规则**：网址即层级，每层都是真实页面（单组织上下文的 App：组织层 `/`、`/members`…，项目层 `/p/<slug>/…`；需要同时展示多个组织的 App：`/o/<org>/…`，项目层 `/o/<org>/p/<slug>/…`）；详情一律独立页面，弹窗只用于确认与轻量表单。每个 App 只写一份路由表（`defineRoutes`），传给 `AppShell` 的 `routes`，菜单、面包屑、浏览器标题（`当前 · 父级 … · 应用名`）、⌘K、错误页的"返回上一级"都由它生成，不再手写 `menu` / `breadcrumbs`。
- 面包屑从首页到当前页完整列出，除末段外均可点击，显示实体名称（`resolveLabel`：加载中占位、失败回退 ID）；层级深时中间折叠为"…"下拉，窄屏显示"← 上一级 + 标题"，末段 `aria-current="page"`。
- 网址即状态：标签、筛选、搜索、排序、分页写进网址参数（`useUrlState`；`ListPage` / `DetailPage` 传 `urlState`），刷新、分享、前进后退均可还原。"返回列表"回到离开时的状态（`ListPage rowHref` + `useReturnTo`，含筛选、页码、滚动位置），直接打开详情时回到列表默认状态。详情页可在当前筛选结果中前后切换（`DetailPage prevNext`）。
- 表单有未保存更改时离开前提示（`useUnsavedChangesGuard`）；浏览器后退不拦截。
- 路由表为常用页面声明 `shortcut: 'g <字母>'`，`?` 显示快捷键帮助；⌘K 除页面与命令外，通过 `AppShell search` 搜索资源（成员、组织、应用）。
- 页面内容一律从 `PageHeader` 开始（标题必填），再选一种骨架：

| 页面类型 | 骨架 |
|---|---|
| 列表 / 管理页 | `ListPage` |
| 详情页 | `DetailPage` |
| 设置页 | `SettingsLayout` + `FormSection`；危险操作放页面底部 `DangerZone` |
| 概览 / 首页 | `PageHeader` + `StatCard` 网格 + `EmptyState` |
| 403 / 404（导航到无权限 / 不存在的页面） | `NavErrorPage kind=`（面包屑、返回上一级、回首页；403 写明所需角色） |
| 500 / 加载出错 | `ErrorState kind=`；无权限入口（未开通 App）用 `NoAccessResult` |

- 页面内边距 24 由 `AppShell` 的内容区统一提供（`contentPadding`，默认开启），页面不要自己再加一层 padding 或外壳；卡片内边距 16。整页自绘（如全屏编辑器）才传 `contentPadding={false}`。

### 常驻控制区吸顶

所有页面的"常驻控制区"在内容滚动时必须固定可见，不随内容滚走：

- **列表 / 卡片墙 / 表格页**：筛选栏、搜索、排序、视图切换、批量操作条、已选计数 → 吸顶，停在 `AppShell` 顶栏下方。表格列表页用 `ListPage`（默认已吸顶，表头在桌面端接在工具条下方一起吸顶；排序、视图切换、导出放 `toolbarExtra`）；卡片墙等自定义列表用 `StickyToolbar`。
- **详情弹窗 / 抽屉**：决定类操作（批准、驳回、保存、下一条）放在固定头部（或固定底部），内容区单独滚动；不要让整个弹窗一起滚。用 `ActionDialog`（`kind="modal" | "drawer"`，`actionsPlacement="header" | "footer"`）。
- **窄屏（< 768）**：筛选可折叠（`collapsibleOnNarrow`，默认开），但折叠入口、搜索与批量操作仍吸顶；表头不再吸顶，不得出现两层吸顶叠加遮挡内容超过约 1/3 屏（展开的筛选面板限高 25vh）。
- **实现统一用 UI 包组件**，不要各页手写 `position: sticky`。吸顶条用 `--glint-bg` 底色与 `--glint-border` 分隔线（深浅色都正确），吸住后加轻阴影提示层次；层级见 token `stickyLayer`（表头 3 < 工具条 4 < 顶栏 10，均低于 antd 浮层）。
- **吸顶生效的条件**：`AppShell` 内滚动容器是窗口，吸顶位置 = 顶栏高度 52（`shellSize.topbarHeight`，与 `contentPadding` 无关）。吸顶条的任何祖先都不能设 `overflow: hidden / auto / scroll`（含只设 `overflowX`），否则该祖先成为滚动容器、吸顶看起来失效；需要横向滚动的只包表格本身。吸顶条只在父元素范围内生效，必须是整个列表区域的直接子元素。页面自带滚动容器（`contentPadding={false}` 的整页自绘）时传 `offsetTop={0}`。

## 4. 组件选用表（需求 → 组件）

| 需求 | 用这个 | 不要这样 |
|---|---|---|
| 登录态 / 路由守卫 | `AuthGate`、`FullPageSpin`、`NoAccessResult` | 自己写 loading + 跳转 |
| 内置账号（登录方式为 `local`） | `LocalSignInPage`、`LocalSetupPage`、`LocalInvitePage`、`LocalResetPage`、`LocalPasswordForm`、`LocalAccountsPanel` | 自写登录、邀请、重置页面 |
| 侧栏 + 顶栏 | `AppShell` | 自己拼 `Layout` |
| 菜单 / 面包屑 / 页面标题 | 路由表 `defineRoutes` → `AppShell routes`；单独使用 `useBreadcrumbTrail` + `Breadcrumbs`；服务端标题 `pageTitle(routeTrail(…))`（`@glintapex/ui/routes`） | 每页手写面包屑、手拼标题、手拼网址（用 `routePath`） |
| 切换组织 | `OrgSwitcher`（`useOrgScope`） | 自写下拉 |
| 用户菜单 / 退出 | `UserMenu`（侧栏）与顶栏头像下拉，均由 `AppShell` 提供 | 在页面里放退出按钮 |
| 全局搜索 / 跳转 | `CommandPalette`，应用命令用 `useRegisterCommands`；资源搜索用 `AppShell search` | 自写搜索弹窗 |
| 筛选 / 分页 / 标签进网址 | `useUrlState`、`ListPage urlState`、`DetailPage urlState` | 只放在组件 state 里（刷新即丢） |
| 返回列表 / 前后切换 | `ListPage rowHref` + `useReturnTo`；`DetailPage prevNext` | `router.back()`、手拼返回网址 |
| 未保存提示 | `useUnsavedChangesGuard(dirty)` | 自写 `beforeunload`、`window.confirm` |
| 键盘快捷键 | 路由表 `shortcut` + `AppShell`（`?` 帮助 `ShortcutHelp`） | 自己监听 keydown |
| 通知 | `NotificationCenter`（`load / markRead / markAllRead / unreadCount` 回调注入） | 自写铃铛 |
| 用户头像 / 组织 logo | `Avatar`、`OrgLogo`（传 `seed`=Glint ID / 组织 ID） | 直接 `<img>`、自己算首字母底色 |
| 产品 logo / favicon | `ProductIcon`、`glintIconRoutes({ product })`（图形与色值来自同一份 `ProductIconData`） | 手写或另存产品 svg / png、手写产品色值 |
| 表格中的用户 | `UserCell` | 手拼头像 + 名字 + 邮箱 |
| 角色 / 状态标签 | `RoleTag`、`StatusTag` | 自选颜色的 `Tag` |
| 复制值 / 展示密钥 | `CopyField`（`secret` 默认遮罩） | 明文展示后让用户手选 |
| 确认（尤其是删除） | `ConfirmDialog`（`requireTyping` 要求输入名称） | `window.confirm`、自写确认框 |
| 重新验证身份 | `ReauthModal`、`useReauthPrompt` | 自写密码弹窗 |
| 空 / 错误状态 | `EmptyState`、`ErrorState` | 空白页、裸文字 |
| 指标卡 | `StatCard` | 自写卡片 |
| 筛选 / 搜索 / 排序 / 视图切换 / 批量操作 / 已选计数（常驻控制区） | `ListPage`（默认吸顶，`toolbarExtra` 放排序、视图切换）；卡片墙等用 `StickyToolbar` | 手写 `position: sticky`；批量操作条放在页面 / 列表底部；筛选随列表滚走 |
| 边看内容边做决定的详情弹窗 / 抽屉（审批、工单） | `ActionDialog`（决定类操作固定在头部或底部，内容区滚动） | 整个弹窗一起滚、按钮在内容末尾要滚到底才能点 |
| 可调列宽 / 列设置的数据表格 | `DataTable`（`tableId` 持久化）；列表页用 `ListPage dataTable` | 自写拖拽、自存 localStorage |
| 日志 / 命令输出 | `LogViewer`（去 ANSI、截断、筛选、复制、跟随） | `<pre>` + `dangerouslySetInnerHTML` |
| 多步骤任务的进度 | `StepTimeline` | 自拼 `Steps` + 图标颜色 |
| 版本号 / 关于 | `AppShell` 的 `about`（侧栏 `VersionBadge`、用户菜单「关于」、命令面板「关于 / 版本」→ `AboutDialog`） | 自己拼版本文字、读 `package.json` 版本 |
| 主题切换 | `ThemeToggle`（已在顶栏与用户菜单） | 自写开关 |
| 语言切换 | `AppShell` 内已有（顶栏语言选择与用户菜单）；外壳之外用 `LocaleSwitcher` | 自写下拉 |
| 成员列表 / 选人 | `MembersTable`、`MemberPicker` | 自写成员表 |
| 文件上传 | `FileUpload`（注入 `upload`） | 直接 `Upload` + 自写进度 |
| 头像 / 组织 logo 上传 | `AvatarUpload`、`LogoUpload`（含裁剪，输出 512×512 WebP） | 不裁剪直接上传 |
| 富文本 | `@glintapex/ui/rich-text` 的 `RichTextEditor`、`RichTextView` | 自行 `dangerouslySetInnerHTML` |
| favicon / 页面标题 | `@glintapex/ui/next` 的 `createGlintMetadata`、`glintIconRoutes` | 自己放一张默认图标 |

图标统一 `lucide-react`；`@ant-design/icons` 只留在 antd 内部使用。

## 5. 文案规范

- 按钮以动词开头：「保存」「创建组织」「邀请成员」；破坏性按钮写出对象：「删除组织」，不写「确定」。
- 错误提示说明**原因与下一步**：「网络异常，请检查连接后重试」，不写「操作失败」。
- 全部用户可见文案走 i18n：UI 包用 `glint.*` 命名空间（`messages/{zh,en}.json`），应用文案放应用自己的 messages；zh / en 的 key 必须完全一致。
- 每条表单校验规则带 i18n message；界面上不得出现 antd 英文默认文案。
- 两个汉字的按钮名在 antd 中会被自动插空格；测试里用正则匹配，如 `/^保\s?存$/`。

## 6. 禁止清单

1. 菜单项无图标（收起后会显示首字，类型层面已强制）。
2. 自写确认框、`window.confirm / alert`；用 `ConfirmDialog`。
3. 硬编码颜色：`#rgb`、`#rrggbb`、`rgb()`、`rgba()`、`hsl()`。只能用 token、antd token 或 `var(--glint-*)`，仅 `tokens.ts` 例外（CI 的颜色 lint 守护）。
4. 界面出现英文默认文案（antd 默认 locale 文案、硬编码英文）。
5. 关键操作仅悬停可见（行内操作须常驻，或放入常驻的「更多」菜单）。
6. 引入 `@ant-design/pro-components` / `ProLayout`，或第二套图标库。
7. 浏览器端保存凭证；组织 / 用户头像不做兜底（图片失败必须回退首字母色块）。
8. 已弃用的 antd API：`List`、`maskClosable`、`direction`（用 `orientation`）、`destroyOnClose`（用 `destroyOnHidden`）等。
9. 筛选、搜索或批量操作随内容滚走；批量操作只放在列表底部；弹窗的决定类按钮放在内容末尾、要滚动才能点到（用 `ListPage` / `StickyToolbar` / `ActionDialog`，不要手写 `position: sticky`）。

## 7. 新页面自查清单

- [ ] 页面从 `PageHeader` 开始，标题已填；骨架来自第 3 节。
- [ ] 菜单项有 `icon`，并确认收起后可辨认。
- [ ] 新页面已加入路由表（`parent` 正确、实体页有 `resolveLabel`、需要权限的有 `permission`），面包屑与浏览器标题正确；改名后调用 `invalidateRouteLabel`。
- [ ] 列表的搜索 / 筛选 / 分页、详情的标签写进网址（刷新后状态不丢）；详情页"返回列表"用 `useReturnTo`；表单接了 `useUnsavedChangesGuard`。
- [ ] 加载（骨架屏）、空（`EmptyState`）、出错（`ErrorState` + 重试）、正常四种状态都做了。
- [ ] 重新验证用 `useReauthPrompt(needOtp).prompt({ title, hint, run })`：传 `run` 时提交会 await 它，抛错则弹窗保持打开并显示 `Error.message`（调用方须先本地化）；成功才关闭。同一时刻只处理一个请求，卸载时挂起的 prompt 以 `null` 结算。
- [ ] 破坏性操作走 `ConfirmDialog` / `DangerZone`，需要时接 `ReauthModal`。
- [ ] 所有文案走 i18n，zh / en key 一致，表单规则带 message。
- [ ] 没有硬编码颜色；暗色模式下检查过。
- [ ] 375px 宽度无横向滚动；键盘可完成全部操作；图标按钮有 `aria-label`。
- [ ] 用户 / 组织出现处使用 `Avatar` / `OrgLogo` / `UserCell`。
- [ ] 列较多、用户会长期使用的列表传了 ListPage dataTable={{ tableId }}（tableId 在 App 内唯一、稳定）。
- [ ] 滚到列表底部时筛选、搜索与批量操作（含已选计数）仍可见可用；375px 下吸顶区不超过约 1/3 屏；弹窗 / 抽屉的决定按钮不需滚动即可点。
- [ ] 在 demo 的对应组件页看过同类用法，没有重复造轮子。

## 8. 版本信息

- 每个 App 都要在 `AppShell` 传 `about`：`version`（必填）、`gitSha`、`buildTime`（ISO）、`env`（`prod` / `staging` / `dev`），需要时用 `extra` 追加信息行（如 Gate 服务端版本）。**不要读 `package.json` 的版本**：发布版本来自 tag，经镜像构建参数 `APP_VERSION` / `GIT_SHA` / `BUILD_TIME` / `APP_ENV` 注入；本地回退 `dev` + git 短哈希。
- 展示位置固定：侧栏用户菜单下方的弱化版本号（`VersionBadge`，用 `--glint-text-secondary`，收起时隐藏）；点击或经用户菜单「关于」、命令面板「关于 / 版本」打开 `AboutDialog`。未登录页面（登录、重置、邀请）在卡片底部放一行弱化的版本文字即可，不必打开对话框。
- 对话框内的时间一律 `Intl.DateTimeFormat` 按当前语言格式化，不手写切片；提交链接只接受 http(s) 的 `repoUrl`。
- 版本信息不含任何敏感值或实例信息；服务端只经 `/healthz` 公开 `version` / `gitSha` / `buildTime`。
