import type { ReactNode } from 'react';
import { Button, Result, Spin } from 'antd';
import { useTranslations } from 'next-intl';
import { useRequireAuth } from '@glintapex/auth-web';

export function FullPageSpin({ tip }: { tip?: string }): ReactNode {
  return (
    <div role="status" aria-live="polite" aria-busy style={{ display: 'flex', flexDirection: 'column', gap: 12, justifyContent: 'center', alignItems: 'center', minHeight: '100vh' }}>
      <Spin size="large" />
      {tip && <div style={{ color: 'var(--glint-text-secondary)' }}>{tip}</div>}
    </div>
  );
}

/**
 * 登录门：未登录时由 useRequireAuth 跳转登录；认证服务故障（网络/5xx）只显示重试页，
 * 绝不跳转，避免 Gate 或 API 故障时出现重定向死循环。
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const { status, reload } = useRequireAuth();
  const t = useTranslations('glint.auth');
  const tc = useTranslations('glint.common');
  if (status === 'authenticated') return <>{children}</>;
  if (status === 'error') {
    return (
      <Result
        status="warning"
        title={t('errorTitle')}
        subTitle={t('errorHint')}
        extra={<Button type="primary" onClick={reload}>{tc('retry')}</Button>}
      />
    );
  }
  return <FullPageSpin tip={status === 'unauthenticated' ? t('redirecting') : undefined} />;
}
