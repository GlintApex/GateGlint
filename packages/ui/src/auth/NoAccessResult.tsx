import type { ReactNode } from 'react';
import { Result } from 'antd';
import { useTranslations } from 'next-intl';

/** 用户已登录但没有当前 App/Org 的开通时显示 */
export function NoAccessResult({ extra }: { extra?: ReactNode }) {
  const t = useTranslations('glint.auth');
  return <Result status="403" title={t('noAccessTitle')} subTitle={t('noAccessHint')} extra={extra} />;
}
