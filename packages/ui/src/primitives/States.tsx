import type { ReactElement, ReactNode } from 'react';
import { theme } from 'antd';
import type { LucideIcon } from 'lucide-react';
import { Inbox } from 'lucide-react';
import { useTranslations } from 'next-intl';

/** 空状态：图标 + 标题 + 描述 + 操作 */
export function EmptyState({ title, description, icon: Icon = Inbox, action }: {
  title?: ReactNode; description?: ReactNode; icon?: LucideIcon; action?: ReactNode;
}): ReactElement {
  const t = useTranslations('glint.primitives.state');
  const { token } = theme.useToken();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', padding: '48px 16px', gap: 8 }}>
      <Icon size={40} strokeWidth={1.5} color={token.colorTextTertiary} aria-hidden />
      <div style={{ fontSize: 16, fontWeight: 600, color: token.colorText }}>{title ?? t('emptyTitle')}</div>
      {description && <div style={{ color: token.colorTextSecondary, maxWidth: 420 }}>{description}</div>}
      {action && <div style={{ marginTop: 8 }}>{action}</div>}
    </div>
  );
}
