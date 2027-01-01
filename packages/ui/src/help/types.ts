// 帮助与版本更新说明的数据形状：由 @glintapex/help-cli（glint-help build）生成，与其 types.ts 保持一致。

/** 章节状态：source 原文；translated 人工或已审校；machine agent 翻译未审校；stale 原文已更新、译文过期；fallback 缺译回退 */
export type HelpChapterStatus = 'source' | 'translated' | 'machine' | 'stale' | 'fallback';

export interface HelpHeading { depth: 2 | 3; text: string; id: string }

export interface HelpChapter {
  slug: string;
  title: string;
  order: number;
  /** 适用角色；[] = 所有人 */
  audience: string[];
  /** 最近一次实质修改对应的应用版本（尚未发版为 ''） */
  version: string;
  /** 最近一次实质修改的日期（UTC，YYYY-MM-DD；可能为 ''） */
  updatedAt: string;
  /** 实际语言（回退时 ≠ 界面语言） */
  lang: string;
  status: HelpChapterStatus;
  /** stale 时过期的小节 id（'_' 为章首） */
  staleSections?: string[];
  headings: HelpHeading[];
  /** 正文 Markdown（受控标记已解析；截图为 img/<语言>/<文件>） */
  md: string;
}

/** content/help/<lang>.json */
export interface HelpBundle {
  lang: string;
  manifest: { docVersion: string; appVersion: string; updatedAt: string; sourceLang: string };
  /** audience 键 → 显示名 */
  audienceLabels: Record<string, string>;
  chapters: HelpChapter[];
}

export type ChangeKind = 'feature' | 'improve' | 'fix' | 'change' | 'notice';
export interface ChangelogItem { kind: ChangeKind; text: string }
export interface ChangelogEntry { version: string; date: string; summary?: string; items: ChangelogItem[]; lang: string }
/** content/changelog/<lang>.json（版本从新到旧） */
export interface ChangelogBundle { lang: string; entries: ChangelogEntry[] }
/** content/changelog/latest.json：小红点与「关于」里的手册信息 */
export interface LatestInfo { version: string | null; date?: string | null; docVersion?: string; docUpdatedAt?: string }

/**
 * 「版本更新说明已读到哪一版」的存储。默认 localStorage（只在本机）；应用可传自己的实现
 * （如存进用户配置实现跨设备，get / set 可以返回 Promise）。
 * subscribe 可选：存储在别处被改了（如别的设备同步过来）时通知刷新。
 */
export interface SeenStore {
  get(): string | null | Promise<string | null>;
  set(version: string): void | Promise<void>;
  subscribe?(onChange: () => void): () => void;
}

type MaybeModule<T> = T | { default: T };

/** HelpProvider 与 AppShell help 属性的配置 */
export interface HelpOptions {
  /** 按手册语言加载 bundle（懒加载：如 (lang) => import(`@/content/help/${lang}.json`)）；该语言没有时应 reject */
  loadHelp: (lang: string) => Promise<MaybeModule<HelpBundle>>;
  /** 按语言加载版本更新说明；不传则没有「版本更新说明」入口 */
  loadChangelog?: (lang: string) => Promise<MaybeModule<ChangelogBundle>>;
  /** 最新已发布版本（content/changelog/latest.json，或只给版本号）；小红点据此判断 */
  latestVersion?: LatestInfo | string | null;
  /** 当前运行的应用版本（ChangelogPage 标「当前版本」、手册页脚）；AppShell 内默认取 about.version */
  appVersion?: string;
  /** 已读版本的存储，默认 localStorage（键 `${storageKey}.changelog.seen`） */
  seenStore?: SeenStore;
  /** localStorage 键前缀，默认 'glint'（建议带应用前缀；同一应用两棵手册树时要区分） */
  storageKey?: string;
  /** 路由（不含 locale 前缀），默认 { help: '/help', changelog: '/changelog' }；管理后台这类挂在子路径下的改这里 */
  basePath?: { help?: string; changelog?: string };
  /** 源语言（手册目录名，如 en / zh-CN） */
  sourceLang: string;
  /** 界面语言的手册缺失时先回退到它（SaaS 用 en），再回退 sourceLang */
  fallbackLang?: string;
  /** 界面语言 → 手册语言，默认 zh → zh-CN，其余同名 */
  langOf?: (locale: string) => string;
  /** 截图的站内根路径（glint-help 把截图同步到 <publicDir>/help-img/<语言>/），默认 '/help-img' */
  imgBase?: string;
  /** 站内导航（不含 locale 前缀的路径）；AppShell 内默认用外壳导航，否则整页跳转 */
  navigate?: (path: string) => void;
  /** 路径 → 链接 href（如加 locale 前缀）；AppShell 内默认用外壳的 hrefOf */
  hrefOf?: (path: string) => string;
}
