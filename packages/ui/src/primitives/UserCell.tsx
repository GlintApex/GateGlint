import type { ReactElement, ReactNode } from 'react';
import { Typography } from 'antd';
import { Avatar } from './Avatar';

/** 表格 / 列表里的用户单元：头像 + 姓名 + 邮箱 + 可选附加内容。seed 必须是 Glint ID（跨应用颜色一致） */
export function UserCell({ name, email, avatarUrl, seed, extra }: {
  name: string; email: string; avatarUrl?: string | null; seed: string; extra?: ReactNode;
}): ReactElement {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
      <Avatar src={avatarUrl} name={name} seed={seed} decorative />
      <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <Typography.Text strong ellipsis>{name}</Typography.Text>
        <Typography.Text type="secondary" ellipsis style={{ fontSize: 12 }}>{email}</Typography.Text>
      </div>
      {extra}
    </div>
  );
}
