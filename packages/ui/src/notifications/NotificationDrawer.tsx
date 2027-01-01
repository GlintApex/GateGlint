import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { App, Button, Drawer, Segmented, Skeleton } from 'antd';
import { Bell } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { EmptyState } from '../primitives/States';
import { ErrorState } from '../primitives/ErrorState';
import { fontSize, radius, space } from '../theme/tokens';
import { groupByDay, type GlintNotification, type NotificationCenterProps, type NotificationFilter } from './NotificationCenter';

type DayKey = ReturnType<typeof groupByDay>[number]['key'];

type Status = 'loading' | 'error' | 'ready';

/**
 * 通知抽屉（由 NotificationCenter 在首次打开时按需加载，不进首屏 JS）。
 * 全部 / 未读筛选，按本地日期分组，滚动到底自动加载下一页（附"加载更多"按钮兜底），
 * 首屏加载失败显示 ErrorState + 重试，空列表显示 EmptyState。
 * 过期响应（筛选已切换 / 抽屉已关闭）一律丢弃。
 */
export function NotificationDrawer({ open, setOpen, ...p }: NotificationCenterProps & { open: boolean; setOpen: (o: boolean) => void }): ReactElement {
  const t = useTranslations('glint.notifications');
  const tc = useTranslations('glint.common');
  const { message } = App.useApp();
  const locale = useLocale();
  const [filter, setFilter] = useState<NotificationFilter>('all');
  const [items, setItems] = useState<GlintNotification[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [moreState, setMoreState] = useState<'idle' | 'loading' | 'error'>('idle');
  // 每次发起首屏加载自增；响应回来时对不上就丢弃
  const gen = useRef(0);
  const moreBusy = useRef(false);
  // 回调放 ref，避免调用方内联函数导致 effect 反复触发
  const props = useRef<NotificationCenterProps>(p);
  props.current = p;

  const loadFirst = useCallback((f: NotificationFilter) => {
    const my = ++gen.current;
    moreBusy.current = false;
    setStatus('loading');
    setMoreState('idle');
    props.current.load(null, f).then(
      (r) => { if (my !== gen.current) return; setItems(r.items); setCursor(r.nextCursor); setStatus('ready'); },
      () => { if (my !== gen.current) return; setStatus('error'); },
    );
  }, []);

  useEffect(() => {
    if (open) loadFirst(filter);
    else gen.current++; // 关闭后丢弃在途响应
  }, [open, filter, loadFirst]);

  const loadMore = useCallback(() => {
    if (!cursor || moreBusy.current || status !== 'ready') return;
    moreBusy.current = true;
    setMoreState('loading');
    const my = gen.current;
    props.current.load(cursor, filter).then(
      (r) => {
        if (my !== gen.current) return;
        moreBusy.current = false;
        // 以 id 去重，防止分页边界重复项
        setItems((prev) => { const seen = new Set(prev.map((i) => i.id)); return [...prev, ...r.items.filter((i) => !seen.has(i.id))]; });
        setCursor(r.nextCursor);
        setMoreState('idle');
      },
      () => { if (my !== gen.current) return; moreBusy.current = false; setMoreState('error'); },
    );
  }, [cursor, filter, status]);

  const setRead = (ids: string[], read: boolean): void => {
    const set = new Set(ids);
    setItems((prev) => prev.map((i) => (set.has(i.id) ? { ...i, read } : i)));
  };

  const openItem = (n: GlintNotification): void => {
    if (!n.read) {
      setRead([n.id], true);
      // 失败时回滚本地已读标记；不阻断跳转
      Promise.resolve().then(() => props.current.markRead([n.id])).catch(() => { setRead([n.id], false); message.error(t('markFailed')); });
    }
    setOpen(false);
    props.current.onOpenItem(n);
  };

  const markAll = (): void => {
    const unreadIds = items.filter((i) => !i.read).map((i) => i.id);
    setRead(unreadIds, true);
    Promise.resolve().then(() => props.current.markAllRead()).catch(() => { setRead(unreadIds, false); message.error(t('markFailed')); });
  };

  const onScroll = (e: { currentTarget: HTMLElement }): void => {
    const el = e.currentTarget;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 48) loadMore();
  };

  const groups = useMemo(() => groupByDay(items), [items]);
  const fmt = useMemo(() => new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }), [locale]);
  const fmtDate = useMemo(() => new Intl.DateTimeFormat(locale, { month: '2-digit', day: '2-digit' }), [locale]);
  const fmtDateYear = useMemo(() => new Intl.DateTimeFormat(locale, { year: 'numeric', month: '2-digit', day: '2-digit' }), [locale]);
  const timeLabel = (n: GlintNotification, key: DayKey): string => {
    const d = new Date(n.createdAt);
    if (Number.isNaN(d.getTime())) return '';
    if (key !== 'earlier') return fmt.format(d);
    // 非当年的日期带上年份，避免歧义
    return (d.getFullYear() === new Date().getFullYear() ? fmtDate : fmtDateYear).format(d);
  };

  const hasUnread = p.unreadCount > 0 || items.some((i) => !i.read);

  let body: ReactElement;
  if (status === 'loading') body = <Skeleton active title={false} paragraph={{ rows: 5 }} style={{ padding: space[3] }} />;
  else if (status === 'error') body = <ErrorState onRetry={() => loadFirst(filter)} />;
  else if (items.length === 0) body = <EmptyState title={filter === 'unread' ? t('emptyUnread') : t('empty')} icon={Bell} />;
  else {
    body = (
      <div data-testid="notification-scroll" onScroll={onScroll} style={{ height: '100%', overflowY: 'auto' }}>
        {groups.map((g) => (
          <section key={g.key} aria-label={t(g.key)}>
            <div style={{ padding: `${space[1]}px ${space[3]}px`, fontSize: fontSize.small, color: 'var(--glint-text-tertiary)' }}>{t(g.key)}</div>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {g.items.map((n) => {
                const Icon = n.icon ?? Bell;
                return (
                  <li key={n.id}>
                    <button
                      type="button"
                      data-unread={!n.read}
                      onClick={() => openItem(n)}
                      style={{
                        display: 'flex', gap: space[2], width: '100%', padding: `${space[2]}px ${space[3]}px`, border: 0, textAlign: 'start',
                        background: n.read ? 'transparent' : 'var(--glint-selected-bg)', color: 'var(--glint-text)',
                        font: 'inherit', cursor: 'pointer', borderRadius: radius.control,
                      }}
                    >
                      <Icon size={16} aria-hidden style={{ flex: 'none', marginBlockStart: 3 }} />
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ display: 'block', fontWeight: n.read ? 400 : 600 }}>{n.title}</span>
                        {n.body && <span style={{ display: 'block', fontSize: fontSize.small, color: 'var(--glint-text-secondary)' }}>{n.body}</span>}
                      </span>
                      <time dateTime={n.createdAt} style={{ flex: 'none', fontSize: fontSize.small, color: 'var(--glint-text-tertiary)' }}>{timeLabel(n, g.key)}</time>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {cursor && (
          <div style={{ padding: space[2], textAlign: 'center' }}>
            {moreState === 'error' && <div role="alert" style={{ color: 'var(--glint-error)', fontSize: fontSize.small }}>{t('loadMoreFailed')}</div>}
            <Button type="link" loading={moreState === 'loading'} onClick={loadMore}>
              {moreState === 'error' ? tc('retry') : moreState === 'loading' ? t('loadingMore') : t('loadMore')}
            </Button>
          </div>
        )}
      </div>
    );
  }

  return (
    <Drawer
      open={open}
      onClose={() => setOpen(false)}
      title={t('title')}
      size={400}
      destroyOnHidden
      extra={<Button type="link" disabled={!hasUnread} onClick={markAll}>{t('markAllRead')}</Button>}
      styles={{ body: { padding: 0, display: 'flex', flexDirection: 'column' } }}
    >
      <div style={{ padding: space[2], flex: 'none' }}>
        <Segmented<NotificationFilter>
          block
          aria-label={t('filterLabel')}
          value={filter}
          onChange={setFilter}
          options={[{ value: 'all', label: t('filterAll') }, { value: 'unread', label: t('filterUnread') }]}
        />
      </div>
      <div style={{ flex: 1, minHeight: 0 }}>{body}</div>
    </Drawer>
  );
}
