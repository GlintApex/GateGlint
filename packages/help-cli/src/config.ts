// help.config.json：一棵手册树的配置（一个应用一份；一个仓库有两个应用时用两棵树、两份配置）。
// 配置里的路径都相对配置文件所在目录（docs/help）。
import fs from 'node:fs';
import path from 'node:path';

export interface HelpConfig {
  /** 源语言（目录名），如 en / zh-CN */
  sourceLang: string;
  /** 译文语言（目录名）；不含源语言 */
  targetLangs: string[];
  /** 缺译时先回退到这个语言（SaaS 用 en），再回退源语言；不写直接回退源语言 */
  fallbackLang?: string;
  /** 生成物根目录：写 help/<lang>.json、help/status.json、changelog/<lang>.json、changelog/latest.json */
  outDir: string;
  /** 截图发布目录：docs/help/<lang>/img/* 同步到 <publicDir>/help-img/<lang>/；不写则不处理截图发布 */
  publicDir?: string;
  /** 适用角色（章节 audience 的取值）：数组，或 键 → { 语言: 显示名 } */
  audience?: string[] | Record<string, Record<string, string>>;
  /** 界面文案：dir 下 <locale>.json（应用的），extraDirs 里的同名文件（如 @glintapex/ui 的 messages）合并进来供 {{ui:}} 取值 */
  messages?: { dir: string; extraDirs?: string[]; localeOf?: Record<string, string> };
  /** Next app 目录（如 apps/web/src/app/[locale]）：{{route:}} 校验与 UI 面快照用 */
  routesDir?: string;
  /** {{role:key}} 的取值：键 → 界面文案 key（显示名按语言从 messages 取） */
  roles?: Record<string, string>;
  /** 应用的界面语言（routing.locales）；写了就核对 sourceLang + targetLangs 与之一致 */
  appLocales?: string[];
  /** 扫描这些目录里的 <HelpLink slug="…" anchor="…"> / <HelpDrawer slug="…">，链到不存在的章或锚点即报错 */
  linkScan?: string[];
  /** 发版时（check --release）stale 超过这么多天的译文阻断，默认 14 */
  staleDays?: number;
  /** 缺译是否算错误（内部应用要求 en 齐全时打开），默认 false（只警告） */
  requireTranslations?: boolean;
  changelog?: {
    /** check --release --version 时本版没有盖章算错误，默认 false（只警告） */
    requireStamp?: boolean;
  };
}

export interface LoadedConfig {
  config: HelpConfig;
  /** 配置文件所在目录（docs/help） */
  root: string;
  file: string;
  /** 相对 root 的路径 → 绝对路径 */
  resolve: (p: string) => string;
}

export const LANG_RE = /^[a-z]{2,3}(?:-[A-Z][A-Za-z]{1,3})?$/;
export const DEFAULT_CONFIG_PATH = 'docs/help/help.config.json';

/** 读取并校验配置；不合法时抛 Error（每条问题一行） */
export function loadConfig(file: string): LoadedConfig {
  const abs = path.resolve(file);
  if (!fs.existsSync(abs)) throw new Error(`找不到配置文件 ${file}（用 --config 指定）`);
  let raw: unknown;
  try { raw = JSON.parse(fs.readFileSync(abs, 'utf8')); } catch (e) { throw new Error(`${file} 不是合法的 JSON：${(e as Error).message}`); }
  const c = raw as HelpConfig;
  const bad: string[] = [];
  if (typeof c.sourceLang !== 'string' || !LANG_RE.test(c.sourceLang)) bad.push('sourceLang 要是语言代码，如 en、zh-CN');
  if (!Array.isArray(c.targetLangs) || c.targetLangs.some((l) => typeof l !== 'string' || !LANG_RE.test(l))) bad.push('targetLangs 要是语言代码数组');
  else {
    if (new Set(c.targetLangs).size !== c.targetLangs.length) bad.push('targetLangs 有重复');
    if (c.targetLangs.includes(c.sourceLang)) bad.push('targetLangs 不要包含 sourceLang');
  }
  if (c.fallbackLang !== undefined && c.fallbackLang !== c.sourceLang && !c.targetLangs?.includes(c.fallbackLang)) bad.push('fallbackLang 要是 sourceLang 或 targetLangs 之一');
  if (typeof c.outDir !== 'string' || !c.outDir) bad.push('缺少 outDir');
  if (c.staleDays !== undefined && (!Number.isInteger(c.staleDays) || c.staleDays < 0)) bad.push('staleDays 要是非负整数');
  if (c.audience !== undefined && !Array.isArray(c.audience) && (typeof c.audience !== 'object' || c.audience === null)) bad.push('audience 要是数组或对象');
  if (bad.length) throw new Error(bad.map((b) => `${file}：${b}`).join('\n'));
  const root = path.dirname(abs);
  return { config: c, root, file: abs, resolve: (p) => path.resolve(root, p) };
}

export const allLangs = (c: HelpConfig): string[] => [c.sourceLang, ...c.targetLangs];
export const audienceKeys = (c: HelpConfig): string[] => (Array.isArray(c.audience) ? c.audience : Object.keys(c.audience ?? {}));

/** 手册语言 → 界面语言（messages 文件名 / routing.locales）：localeOf 优先；zh-CN → zh 这类去掉地区 */
export function uiLocaleOf(c: HelpConfig, lang: string): string {
  return c.messages?.localeOf?.[lang] ?? lang.split('-')[0]!;
}
