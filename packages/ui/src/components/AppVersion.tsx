import type { ReactElement } from 'react';

/**
 * @deprecated 请使用 AppShell 的 `about` 属性（侧栏版本徽标 + 关于对话框）；独立展示版本徽标用 VersionBadge。
 * 菜单底部版本号；App 在 next.config 构建期注入 NEXT_PUBLIC_* 后作为 props 传入
 */
export function AppVersion({ version, buildTime }: { version: string; buildTime?: string }): ReactElement {
  const t = buildTime ? `${buildTime.slice(0, 10)} ${buildTime.slice(11, 16)} UTC` : '';
  return (
    <div style={{ padding: '8px 16px', fontSize: 12, color: 'var(--glint-text-secondary)', lineHeight: 1.4 }}>
      <div>v{version}</div>
      {t && <div>{t}</div>}
    </div>
  );
}
