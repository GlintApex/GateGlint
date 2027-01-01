import { defineRouting } from 'next-intl/routing';
import { getRequestConfig } from 'next-intl/server';
import zh from '../../messages/zh.json';
import en from '../../messages/en.json';
import ja from '../../messages/ja.json';
import ko from '../../messages/ko.json';
import de from '../../messages/de.json';
import fr from '../../messages/fr.json';
import es from '../../messages/es.json';

// 服务端/Edge 安全：不含任何客户端组件
// 纯函数主题 token 在此再导出一份，供 Server Component 取值（客户端入口带 "use client"，服务端拿到的只是引用）。
// createGlintTheme 依赖 antd 算法（antd 本身是 "use client" 模块），故不在此导出。
export {
  neutral, semantic, radius, space, fontSize, fontFamily, motion, density, shellSize, stickyLayer, APP_ACCENTS,
  type NeutralScale, type Appearance,
} from '../theme/tokens';
export { contrastRatio, deriveAccent, type DerivedAccent } from '../theme/contrast';
export { glintCssVars } from '../theme/cssVars';

export { createGlintMetadata, glintViewport } from './brand';
// 品牌产品图标数据（纯常量）：服务端组件 / route handler 从这里取；<ProductIcon> 组件在主入口
export { PRODUCT_IDS, PRODUCT_ICONS, BRAND_VERSION, type ProductId } from '../brand/productIcons.generated';
export type { ProductIconData } from '../brand/types';

export const GLINT_LOCALES = ['zh', 'en'] as const;
/** Beta 语言：glint 文案为机器翻译，缺译回退英文 */
export const GLINT_BETA_LOCALES = ['ja', 'ko', 'de', 'fr', 'es'] as const;
export const isGlintBetaLocale = (l: string): boolean => (GLINT_BETA_LOCALES as readonly string[]).includes(l);

type Tree = Record<string, unknown>;
const isTree = (v: unknown): v is Tree => !!v && typeof v === 'object' && !Array.isArray(v);
/** 深合并：over 的叶子覆盖 base，缺失的键沿用 base（用于缺译回退） */
export function deepMergeMessages<T extends Tree>(base: T, over: Tree | undefined): T {
  if (!over) return base;
  const out: Tree = { ...base };
  for (const [k, v] of Object.entries(over)) out[k] = isTree(v) && isTree(out[k]) ? deepMergeMessages(out[k] as Tree, v) : v;
  return out as T;
}

export function createGlintRouting(opts: { locales?: string[]; defaultLocale?: string } = {}) {
  return defineRouting({ locales: opts.locales ?? [...GLINT_LOCALES], defaultLocale: opts.defaultLocale ?? 'zh' });
}

export function resolveLocale(locale: string | undefined, routing: { locales: readonly string[]; defaultLocale: string }): string {
  return locale && routing.locales.includes(locale) ? locale : routing.defaultLocale;
}

/** Beta 语言文件可能缺键：与英文深合并后使用 */
const GLINT_MESSAGES: Record<string, typeof zh> = {
  zh, en,
  ...Object.fromEntries(([['ja', ja], ['ko', ko], ['de', de], ['fr', fr], ['es', es]] as const).map(([l, m]) => [l, deepMergeMessages(en, m as Tree)])),
};

/**
 * 把 glint.* 公共文案并入 App 文案（App 不应自定义 glint 命名空间）。
 * glint 有 zh/en 与 Beta（ja/ko/de/fr/es，缺译回退英文）：精确匹配优先；否则 zh-* 取中文，其余语言取英文。
 */
export function mergeMessages(appMessages: Record<string, unknown>, locale: string): Record<string, unknown> {
  const glint = (GLINT_MESSAGES[locale] ?? (locale.toLowerCase().startsWith('zh') ? zh : en)).glint;
  return { ...appMessages, glint };
}

/** 直接作为 App 的 i18n/request.ts 默认导出 */
export function createGlintRequestConfig(
  routing: { locales: readonly string[]; defaultLocale: string },
  loadAppMessages: (locale: string) => Promise<Record<string, unknown>>,
) {
  return getRequestConfig(async ({ requestLocale }) => {
    const locale = resolveLocale(await requestLocale, routing);
    // Beta 语言：App 文案缺译的键回退英文（App 须提供 en）
    const app = isGlintBetaLocale(locale) ? deepMergeMessages(await loadAppMessages('en'), await loadAppMessages(locale)) : await loadAppMessages(locale);
    return { locale, messages: mergeMessages(app, locale) };
  });
}
