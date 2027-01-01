import { createContext, useContext, useMemo, type ReactElement, type ReactNode } from 'react';
import { useLocale } from 'next-intl';
import { useShellApp } from '../shell/ShellContext';
import type { HelpOptions, LatestInfo, SeenStore } from './types';
import { localSeenStore } from './seenStore';

const HelpContext = createContext<HelpOptions | null>(null);

/**
 * 帮助配置的提供者。AppShell 传了 help 时外壳内自动具备（不需要再包）；不用 AppShell 的应用（如自建 ProLayout）
 * 在布局里包一层，再放 HelpEntry / HelpCenter / ChangelogPage / HelpLink。本身不加载任何数据，可以放在根布局。
 */
export function HelpProvider({ children, ...options }: HelpOptions & { children: ReactNode }): ReactElement {
  return <HelpContext.Provider value={options}>{children}</HelpContext.Provider>;
}

export interface ResolvedHelp {
  options: HelpOptions;
  /** 当前界面语言（next-intl locale） */
  locale: string;
  /** 当前界面语言对应的手册语言 */
  lang: string;
  /** 依次尝试的手册语言：界面语言 → fallbackLang → sourceLang（去重） */
  langs: string[];
  helpPath: string;
  changelogPath: string;
  imgBase: string;
  appVersion?: string;
  latest: LatestInfo | null;
  seenStore: SeenStore;
  navigate: (path: string) => void;
  hrefOf: (path: string) => string;
}

const defaultLangOf = (locale: string): string => (locale === 'zh' ? 'zh-CN' : locale);
const identity = (p: string): string => p;

/** 当前的帮助配置（HelpProvider 优先，其次 AppShell 的 help 属性）；都没有为 null */
export function useHelp(): ResolvedHelp | null {
  const own = useContext(HelpContext);
  const shell = useShellApp();
  const locale = useLocale();
  const options = own ?? shell?.help ?? null;
  const storageKey = options?.storageKey ?? 'glint';
  const customStore = options?.seenStore;
  const seenStore = useMemo(() => customStore ?? localSeenStore(`${storageKey}.changelog.seen`), [customStore, storageKey]);
  if (!options) return null;
  const lang = (options.langOf ?? defaultLangOf)(locale);
  const hrefOf = options.hrefOf ?? shell?.hrefOf ?? identity;
  const raw = options.latestVersion;
  return {
    options, locale, lang,
    langs: [...new Set([lang, options.fallbackLang, options.sourceLang].filter((x): x is string => !!x))],
    helpPath: options.basePath?.help ?? '/help',
    changelogPath: options.basePath?.changelog ?? '/changelog',
    imgBase: options.imgBase ?? '/help-img',
    appVersion: options.appVersion ?? shell?.aboutVersion,
    latest: raw == null ? null : typeof raw === 'string' ? { version: raw } : raw,
    seenStore,
    navigate: options.navigate ?? shell?.navigate ?? ((path) => { window.location.assign(hrefOf(path)); }),
    hrefOf,
  };
}

/** 组件必须在 HelpProvider（或传了 help 的 AppShell）内使用 */
export function useRequiredHelp(component: string): ResolvedHelp {
  const h = useHelp();
  if (!h) throw new Error(`${component} 需要放在 HelpProvider 内（或 AppShell 传 help）`);
  return h;
}
