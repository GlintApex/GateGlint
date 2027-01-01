import type { ReactElement, ReactNode } from 'react';
import { Tag } from 'antd';
import { useTranslations } from 'next-intl';

// owner 用语义 warning（主题里已保证标签文字对比度 ≥ 4.5）；antd 预设 gold 的文字在浅底上不足 4.5
const ROLE_COLOR: Record<string, string> = { owner: 'warning', admin: 'blue', member: 'default' };

/** 角色标签：已知角色本地化，其余原样显示；label 可覆盖显示文案（如 App 自定义的角色名） */
export function RoleTag({ role, label }: { role: 'owner' | 'admin' | 'member' | string; label?: ReactNode }): ReactElement {
  const t = useTranslations('glint.primitives.role');
  const known = Object.hasOwn(ROLE_COLOR, role);
  return <Tag color={known ? ROLE_COLOR[role] : 'default'} variant="filled">{label ?? (known ? t(role as 'owner') : role)}</Tag>;
}

const STATUS_COLOR = { active: 'success', disabled: 'default', pending: 'processing', success: 'success', warning: 'warning', error: 'error' } as const;

/** 状态标签：语义色 + 默认本地化文案，可用 children 覆盖 */
export function StatusTag({ status, children }: {
  status: 'active' | 'disabled' | 'pending' | 'success' | 'warning' | 'error'; children?: ReactNode;
}): ReactElement {
  const t = useTranslations('glint.primitives.status');
  return <Tag color={STATUS_COLOR[status]} variant="filled">{children ?? t(status)}</Tag>;
}
