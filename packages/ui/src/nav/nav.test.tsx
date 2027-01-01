import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderHook } from '@testing-library/react';
import { renderUI } from '../../test/render';
import { defineRoutes, type BreadcrumbItem } from './defineRoutes';
import { useBreadcrumbTrail, invalidateRouteLabel, clearRouteLabelCache } from './useRoute';
import { useState, type ReactElement } from 'react';
import { Breadcrumbs } from './Breadcrumbs';
import { NavErrorPage } from './NavErrorPage';

/** 模拟 matchMedia：仅窄屏查询返回 narrow */
function mockNarrow(narrow: boolean): () => void {
  const orig = window.matchMedia;
  window.matchMedia = ((q: string) => ({
    matches: q.includes('max-width: 767px') ? narrow : false, media: q, onchange: null,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  return () => { window.matchMedia = orig; };
}

const TRAIL: BreadcrumbItem[] = [
  { label: '概览', href: '/o/acme' },
  { label: '成员', href: '/o/acme/members' },
  { label: 'Alice' },
];
const DEEP: BreadcrumbItem[] = [
  { label: 'A', href: '/a' }, { label: 'B', href: '/a/b' }, { label: 'C', href: '/a/b/c' },
  { label: 'D', href: '/a/b/c/d' }, { label: 'E' },
];

beforeEach(() => { clearRouteLabelCache(); });

describe('Breadcrumbs', () => {
  it('层级完整；除末项外为链接，点击走 onNavigate；末项 aria-current 且不可点击', async () => {
    const onNavigate = vi.fn();
    renderUI(<Breadcrumbs trail={TRAIL} onNavigate={onNavigate} hrefOf={(h) => `/zh${h}`} />);
    const nav = screen.getByRole('navigation', { name: '面包屑' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((a) => a.textContent)).toEqual(['概览', '成员']);
    expect(links[1]!.getAttribute('href')).toBe('/zh/o/acme/members');
    await userEvent.click(links[1]!);
    expect(onNavigate).toHaveBeenCalledWith('/o/acme/members');
    const cur = within(nav).getByText('Alice');
    expect(cur.getAttribute('aria-current')).toBe('page');
    expect(cur.closest('a')).toBeNull();
  });

  it('修饰键点击交给浏览器（不调用 onNavigate）', () => {
    const onNavigate = vi.fn();
    renderUI(<Breadcrumbs trail={TRAIL} onNavigate={onNavigate} />);
    // 记录浏览器默认行为是否保留，然后再阻止（jsdom 不支持真实跳转）
    let prevented: boolean | undefined;
    const spy = (e: MouseEvent): void => { prevented = e.defaultPrevented; e.preventDefault(); };
    window.addEventListener('click', spy);
    fireEvent.click(screen.getByRole('link', { name: '概览' }), { metaKey: true });
    window.removeEventListener('click', spy);
    expect(prevented).toBe(false);
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('超过 maxVisible（默认 4）折叠中间项：保留首项与末尾 2 项，"…"下拉可跳转', async () => {
    const onNavigate = vi.fn();
    renderUI(<Breadcrumbs trail={DEEP} onNavigate={onNavigate} />);
    const nav = screen.getByRole('navigation', { name: '面包屑' });
    expect(within(nav).getAllByRole('link').map((a) => a.textContent)).toEqual(['A', 'D']);
    expect(within(nav).queryByText('B')).toBeNull();
    await userEvent.click(within(nav).getByRole('button', { name: '显示更多路径' }));
    const item = await screen.findByRole('menuitem', { name: 'C' });
    await userEvent.click(item);
    expect(onNavigate).toHaveBeenCalledWith('/a/b/c');
  });

  it('未超过 maxVisible 不折叠；maxVisible 可调', () => {
    renderUI(<Breadcrumbs trail={DEEP} onNavigate={() => {}} maxVisible={5} />);
    expect(screen.queryByRole('button', { name: '显示更多路径' })).toBeNull();
    expect(screen.getAllByRole('link')).toHaveLength(4);
  });

  it('窄屏只显示"← 上一级"（指向父级）与当前标题', async () => {
    const restore = mockNarrow(true);
    try {
      const onNavigate = vi.fn();
      renderUI(<Breadcrumbs trail={TRAIL} onNavigate={onNavigate} />);
      const up = await screen.findByRole('link', { name: '返回上一级：成员' });
      expect(up.textContent).toBe('上一级');
      expect(up.getAttribute('href')).toBe('/o/acme/members');
      expect(screen.queryByRole('link', { name: '概览' })).toBeNull();
      expect(screen.getByText('Alice').getAttribute('aria-current')).toBe('page');
      await userEvent.click(up);
      expect(onNavigate).toHaveBeenCalledWith('/o/acme/members');
    } finally { restore(); }
  });

  it('loading 项先显示回退名（ID），带 aria-busy 与读屏可读的"加载中"', () => {
    renderUI(<Breadcrumbs trail={[{ label: '概览', href: '/' }, { label: 'u1', loading: true }]} onNavigate={() => {}} />);
    const busy = document.querySelector('[aria-busy="true"]');
    // P8：ID 与"加载中"之间有空格，读屏不会连读成一个词
    expect(busy?.textContent).toBe('u1 加载中');
    expect(busy?.hasAttribute('aria-label')).toBe(false);
  });

  describe('switchers（面包屑切换器）', () => {
    const Sw = (): ReactElement => <button type="button">切换项目</button>;
    const trail = (): BreadcrumbItem[] => [{ label: '项目', href: '/' }, { label: 'alpha', href: '/p/alpha' }, { label: '构建' }];

    it('不传 switchers 时 DOM 与旧版一致', () => {
      const a = renderUI(<Breadcrumbs trail={trail()} onNavigate={() => {}} />);
      const before = screen.getByRole('navigation').outerHTML.replace(/css-var-\S+?_"/, '"');
      a.unmount();
      renderUI(<Breadcrumbs trail={trail()} onNavigate={() => {}} switchers={{}} />);
      expect(screen.getByRole('navigation').outerHTML.replace(/css-var-\S+?_"/, '"')).toBe(before);
      expect(before).not.toContain('<button');
    });

    it('切换器紧随对应项，位于链接之外（链接内无交互元素），可键盘聚焦', async () => {
      renderUI(<Breadcrumbs trail={trail()} onNavigate={() => {}} switchers={{ 1: <Sw /> }} />);
      const nav = screen.getByRole('navigation', { name: '面包屑' });
      const link = within(nav).getByRole('link', { name: 'alpha' });
      const btn = within(nav).getByRole('button', { name: '切换项目' });
      expect(link.contains(btn)).toBe(false);
      expect(link.querySelector('button')).toBeNull();
      // 紧随 alpha 之后、"构建"之前
      expect(link.compareDocumentPosition(btn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(btn.compareDocumentPosition(within(nav).getByText('构建')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      await userEvent.tab(); await userEvent.tab();
      expect(document.activeElement).toBe(link);
      await userEvent.tab();
      expect(document.activeElement).toBe(btn);
    });

    it('名称解析完成（label 变化）时切换器不重挂载，本地状态保留', async () => {
      function Counter(): ReactElement {
        const [n, setN] = useState(0);
        return <button type="button" onClick={() => setN(n + 1)}>{`切换项目 ${n}`}</button>;
      }
      function Harness(): ReactElement {
        const [resolved, setResolved] = useState(false);
        const items: BreadcrumbItem[] = [{ label: '项目', href: '/' }, { label: resolved ? 'Alpha 项目' : 'p1', href: '/p/p1', loading: !resolved }, { label: '构建' }];
        return (
          <>
            <button type="button" onClick={() => setResolved(true)}>resolve</button>
            <Breadcrumbs trail={items} onNavigate={() => {}} switchers={{ 1: <Counter /> }} />
          </>
        );
      }
      renderUI(<Harness />);
      await userEvent.click(screen.getByRole('button', { name: '切换项目 0' }));
      expect(screen.getByRole('button', { name: '切换项目 1' })).toBeTruthy();
      await userEvent.click(screen.getByRole('button', { name: 'resolve' }));
      expect(screen.getByRole('link', { name: 'Alpha 项目' })).toBeTruthy();
      expect(screen.getByRole('button', { name: '切换项目 1' })).toBeTruthy();
    });

    it('垂直居中的 styles 只在有切换器时生效：不带切换器时各节没有内联样式（DOM 与之前一致）', () => {
      const r = renderUI(<Breadcrumbs trail={trail()} onNavigate={() => {}} />);
      const items = (): HTMLElement[] => Array.from(screen.getByRole('navigation', { name: '面包屑' }).querySelectorAll<HTMLElement>('li'));
      expect(items().length).toBeGreaterThan(0);
      for (const li of items()) expect(li.getAttribute('style'), li.outerHTML).toBeNull();
      r.unmount();
      renderUI(<Breadcrumbs trail={trail()} onNavigate={() => {}} switchers={{ 1: <Sw /> }} />);
      expect(items().some((li) => li.style.alignItems === 'center')).toBe(true);
    });

    it('当前页（末项）也可挂切换器', () => {
      renderUI(<Breadcrumbs trail={[{ label: '项目', href: '/' }, { label: 'alpha' }]} onNavigate={() => {}} switchers={{ 1: <Sw /> }} />);
      expect(screen.getByRole('button', { name: '切换项目' })).toBeTruthy();
      expect(screen.getByText('alpha').getAttribute('aria-current')).toBe('page');
    });

    it('折叠时带切换器的项不被折叠，其余中间项照常折叠', async () => {
      renderUI(<Breadcrumbs trail={DEEP} onNavigate={() => {}} switchers={{ 1: <Sw /> }} />);
      const nav = screen.getByRole('navigation', { name: '面包屑' });
      expect(within(nav).getAllByRole('link').map((a) => a.textContent)).toEqual(['A', 'B', 'D']);
      expect(within(nav).getByRole('button', { name: '切换项目' })).toBeTruthy();
      await userEvent.click(within(nav).getByRole('button', { name: '显示更多路径' }));
      await screen.findByRole('menuitem', { name: 'C' });
      expect(screen.queryByRole('menuitem', { name: 'B' })).toBeNull();
    });

    it('窄屏：所属项是上一级时紧随"上一级"链接，且包在 group 内', async () => {
      const restore = mockNarrow(true);
      try {
        renderUI(<Breadcrumbs trail={trail()} onNavigate={() => {}} switchers={{ 1: <Sw /> }} />);
        const btn = await screen.findByRole('button', { name: '切换项目' });
        expect(btn.closest('a')).toBeNull();
        const up = screen.getByRole('link', { name: '返回上一级：alpha' });
        const grp = screen.getByRole('group', { name: 'alpha' });
        expect(up.nextElementSibling).toBe(grp);
        expect(grp.contains(btn)).toBe(true);
        expect(grp.nextElementSibling?.getAttribute('aria-current')).toBe('page');
      } finally { restore(); }
    });

    it('窄屏：所属项是当前页时紧随当前标题', async () => {
      const restore = mockNarrow(true);
      try {
        renderUI(<Breadcrumbs trail={[{ label: '项目', href: '/' }, { label: 'alpha' }]} onNavigate={() => {}} switchers={{ 1: <Sw /> }} />);
        const grp = await screen.findByRole('group', { name: 'alpha' });
        expect(grp.previousElementSibling?.getAttribute('aria-current')).toBe('page');
      } finally { restore(); }
    });

    it('窄屏：replaceLabel 的项是当前页时不再显示当前标题文字，由切换器取代', async () => {
      const restore = mockNarrow(true);
      try {
        renderUI(<Breadcrumbs trail={[{ label: '项目', href: '/' }, { label: 'alpha' }]} onNavigate={() => {}} switchers={{ 1: <Sw /> }} replaceLabel={[1]} />);
        const grp = await screen.findByRole('group', { name: 'alpha' });
        expect(screen.queryByText('alpha')).toBeNull();
        expect(grp.getAttribute('aria-current')).toBe('page');
        expect(within(grp).getByRole('button', { name: '切换项目' })).toBeTruthy();
      } finally { restore(); }
    });

    it('窄屏：所属项被隐藏时显示在"上一级"链接之后，而非无关标题之后', async () => {
      const restore = mockNarrow(true);
      try {
        const t4: BreadcrumbItem[] = [{ label: '项目', href: '/' }, { label: 'alpha', href: '/p/alpha' }, { label: '构建', href: '/p/alpha/builds' }, { label: '详情' }];
        renderUI(<Breadcrumbs trail={t4} onNavigate={() => {}} switchers={{ 1: <Sw /> }} />);
        const grp = await screen.findByRole('group', { name: 'alpha' });
        expect(screen.queryByRole('link', { name: 'alpha' })).toBeNull();
        expect(screen.getByRole('link', { name: '返回上一级：构建' }).nextElementSibling).toBe(grp);
        expect(grp.nextElementSibling?.getAttribute('aria-current')).toBe('page');
      } finally { restore(); }
    });
  });

  it('"…"按钮带 aria-haspopup / aria-expanded', async () => {
    renderUI(<Breadcrumbs trail={DEEP} onNavigate={() => {}} />);
    const btn = screen.getByRole('button', { name: '显示更多路径' });
    expect(btn.getAttribute('aria-haspopup')).toBe('menu');
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    await userEvent.click(btn);
    await waitFor(() => expect(btn.getAttribute('aria-expanded')).toBe('true'));
  });
});

describe('useBreadcrumbTrail + resolveLabel', () => {
  it('加载中占位 → 解析为实体名称；同键并发只请求一次；结果缓存', async () => {
    let resolve!: (v: string) => void;
    const fn = vi.fn(() => new Promise<string>((r) => { resolve = r; }));
    const table = defineRoutes([
      { id: 'members', path: '/m', label: '成员' },
      { id: 'member', path: '/m/:id', label: '成员详情', parent: 'members', resolveLabel: fn },
    ]);
    const a = renderHook(() => useBreadcrumbTrail(table, '/m/u1'));
    const b = renderHook(() => useBreadcrumbTrail(table, '/m/u1'));
    expect(a.result.current).toEqual([{ label: '成员', href: '/m' }, { label: 'u1', loading: true }]);
    await waitFor(() => expect(fn).toHaveBeenCalledTimes(1));
    expect(fn).toHaveBeenCalledWith({ id: 'u1' });
    await act(async () => { resolve('Alice'); });
    expect(a.result.current[1]).toEqual({ label: 'Alice' });
    expect(b.result.current[1]).toEqual({ label: 'Alice' });
    // 再次挂载直接命中缓存
    const c = renderHook(() => useBreadcrumbTrail(table, '/m/u1'));
    expect(c.result.current[1]).toEqual({ label: 'Alice' });
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('失败回退为最后一个参数值；30 秒内不重复请求，过期后重试', async () => {
    const now = vi.spyOn(Date, 'now');
    now.mockReturnValue(1_000_000);
    try {
      let fail = true;
      const fn = vi.fn(async () => { if (fail) throw new Error('boom'); return 'Bob'; });
      const table = defineRoutes([{ id: 'x', path: '/o/:org/u/:uid', label: 'x', resolveLabel: fn }]);
      const h = renderHook(() => useBreadcrumbTrail(table, '/o/acme/u/u9'));
      await waitFor(() => expect(h.result.current[0]).toEqual({ label: 'u9' }));
      const again = renderHook(() => useBreadcrumbTrail(table, '/o/acme/u/u9'));
      expect(again.result.current[0]).toEqual({ label: 'u9' });
      expect(fn).toHaveBeenCalledTimes(1);
      fail = false;
      now.mockReturnValue(1_000_000 + 30_001);
      const later = renderHook(() => useBreadcrumbTrail(table, '/o/acme/u/u9'));
      await waitFor(() => expect(later.result.current[0]).toEqual({ label: 'Bob' }));
      expect(fn).toHaveBeenCalledTimes(2);
    } finally { now.mockRestore(); }
  });

  it('clearRouteLabelCache 清空后重新解析（登出 / 切换用户）', async () => {
    let name = 'Alice';
    const fn = vi.fn(async () => name);
    const table = defineRoutes([{ id: 'u', path: '/u/:id', label: 'u', resolveLabel: fn }]);
    const h = renderHook(() => useBreadcrumbTrail(table, '/u/1'));
    await waitFor(() => expect(h.result.current[0]?.label).toBe('Alice'));
    name = 'Zed';
    act(() => clearRouteLabelCache());
    await waitFor(() => expect(h.result.current[0]?.label).toBe('Zed'));
  });

  it('invalidateRouteLabel 后重新解析（改名）', async () => {
    let name = 'Alice';
    const fn = vi.fn(async () => name);
    const table = defineRoutes([{ id: 'u', path: '/u/:id', label: 'u', resolveLabel: fn }]);
    const h = renderHook(() => useBreadcrumbTrail(table, '/u/1'));
    await waitFor(() => expect(h.result.current[0]?.label).toBe('Alice'));
    name = 'Alicia';
    act(() => invalidateRouteLabel('u', { id: '1' }));
    await waitFor(() => expect(h.result.current[0]?.label).toBe('Alicia'));
    name = 'Ally';
    act(() => invalidateRouteLabel('u'));
    await waitFor(() => expect(h.result.current[0]?.label).toBe('Ally'));
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('父层的 resolveLabel 只拿到自己的参数', async () => {
    const orgName = vi.fn(async (p: Record<string, string>) => `Org ${p.org}`);
    const table = defineRoutes([
      { id: 'org', path: '/o/:org', label: '组织', resolveLabel: orgName },
      { id: 'm', path: '/o/:org/m/:id', label: (p) => `#${p.id}`, parent: 'org' },
    ]);
    const h = renderHook(() => useBreadcrumbTrail(table, '/o/acme/m/7'));
    await waitFor(() => expect(h.result.current).toEqual([{ label: 'Org acme', href: '/o/acme' }, { label: '#7' }]));
    expect(orgName).toHaveBeenCalledWith({ org: 'acme' });
  });

  it('内容不变时返回同一引用', () => {
    const table = defineRoutes([{ id: 'a', path: '/a', label: 'A' }]);
    const h = renderHook(() => useBreadcrumbTrail(table, '/a'));
    const first = h.result.current;
    h.rerender();
    expect(h.result.current).toBe(first);
  });
});

describe('NavErrorPage', () => {
  it('403：面包屑、所需角色、返回上一级与回首页链接', async () => {
    const onNavigate = vi.fn();
    renderUI(<NavErrorPage kind="403" trail={TRAIL} requiredRole="管理员" homeHref="/o/acme" onNavigate={onNavigate} />);
    expect(screen.getByText('无权访问')).toBeTruthy();
    expect(screen.getByText('需要「管理员」角色才能访问此页面')).toBeTruthy();
    expect(screen.getByRole('navigation', { name: '页面路径' })).toBeTruthy();
    const up = screen.getByRole('link', { name: /返回上一级/ });
    expect(up.getAttribute('href')).toBe('/o/acme/members');
    await userEvent.click(up);
    expect(onNavigate).toHaveBeenLastCalledWith('/o/acme/members');
    const home = screen.getByRole('link', { name: /回首页/ });
    expect(home.getAttribute('href')).toBe('/o/acme');
    await userEvent.click(home);
    expect(onNavigate).toHaveBeenLastCalledWith('/o/acme');
  });

  it('404：提示可能已被删除；无 trail 时只有回首页（默认 /）', () => {
    renderUI(<NavErrorPage kind="404" onNavigate={() => {}} />, { locale: 'en' });
    expect(screen.getByText('This page may have been deleted, or the URL is wrong')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Go up a level/ })).toBeNull();
    expect(screen.getByRole('link', { name: /Go to home/ }).getAttribute('href')).toBe('/');
    expect(screen.queryByRole('navigation')).toBeNull();
  });

  it('showBreadcrumbs=false 时不重复显示面包屑（AppShell 顶栏已有）', () => {
    renderUI(<NavErrorPage kind="404" trail={TRAIL} showBreadcrumbs={false} onNavigate={() => {}} />);
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.getByRole('link', { name: /返回上一级/ }).getAttribute('href')).toBe('/o/acme/members');
  });
});
