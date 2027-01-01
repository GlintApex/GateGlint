import { useCallback, useEffect, useState, type ReactElement } from 'react';
import { Alert, Button, Form, Input } from 'antd';
import { useTranslations } from 'next-intl';
import { space } from '../theme/tokens';
import type { LocalAuthClient } from './client';
import { errorCode, useLocalErrorText } from './errors';
import { NameField, NewPasswordFields, useLocalClient, useSubmit } from './form';
import { useLinkCode } from './linkCode';
import { FrameLoading, FrameTitle, LinkProblem, LocalAuthFrame } from './LocalAuthFrame';
import { AccountReady, type LocalLinkPageProps } from './LocalSetupPage';
import { openPath } from './LocalSignInPage';

/** 接受邀请：设置名称和密码，创建账号并登录 */
export function LocalInvitePage({ client, signInHref, onSignedIn = openPath, ...frame }: LocalLinkPageProps & {
  /** 创建并登录后调用，参数为 '/'；默认整页打开 */
  onSignedIn?: (returnTo: string) => void;
}): ReactElement {
  const code = useLinkCode();
  const api = useLocalClient(client);
  return (
    <LocalAuthFrame {...frame} code={code}>
      {code === undefined ? <FrameLoading />
        : code === null ? <LinkProblem kind="missing" signInHref={signInHref} />
          : <InviteForm key={code} api={api} code={code} signInHref={signInHref} onDone={() => onSignedIn('/')} />}
    </LocalAuthFrame>
  );
}

function InviteForm({ api, code, signInHref, onDone }: { api: LocalAuthClient; code: string; signInHref: string; onDone: () => void }): ReactElement {
  const t = useTranslations('glint');
  const errorText = useLocalErrorText();
  const [form] = Form.useForm<{ name: string; password: string }>();
  const { busy, alert, run } = useSubmit(form);
  const [invite, setInvite] = useState<{ email: string; orgName: string } | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [state, setState] = useState<'form' | 'done' | 'invalid'>('form');

  const load = useCallback(() => {
    let alive = true;
    setLoadError(null);
    api.inspectInvite(code).then(
      (i) => { if (alive) setInvite(i); },
      (e: unknown) => { if (!alive) return; if (errorCode(e) === 'code_invalid') setState('invalid'); else setLoadError(e); },
    );
    return () => { alive = false; };
  }, [api, code]);
  useEffect(load, [load]);

  if (state === 'invalid') return <LinkProblem kind="invalid" signInHref={signInHref} />;
  if (state === 'done') return <AccountReady onContinue={onDone} />;
  if (loadError) {
    return (
      <>
        <Alert type="error" showIcon title={errorText(loadError)} style={{ marginBottom: space[3] }} />
        <Button onClick={load}>{t('common.retry')}</Button>
      </>
    );
  }
  if (!invite) return <FrameLoading />;

  const submit = async ({ name, password }: { name: string; password: string }): Promise<void> => {
    const ok = await run(async () => {
      try { await api.acceptInvite({ code, name, password }); }
      catch (e) { if (errorCode(e) === 'code_invalid') setState('invalid'); throw e; }
    });
    if (ok) { setState('done'); onDone(); }
  };
  return (
    <>
      <FrameTitle title={t('localAuth.inviteTitle', { org: invite.orgName })} hint={t('localAuth.inviteHint')} />
      {alert}
      <Form form={form} name="local-invite" layout="vertical" requiredMark={false} scrollToFirstError={{ focus: true }} onFinish={submit}>
        {/* 只读而不是禁用：密码管理器会忽略禁用的输入框，保存时就没有用户名 */}
        <Form.Item label={t('common.email')} htmlFor="local-invite_email">
          <Input id="local-invite_email" type="email" value={invite.email} readOnly autoComplete="username" />
        </Form.Item>
        <NameField />
        <NewPasswordFields label={t('localAuth.password')} />
        <Button type="primary" htmlType="submit" block loading={busy}>{t('localAuth.createAccount')}</Button>
      </Form>
    </>
  );
}
