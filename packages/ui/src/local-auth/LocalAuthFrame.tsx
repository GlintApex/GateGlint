import { useEffect, useRef, type ReactElement, type ReactNode } from 'react';
import { Button, Card, Spin, Typography } from 'antd';
import { useTranslations } from 'next-intl';
import { ThemeToggle } from '../primitives/ThemeToggle';
import { TopbarLocaleSelect } from '../shell/TopbarLocaleSelect';
import { fontSize, space } from '../theme/tokens';
import type { LocalAuthClient } from './client';

/** 内置账号各页面共有的属性 */
export interface LocalAuthPageProps {
  logo: ReactNode;
  appName: string;
  /** 卡片下方的内容（如版本号）；默认不显示 */
  footer?: ReactNode;
  /** 语言选择的语言列表（与 createGlintRouting 的 locales 一致），默认 ['zh', 'en'] */
  locales?: readonly string[];
  /** 接口调用；默认按 GlintAuthProvider 的 authBase 请求 */
  client?: LocalAuthClient;
}

/** code：页面正在使用的一次性码。切换语言会整页刷新，要放回 # 之后，否则换完语言链接就用不了 */
export function LocalAuthFrame({ logo, appName, footer, locales, code, children }: Omit<LocalAuthPageProps, 'client'> & { code?: string | null; children: ReactNode }): ReactElement {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: 'var(--glint-bg-subtle)', color: 'var(--glint-text)' }}>
      <header style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center', gap: space[1], padding: space[2] }}>
        <TopbarLocaleSelect locales={locales} hash={code ? `#code=${encodeURIComponent(code)}` : undefined} />
        <ThemeToggle />
      </header>
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: space[3] }}>
        <Card style={{ width: '100%', maxWidth: 420 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: space[1], marginBlockEnd: space[3] }}>
            <span aria-hidden style={{ display: 'inline-flex' }}>{logo}</span>
            <Typography.Text strong style={{ fontSize: fontSize.h3 }}>{appName}</Typography.Text>
          </div>
          {children}
        </Card>
        {footer && <footer style={{ marginBlockStart: space[3], textAlign: 'center', color: 'var(--glint-text-secondary)', fontSize: fontSize.small }}>{footer}</footer>}
      </main>
    </div>
  );
}

export function FrameTitle({ title, hint }: { title: ReactNode; hint?: ReactNode }): ReactElement {
  return (
    <>
      <Typography.Title level={1} style={{ margin: 0, fontSize: fontSize.h2 }}>{title}</Typography.Title>
      {hint && <Typography.Paragraph type="secondary" style={{ margin: `${space[0]}px 0 0` }}>{hint}</Typography.Paragraph>}
      <div style={{ height: space[3] }} />
    </>
  );
}

/** 代替表单的结果（完成、链接失效）：出现时把焦点移到标题，键盘和读屏用户不会停在已消失的按钮上 */
export function FrameNotice({ title, hint, action }: { title: string; hint: string; action?: ReactNode }): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return (
    <div ref={ref} tabIndex={-1} role="group" aria-label={`${title} ${hint}`} style={{ outline: 'none' }}>
      <FrameTitle title={title} hint={hint} />
      {action}
    </div>
  );
}

export function FrameLoading(): ReactElement {
  const t = useTranslations('glint.common');
  return <div role="status" aria-label={t('loading')} style={{ textAlign: 'center', padding: space[4] }}><Spin /></div>;
}

/** 没有码（链接不完整、刷新过页面）或码已失效 */
export function LinkProblem({ kind, setup, signInHref }: { kind: 'missing' | 'invalid'; setup?: boolean; signInHref: string }): ReactElement {
  const t = useTranslations('glint.localAuth');
  return kind === 'missing'
    ? <FrameNotice title={t('linkMissing')} hint={t('linkMissingHint')} />
    : <FrameNotice title={t('linkInvalid')} hint={setup ? t('setupLinkInvalidHint') : t('linkInvalidHint')} action={<Button href={signInHref}>{t('goSignIn')}</Button>} />;
}
