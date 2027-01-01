import { lazy, Suspense, useState, type ReactElement } from 'react';
import { Badge, Button } from 'antd';
import type { LucideIcon } from 'lucide-react';
import { Bell } from 'lucide-react';
import { useTranslations } from 'next-intl';

export interface GlintNotification {
  id: string;
  title: string;
  body?: string;
  href?: string;
  /** ISO 时间 */
  createdAt: string;
  read: boolean;
  icon?: LucideIcon;
}

/** 通知筛选：全部 / 未读（作为 load 的 filter 参数） */
export type NotificationFilter = 'all' | 'unread';

export interface NotificationCenterProps {
  unreadCount: number;
  load: (cursor: string | null, filter: NotificationFilter) => Promise<{ items: GlintNotification[]; nextCursor: string | null }>;
  markRead: (ids: string[]) => Promise<void>;
  markAllRead: () => Promise<void>;
  onOpenItem: (n: GlintNotification) => void;
}

type DayKey = 'today' | 'yesterday' | 'earlier';

/** 按"本地日历日"分组：今天 / 昨天 / 更早（无效日期归入更早，未来时间归入今天），空组不输出，组内保持原顺序 */
export function groupByDay(items: GlintNotification[], now: Date = new Date()): { key: DayKey; items: GlintNotification[] }[] {
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  // 用日历运算取昨天零点，避免夏令时导致 24h 偏差
  const startYesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).getTime();
  const buckets: Record<DayKey, GlintNotification[]> = { today: [], yesterday: [], earlier: [] };
  for (const n of items) {
    const ts = new Date(n.createdAt).getTime();
    const key: DayKey = Number.isNaN(ts) ? 'earlier' : ts >= startToday ? 'today' : ts >= startYesterday ? 'yesterday' : 'earlier';
    buckets[key].push(n);
  }
  return (['today', 'yesterday', 'earlier'] as const).filter((k) => buckets[k].length).map((k) => ({ key: k, items: buckets[k] }));
}

// 抽屉（antd Drawer / Segmented 与列表逻辑）按需加载：首屏只有铃铛与徽标；指向 / 聚焦铃铛时预取
const loadDrawer = (): Promise<typeof import('./NotificationDrawer')> => import('./NotificationDrawer');
const Drawer = lazy(() => loadDrawer().then((m) => ({ default: m.NotificationDrawer })));
const preload = (): void => { loadDrawer().catch(() => {}); };

/**
 * 通知中心：铃铛（未读徽标，0 时隐藏）+ 侧滑抽屉（首次打开时加载，之后保持挂载以保留关闭动画）。
 * 全部 / 未读筛选，按本地日期分组，滚动到底自动加载下一页（附"加载更多"按钮兜底），
 * 首屏加载失败显示 ErrorState + 重试，空列表显示 EmptyState。
 * 过期响应（筛选已切换 / 抽屉已关闭）一律丢弃。
 */
export function NotificationCenter(p: NotificationCenterProps): ReactElement {
  const t = useTranslations('glint.notifications');
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  if (open && !mounted) setMounted(true);
  const bellLabel = p.unreadCount > 0 ? t('bellUnread', { count: p.unreadCount }) : t('bell');

  return (
    <>
      {/* 徽标数字对读屏器隐藏：未读数已包含在按钮的 aria-label 里，避免重复朗读 */}
      <span style={{ position: 'relative', display: 'inline-flex' }}>
        <Button type="text" aria-label={bellLabel} aria-haspopup="dialog" icon={<Bell size={18} aria-hidden />}
          onClick={() => setOpen(true)} onPointerEnter={preload} onFocus={preload} />
        <span aria-hidden style={{ position: 'absolute', insetBlockStart: 2, insetInlineEnd: 2, pointerEvents: 'none', lineHeight: 1 }}>
          <Badge count={p.unreadCount} size="small" overflowCount={99} />
        </span>
      </span>
      {mounted && <Suspense fallback={null}><Drawer {...p} open={open} setOpen={setOpen} /></Suspense>}
    </>
  );
}
