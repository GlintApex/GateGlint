import { lazy, Suspense, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { Button, theme } from 'antd';
import { useTranslations } from 'next-intl';
import { fontSize, space } from '../theme/tokens';

// 确认框（antd Modal / Input / Alert）在第一次点击危险按钮时才加载，不进页面首屏 JS
const ConfirmDialog = lazy(() => import('../primitives/ConfirmDialog').then((m) => ({ default: m.ConfirmDialog })));

export interface DangerItem {
  key: string; title: ReactNode; description: ReactNode; actionText: string;
  requireTyping?: string;
  /** 抛错：错误显示在弹窗内；返回 false：视为取消（如重新验证被关闭），弹窗静默保持打开；否则关闭 */
  onConfirm: () => Promise<void | false> | void | false;
}

/** 危险操作区：每项一个危险按钮，点击后经 ConfirmDialog 二次确认；onConfirm 拒绝时错误显示在弹窗内，返回 false 时保持打开 */
export function DangerZone({ items }: { items: DangerItem[] }): ReactElement {
  const t = useTranslations('glint.page');
  const { token } = theme.useToken();
  const [openKey, setOpenKey] = useState<string | null>(null);
  // 关闭动画期间保留最后一项，避免弹窗标题 / requireTyping 先清空再淡出
  const lastRef = useRef<DangerItem | undefined>(undefined);
  const found = items.find((i) => i.key === openKey);
  if (found) lastRef.current = found;
  const current = found ?? lastRef.current;
  // 首次打开后保持挂载（保留关闭动画）
  const [mounted, setMounted] = useState(false);
  if (found && !mounted) setMounted(true);
  return (
    <section style={{ border: `1px solid ${token.colorErrorBorder}`, borderRadius: token.borderRadiusLG, background: token.colorBgContainer }}>
      <h2 style={{ margin: 0, padding: `${space[2]}px ${space[4]}px`, fontSize: fontSize.h3, fontWeight: 600, color: token.colorError }}>{t('dangerTitle')}</h2>
      {items.map((it) => (
        <div
          key={it.key}
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: space[3], flexWrap: 'wrap',
            padding: `${space[2]}px ${space[4]}px`, borderBlockStart: `1px solid ${token.colorErrorBorder}`,
          }}
        >
          <div style={{ minWidth: 0, flex: '1 1 240px' }}>
            <div style={{ fontWeight: 600, color: token.colorText }}>{it.title}</div>
            <div style={{ color: token.colorTextSecondary }}>{it.description}</div>
          </div>
          <Button danger onClick={() => setOpenKey(it.key)}>{it.actionText}</Button>
        </div>
      ))}
      {mounted && (
        <Suspense fallback={null}>
          <ConfirmDialog
            open={found !== undefined} danger
            title={current?.title} description={current?.description} confirmText={current?.actionText}
            requireTyping={current?.requireTyping}
            onConfirm={async () => { if ((await current!.onConfirm()) !== false) setOpenKey(null); }}
            onCancel={() => setOpenKey(null)}
          />
        </Suspense>
      )}
    </section>
  );
}
