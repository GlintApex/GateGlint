import type { ReactElement, ReactNode } from 'react';
import { Button, Result } from 'antd';
import { useTranslations } from 'next-intl';

// 依赖 antd Result（含插图，较重），与 EmptyState 分开放：只用 EmptyState 的页面不会打包它
const KIND_STATUS = { error: 'error', '403': '403', '404': '404', '500': '500' } as const;

/** 出错状态：按 kind 给出标题与默认描述；传 onRetry 时显示重试按钮 */
export function ErrorState({ kind = 'error', description, onRetry }: {
  kind?: 'error' | '403' | '404' | '500'; description?: ReactNode; onRetry?: () => void;
}): ReactElement {
  const t = useTranslations('glint');
  const descKey = kind === 'error' ? 'errorDesc' : (`${kind}Desc` as const);
  return (
    <Result
      status={KIND_STATUS[kind]}
      title={t(kind === 'error' ? 'primitives.state.errorTitle' : (`primitives.state.${kind}` as 'primitives.state.403'))}
      subTitle={description ?? t(`primitives.state.${descKey}` as 'primitives.state.errorDesc')}
      extra={onRetry ? <Button type="primary" onClick={onRetry}>{t('common.retry')}</Button> : undefined}
    />
  );
}
