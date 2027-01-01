import { useState, type ReactElement } from 'react';
import { Button, Form } from 'antd';
import { useTranslations } from 'next-intl';
import type { LocalAuthClient } from './client';
import { errorCode } from './errors';
import { EmailField, NameField, NewPasswordFields, useLocalClient, useSubmit } from './form';
import { useLinkCode } from './linkCode';
import { FrameLoading, FrameNotice, FrameTitle, LinkProblem, LocalAuthFrame, type LocalAuthPageProps } from './LocalAuthFrame';
import { openPath } from './LocalSignInPage';

export interface LocalLinkPageProps extends LocalAuthPageProps {
  /** 登录页地址（含语言前缀），链接失效时提供入口 */
  signInHref: string;
}

/** 首次初始化：打开服务器命令给出的链接，创建第一个管理员并登录 */
export function LocalSetupPage({ client, signInHref, onSignedIn = openPath, ...frame }: LocalLinkPageProps & {
  /** 创建并登录后调用，参数为 '/'；默认整页打开 */
  onSignedIn?: (returnTo: string) => void;
}): ReactElement {
  const code = useLinkCode();
  const api = useLocalClient(client);
  return (
    <LocalAuthFrame {...frame} code={code}>
      {code === undefined ? <FrameLoading />
        : code === null ? <LinkProblem kind="missing" signInHref={signInHref} />
          : <SetupForm key={code} api={api} code={code} signInHref={signInHref} onDone={() => onSignedIn('/')} />}
    </LocalAuthFrame>
  );
}

function SetupForm({ api, code, signInHref, onDone }: { api: LocalAuthClient; code: string; signInHref: string; onDone: () => void }): ReactElement {
  const t = useTranslations('glint.localAuth');
  const [form] = Form.useForm<{ email: string; name: string; password: string }>();
  const { busy, alert, run } = useSubmit(form);
  const [state, setState] = useState<'form' | 'done' | 'invalid'>('form');
  if (state === 'invalid') return <LinkProblem kind="invalid" setup signInHref={signInHref} />;
  if (state === 'done') return <AccountReady onContinue={onDone} />;
  const submit = async ({ email, name, password }: { email: string; name: string; password: string }): Promise<void> => {
    const ok = await run(async () => {
      try { await api.setup({ code, email, name, password }); }
      catch (e) { if (errorCode(e) === 'code_invalid') setState('invalid'); throw e; }
    });
    if (ok) { setState('done'); onDone(); }
  };
  return (
    <>
      <FrameTitle title={t('setupTitle')} hint={t('setupHint')} />
      {alert}
      <Form form={form} name="local-setup" layout="vertical" requiredMark={false} scrollToFirstError={{ focus: true }} onFinish={submit}>
        <EmailField />
        <NameField />
        <NewPasswordFields label={t('password')} />
        <Button type="primary" htmlType="submit" block loading={busy}>{t('createAccount')}</Button>
      </Form>
    </>
  );
}

/** 已创建并登录，正在跳转；跳转没有发生时（如从后续页面返回）仍能继续 */
export function AccountReady({ onContinue }: { onContinue: () => void }): ReactElement {
  const t = useTranslations('glint.localAuth');
  return <FrameNotice title={t('accountReady')} hint={t('accountReadyHint')} action={<Button type="primary" onClick={onContinue}>{t('continue')}</Button>} />;
}
