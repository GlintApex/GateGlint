import { useEffect, useState, type ReactElement } from 'react';
import { Alert, Button, Form, Input, Typography } from 'antd';
import { useTranslations } from 'next-intl';
import { safeReturnTo } from '../auth/returnTo';
import { space } from '../theme/tokens';
import { EmailField, useLocalClient, useSubmit } from './form';
import { FrameTitle, LocalAuthFrame, type LocalAuthPageProps } from './LocalAuthFrame';

/** 整页加载：让 GlintAuthProvider 重新读取登录状态。returnTo 已带语言前缀，不能再交给会自动加前缀的路由 */
export const openPath = (path: string): void => window.location.assign(path);

/** 内置账号的登录页。登录后回到网址里的 ?returnTo=（只接受站内路径） */
export function LocalSignInPage({ client, onSignedIn = openPath, ...frame }: LocalAuthPageProps & {
  /** 登录成功后调用，returnTo 已校验；默认整页打开 returnTo */
  onSignedIn?: (returnTo: string) => void;
}): ReactElement {
  const t = useTranslations('glint');
  const api = useLocalClient(client);
  const [form] = Form.useForm<{ email: string; password: string }>();
  const { busy, alert, run } = useSubmit(form);
  const [setupRequired, setSetupRequired] = useState(false);
  useEffect(() => {
    let alive = true;
    // 只是提示，读不到就不显示
    api.status().then((s) => { if (alive) setSetupRequired(s.setupRequired); }, () => {});
    return () => { alive = false; };
  }, [api]);

  const submit = async (v: { email: string; password: string }): Promise<void> => {
    if (await run(() => api.signIn(v))) onSignedIn(safeReturnTo(new URLSearchParams(window.location.search).get('returnTo')));
  };
  return (
    <LocalAuthFrame {...frame}>
      <FrameTitle title={t('shell.signIn')} />
      {setupRequired && <Alert type="info" showIcon title={t('localAuth.setupRequired')} style={{ marginBottom: space[3] }} />}
      {alert}
      <Form form={form} name="local-sign-in" layout="vertical" requiredMark={false} scrollToFirstError={{ focus: true }} onFinish={submit}>
        <EmailField autoFocus />
        <Form.Item name="password" label={t('localAuth.password')} rules={[{ required: true, message: t('primitives.reauth.required') }]}>
          <Input.Password autoComplete="current-password" />
        </Form.Item>
        <Button type="primary" htmlType="submit" block loading={busy}>{t('shell.signIn')}</Button>
      </Form>
      <Typography.Paragraph type="secondary" style={{ margin: `${space[2]}px 0 0` }}>{t('localAuth.forgotHint')}</Typography.Paragraph>
    </LocalAuthFrame>
  );
}
