import type { ReactElement, ReactNode } from 'react';
import { Button, Typography } from 'antd';
import { LogIn } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { loginUrl, useAuth } from '@glintapex/auth-web';
import { TopbarLocaleSelect } from '../shell/TopbarLocaleSelect';
import { ThemeToggle } from '../primitives/ThemeToggle';
import { safeReturnTo } from './returnTo';
import { fontSize, space } from '../theme/tokens';

/**
 * 公开首页（未登录落地页）：品牌 + 一句话介绍 + 「使用 Glint ID 登录」。
 * 渲染在 AppShell 之外，自身不触发任何登录跳转；仅在点击按钮时带上（已清洗的）URL returnTo 去登录。
 */
export function SignInLanding({ logo, appName, tagline, footer, locales }: {
  logo: ReactNode;
  appName: string;
  tagline: string;
  /** 页脚：缺省（undefined）为通用页脚文案；传 null 则不显示页脚 */
  footer?: ReactNode;
  /** 语言选择的语言列表（与 createGlintRouting 的 locales 一致），默认 ['zh', 'en'] */
  locales?: readonly string[];
}): ReactElement {
  const t = useTranslations('glint.auth');
  const { authBase } = useAuth();
  const signIn = (): void => {
    const returnTo = safeReturnTo(new URLSearchParams(window.location.search).get('returnTo'));
    window.location.assign(loginUrl(returnTo, authBase));
  };
  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: 'var(--glint-bg)', color: 'var(--glint-text)' }}>
      <header style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: space[1], padding: space[2] }}>
        <TopbarLocaleSelect locales={locales} />
        <ThemeToggle />
      </header>
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: space[3], padding: space[4], textAlign: 'center' }}>
        <div aria-hidden>{logo}</div>
        <Typography.Title level={1} style={{ margin: 0, fontSize: fontSize.h1 }}>{appName}</Typography.Title>
        <Typography.Paragraph style={{ margin: 0, maxWidth: 480, color: 'var(--glint-text-secondary)' }}>{tagline}</Typography.Paragraph>
        <Button type="primary" size="large" icon={<LogIn size={18} aria-hidden />} onClick={signIn}>{t('signInWithGlint')}</Button>
      </main>
      {footer !== null && (
        <footer style={{ padding: space[3], textAlign: 'center', color: 'var(--glint-text-secondary)', fontSize: fontSize.small }}>
          {footer === undefined ? t('landingFooter') : footer}
        </footer>
      )}
    </div>
  );
}
