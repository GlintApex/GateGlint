import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderUI } from '../../test/render';
import { ChangelogPage, HelpCenter, HelpDrawer, HelpEntry, HelpLink, HelpProvider, localSeenStore, useChangelogUnseen } from './index';
import { clearHelpCache } from './load';
import { fold, neighbours, plainText, searchHelp, searchTitles } from './search';
import { compareVersions, isUnseen } from './version';
import { HELP_EN, HELP_ZH, LOG_ZH } from '../../test/helpFixtures';
import type { HelpOptions, SeenStore } from './types';

const loadHelp = vi.fn(async (lang: string) => {
  if (lang === 'zh-CN') return { default: HELP_ZH };
  if (lang === 'en') return HELP_EN;
  throw new Error(`no ${lang}`);
});
const loadChangelog = vi.fn(async (lang: string) => { if (lang === 'zh-CN') return LOG_ZH; throw new Error('no'); });

function opts(over: Partial<HelpOptions> = {}): HelpOptions {
  return { loadHelp, loadChangelog, latestVersion: { version: '2.1.0', date: '2026-12-08', docVersion: '1.3.0', docUpdatedAt: '2026-12-08' }, appVersion: '2.1.0', sourceLang: 'en', fallbackLang: 'en', navigate: vi.fn(), hrefOf: (p) => `/zh${p}`, ...over };
}
const withHelp = (o: HelpOptions, ui: React.ReactElement): React.ReactElement => <HelpProvider {...o}>{ui}</HelpProvider>;

const rawMatchMedia = window.matchMedia;
beforeEach(() => {
  clearHelpCache(); loadHelp.mockClear(); loadChangelog.mockClear(); window.location.hash = '';
  // 宽屏（≥ 992px）：目录在侧边，不收进抽屉
  window.matchMedia = ((q: string) => ({ ...rawMatchMedia(q), matches: q.includes('min-width: 992px') })) as typeof window.matchMedia;
});
afterEach(() => { window.matchMedia = rawMatchMedia; });
afterEach(() => { vi.restoreAllMocks(); });

describe('搜索与版本工具', () => {
  it('plainText / searchHelp：标题命中优先、摘录高亮、去重音、中文子串', () => {
    expect(plainText('**粗** [链](x.md) `code` ![图](img/a.png)')).toBe('粗 链 code');
    expect(fold('Café ÉCOLE')).toBe('cafe ecole');
    const cafe = searchHelp(HELP_ZH.chapters, 'cafe');
    expect(cafe[0]).toMatchObject({ slug: 'faq', heading: { id: 'cafe', text: 'Café questions' } });
    const zh = searchHelp(HELP_ZH.chapters, '发票');
    expect(zh.map((h) => h.slug)).toEqual(['billing']);
    expect(zh[0]!.snippet.match).toBe('发票');
    expect(searchHelp(HELP_ZH.chapters, '  ')).toEqual([]);
    expect(searchTitles(HELP_ZH.chapters, '更')).toEqual([{ slug: 'getting-started', id: 'more', label: '快速上手 › 更多' }]);
    expect(neighbours(HELP_ZH.chapters, 'billing')).toMatchObject({ prev: { slug: 'getting-started' }, next: { slug: 'faq' } });
  });
  it('compareVersions / isUnseen', () => {
    expect(compareVersions('v1.10.0', '1.9.0')).toBeGreaterThan(0);
    expect(compareVersions('1.0.0-rc.1', '1.0.0')).toBeLessThan(0);
    expect(isUnseen('1.2.0', null)).toBe(true);
    expect(isUnseen('1.2.0', '1.2.0')).toBe(false);
    expect(isUnseen('1.2.0', '1.3.0')).toBe(false);
    expect(isUnseen(null, null)).toBe(false);
  });
});

describe('HelpCenter', () => {
  it('目录（aria-current）、正文（lang、锚点、链接、截图、表格、不渲染 HTML）、上一章 / 下一章、页脚', async () => {
    const o = opts();
    renderUI(withHelp(o, <HelpCenter slug="getting-started" />));
    const article = await screen.findByRole('article', { name: '快速上手' });
    expect(article.getAttribute('lang')).toBe('zh-CN');
    expect(loadHelp).toHaveBeenCalledWith('zh-CN');
    const nav = screen.getByRole('navigation', { name: '帮助目录' });
    expect(within(nav).getByRole('link', { name: '快速上手' }).getAttribute('aria-current')).toBe('page');
    expect(within(nav).getByRole('link', { name: '账单 · 管理员' }).getAttribute('aria-current')).toBeNull();
    expect(within(nav).getByRole('link', { name: '第一步' }).getAttribute('href')).toBe('#first-steps');
    expect(within(article).getByRole('heading', { name: '第一步', level: 2 }).id).toBe('first-steps');
    expect(within(article).getByRole('heading', { name: '更多', level: 3 }).id).toBe('more');
    expect(within(article).getByRole('link', { name: '账单' }).getAttribute('href')).toBe('/zh/help/billing#invoices');
    expect(within(article).getByRole('link', { name: '下文' }).getAttribute('href')).toBe('#more');
    expect(within(article).getByRole('link', { name: '设置' }).getAttribute('href')).toBe('/zh/settings');
    const ext = within(article).getByRole('link', { name: '外链' });
    expect([ext.getAttribute('target'), ext.getAttribute('rel')]).toEqual(['_blank', 'noopener noreferrer']);
    expect(within(article).getByRole('img', { name: '截图' }).getAttribute('src')).toBe('/help-img/en/shot.png');
    expect(within(article).getByRole('table')).toBeTruthy();
    expect(article.querySelector('b')).toBeNull();
    const pager = within(article).getByRole('navigation', { name: '上一章与下一章' });
    expect(within(pager).getByRole('link').textContent).toBe('下一章账单');
    expect(article.textContent).toContain('手册 v1.3.0 · 更新于');
    expect(article.textContent).toContain('应用 v2.1.0');
    // 普通点击走应用导航，修饰键交给浏览器
    await userEvent.click(within(article).getByRole('link', { name: '账单' }));
    expect(o.navigate).toHaveBeenCalledWith('/help/billing#invoices');
  });

  it('角色徽标：带 audience 且不适用于当前角色才标；缺译回退提示；过期提示可切换原文', async () => {
    const user = userEvent.setup();
    const { unmount } = renderUI(withHelp(opts(), <HelpCenter slug="billing" role="admin" />));
    const nav = await screen.findByRole('navigation', { name: '帮助目录' });
    expect(within(nav).getByRole('link', { name: '账单' })).toBeTruthy();
    expect(screen.getByText('本页译文可能落后于原文。')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '查看原文' }));
    const src = await screen.findByRole('article', { name: 'Billing' });
    expect(src.getAttribute('lang')).toBe('en');
    expect(src.textContent).toContain('Download invoices (original).');
    await waitFor(() => expect(document.activeElement).toBe(within(src).getByRole('heading', { level: 1 })));
    await user.click(screen.getByRole('button', { name: '返回译文' }));
    expect(await screen.findByRole('article', { name: '账单' })).toBeTruthy();
    unmount();
    renderUI(withHelp(opts(), <HelpCenter slug="faq" />));
    const faq = await screen.findByRole('article', { name: 'FAQ' });
    expect(faq.getAttribute('lang')).toBe('en');
    expect(within(faq).getByText(/本章暂无.*版本，以下显示/)).toBeTruthy();
  });

  it('搜索：结果数用 status 播报，点击结果清空搜索并导航到小节', async () => {
    const user = userEvent.setup();
    const o = opts();
    renderUI(withHelp(o, <HelpCenter />));
    await screen.findByRole('article', { name: '快速上手' });
    await user.type(screen.getByRole('searchbox', { name: '搜索帮助' }), '发票');
    expect(screen.getByRole('status').textContent).toBe('找到 1 条结果');
    expect(screen.queryByRole('article')).toBeNull();
    await user.click(screen.getByRole('link', { name: '账单 › 发票' }));
    expect(o.navigate).toHaveBeenCalledWith('/help/billing#invoices');
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('');
    await user.type(screen.getByRole('searchbox'), 'zzzz');
    expect(screen.getByRole('status').textContent).toBe('没有找到相关内容');
  });

  it('不存在的章 → 找不到 + 返回目录', async () => {
    renderUI(withHelp(opts(), <HelpCenter slug="nope" />));
    expect(await screen.findByText('找不到这一章')).toBeTruthy();
    expect(screen.getByRole('link', { name: '返回目录' }).getAttribute('href')).toBe('/zh/help');
  });

  it('加载失败 → 重试；界面语言没有手册时回退 fallbackLang', async () => {
    let fail = true;
    const flaky = vi.fn(async (lang: string) => { if (fail) throw new Error('x'); if (lang === 'en') return HELP_EN; throw new Error('no'); });
    renderUI(withHelp(opts({ loadHelp: flaky, langOf: () => 'ja' }), <HelpCenter slug="billing" />));
    const retry = await screen.findByRole('button', { name: /重\s?试/ });
    fail = false;
    await userEvent.click(retry);
    const art = await screen.findByRole('article', { name: 'Billing' });
    expect(flaky.mock.calls.map((c) => c[0])).toEqual(['ja', 'en', 'ja', 'en']);
    expect(art.getAttribute('lang')).toBe('en');
  });

  it('窄屏：目录收进抽屉，按钮打开；切章后焦点移到章标题', async () => {
    window.matchMedia = rawMatchMedia;
    const user = userEvent.setup();
    function Routed(): React.ReactElement {
      const [slug, setSlug] = useState('getting-started');
      return withHelp(opts({ navigate: (p) => setSlug(p.split('/')[2]!.split('#')[0]!) }), <HelpCenter slug={slug} />);
    }
    renderUI(<Routed />);
    await screen.findByRole('article', { name: '快速上手' });
    expect(screen.queryByRole('navigation', { name: '帮助目录' })).toBeNull();
    const btn = screen.getByRole('button', { name: '目录' });
    await user.click(btn);
    const drawer = await screen.findByRole('dialog');
    await user.click(within(drawer).getByRole('link', { name: 'FAQ' }));
    const faq = await screen.findByRole('article', { name: 'FAQ' });
    await waitFor(() => expect(document.activeElement).toBe(within(faq).getByRole('heading', { level: 1 })));
  });
});

describe('HelpCenter 标题字面字符', () => {
  it('标题含 * ` _（正文里已转义）时按字面渲染，锚点 id 正确', async () => {
    const bundle = { ...HELP_ZH, chapters: [{ ...HELP_ZH.chapters[0]!, slug: 'cmds', title: '命令', headings: [{ depth: 2 as const, text: '/loca-* 命令族 `a_b`', id: 'family' }], md: '## /loca-\\* 命令族 \\`a\\_b\\` \n\n正文。\n' }] };
    renderUI(withHelp(opts(), <HelpCenter slug="cmds" bundle={bundle} />));
    const art = await screen.findByRole('article', { name: '命令' });
    expect(within(art).getByRole('heading', { level: 2 }).id).toBe('family');
    expect(within(art).getByRole('heading', { level: 2 }).textContent?.trim()).toBe('/loca-* 命令族 `a_b`');
  });
});

describe('版本更新说明与小红点', () => {
  function Dot(): React.ReactElement { return <span data-testid="dot">{String(useChangelogUnseen())}</span>; }

  it('ChangelogPage：版本倒序、当前版本、尚未翻译、条目链接；打开即已读，小红点消失', async () => {
    const o = opts({ storageKey: 'test' });
    renderUI(withHelp(o, <><Dot /><HelpEntry /><ChangelogPage /></>));
    expect(await screen.findByRole('heading', { name: /v2\.1\.0/ })).toBeTruthy();
    const items = screen.getAllByRole('listitem');
    expect(items[0]!.textContent).toContain('当前版本');
    expect(screen.getByRole('heading', { name: /v2\.0\.0/ }).textContent).toContain('尚未翻译');
    expect(screen.getByRole('link', { name: '账单' }).getAttribute('href')).toBe('/zh/help/billing#invoices');
    expect(screen.getByText('新功能')).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('dot').textContent).toBe('false'));
    expect(window.localStorage.getItem('test.changelog.seen')).toBe('2.1.0');
    expect(screen.getByRole('button', { name: '帮助' })).toBeTruthy();
  });

  it('HelpEntry：未读时按钮与菜单项带状态；菜单项导航；快捷键与关于按需出现', async () => {
    const user = userEvent.setup();
    const o = opts();
    const onShortcuts = vi.fn();
    renderUI(withHelp(o, <HelpEntry onOpenShortcuts={onShortcuts} />));
    const btn = await screen.findByRole('button', { name: '帮助（有新版本）' });
    expect(btn.getAttribute('aria-haspopup')).toBe('menu');
    await user.click(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    const menu = await screen.findByRole('menu');
    expect(within(menu).getByRole('link', { name: '版本更新说明（有新版本）' }).getAttribute('href')).toBe('/zh/changelog');
    expect(within(menu).queryByText('关于')).toBeNull();
    await user.click(within(menu).getByText('键盘快捷键'));
    expect(onShortcuts).toHaveBeenCalled();
    await user.click(btn);
    await user.click(within(await screen.findByRole('menu')).getByText('帮助中心'));
    expect(o.navigate).toHaveBeenCalledWith('/help');
  });

  it('自定义 seenStore（异步，如用户配置）与已读更新的版本不再提示', async () => {
    let seen: string | null = '2.0.0';
    const store: SeenStore = { get: async () => seen, set: async (v) => { seen = v; } };
    renderUI(withHelp(opts({ seenStore: store }), <Dot />));
    await waitFor(() => expect(screen.getByTestId('dot').textContent).toBe('true'));
    cleanupAndRender(store, '3.0.0');
    await waitFor(() => expect(screen.getByTestId('dot').textContent).toBe('false'));
    function cleanupAndRender(s: SeenStore, v: string): void { seen = v; renderUI(withHelp(opts({ seenStore: s }), <Dot />)); screen.getAllByTestId('dot')[0]!.remove(); }
  });

  it('localSeenStore：别的标签页写入经 storage 事件同步', async () => {
    renderUI(withHelp(opts({ storageKey: 'tab' }), <Dot />));
    await waitFor(() => expect(screen.getByTestId('dot').textContent).toBe('true'));
    localSeenStore('tab.changelog.seen').set('2.1.0');
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: 'tab.changelog.seen' })); });
    await waitFor(() => expect(screen.getByTestId('dot').textContent).toBe('false'));
  });
});

describe('HelpLink / HelpDrawer', () => {
  it('HelpLink：在 Provider 内走 hrefOf 与导航，Provider 外为普通 /help 链接', async () => {
    const o = opts();
    renderUI(<>{withHelp(o, <HelpLink slug="billing" anchor="invoices">看账单</HelpLink>)}<HelpLink slug="faq">FAQ</HelpLink></>);
    const a = screen.getByRole('link', { name: '看账单' });
    expect(a.getAttribute('href')).toBe('/zh/help/billing#invoices');
    await userEvent.click(a);
    expect(o.navigate).toHaveBeenCalledWith('/help/billing#invoices');
    expect(screen.getByRole('link', { name: 'FAQ' }).getAttribute('href')).toBe('/help/faq');
  });

  it('HelpDrawer：打开才加载；锚点带前缀；站内链接导航并关闭', async () => {
    const user = userEvent.setup();
    const o = opts();
    function Page(): React.ReactElement {
      const [open, setOpen] = useState(false);
      return withHelp(o, <><button type="button" onClick={() => setOpen(true)}>打开帮助</button><HelpDrawer open={open} onClose={() => setOpen(false)} slug="getting-started" anchor="more" /></>);
    }
    renderUI(<Page />);
    expect(loadHelp).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: '打开帮助' }));
    const drawer = await screen.findByRole('dialog');
    const art = await within(drawer).findByRole('article', { name: '快速上手' });
    expect(within(art).getByRole('heading', { name: '更多' }).id).toBe('glint-help-drawer-more');
    expect(within(art).getByRole('link', { name: '下文' }).getAttribute('href')).toBe('#glint-help-drawer-more');
    await user.click(within(art).getByRole('link', { name: '在帮助中心打开' }));
    expect(o.navigate).toHaveBeenCalledWith('/help/getting-started#more');
    await waitFor(() => expect(screen.queryByRole('article')).toBeNull());
  });
});
