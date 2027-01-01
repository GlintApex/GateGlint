// 生成物的数据形状：与 @glintapex/ui/help 的 types.ts 保持一致（ui 不依赖本包，两边各写一份；
// 本包的 build.test 与 ui 的 help.test 用同一组字段断言，改字段时两边一起改）。

/** 章节状态：source 原文；translated 人工或已审校；machine agent 翻译未审校；stale 原文已更新、译文过期；fallback 缺译回退 */
export type ChapterStatus = 'source' | 'translated' | 'machine' | 'stale' | 'fallback';

export interface HelpHeading { depth: 2 | 3; text: string; id: string }

/** 手册级信息（manifest.json 的公开部分） */
export interface HelpManifestInfo { docVersion: string; appVersion: string; updatedAt: string; sourceLang: string }

export interface HelpChapter {
  slug: string;
  title: string;
  order: number;
  /** 适用角色；[] = 所有人 */
  audience: string[];
  /** 这一章最近一次实质修改对应的应用版本（bump 记录、stamp 盖章；尚未发版为 ''） */
  version: string;
  /** 这一章最近一次实质修改的日期（UTC，YYYY-MM-DD；从未 bump 为 ''） */
  updatedAt: string;
  /** 实际语言（回退时 ≠ bundle.lang） */
  lang: string;
  status: ChapterStatus;
  /** status 为 stale 时：过期的小节 id（'_' 表示章首） */
  staleSections?: string[];
  headings: HelpHeading[];
  /** 正文 Markdown：受控标记已按 lang 解析，截图地址改写为 img/<语言>/<文件> */
  md: string;
}

/** content/help/<lang>.json */
export interface HelpBundle {
  lang: string;
  manifest: HelpManifestInfo;
  /** audience 键 → 该语言的显示名 */
  audienceLabels: Record<string, string>;
  chapters: HelpChapter[];
}

export type ChangeKind = 'feature' | 'improve' | 'fix' | 'change' | 'notice';
export const CHANGE_KINDS: readonly ChangeKind[] = ['feature', 'improve', 'fix', 'change', 'notice'];

export interface ChangelogItem { kind: ChangeKind; text: string }

/** 一个已发布版本的说明（releases.<lang>.json 的一项） */
export interface ReleaseRecord { version: string; date: string; summary?: string; items: ChangelogItem[] }

export interface ChangelogEntry extends ReleaseRecord {
  /** 实际语言；与 bundle.lang 不同即缺译回退 */
  lang: string;
}

/** content/changelog/<lang>.json：按版本从新到旧 */
export interface ChangelogBundle { lang: string; entries: ChangelogEntry[] }

/** content/changelog/latest.json：小红点与「关于」里的手册信息（体积很小，可放进首屏） */
export interface LatestInfo { version: string | null; date: string | null; docVersion: string; docUpdatedAt: string }

/** docs/help/manifest.json：只由 glint-help bump / stamp 写 */
export interface Manifest {
  docVersion: string;
  appVersion: string;
  updatedAt: string;
  contentHash: string;
  uiSurfaceHash: string;
  chapters: Record<string, { hash: string; sections: string[]; version: string; updatedAt: string }>;
}

export interface Problem {
  level: 'error' | 'warning';
  message: string;
  /** 相对当前工作目录的文件路径 */
  file?: string;
  line?: number;
}
