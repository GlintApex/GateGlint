import type { ReactElement, ReactNode } from 'react';
import { Drawer } from 'antd';
import { shellSize } from '../theme/tokens';

/** 窄屏导航抽屉（只在窄屏按需加载，桌面首屏不包含 antd Drawer） */
export function NavDrawer({ open, onClose, label, children }: { open: boolean; onClose: () => void; label: string; children: ReactNode }): ReactElement {
  return (
    <Drawer
      placement="left" open={open} onClose={onClose} size={shellSize.siderWidth}
      aria-label={label}
      closable={false} destroyOnHidden styles={{ body: { padding: 0, background: 'var(--glint-bg-subtle)' } }}
    >
      {children}
    </Drawer>
  );
}
