import { useState, type ReactElement } from 'react';
import { Button, Form } from 'antd';
import { useTranslations } from 'next-intl';
import type { LocalAuthClient } from './client';
import { errorCode } from './errors';
import { NewPasswordFields, useLocalClient, useSubmit } from './form';
import { useLinkCode } from './linkCode';
import { FrameLoading, FrameNotice, FrameTitle, LinkProblem, LocalAuthFrame } from './LocalAuthFrame';
import type { LocalLinkPageProps } from './LocalSetupPage';

/** 用管理员给的链接设置新密码；完成后要重新登录 */
export function LocalResetPage({ client, signInHref, ...frame }: LocalLinkPageProps): ReactElement {
  const code = useLinkCode();
  const api = useLocalClient(client);
  return (
    <LocalAuthFrame {...frame} code={code}>
      {code === undefined ? <FrameLoading />
        : code === null ? <LinkProblem kind="missing" signInHref={signInHref} />
          : <ResetForm key={code} api={api} code={code} signInHref={signInHref} />}
    </LocalAuthFrame>
  );
}

function ResetForm({ api, code, signInHref }: { api: LocalAuthClient; code: string; signInHref: string }): ReactElement {
  const t = useTranslations('glint.localAuth');
  const [form] = Form.useForm<{ password: string }>();
  const { busy, alert, run } = useSubmit(form);
  const [state, setState] = useState<'form' | 'done' | 'invalid'>('form');
  if (state === 'invalid') return <LinkProblem kind="invalid" signInHref={signInHref} />;
  if (state === 'done') {
    return <FrameNotice title={t('resetDone')} hint={t('resetDoneHint')} action={<Button type="primary" href={signInHref}>{t('goSignIn')}</Button>} />;
  }
  const submit = async ({ password }: { password: string }): Promise<void> => {
    const ok = await run(async () => {
      try { await api.resetPassword({ code, password }); }
      catch (e) { if (errorCode(e) === 'code_invalid') setState('invalid'); throw e; }
    });
    if (ok) setState('done');
  };
  return (
    <>
      <FrameTitle title={t('resetTitle')} hint={t('resetHint')} />
      {alert}
      <Form form={form} name="local-reset" layout="vertical" requiredMark={false} scrollToFirstError={{ focus: true }} onFinish={submit}>
        <NewPasswordFields label={t('newPassword')} />
        <Button type="primary" htmlType="submit" block loading={busy}>{t('savePassword')}</Button>
      </Form>
    </>
  );
}
