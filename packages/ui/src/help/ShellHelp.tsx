import { useCallback, useEffect, useMemo, useRef, type ReactElement } from 'react';
import { BookOpen, Sparkles } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRegisterCommands, type Command, type ResourceSearch } from '../shell/commands';
import type { UserMenuItem } from '../shell/userMenuShared';
import { openShellShortcutHelp } from '../nav/shortcuts';
import { useHelp } from './context';
import { useFormatDay } from './format';
import { HelpEntry } from './HelpEntry';
import { loadBundle } from './load';
import { searchTitles } from './search';
import { useChangelogUnseen } from './seen';

/** AppShell 从帮助入口拿到的附加内容：用户菜单项、关于对话框的手册行、⌘K 章节搜索 */
export interface ShellHelpExtras {
  userMenuItems: UserMenuItem[];
  aboutExtra: { label: string; value: string } | null;
  /** 应用自己的 search（appSearch）与手册章节搜索合并后的结果 */
  search: ResourceSearch;
}

export interface ShellHelpProps {
  onExtras: (x: ShellHelpExtras) => void;
  /** AppShell 的 search 属性（合并进 ⌘K 搜索） */
  appSearch?: ResourceSearch;
  /** AppShell 的快捷键状态（「键盘快捷键」菜单项用） */
  keysCtx: Parameters<typeof openShellShortcutHelp>[0];
}

/**
 * AppShell 传 help 时按需加载的帮助块（不进首屏）：顶栏「?」、⌘K 命令（帮助中心 / 版本更新说明 / 快捷键）、
 * 用户菜单的「帮助」「版本更新说明」（带小红点）、关于对话框的「手册 vX · 更新于 …」、⌘K 输入后的手册章节搜索。
 */
export function ShellHelp({ onExtras, appSearch, keysCtx }: ShellHelpProps): ReactElement | null {
  const h = useHelp();
  const t = useTranslations('glint.help');
  const tp = useTranslations('glint.palette');
  const day = useFormatDay();
  const unseen = useChangelogUnseen();
  const ref = useRef(h);
  ref.current = h;
  const appSearchRef = useRef(appSearch);
  appSearchRef.current = appSearch;
  const openShortcuts = useCallback(() => openShellShortcutHelp(keysCtx), [keysCtx]);
  const helpPath = h?.helpPath ?? '/help';
  const changelogPath = h?.changelogPath ?? '/changelog';
  const hasLog = !!h?.options.loadChangelog;

  const cmds = useMemo<Command[]>(() => [
    { id: 'help:center', label: t('helpCenter'), group: tp('groupApp'), icon: BookOpen, keywords: ['help', 'docs', '帮助'], run: () => ref.current?.navigate(helpPath) },
    ...(hasLog ? [{ id: 'help:changelog', label: t('changelog'), group: tp('groupApp'), icon: Sparkles, keywords: ['changelog', 'release', '更新'], run: () => ref.current?.navigate(changelogPath) }] : []),
  ], [t, tp, helpPath, changelogPath, hasLog]);
  useRegisterCommands(cmds, [cmds]);

  const docVersion = h?.latest?.docVersion;
  const docUpdatedAt = h?.latest?.docUpdatedAt;
  useEffect(() => {
    const helpSearch: ResourceSearch = async (q, signal) => {
      const cur = ref.current;
      if (!cur || !q.trim()) return [];
      try {
        const b = await loadBundle(cur, 'help');
        if (signal.aborted) return [];
        const items = searchTitles(b.chapters, q).map((x) => ({
          id: `help:${x.slug}${x.id ? `#${x.id}` : ''}`, label: t('paletteChapter', { title: x.label }), icon: BookOpen,
          href: `${cur.helpPath}/${x.slug}${x.id ? `#${x.id}` : ''}`,
        }));
        return items.length ? [{ group: t('paletteGroup'), items }] : [];
      } catch { return []; }
    };
    const search: ResourceSearch = async (q, signal) => {
      const app = appSearchRef.current;
      const [a, b] = await Promise.all([app ? app(q, signal) : [], helpSearch(q, signal)]);
      return [...a, ...b];
    };
    onExtras({
      userMenuItems: [
        { key: 'glint-help', label: t('helpCenter'), icon: BookOpen, path: helpPath },
        ...(hasLog ? [{ key: 'glint-changelog', label: t('changelog'), icon: Sparkles, path: changelogPath, dot: unseen, ariaLabel: t('changelogUnseen') }] : []),
      ],
      aboutExtra: docVersion && docVersion !== '0.0.0' ? { label: t('manual'), value: t('manualVersion', { docVersion, date: day(docUpdatedAt) || '—' }) } : null,
      search,
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t, helpPath, changelogPath, hasLog, unseen, docVersion, docUpdatedAt, onExtras]);

  return h ? <HelpEntry onOpenShortcuts={openShortcuts} /> : null;
}
