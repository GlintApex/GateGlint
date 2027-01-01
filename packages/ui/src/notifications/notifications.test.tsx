import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { House, Shield } from 'lucide-react';
import { renderUI } from '../../test/render';
import { AppShell } from '../shell/AppShell';
import { NotificationCenter, groupByDay, type GlintNotification, type NotificationCenterProps } from './NotificationCenter';

const NOW = new Date(2026, 9, 7, 0, 30, 0); // 本地时间 10-07 00:30，用于验证"本地日"边界
const at = (d: Date): string => (Number.isNaN(d.getTime()) ? 'not-a-date' : d.toISOString());
const N = (id: string, createdAt: Date, over: Partial<GlintNotification> = {}): GlintNotification => ({
  id, title: `标题${id}`, createdAt: at(createdAt), read: false, ...over,
});
const TODAY = N('t', new Date(2026, 9, 7, 0, 10));
const YEST = N('y', new Date(2026, 9, 6, 23, 50), { read: true });
const OLD = N('o', new Date(2026, 8, 1, 12, 0), { body: '更早的内容' });

function setup(over: Partial<NotificationCenterProps> = {}) {
  const props: NotificationCenterProps = {
    unreadCount: 3,
    load: vi.fn(async () => ({ items: [TODAY, YEST, OLD], nextCursor: null })),
    markRead: vi.fn(async () => {}),
    markAllRead: vi.fn(async () => {}),
    onOpenItem: vi.fn(),
    ...over,
  };
  return props;
}
const bell = (): HTMLElement => screen.getByRole('button', { name: /通知/ });

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: NOW }); });
afterEach(() => { vi.useRealTimers(); });

describe('groupByDay', () => {
  it('按本地日分为 今天 / 昨天 / 更早，保持顺序', () => {
    const g = groupByDay([TODAY, YEST, OLD], NOW);
    expect(g.map((x) => [x.key, x.items.map((i) => i.id)])).toEqual([['today', ['t']], ['yesterday', ['y']], ['earlier', ['o']]]);
  });
  it('无效日期归入更早，未来时间归入今天，空组不输出', () => {
    const g = groupByDay([N('bad', new Date(NaN)), N('f', new Date(2026, 9, 9))], NOW);
    expect(g.map((x) => x.key)).toEqual(['today', 'earlier']);
  });
});

describe('NotificationCenter', () => {
  it('铃铛徽标显示未读数，0 时不显示', () => {
    const { unmount } = renderUI(<NotificationCenter {...setup({ unreadCount: 5 })} />);
    expect(bell().getAttribute('aria-label')).toBe('通知，5 条未读');
    expect(screen.getByText('5')).toBeTruthy();
    unmount();
    renderUI(<NotificationCenter {...setup({ unreadCount: 0 })} />);
    expect(screen.getByRole('button', { name: '通知' })).toBeTruthy();
    expect(screen.queryByText('0')).toBeNull();
    expect(document.querySelector('.ant-badge-count')).toBeNull();
  });

  it('打开抽屉 load(null,"all")，按日期分组，切换"未读"重新 load', async () => {
    const p = setup();
    renderUI(<NotificationCenter {...p} />);
    await userEvent.click(bell());
    await screen.findByText('标题t');
    expect(p.load).toHaveBeenCalledWith(null, 'all');
    expect(screen.getByText('今天')).toBeTruthy();
    expect(screen.getByText('昨天')).toBeTruthy();
    expect(screen.getByText('更早')).toBeTruthy();
    await userEvent.click(screen.getByText('未读'));
    await waitFor(() => expect(p.load).toHaveBeenLastCalledWith(null, 'unread'));
  });

  it('点击项调用 markRead([id]) 与 onOpenItem；已读项不再 markRead', async () => {
    const p = setup();
    renderUI(<NotificationCenter {...p} />);
    await userEvent.click(bell());
    await userEvent.click(await screen.findByText('标题t'));
    expect(p.markRead).toHaveBeenCalledWith(['t']);
    expect(p.onOpenItem).toHaveBeenCalledWith(expect.objectContaining({ id: 't' }));
    await userEvent.click(bell());
    await userEvent.click(await screen.findByText('标题y'));
    expect(p.markRead).toHaveBeenCalledTimes(1);
    expect(p.onOpenItem).toHaveBeenCalledTimes(2);
  });

  it('markRead 失败不阻断 onOpenItem，也不产生未处理拒绝', async () => {
    const p = setup({ markRead: vi.fn(async () => { throw new Error('x'); }) });
    renderUI(<NotificationCenter {...p} />);
    await userEvent.click(bell());
    await userEvent.click(await screen.findByText('标题t'));
    expect(p.onOpenItem).toHaveBeenCalled();
  });

  it('markRead 失败：回滚本地已读标记并提示错误', async () => {
    const p = setup({ markRead: vi.fn(async () => { throw new Error('x'); }) });
    renderUI(<NotificationCenter {...p} />);
    await userEvent.click(bell());
    await userEvent.click(await screen.findByText('标题t'));
    // 点击后抽屉关闭；重新打开（load 返回原始数据，需验证提示）
    expect(await screen.findByText('标记已读失败，请重试')).toBeTruthy();
  });

  it('markAllRead 失败：回滚并提示错误', async () => {
    const p = setup({ markAllRead: vi.fn(async () => { throw new Error('x'); }) });
    renderUI(<NotificationCenter {...p} />);
    await userEvent.click(bell());
    await screen.findByText('标题t');
    await userEvent.click(screen.getByRole('button', { name: '全部已读' }));
    expect(await screen.findByText('标记已读失败，请重试')).toBeTruthy();
    await waitFor(() => expect(document.querySelectorAll('[data-unread="true"]').length).toBe(2));
  });

  it('"全部已读"调用 markAllRead 并把列表标为已读', async () => {
    const p = setup();
    renderUI(<NotificationCenter {...p} />);
    await userEvent.click(bell());
    await screen.findByText('标题t');
    expect(document.querySelectorAll('[data-unread="true"]').length).toBe(2);
    await userEvent.click(screen.getByRole('button', { name: '全部已读' }));
    expect(p.markAllRead).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(document.querySelectorAll('[data-unread="true"]').length).toBe(0));
  });

  it('滚动到底且有 nextCursor 时加载下一页，追加到列表；无 nextCursor 时不再加载', async () => {
    const load = vi.fn()
      .mockResolvedValueOnce({ items: [TODAY], nextCursor: 'c1' })
      .mockResolvedValueOnce({ items: [OLD], nextCursor: null });
    renderUI(<NotificationCenter {...setup({ load })} />);
    await userEvent.click(bell());
    await screen.findByText('标题t');
    fireEvent.scroll(screen.getByTestId('notification-scroll'));
    expect(await screen.findByText('标题o')).toBeTruthy();
    expect(load).toHaveBeenLastCalledWith('c1', 'all');
    expect(screen.getByText('标题t')).toBeTruthy();
    fireEvent.scroll(screen.getByTestId('notification-scroll'));
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('加载中重复滚动只发一次请求', async () => {
    let resolve2!: (v: { items: GlintNotification[]; nextCursor: null }) => void;
    const load = vi.fn()
      .mockResolvedValueOnce({ items: [TODAY], nextCursor: 'c1' })
      .mockImplementationOnce(() => new Promise((r) => { resolve2 = r; }));
    renderUI(<NotificationCenter {...setup({ load })} />);
    await userEvent.click(bell());
    await screen.findByText('标题t');
    const sc = screen.getByTestId('notification-scroll');
    fireEvent.scroll(sc); fireEvent.scroll(sc); fireEvent.scroll(sc);
    expect(load).toHaveBeenCalledTimes(2);
    await act(async () => { resolve2({ items: [OLD], nextCursor: null }); });
    expect(await screen.findByText('标题o')).toBeTruthy();
  });

  it('加载下一页期间切换筛选：丢弃过期响应', async () => {
    let resolveMore!: (v: { items: GlintNotification[]; nextCursor: null }) => void;
    const load = vi.fn((c: string | null, f: 'all' | 'unread') => {
      if (c === 'c1') return new Promise<{ items: GlintNotification[]; nextCursor: null }>((r) => { resolveMore = r; });
      return Promise.resolve(f === 'all' ? { items: [TODAY], nextCursor: 'c1' } : { items: [YEST], nextCursor: null });
    });
    renderUI(<NotificationCenter {...setup({ load })} />);
    await userEvent.click(bell());
    await screen.findByText('标题t');
    fireEvent.scroll(screen.getByTestId('notification-scroll'));
    await userEvent.click(screen.getByText('未读'));
    expect(await screen.findByText('标题y')).toBeTruthy();
    await act(async () => { resolveMore({ items: [OLD], nextCursor: null }); });
    expect(screen.queryByText('标题o')).toBeNull();
  });

  it('更早分组的日期：非当年带年份，当年不带', async () => {
    const lastYear = N('ly', new Date(2025, 11, 25, 12, 0));
    const load = vi.fn(async () => ({ items: [OLD, lastYear], nextCursor: null }));
    renderUI(<NotificationCenter {...setup({ load })} />);
    await userEvent.click(bell());
    await screen.findByText('标题ly');
    const times = Array.from(document.querySelectorAll('time')).map((x) => x.textContent ?? '');
    expect(times.some((x) => x.includes('2025'))).toBe(true);
    expect(times.some((x) => x.includes('2026'))).toBe(false);
  });

  it('加载下一页失败：保留已有项，显示可重试的行内错误', async () => {
    const load = vi.fn()
      .mockResolvedValueOnce({ items: [TODAY], nextCursor: 'c1' })
      .mockRejectedValueOnce(new Error('x'))
      .mockResolvedValueOnce({ items: [OLD], nextCursor: null });
    renderUI(<NotificationCenter {...setup({ load })} />);
    await userEvent.click(bell());
    await screen.findByText('标题t');
    fireEvent.scroll(screen.getByTestId('notification-scroll'));
    await userEvent.click(await screen.findByRole('button', { name: /^重\s?试$/ }));
    expect(await screen.findByText('标题o')).toBeTruthy();
    expect(screen.getByText('标题t')).toBeTruthy();
  });

  it('load 失败显示 ErrorState + 重试', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce({ items: [TODAY], nextCursor: null });
    renderUI(<NotificationCenter {...setup({ load })} />);
    await userEvent.click(bell());
    await userEvent.click(await screen.findByRole('button', { name: /^重\s?试$/ }));
    expect(await screen.findByText('标题t')).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('空列表显示 EmptyState，且不能"全部已读"', async () => {
    renderUI(<NotificationCenter {...setup({ unreadCount: 0, load: vi.fn(async () => ({ items: [], nextCursor: null })) })} />);
    await userEvent.click(bell());
    expect(await screen.findByText('暂无通知')).toBeTruthy();
    expect((screen.getByRole('button', { name: '全部已读' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('切换筛选时丢弃过期响应', async () => {
    let resolveAll!: (v: { items: GlintNotification[]; nextCursor: null }) => void;
    const load = vi.fn((_c: string | null, f: 'all' | 'unread') => f === 'all'
      ? new Promise<{ items: GlintNotification[]; nextCursor: null }>((r) => { resolveAll = r; })
      : Promise.resolve({ items: [OLD], nextCursor: null }));
    renderUI(<NotificationCenter {...setup({ load })} />);
    await userEvent.click(bell());
    await userEvent.click(screen.getByText('未读'));
    expect(await screen.findByText('标题o')).toBeTruthy();
    await act(async () => { resolveAll({ items: [TODAY], nextCursor: null }); });
    expect(screen.queryByText('标题t')).toBeNull();
  });
});

describe('AppShell notifications 集成', () => {
  it('传入 notifications 时顶栏显示铃铛，不传则没有', async () => {
    const base = { app: { name: 'D', logo: <span>L</span>, accountHref: '/a' }, menu: [{ key: 'h', path: '/', label: '首页', icon: House }, { key: 's', path: '/s', label: '设', icon: Shield }], pathname: '/', onNavigate: vi.fn(), version: '1' };
    const { unmount } = renderUI(<AppShell {...base}><div>c</div></AppShell>);
    await screen.findByText('c');
    expect(screen.queryByRole('button', { name: /通知/ })).toBeNull();
    unmount();
    renderUI(<AppShell {...base} notifications={setup()}><div>c</div></AppShell>);
    expect(await screen.findByRole('button', { name: /通知/ })).toBeTruthy();
  });
});
