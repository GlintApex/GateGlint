# @glintapex/ui

[English](./README.md)

所有 Glint Web 应用共用的 UI 底座：设计 token 与明暗主题、`glint.*` 公共文案、AuthGate、Org 作用域、基于 antd 6 基础组件自研的 AppShell（侧栏 / 顶栏 / ⌘K 命令面板 / 通知中心）、页面骨架、基础组件、上传、成员组件，以及独立入口的富文本。设计规范见 [DESIGN.md](./DESIGN.md)（随包发布，路径 `@glintapex/ui/DESIGN.md`）。

入口：

| 入口 | 说明 |
| --- | --- |
| `@glintapex/ui` | 客户端组件（带 `"use client"`） |
| `@glintapex/ui/rich-text` | 富文本编辑 / 渲染（独立 chunk，带 `"use client"`；不用不会引入 tiptap） |
| `@glintapex/ui/brand` | 产品图标的数据类型 `ProductIconData` 与内置数据；纯常量、零依赖，构建脚本与独立的数据包也能引用 |
| `@glintapex/ui/next` | 服务端 / 客户端均可安全引用：token、品牌产品图标数据（`PRODUCT_ICONS`）、i18n 辅助、metadata；**不含** antd / lucide / tiptap / `next/og` / Node API（`i18n/routing.ts` 常被客户端导航引用，因此必须保持纯净） |
| `@glintapex/ui/next/icons` | 仅限服务端 route handler：`glintIconRoutes`（依赖 `next/og`）。**不要**从客户端可达的模块 import |

## 安装

```bash
pnpm add @glintapex/ui @glintapex/auth-web antd @ant-design/icons @ant-design/nextjs-registry lucide-react next next-intl react react-dom
```

`@glintapex/auth-web` 是 **peer 依赖**：App 与本包必须共用同一份，否则 `useAuth()` 读不到 `GlintClientProviders` 挂的 Provider。
不依赖 `@ant-design/pro-components` / ProLayout；图标统一用 `lucide-react`（App 写菜单图标时也需安装）。

## i18n（服务端）

```ts
// src/i18n/routing.ts
import { createGlintRouting } from '@glintapex/ui/next';
export const routing = createGlintRouting();

// src/i18n/request.ts
import { createGlintRequestConfig } from '@glintapex/ui/next';
import { routing } from './routing';
export default createGlintRequestConfig(routing, async (locale) => (await import(`../../messages/${locale}.json`)).default);
```

`mergeMessages` 的 glint 文案只有 zh/en：`zh-*` 取中文，其它语言（App 自配的 fr、ja 等）取英文。

纯函数设计 token（`neutral`、`semantic`、`APP_ACCENTS`、`deriveAccent`、`contrastRatio`、`glintCssVars` 等）可从 `@glintapex/ui/next` 导入，供 Server Component 取值；`createGlintTheme({ accent, mode })` 依赖 antd 算法，只从客户端入口导出。设计规范见随包发布的 `DESIGN.md`。外壳尺寸 `shellSize`（侧栏 232 / 收起 56、顶栏 52、窄屏断点 768）同样在 token 中。

`middleware.ts` 的 `config.matcher` 必须是静态字面量（Next 静态分析），需排除 API 代理前缀（如 `auth`）、`_next` 与静态文件。

## Provider（主题 / 认证 / Org）

```tsx
import { AntdRegistry } from '@ant-design/nextjs-registry';
import { NextIntlClientProvider } from 'next-intl';
import { GlintClientProviders } from '@glintapex/ui';
// 根布局是 Server Component：token / 常量一律从 /next 取（主入口带 "use client"，在服务端取到的只是客户端引用，不是颜色值）
import { APP_ACCENTS } from '@glintapex/ui/next';

<AntdRegistry>
  <NextIntlClientProvider locale={locale} messages={messages}>
    <GlintClientProviders accent={APP_ACCENTS.gate} authBase="/auth"
      themeStorageKey="myapp.themeMode" orgStorageKey="myapp.currentOrg">
      {children}
    </GlintClientProviders>
  </NextIntlClientProvider>
</AntdRegistry>
```

- `accent` 取自 `APP_ACCENTS`（gate / loca / lens / desk / demo），或直接传自己的强调色（如 `accent="#7c3aed"`），默认 Gate；组合顺序为主题 > 认证 > Org 作用域。
- **服务端组件里的 token / 常量（`APP_ACCENTS`、`neutral`、`space` 等）一律从 `@glintapex/ui/next` 导入**；主入口 `@glintapex/ui` 带 `"use client"`，只能在服务端引用其中的组件（如 `GlintClientProviders`）与类型。
- `--glint-*` CSS 变量由 `ThemeModeProvider` 在 SSR 首帧输出，无需额外注入；不要在 `<html style>` 上写这些变量（内联优先级更高，会让暗色失效）。

## 字体（Inter）与数字

UI 包不内置字体文件。App 在根布局用 `next/font` 加载 Inter，并把变量命名为 `--glint-font-inter`，`fontFamily` token 会优先使用它（未加载时回退本机 Inter 与系统中文字体）：

```tsx
import { Inter } from 'next/font/google'; // 离线构建可改用 next/font/local

const inter = Inter({ subsets: ['latin'], display: 'swap', variable: '--glint-font-inter' });

<html lang={locale} className={inter.variable}>…</html>
```

数字使用等宽数字（`font-variant-numeric: tabular-nums`）：`StatCard` 的数值与涨跌、`ListPage` 的表格区域已内置；自写 `Table` 时在数字列上加 `onCell: () => ({ style: { fontVariantNumeric: 'tabular-nums' } })`，并 `align: 'right'`。

## 外壳最小示例

```tsx
import { House, Shield } from 'lucide-react';
import { AuthGate, AppShell, type ShellMenuItem } from '@glintapex/ui';

const MENU: ShellMenuItem[] = [
  { key: 'home', path: '/', label: t('home'), icon: House },
  { key: 'admin', path: '/admin', label: t('admin'), icon: Shield, group: t('manage') },
];

<AuthGate>
  <AppShell
    app={{ name: 'LocaGlint', logo: <AppLogo />, accountHref: '/account' }}
    menu={MENU} visibleMenuKeys={keysForRole(role)} menuLoading={role === undefined}
    pathname={pathname} onNavigate={(p) => router.push(p)}
    notifications={{ unreadCount, load, markRead, markAllRead, onOpenItem }}
    storageKey="locaglint.shell"
    about={{ version: process.env.NEXT_PUBLIC_APP_VERSION!, gitSha: process.env.NEXT_PUBLIC_GIT_SHA, buildTime: process.env.NEXT_PUBLIC_BUILD_TIME, env: process.env.NEXT_PUBLIC_APP_ENV }}>
    {children}
  </AppShell>
</AuthGate>
```

- 侧栏：顶部 `OrgSwitcher`（0 个组织显示 `app.logo` + 名称；1 个为静态标识；多个为下拉，超过 6 个出现搜索；传 `orgSwitcher={{ onCreate }}` 才有"创建组织"：多个组织时是下拉里的一项，≤ 1 个组织（无下拉）时是独立的 + 图标按钮，展开在名称右侧、收起时在顶部区域下方单独一行（顶部区域始终与顶栏同高 52），带悬停提示）、中部菜单、底部 `UserMenu`（账号设置 `app.accountHref`、主题、语言、关于、退出）及其下方的版本徽标（见「版本信息」）。
- 顶栏：收起按钮、面包屑（默认取当前菜单项，可用 `breadcrumbs` 覆盖）、搜索（⌘K），右侧依次为 `topbarExtra`（通知以外的其它内容）、通知（`notifications` 参数）、语言选择、主题切换、头像。
- 右上角入口（所有 App 默认获得，无开关）：语言选择（`Languages` 图标 + 当前语言名，下拉列出 `locales`，切换逻辑与用户菜单的语言项相同，整页跳到 `localizedPath` 算出的同一页面）；头像简单下拉（姓名 + 邮箱、账号设置、退出登录，与左下角 `UserMenu` 同一 `app.accountHref` / `hrefOf` / `useAuth().logout`）。左下角完整 `UserMenu` 保留不变（两个入口并存）。窄屏不显示语言选择与主题切换（在左下角菜单里），头像保留；未登录（`guest` 访客）不显示头像，语言选择保留。
- 内容区：`AppShell` 统一提供 24（`space[4]`）内边距，页面不要再包一层 padding；整页自绘的页面传 `contentPadding={false}`。
- 语言：用户菜单与右上角语言选择的语言列表都取 `locales`（与 `createGlintRouting({ locales })` 保持一致，默认 `['zh', 'en']`；zh / en 用 glint 文案，其它语言用 `Intl.DisplayNames` 显示名称）。
- 链接本地化：菜单、面包屑与账号设置都是真实链接；传 ``hrefOf={(p) => `/${locale}${p === '/' ? '' : p}`}`` 后 `<a href>` 带 locale 前缀（修饰键新标签页打开时直达，不经 middleware 再重定向一次）；`onNavigate` 仍收到原始 `path`，交给 next-intl 的 `router.push` 即可。
- 收起：只剩图标 + 悬停提示；`⌘B` / `Ctrl+B` 切换（在输入框、富文本中不响应）；状态存于 `storageKey`（默认 `glint.shell`，建议带应用前缀）；按住不放的重复按键不连续切换。
- 首帧闪动（SSR 安全的取舍）：服务端与首帧一律按"展开 + 桌面"渲染，挂载后才读存储与 `matchMedia`，因此已收起的用户刷新时会看到一次展开 → 收起，窄屏用户会看到一次侧栏 → 抽屉。这是为了避免水合分叉而有意为之。
- 窄屏（< 768px）：侧栏改为左侧抽屉，顶栏出现菜单按钮；首帧按桌面渲染，挂载后再判断。
- 菜单项的 `icon` 必填（`LucideIcon`）；选中按路径段前缀最长匹配（`/admin` 不匹配 `/administrator`，`/` 只精确匹配）。
- 菜单项是带 `href` 的真实链接：普通点击 / 回车走 `onNavigate`，修饰键点击交给浏览器（新标签页打开）。
- `menu` 的结构需稳定；每次渲染传入内联新数组没问题（内部按签名 memo）。按角色过滤用 `visibleMenuKeys`（`null` 全显示、`[]` 全隐藏、未知 key 忽略），不要增删 `menu` 项。
- 菜单徽标（待办数）：`menuBadges={{ mail: 3, sites: 120 }}`，键为菜单项 key（传 `routes` 时即路由 id）。小数先向下取整，取整后 ≤ 0、缺失或非有限数不显示，> 99 显示 `99+`；展开态数字在文字右侧，收起态在图标上显示圆点，窄屏抽屉同展开态。数量写进菜单链接的可访问名（读屏读「管理，3 条待办」），徽标本身对读屏隐藏；颜色用 antd `Badge` 默认语义色。可每次渲染内联新建对象：按菜单内各项的数值做签名，值不变不重建菜单，数值变化不影响 ⌘K 命令。作用域返回项（`scope-back:*`）忽略。没有徽标的项 DOM 与不传时一致。
- 组织的可选字段 `logo` / `role` 定义在 `@glintapex/contracts` 的 `GlintMe` 中（Gate 下发时显示，未下发时降级为首字母色块、不显示角色）。
- 窄屏抽屉是带可访问名称（"导航菜单"）的对话框；菜单按钮带 `aria-haspopup="dialog"` 与 `aria-expanded`。
- 当前 Org 用 `useOrgScope().current`（只含已开通本 App 的 Org）。
- 访客模式：无需登录的页面（如组件陈列）不包 `AuthGate`，给 `AppShell` 传 `guest={{ loginHref: '/auth/login?returnTo=…' }}`；未登录（或认证服务出错）时侧栏底部以"登录"链接代替用户菜单，已登录时照常显示用户菜单。

### ⌘K 命令面板

`AppShell` 内置 `CommandProvider` 与 `CommandPalette`（`⌘K` / `Ctrl+K` 打开）。页面用 `useRegisterCommands` 注册上下文命令，组件卸载自动注销：

```tsx
import { Plus } from 'lucide-react';
import { useRegisterCommands } from '@glintapex/ui';

useRegisterCommands([
  { id: 'new-project', label: '新建项目', group: '项目', icon: Plus, keywords: ['create'], run: () => router.push('/projects/new') },
], [router]); // 第二个参数为依赖数组
```

菜单项会自动成为"跳转"命令。在外壳之外调用 `useRegisterCommands` 是空操作，不报错。

## 路由表与导航（菜单 / 面包屑 / 标题 / ⌘K / 错误页）

每个 App 只写一份路由表，`AppShell` 由它生成菜单、顶栏面包屑、`document.title` 与 ⌘K 的"页面"分组：

```tsx
import { House, Users } from 'lucide-react';
import { defineRoutes } from '@glintapex/ui/routes'; // 服务端 / 客户端都可调用（主入口也导出同一实现）

// label 由调用方传入已翻译的文案（ui 包不依赖 App 的 messages），因此通常写成按 t 构建的函数
export const buildRoutes = (t: (k: string) => string) => defineRoutes([
  { id: 'overview', path: '/o/:org', label: t('overview'), icon: House, shortcut: 'g o' },
  { id: 'members', path: '/o/:org/members', label: t('members'), icon: Users, parent: 'overview', group: t('org'),
    permission: (ctx) => (ctx as { role?: string }).role === 'admin', shortcut: 'g m' },
  { id: 'member', path: '/o/:org/members/:userId', label: t('member'), parent: 'members',
    resolveLabel: async ({ org, userId }) => (await getMember(org, userId)).name },
]);

const routes = useMemo(() => buildRoutes(t), [t]);
<AppShell app={…} routes={routes} routeContext={{ role }} pathname={pathname} onNavigate={(p) => router.push(p)}>…</AppShell>
```

- `pathname` 必须**不含 locale 前缀**（即 next-intl `usePathname()` 的结果，由调用方剥离）：传 `/zh/o/acme` 什么都匹配不到，菜单与面包屑为空且不报错。出站链接的 locale 前缀交给 `hrefOf`。
- `defineRoutes` 校验 id 唯一、path 唯一（`/o/:org` 与 `/o/:id` 视为重复）、`parent` 存在且无环、父路由参数是子路由参数的子集、同一作用域内 `shortcut` 不重复（忽略多余空白；作用域按 `routeScope` 解析，不同作用域可复用同一按键，见下文“两层（作用域）导航”；开发 / 测试环境报错，信息含冲突双方 id；生产环境 `console.warn` 一次并以先声明者为准，去掉后者的 `shortcut`，不让一个可降级的冲突拖垮整个应用）。以上除快捷键外的冲突在任何环境都报错；返回不可变对象（`byId`、预编译匹配器）。`matchRoute` 静态段优先于参数段（`/members/invite` 优先于 `/members/:userId`），与声明顺序无关。
- 菜单：`menu !== false`、有 `group` 或为顶层（无 `parent`）、参数可由当前网址补全（在 `/o/acme/…` 下 `/o/:org/members` 可补全，`:userId` 不能）、且 `permission(routeContext)` 通过的路由；按分组首次出现的顺序归并，进入菜单的路由必须带 `icon`。传 `routes` 时 `menu` 可省略；`visibleMenuKeys`（键 = 路由 id）与 `menuLoading` 仍然有效，同时约束菜单与 ⌘K（加载中 ⌘K 也不收录页面）。
- 参数默认值：不在 `/o/:org/…` 下（如 `/me/settings`）时，需要 `:org` 的路由本来不进菜单；传 `defaultRouteParams={{ org: lastOrgSlug }}` 用最近的组织补全（网址中的参数优先），菜单、⌘K、快捷键随之可用，面包屑与标题不受影响。
- 权限继承：未声明 `permission` 的路由沿 `parent` 链继承最近的声明（成员详情、其下的标签页自动随"成员"的权限）；子路由自己声明时以自己的为准——**会替代父级而不是叠加**：子路由的 `permission` 返回 true 即可见，不再检查父级；需要同时满足父级条件时，在子路由的判断里显式包含它。
- 面包屑：从根到当前页完整列出，末项 `aria-current="page"` 不可点击；超过 4 层时保留首项与末尾 2 项，中间折叠为"…"下拉；窄屏只显示"← 上一级"与当前标题。显式传 `breadcrumbs` 时以其为准。也可单独用 `useBreadcrumbTrail(table, pathname)` + `<Breadcrumbs trail onNavigate maxVisible? hrefOf? />`。
- 面包屑切换器：`AppShell` 的 `crumbSwitchers={{ project: ProjectSwitcher }}`（key 为路由 id，组件收到该层 `{ params }`）把切换器（如项目切换器 ▾）渲染在对应面包屑项之后；它是链接之外的独立元素（不嵌套交互元素），由组件自己负责键盘可达与无障碍名称。带切换器的项不会被折叠进"…"；窄屏（只显示"← 上一级"与当前标题）时切换器仍可见：所属项是上一级则紧随"上一级"链接，是当前页则紧随当前标题，所属项被隐藏则显示在"上一级"链接之后；每个切换器包在 `role="group"`（`aria-label` 为所属面包屑名称）中。因所属项的文字可能被隐藏，切换器必须自带可见文字标签（如触发按钮显示当前实体名称）。不传时与 0.2.0 完全一致；显式传 `breadcrumbs` 时忽略。单独使用 `<Breadcrumbs switchers={{ [trail 下标]: node }} />`。
- 切换器取代文字：值写成 `crumbSwitchers={{ project: { component: ProjectSwitcher, replaceLabel: true } }}`（类型 `CrumbSwitcher`，`replaceLabel` 为可选 boolean，不写或 `false` 同直接给组件）时该节不再渲染文字链接，只剩切换器（避免「Alpha [Alpha ▾]」名字出现两次），窄屏同理（当前页的标题文字也不渲染）；`role="group"` 的 `aria-label` 仍为该节名称，该节是当前页时 `aria-current="page"` 移到该 group 上。此时切换器是该节唯一的可见名称，必须自带名称文字；回到该层的链接作用由切换器下拉承担。直接给组件的旧写法行为不变。单独使用时为 `<Breadcrumbs switchers={…} replaceLabel={[trail 下标]} />`。
- 实体名称：`resolveLabel` 的结果按"路由 id + 该路由自己的参数"缓存（浏览器内全局），同键并发只请求一次，加载中先以弱化样式显示最后一个参数值（通常是 ID，带 `aria-busy`），解析后替换；失败回退为该值并缓存 30 秒（期间不重试，过期后下次渲染重试）。实体改名后调用 `invalidateRouteLabel(routeId, params?)` 刷新（不传 params 清除该路由全部缓存）；**登出或切换用户时调用 `clearRouteLabelCache()`**，避免上一位用户的实体名称残留（整页跳转的登出会自然清空）。
- 浏览器标题有两个来源，按页面二选一：
  - **客户端（推荐，含实体名称）**：传 `routes` 时 `AppShell` 设置 `document.title = pageTitle(trail, app.name)`（`当前 · 父级 … · 应用名`），只在路由表模式下、且等所有 `resolveLabel` 解析完成后才写入（不会写入 ID 占位）。此时页面的 `generateMetadata` 不要再设置带实体的标题，只保留布局里 `createGlintMetadata` 的默认标题作为首帧与无 JS 时的兜底，否则两者会在导航时来回覆盖。
  - **服务端（静态层级页，如列表、设置）**：`routeTrail` 不触发 `resolveLabel`（实体层显示 ID），所以只用于不含实体的页面。Next 不会把 pathname 传给 `generateMetadata`，由 `params` 用 `routePath` 拼出路径；`createGlintMetadata` 的标题模板会再追加应用名，所以用 `absolute`：

```ts
// app/[locale]/(console)/o/[org]/members/page.tsx（服务端组件）
import { getTranslations } from 'next-intl/server';
import { pageTitle, routePath, routeTrail } from '@glintapex/ui/routes';
import { buildRoutes } from '@/nav/routes'; // 模块内从 '@glintapex/ui/routes' 导入 defineRoutes

export async function generateMetadata({ params }: { params: Promise<{ locale: string; org: string }> }) {
  const { locale, org } = await params;
  const t = await getTranslations({ locale, namespace: 'nav' });
  const routes = buildRoutes(t);
  return { title: { absolute: pageTitle(routeTrail(routes, routePath(routes, 'members', { org })), 'GateGlint') } };
}
```

- ⌘K：收录当前作用域内所有可达路由（含 `menu: false` 与参数可补全的详情页；作用域见下文"两层（作用域）导航"），`shortcut` 作为按键提示显示；按键本身见下文"快捷键"。
- 错误页：`<NavErrorPage kind="403" | "404" trail={trail} requiredRole? homeHref? onNavigate />` 显示面包屑、"返回上一级"（最近的可点击祖先）与"回首页"；403 说明所需角色，404 提示可能已被删除。未匹配的网址 `useBreadcrumbTrail` 返回最近的已知祖先（均可点击），正好用作 404 的面包屑；在 `AppShell` 内顶栏已有面包屑时传 `showBreadcrumbs={false}`。
- `routePath(table, id, params)` 生成链接（缺参数抛错），避免手拼网址。

### 两层（作用域）导航

组织层与项目层用不同的侧栏菜单时，在路由上声明 `scope`：未声明的路由继承 `parent` 链上最近的声明，根部都未声明即组织层（`undefined`）。`AppShell` 以当前路由的作用域为准（未精确匹配时取最近的已知祖先，与面包屑一致，如项目内的 404 网址仍是项目层；什么都不匹配为组织层），**侧栏菜单、⌘K 页面命令与 `g` 快捷键只取同作用域的路由**；面包屑仍按 `parent` 链完整生成，不受作用域影响。

```tsx
import { FolderKanban, LayoutGrid, Package, Users } from 'lucide-react';
import { defineRoutes, routeScope } from '@glintapex/ui/routes';

export const buildRoutes = (t: (k: string) => string) => defineRoutes([
  // 组织层（未声明 scope）
  { id: 'projects', path: '/', label: t('projects'), icon: FolderKanban, shortcut: 'g p' },
  { id: 'members', path: '/members', label: t('members'), icon: Users, parent: 'projects', group: t('org'), shortcut: 'g m' },
  // 项目层：在项目根路由声明一次，子路由自动继承
  { id: 'project', path: '/p/:slug', label: (p) => p.slug!, icon: LayoutGrid, parent: 'projects', scope: 'project' },
  { id: 'items', path: '/p/:slug/items', label: t('items'), icon: Package, parent: 'project', group: t('project'), shortcut: 'g i' },
  { id: 'item', path: '/p/:slug/items/:id', label: t('item'), parent: 'items' },
  // 不同作用域可以使用相同快捷键：在项目层按 g m 去项目成员，在组织层去组织成员
  { id: 'projectMembers', path: '/p/:slug/members', label: t('members'), icon: Users, parent: 'project', group: t('project'), shortcut: 'g m' },
]);

<AppShell
  routes={routes} pathname={pathname} onNavigate={(p) => router.push(p)}
  // 当前处于 project 作用域时，侧栏菜单最顶部显示返回项（默认 ArrowLeft 图标），⌘K 中也有同名命令
  scopeBackLinks={{ project: { href: '/', label: t('backToProjects') } }}
  …
>…</AppShell>
```

- 作用域内的顶层路由即使没有 `group` 也进入菜单：作用域入口（无 `parent`，或 `parent` 属于其它作用域，如上例的 `project`）；若入口声明了 `menu: false`（如项目概览不单独占一个菜单项），则改为入口的直接子路由（跳过不进菜单的入口）。后一条只对声明了 `scope` 的作用域生效，组织层保持原规则。
- `scopeBackLinks` 的键是作用域名，值为 `{ href, label, icon? }`；返回项不写进路由表（返回目标通常就是已有路由的 path，而 `defineRoutes` 禁止重复 path），组织层不渲染，不受 `visibleMenuKeys` 约束，`menuLoading` 时仍显示在骨架屏上方，不参与菜单选中态。
- 机制通用：可在项目下再声明更深的作用域（如 `scope: 'machine'`），各层各自一份菜单与返回项。
- `routeScope(table, route)` 返回路由的作用域（服务端可用，`@glintapex/ui/routes` 与主入口都导出）。不用 `AppShell` 时，`useShortcuts` 同样按当前路由的作用域过滤。
- 未声明任何 `scope` 的路由表：所有路由都在组织层，行为与之前完全一致。

## 网址状态、返回列表、未保存提示、快捷键、资源搜索

### 网址状态 `useUrlState(schema)`

标签、筛选、搜索、排序、分页一律写进网址参数，刷新、分享、前进后退都能还原：

```tsx
import { useUrlState, LIST_URL_SCHEMA } from '@glintapex/ui';

const [s, set] = useUrlState({
  status: { type: 'enum', values: ['all', 'active', 'disabled'], default: 'all' },
  archived: { type: 'boolean', default: false },
  page: LIST_URL_SCHEMA.page,        // 与 ListPage 共用 page 参数，改筛选时一并置 1
});
<Select value={s.status} onChange={(status) => set({ status, page: 1 })} … />
```

- 类型：`string` / `number` / `boolean` / `enum`（`values` 用字面量即可推断出联合类型）。缺失或类型不符（`page=abc`、enum 之外的值）回退默认值；等于默认值的参数不写进网址。
- `set(patch)` 只改 patch 里的参数，其它参数（包括 schema 之外的）原样保留；默认 `pushState`（新增历史记录），输入框逐字更新用 `{ replace: true }`。
- 实现与框架无关：读 `window.location`，写 `history.pushState / replaceState` 并派发事件，同时监听 `popstate`（前进后退）。
- **同步是单向的**：`set()` 写入的原生 `pushState / replaceState` 会被 Next App Router（≥ 14.1）同步到 `useSearchParams` / `usePathname`；反过来，`router.push('?page=2')` 或 `<Link href="?…">` 改同页查询串**不会**通知 `useUrlState`（只有恰好重渲染的组件才会读到新值，memo 的子树保持旧值）。因此：**由 `useUrlState` 管理的参数一律用 `set()` 写入**；跨页面跳转（换路径）照常用 `router.push` / `Link`，新页面挂载时读取网址，没有问题。
- **首帧（SSR 与水合）**：服务端拿不到 `window.location`，首帧用 `opts.initialSearch`；不传时取默认值、挂载后再切到网址中的值（深链 `?page=3` 会先按第 1 页渲染并取数一次）。Next 页面从 `searchParams` 传入，首帧即为网址中的状态：

```tsx
// 服务端组件（page.tsx）
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  return <MembersList initialSearch={`?${new URLSearchParams(await searchParams)}`} />;
}
// 客户端组件
const sp = useSearchParams();
const [s, set] = useUrlState(schema, { initialSearch: `?${sp}` });
<ListPage urlState initialSearch={`?${sp}`} … />
```

**内置**：`ListPage urlState`（`q` / `page` / `size` / `sort` / `order`，见 `LIST_URL_SCHEMA`；搜索框显示网址中的 `q` 并在变化时调用 `search.onChange`，改搜索词回到第 1 页；表格分页与可排序列改为受控）；`DetailPage urlState`（当前标签写进 `tab`，第一个标签为默认值）；`SettingsLayout` 的子导航本身就是真实路径，无需额外处理。`ListPage` / `DetailPage` 也接受 `initialSearch`（同上，透传给网址同步）。这些能力按需加载：不传 `urlState` / `rowHref` / `prevNext` 的列表页与详情页不带相关代码；`AppShell` 挂载后空闲时预加载它们，之后进入列表 / 详情页直接渲染完整版本（预加载完成前进入时，先渲染基础视图再替换；SSR 时服务端直接渲染完整版本）。

### 返回列表 `useReturnTo(key)` 与滚动恢复

```tsx
// 列表页：点击行跳详情并记住列表网址（含查询串）与滚动位置；回到列表、数据渲染后恢复滚动位置
<ListPage urlState rowHref={(m) => routePath(routes, 'member', { org, userId: m.id })} returnKey="members" … />

// 详情页："返回列表"回到离开时的状态；直接打开详情（没有记录）时回到 fallback（列表默认状态）
const back = useReturnTo('members');
<Button href={hrefOf(back.href(`/o/${org}/members`))} onClick={…}>返回列表</Button>
```

- 记录存在 `sessionStorage`（按标签页隔离），键为 `glint.returnTo.<key>`；`href(fallback)` 只在记录的路径就是 fallback 的路径（允许 locale 前缀）时套用记录的查询串。SSR 与水合首帧总是返回 fallback。
- 不用 `ListPage rowHref` 时，在离开列表前自己调用 `remember()`，列表数据渲染后调用 `restoreScroll()`。
- 浏览器后退的滚动恢复由 Next 内置；列表数据异步加载时 Next 恢复得太早，`ListPage rowHref` 的 sessionStorage 记录作为兜底：只在回到完全相同的列表网址时恢复；一次性（回到同一列表即清除，无论查询串是否相同）；超过 30 分钟的记录不恢复。

### 未保存提示 `useUnsavedChangesGuard(dirty)`

```tsx
const dirty = form.isFieldsTouched();
useUnsavedChangesGuard(dirty);
```

- 刷新 / 关闭标签页 / 跳到站外：浏览器原生 `beforeunload` 提示。
- `AppShell` 内的导航（菜单、面包屑、⌘K、快捷键、`ListPage` 行跳转、`DetailPage` 前后切换）：先弹"离开此页？"确认框，确认后才导航。
- 页面内的站内链接（含 `next/link`）：捕获阶段拦下点击，确认后重新触发。外壳之外（或确认框代码加载失败时）退回 `window.confirm`。
- **浏览器后退 / 前进不拦截**：`popstate` 触发时网址已经改变、无法取消；插入哑历史记录来"拦截"会破坏历史栈与 Next 的路由状态。页面里自己调用 `router.push` 的程序化导航也不在拦截范围内：外壳内改用 `useShellNavigate()`（返回外壳的统一导航，经未保存守卫；外壳之外为 `null`），或在调用前自行判断。

### 快捷键

路由表的 `shortcut`（如 `'g m'`）由 `AppShell` 绑定：按 `g` 后 1 秒内按 `m` 跳转；只绑定当前作用域的路由；参数补不全、无权限或不在 `visibleMenuKeys` 中的路由不绑定（与 ⌘K 同一规则）。`?` 打开快捷键帮助（`ShortcutHelp`，按需加载），列出跳转快捷键与通用快捷键（⌘K、⌘B、?）。输入框 / 文本域 / 下拉 / contenteditable 中、对话框或抽屉打开时、按住 ⌘ / Ctrl / Alt 时都不触发。监听代码在外壳挂载后按需加载，不进首屏。

不使用 `AppShell` 时：`useShortcuts(routes, (path) => router.push(path), { pathname, context })`（`pathname` 不含 locale 前缀，用于补全参数；帮助面板需自行渲染 `<ShortcutHelp open items onClose />`）。传了 `routes` 的 `AppShell` 内不要重复调用。

### ⌘K 资源搜索

```tsx
<AppShell
  search={async (q, signal) => {
    const r = await fetch(`/api/console/search?q=${encodeURIComponent(q)}`, { signal }).then((x) => x.json());
    return [
      { group: t('members'), items: r.members.map((m) => ({ id: m.id, label: m.name, href: `/o/${org}/members/${m.id}`, icon: User })) },
      { group: t('apps'), items: r.apps.map((a) => ({ id: a.id, label: a.name, href: `/o/${org}/apps/${a.id}` })) },
    ];
  }}
  …
/>
```

输入后防抖 200ms 调用；查询变化或面板关闭时中止上一个请求（`signal`），过期结果一律丢弃；新结果到达前保留上一批结果（列表 `aria-busy`），清空查询时清除；结果按 `group` 分组显示在页面与命令之后，选中后以 `href` 调用 `onNavigate`（经未保存守卫）。请求失败静默（不显示结果）。

### 详情页前后切换

`<DetailPage prevNext={{ prev: { href, label }, next: { href, label } }} … />`：页头右侧显示"上一项 / 下一项"（真实链接，外壳内普通点击走外壳导航）；缺一侧时该按钮禁用。前后项由页面根据当前筛选结果（如 `useUrlState` 的筛选 + 列表接口）计算。

## 页面骨架

```tsx
import { ListPage, DetailPage, SettingsLayout, FormSection, DangerZone } from '@glintapex/ui';

// 列表页：页头 + 搜索/筛选 + 批量栏 + 骨架/出错/空/表格四态
<ListPage
  header={{ title: '项目', actions: <Button type="primary">新建</Button> }}
  search={{ value: q, onChange: setQ }}
  table={{ columns, dataSource: rows, rowKey: 'id', loading }}
  error={error} onRetry={reload}
  bulkActions={(keys) => <Button danger>删除 {keys.length} 项</Button>}
/>

// 详情页：元信息 + 分区标签页
<DetailPage header={{ title: '项目 A' }} meta={[{ label: '创建者', value: 'a@example.com' }]}
  tabs={[{ key: 'overview', label: '概览', children: <Overview /> }]} />

// 设置页：左侧子导航（窄屏变 Select）+ 分区表单 + 危险操作
<SettingsLayout title="设置" nav={nav} activeKey="general" onNavigate={(p) => router.push(p)}>
  <FormSection title="基本信息" description="名称与 Logo" footer={<Button type="primary">保存</Button>}>
    <Form layout="vertical">…</Form>
  </FormSection>
  <DangerZone items={[{ key: 'del', title: '删除项目', description: '不可恢复', actionText: '删除',
    requireTyping: 'my-project', onConfirm: async () => { await remove(); } }]} />
</SettingsLayout>
```

`PageHeader` 可单独使用；在 AppShell 内通常省略 `breadcrumbs`（顶栏已显示）。

### 常驻控制区吸顶（0.11.0 起）

`ListPage` 默认把搜索、筛选、`toolbarExtra`（排序、视图切换、导出）与批量条（已选计数、取消选择）放进 `StickyToolbar`，吸在 AppShell 顶栏下方；桌面端表格放得下时表头接在工具条下方一起吸顶（需要横向滚动、窄屏、或自带 `table.sticky` / `scroll.y` 时表头不吸顶）。`stickyToolbar={false}` 恢复旧布局；`stickyToolbar={{ offsetTop, collapsibleOnNarrow, tableHeader }}` 调整。

```tsx
// 卡片墙等自定义列表：StickyToolbar 必须是整个列表区域的直接子元素，祖先不要设 overflow
<div>
  <StickyToolbar search={<Input.Search … />} filters={<Select … />} extra={<Segmented … />}
    selection={{ count: selected.length, onClear: clear, actions: <Button>批准</Button> }} />
  <CardGrid … />
</div>

// 审阅弹窗 / 抽屉：决定类操作固定在头部（或 actionsPlacement="footer"），只有内容区滚动
<ActionDialog open={open} title="素材详情" onClose={close} kind="modal" actions={<><Button>驳回</Button><Button type="primary">批准</Button></>}>
  <AssetPreview … />
</ActionDialog>
```

规则与坑（滚动容器、`offsetTop`、窄屏 1/3 屏限制）见 DESIGN.md 第 3 节「常驻控制区吸顶」。

## 公开首页 `SignInLanding` 与 returnTo

未登录时不自动跳 SSO，而是先显示公开首页，由用户点击「使用 Glint ID 登录」。渲染在 `AppShell` 之外，需包在 `GlintClientProviders` 内；自身不触发任何登录跳转。

```tsx
<SignInLanding logo={<Logo />} appName="My App" tagline="一句话介绍" locales={['zh', 'en']} footer={/* 可选；省略 = 通用页脚，null = 不显示页脚 */ null} />
```

- `locales`（可选）：右上角语言选择的语言列表，需与 `createGlintRouting` 的 `locales` 一致，默认 `['zh', 'en']`。
- `footer`（可选）：省略（`undefined`）时显示通用页脚；传 `null` 隐藏页脚；传节点则显示该节点。

- 点击按钮：读取当前 URL 的 `?returnTo=`，经 `safeReturnTo` 清洗后调用 `@glintapex/auth-web` 的 `loginUrl(returnTo, authBase)` 跳转。右上角为语言选择与主题切换。
- `safeReturnTo(raw)`：只接受站内路径（以 `/` 开头，拒绝 `//`、`/\`、控制字符、解析后跨源）；其余回 `/`。`/%2F%2Fevil.com` 这类编码形式仍是站内路径，原样保留（不做二次解码）。它是 `@glintapex/auth-web` 内部 `safeTarget` 的更严格子集（后者另放行绝对 http(s) 用于登出跳转）。
- `landingUrl(returnTo?)`：未登录深链应跳到的首页地址，`/` 或 `/?returnTo=<编码>`。

## 内置账号（`@glintapex/auth-local`）

App 用 `@glintapex/auth-local` 自己管理账号时的页面。**只在登录方式为 `local` 时使用**：组件不判断登录方式，也不做任何降级，由 App 决定要不要渲染。

| 组件 | 放在哪 | 用途 |
| --- | --- | --- |
| `LocalSignInPage` | `/login` | 邮箱和密码登录，之后打开 `?returnTo=`（经 `safeReturnTo` 校验，只接受站内路径） |
| `LocalSetupPage` | `/setup` | 用初始化链接创建第一个管理员 |
| `LocalInvitePage` | `/invite` | 接受邀请，创建账号并登录 |
| `LocalResetPage` | `/reset` | 用重置链接设置新密码，之后重新登录 |
| `LocalPasswordForm` | 账号设置页 | 修改自己的密码 |
| `LocalAccountsPanel` | 成员页，仅管理员 | 邀请与撤销、生成重置链接、停用与启用、改角色 |

```tsx
'use client';
import { LocalInvitePage } from '@glintapex/ui';

export default function Page() {
  return <LocalInvitePage logo={<Logo />} appName="My App" signInHref="/login" locales={['zh', 'en']} />;
}
```

- **路径**：上表是 `@glintapex/auth-local` 的默认值；在服务端改了 `pages`，页面要跟着改。四个页面放在 `AuthGate` 与 `AppShell` 之外，后两个组件放在里面。
- **请求地址**：默认用 `GlintClientProviders` 的 `authBase`。要换地址或换 fetch 时传 `client={createLocalAuthClient({ authBase, fetchImpl })}`。
- **登录后**：默认整页打开 `returnTo`，这样才会重新读取登录状态。传 `onSignedIn(returnTo)` 可以改掉；`returnTo` 已带语言前缀，不要交给会自动加前缀的路由。
- **最后一个管理员**：停用和角色不可用，旁边写明原因；别人刚改过导致服务端拒绝时，也显示同一句说明。
- **改密码会触发 `onDeprovisioned`**：如果 App 在其中撤销 API 令牌，请在 `LocalPasswordForm` 旁边说明。
- **一次性码**：只从网址 `#` 之后读取，只留在内存里，页面一运行就从地址栏去掉；刷新后需要重新打开链接。切换语言时组件会把码带到新页面。
- **错误上报**：上报工具比页面先启动，仍可能记下最初的网址，要在上报前去掉：

```ts
const redact = <T,>(event: T): T => JSON.parse(JSON.stringify(event).replace(/#code=[\w-]+/g, '#code=removed'));
// 以 Sentry 为例：Sentry.init({ beforeSend: redact, beforeSendTransaction: redact, beforeBreadcrumb: redact })
```

## 基础组件

`Avatar` / `OrgLogo` / `UserCell`（头像 + 名称 + 邮箱）、`RoleTag` / `StatusTag`、`CopyField`、`ConfirmDialog`、`ActionDialog`、`EmptyState` / `ErrorState`、`StatCard`、`ThemeToggle`、`HelpTip`、`LocaleSwitcher`、`VersionBadge` / `AboutDialog`（`AppVersion` 已弃用）、`ReauthModal` / `useReauthPrompt`、`NoAccessResult`、`FullPageSpin`。

## 版本信息

`AppShell` 的 `about` 属性集中承载版本与构建信息：

```ts
about?: { version: string; gitSha?: string; buildTime?: string; env?: string; repoUrl?: string; extra?: { label: string; value: ReactNode }[] }
```

- **入口**：侧栏用户菜单下方的 `VersionBadge`（弱化的 `v0.3.0`，侧栏收起时隐藏）、用户菜单的「关于」项、命令面板的「关于 / 版本」命令；三者都打开 `AboutDialog`（按需加载，不进首屏 JS）。`dev` 等非数字版本不加 `v` 前缀。
- **AboutDialog**：应用 logo 与名称、版本、构建时间（`Intl.DateTimeFormat`，按当前语言与用户本地时区）、提交 sha（给了 `repoUrl` 且为 http(s) 时是提交链接）、环境标签（`prod` / `staging` / `dev`）、`@glintapex/ui` 自身版本（`UI_VERSION`，构建时由 tsup `define` 取自 `packages/ui/package.json`）、`extra` 额外行（如 Gate 服务端版本）；「复制版本信息」复制一段纯文本（构建时间为原始 ISO，`extra` 只收字符串 / 数字值）。
- **旧属性**：`version` / `buildTime` 仍可用，等价于 `about={{ version, buildTime }}`；同时传 `about` 时以 `about` 为准。两者都不传则没有任何版本入口。
- **注入约定**：发布镜像由 `release.yml` 传入构建参数 `APP_VERSION`（tag 去掉 `v`）、`GIT_SHA`（短）、`BUILD_TIME`（ISO），Next 应用的 Dockerfile 把它们暴露为 `NEXT_PUBLIC_APP_VERSION / GIT_SHA / BUILD_TIME / APP_ENV`（发布构建 `APP_ENV` 默认 `prod`，可用构建参数改为 `staging`）。本地开发回退为 `dev` + 当前 git 短哈希（取不到则 `unknown`）。
- **独立使用**：`<VersionBadge about={…} app={{ name, logo }} />` 不传 `onOpen` 时自带 `AboutDialog`；也可直接渲染 `<AboutDialog open onClose about app />`。

## 帮助与版本更新说明（`@glintapex/ui/help`）

应用内帮助手册与面向用户的版本更新说明。内容写在应用的 `docs/help/`，由 [`@glintapex/help-cli`](https://www.npmjs.com/package/@glintapex/help-cli)（`glint-help build`）生成 JSON 并提交进仓库；本入口只负责渲染。Markdown 渲染（react-markdown）只在帮助页按需加载，不进外壳首屏 JS。

**接入 AppShell（推荐）**：传 `help`，外壳自动在顶栏（通知左边）放「?」入口、在用户菜单加「帮助中心」「版本更新说明」两项（有未读版本时带小红点）、注册 ⌘K 命令与手册章节标题搜索，并在关于对话框显示手册版本。外壳内的帮助组件无需再包 `HelpProvider`。

```tsx
import latest from '@/content/changelog/latest.json';

<AppShell
  help={{
    loadHelp: (lang) => import(`@/content/help/${lang}.json`),          // 按语言懒加载
    loadChangelog: (lang) => import(`@/content/changelog/${lang}.json`),
    latestVersion: latest,                // 小体积常量，给小红点与关于对话框
    appVersion: about.version,
    sourceLang: 'en', fallbackLang: 'en',
    // 可选：seenStore（默认 localStorage，可换成用户配置实现跨设备）、storageKey、
    // basePath（默认 { help: '/help', changelog: '/changelog' }，可改到 /admin 下）、
    // langOf（界面 locale → 手册语言，默认 zh → zh-CN）、imgBase（默认 /help-img）、navigate、hrefOf
  }}
  userMenuItems={[{ key: 'billing', label: t('billing'), icon: CreditCard, path: '/billing' }]}  // 应用自己的用户菜单项
  …
/>
```

页面：

```tsx
import { HelpCenter, ChangelogPage, HelpLink, HelpDrawer } from '@glintapex/ui/help';

// app/[locale]/help/[[...slug]]/page.tsx（公开页可在服务端读 JSON 传 bundle，利于 SEO）
<HelpCenter slug={params.slug?.[0]} role={me.role} />
// app/[locale]/changelog/page.tsx：打开即标记已读
<ChangelogPage />
// 业务页面内深链（glint-help check 会核对 slug 与锚点存在）
<HelpLink slug="billing" anchor="invoices">了解发票</HelpLink>
<HelpDrawer open={open} onClose={close} slug="billing" anchor="invoices" />
```

- **外壳之外**（自建布局、未登录页）用 `<HelpProvider {...同上}>` 包住，再放 `<HelpEntry />` 等组件。
- **HelpCenter**：≥992px 左侧目录 + 搜索（去重音、中文子串，结果数经 `role=status` 播报），窄屏目录收进抽屉；正文 `lang` 标注实际语言；缺译回退与「可能落后于原文」提示（可切换原文）；`audience` 不含当前角色的章节标徽标而不隐藏；切章后焦点移到章标题；页脚「手册 v… · 更新于 … · 应用 v…」。
- **小红点**：`useChangelogUnseen()` 比较 `latestVersion` 与已读版本；`ChangelogPage` 打开即写已读（只前进不后退），同页与跨标签页同步。
- 内置文案在 `glint.help.*`，7 种语言齐全。

## 上传

UI 包不发请求：由 App 注入 `UploadFn`（`(file, onProgress, signal) => Promise<{ url }>`）。

```tsx
import { FileUpload, AvatarUpload, LogoUpload, type UploadFn, type UploadedFile } from '@glintapex/ui';

const upload: UploadFn = async (blob, onProgress, signal) => {
  // 用 XHR / fetch 上传到 App 后端；onProgress(0..100)；signal 被 abort 时中止
  const { url } = await postToBackend(blob, onProgress, signal); // postToBackend 由 App 自行实现
  return { url };
};

const [files, setFiles] = useState<UploadedFile[]>([]); // UploadedFile = { url, name }
<FileUpload upload={upload} accept="image/*,application/pdf" maxSizeMB={2} multiple value={files} onChange={setFiles} />
<AvatarUpload upload={upload} name={user.name} seed={user.glintId} value={avatarUrl} onChange={setAvatarUrl} />
<LogoUpload upload={upload} name={org.name} seed={org.gateOrgId} value={logoUrl} onChange={setLogoUrl} />
```

上传系列一律受控：`FileUpload` 的 `value` 是已上传文件列表，上传成功（追加；单文件模式为替换）与移除都通过 `onChange(next)` 回传，表单提交 `value` 即可，不会提交用户已移除的文件；`onUploaded` 是可选的单文件成功事件。`FileUpload` / `AvatarUpload` / `LogoUpload` / `MemberPicker` 都支持 `disabled`。上传失败时组件默认显示通用的“上传失败”并提供重试；三个上传组件都接受可选的 `formatError(err)`（`UploadErrorFormatter`），返回非空字符串时改为显示该具体原因（如按服务端错误码给出“图片不能超过 5MB”），App 不必再另行弹出错误提示。

头像 / Logo 先在浏览器裁剪并压缩，blob 以 `blob.type` 为准：通常是 `image/webp`，浏览器不支持 WebP 编码时回退 `image/png`，服务端应据此选择扩展名与 Content-Type。

## 通知

在 `AppShell` 传 `notifications` 即在顶栏出现铃铛与抽屉（按日期分组、全部 / 未读、游标分页、标记已读）：

```tsx
import type { NotificationCenterProps } from '@glintapex/ui';

const notifications: NotificationCenterProps = {
  unreadCount,
  // filter 类型为 NotificationFilter（'all' | 'unread'）；cursor 为 null 表示第一页
  load: async (cursor, filter) => fetchNotifications(cursor, filter), // 返回 { items: GlintNotification[]; nextCursor: string | null }
  markRead: async (ids) => { await api.markRead(ids); },
  markAllRead: async () => { await api.markAllRead(); },
  onOpenItem: (n) => { if (n.href) router.push(n.href); },
};

<AppShell notifications={notifications} … />
```

## 富文本（`@glintapex/ui/rich-text`）

独立入口，基于 Tiptap；值是 **Tiptap JSON**（`{ type: 'doc', content }`），由 App 自行存储。

```tsx
import { RichTextEditor, RichTextView, sanitizeHtml, type RichTextDoc } from '@glintapex/ui/rich-text';

<RichTextEditor value={doc} onChange={setDoc} upload={upload} placeholder="…" />
<RichTextView value={doc} />   // 只读渲染，内容经净化（去脚本 / 事件属性 / javascript: 链接）
```

`upload` 可选，传入后工具栏出现插图按钮；`readOnly` 可让编辑器只读；`sanitizeHtml(html)` 用于需要自行处理 HTML 字符串的场景。Tiptap 与 DOMPurify 是本包的普通依赖（dependencies），随 `@glintapex/ui` 自动安装，无需 App 另行安装；只有引用 `/rich-text` 入口时才会被打进产物。

## 重新验证（敏感操作）

```tsx
import { useReauthPrompt } from '@glintapex/ui';

const { prompt, modal } = useReauthPrompt(needOtp); // needOtp：账号是否启用 TOTP
// 点击危险操作时：
const creds = await prompt({
  title: '确认删除密钥',
  run: async (v) => { await api.deleteKey(v); }, // 抛错则弹窗保持打开并显示 Error.message（须已本地化）
}); // 取消返回 null
// 组件树里放置 {modal}
return <>{modal}<Button onClick={onDelete}>删除</Button></>;
```

## 错误与取消约定

全包的异步回调（`ConfirmDialog` / `DangerZone` 的 `onConfirm`、`MembersTable` 的 `onRemove` / `onChangeRole`、`useReauthPrompt` 的 `run`、`MemberPicker` 的 `onAdd` / `onInvite`）遵循同一约定：

- **出错**：抛出 `Error`，`message` 必须已本地化；组件原样显示（弹窗内 `Alert` 或 `message.error`），弹窗保持打开。不要抛错误码。
- **取消**：返回 `false` 表示用户中途取消（典型是重新验证弹窗被关闭），组件静默处理：`ConfirmDialog` / `DangerZone` 保持打开、不显示错误；`MembersTable` 不提示"已移除"。
- **成功**：正常返回（`void`）。

在确认框里接重新验证时，把 `prompt` 的 `null` 映射为 `false`：

```tsx
const { prompt, modal } = useReauthPrompt(needOtp);
<DangerZone items={[{
  key: 'delete', title: '删除组织', description: '不可恢复', actionText: '删除', requireTyping: org.name,
  onConfirm: async () => ((await prompt({ title: '确认删除', run: (v) => api.deleteOrg(org.id, v) })) === null ? false : undefined),
}]} />
```

## Next：metadata 与图标

内置产品（`gate`、`desk`、`loca`、`lens`）只传 `product`：

```ts
// app/[locale]/layout.tsx
import { createGlintMetadata, glintViewport } from '@glintapex/ui/next';

export const metadata = createGlintMetadata({
  product: 'desk', description: '…', // appName 缺省为「产品名 + Glint」（DeskGlint），iconSvgPath 缺省 /icon.svg
  manifest: true, // 链接 /manifest.webmanifest（由下面的 app/manifest.ts 生成）
});
export const viewport = glintViewport('desk'); // themeColor = 品牌强调色（Next 15 要求放在 viewport 导出）

// app/icon.svg/route.ts —— favicon：品牌图标版
import { glintIconRoutes } from '@glintapex/ui/next/icons';
export const GET = glintIconRoutes({ product: 'desk' }).iconSvg;

// app/apple-icon.png/route.ts —— 180×180 PNG：品牌头像版铺满（iOS 会把透明区域填黑，所以不用切角的图标版）
import { glintIconRoutes } from '@glintapex/ui/next/icons';
export const GET = glintIconRoutes({ product: 'desk' }).appleIcon;

// app/manifest.ts —— Next 生成 /manifest.webmanifest（theme_color = 品牌强调色，图标与上面两条路由配套）
import { glintManifest } from '@glintapex/ui/next/icons';
export default function manifest() {
  return glintManifest({ product: 'desk' });
}
```

界面里的产品 logo（侧栏 `app.logo`、`SignInLanding logo`、`AboutDialog`、头像位）用主入口的 `<ProductIcon>`：

```tsx
import { ProductIcon } from '@glintapex/ui';

<AppShell app={{ name: 'DeskGlint', logo: <ProductIcon id="desk" size={24} decorative />, accountHref: '/account' }} … />
<SignInLanding logo={<ProductIcon id="desk" size={48} />} appName="DeskGlint" … />
<ProductIcon id="desk" size={40} variant="avatar" /> {/* 满铺头像版 */}
```

服务端需要原始数据时从 `@glintapex/ui/next` 或 `@glintapex/ui/brand` 取 `PRODUCT_ICONS[id]`（`name`、`accent`、`iconSvg`、`avatarSvg`）与 `PRODUCT_IDS`、`BRAND_VERSION`。

### 使用自己的产品图标（`ProductIconData`）

没有内置的产品自备一份 `ProductIconData`，传给同样的接口：

```ts
// src/brand.ts（或独立的数据包）
import type { ProductIconData } from '@glintapex/ui/brand';

export const acme: ProductIconData = {
  name: 'Acme',        // 应用名缺省为 name + 'Glint'；不想要后缀时另传 appName / label
  accent: '#7c3aed',
  iconSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">…</svg>',   // 圆角图标
  avatarSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">…</svg>', // 满铺头像
};
```

```tsx
<ProductIcon icon={acme} size={24} />
createGlintMetadata({ product: acme })
glintViewport(acme)
glintManifest({ product: acme })
glintIconRoutes({ product: acme })
<GlintClientProviders accent={acme.accent}>…</GlintClientProviders>
```

- SVG 根元素必须写明 `width="64" height="64"`，否则 `ProductIcon` 报错（无法按 `size` 缩放）。
- SVG 会内联进页面，必须是随代码发布的受信任常量，不得来自用户输入。
- 传未内置的产品 id、不完整的数据，或非颜色的 `accent`，都会抛错。`glintViewport('字符串')` 只接受内置产品 id、十六进制颜色与颜色函数（`rgb()`、`hsl()`、`oklch()` 等）；`red` 这类颜色名不接受。

只有一个 logo svg 时可以不用 `ProductIconData`：`createGlintMetadata({ appName, iconSvgPath, accent })`、`glintViewport(accent)`、`glintIconRoutes({ svg, accent })`（apple-icon 把 svg 缩到 120 居中、四周铺强调色）、`glintManifest({ appName, accent, iconPath })`。

`/manifest.webmanifest` 带扩展名，`middleware.ts` 的 matcher 只要排除了 `.*\..*`（带点的静态路径）就不会被 locale 重定向。

`glintIconRoutes({ svg })` 的 `svg` 必须是受信任的常量（随代码发布的 logo），不得来自用户输入；SVG 响应带 `nosniff` 与限制性 CSP 作纵深防御。内置图标由单测保证不含脚本、事件属性与外链。`appleIcon` 不依赖 `Buffer`，Node / Edge 运行时均可用。

### 页面标题

`title` 模板为 `%s · 应用名`。每个 `page.tsx` 都应设置标题：page 文件保持为服务端组件（不要写 `'use client'`，客户端逻辑放进 feature 组件），用与菜单同源的文案导出 `generateMetadata`：

```ts
// app/[locale]/(console)/members/page.tsx
import { getTranslations } from 'next-intl/server';
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'nav' });
  return { title: t('members') }; // → "成员 · LocaGlint"
}
```

## 成员管理

`MembersTable` 与 `MemberPicker` 不调用任何 API。`MemberRow` 的 `glintId` 必填，必须是成员的 Glint ID（OIDC `sub`，不是 App 本地主键）：它是头像色块的 seed，保证同一个人在各 App、`UserMenu` 与成员表里颜色一致；`avatarUrl` 可选（Glint 头像）。行的只读语义：

- `inherited: true`：继承而来（如 Org 角色带入），只读并显示「继承」标签；
- `readOnly: true`：只读但不显示标签（如当前用户无权管理的 owner），角色不可改、没有移除按钮；
- `canManage={false}`：整表只读。

`loadCandidates` 由 App 后端代理 `auth.gate.listMembers(gateOrgId)`，`onInvite` 代理 `auth.gate.invite(...)`。

## 消费方 vitest 配置

不再需要 `@ant-design/pro-components` 的 alias。最小配置：

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  esbuild: { jsx: 'automatic' }, // Next 的 tsconfig 为 jsx: preserve，测试里显式用 automatic
  test: { environment: 'jsdom', setupFiles: ['./test/setup.ts'] },
});
```

`setup.ts` 需补 jsdom 缺失的浏览器 API：`window.matchMedia`、`ResizeObserver`，并把 `getComputedStyle` 的伪元素参数丢弃（antd 测量滚动条时会传入，否则 jsdom 打印 "Not implemented"）。渲染时用 `NextIntlClientProvider` 同时注入 App 文案与 `@glintapex/ui/messages/zh.json`。

## 已知行为

- **antd 按钮标签**：antd 会在两个 CJK 字符之间自动插入空格（如"保\s存"）。测试断言时应使用正则匹配，如 `/^保\s?存$/`。
- **antd 6 的 Space**：`direction` 已弃用，一律用 `orientation`（如 `<Space orientation="vertical">`）。同理 `Alert title`、`Modal destroyOnHidden`、`Modal mask={{ closable }}`。
- **MembersTable source 插槽**：不是独立的列，而是角色列内角色之后的槽位；可编辑行与只读行（继承、readOnly、canManage=false）都会渲染。
- **颜色**：只能来自 `theme/tokens.ts`（或其派生的 antd token / CSS 变量），App 内不要写色值字面量。
