import { useMemo, useRef, useState, type ReactElement } from 'react';
import { Alert, Form, Input, type FormInstance } from 'antd';
import { useTranslations } from 'next-intl';
import { useAuth } from '@glintapex/auth-web';
import { space } from '../theme/tokens';
import { createLocalAuthClient, type LocalAuthClient } from './client';
import { errorField, PASSWORD_MAX, PASSWORD_MIN, useLocalErrorText } from './errors';

/** 没传 client 时，按 GlintAuthProvider 的 authBase 建一个 */
export function useLocalClient(client: LocalAuthClient | undefined): LocalAuthClient {
  const { authBase } = useAuth();
  return useMemo(() => client ?? createLocalAuthClient({ authBase }), [client, authBase]);
}

/** 提交：防重复、显示错误、把焦点移到出错的输入框。run 返回是否成功 */
export function useSubmit(form: FormInstance): { busy: boolean; alert: ReactElement | null; run: (fn: () => Promise<void>) => Promise<boolean> } {
  const errorText = useLocalErrorText();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inflight = useRef(false); // 回车提交不受按钮 loading 约束
  const run = async (fn: () => Promise<void>): Promise<boolean> => {
    if (inflight.current) return false;
    inflight.current = true;
    setBusy(true);
    setError(null);
    try {
      await fn();
      return true;
    } catch (e) {
      setError(errorText(e));
      const field = errorField(e);
      if (field) (form.getFieldInstance(field) as { focus?: () => void } | undefined)?.focus?.();
      return false;
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  };
  // antd Alert 自带 role="alert"，出现时读屏会播报
  return { busy, alert: error ? <Alert type="error" showIcon title={error} style={{ marginBottom: space[3] }} /> : null, run };
}

export function useRequiredRule(): { required: true; whitespace: true; message: string } {
  const t = useTranslations('glint.primitives.reauth');
  return { required: true, whitespace: true, message: t('required') };
}

export function EmailField({ autoFocus, autoComplete = 'username' }: { autoFocus?: boolean; autoComplete?: string }): ReactElement {
  const t = useTranslations('glint');
  const required = useRequiredRule();
  return (
    <Form.Item name="email" label={t('common.email')} rules={[required, { type: 'email', message: t('localAuth.errors.email') }]}>
      <Input type="email" autoComplete={autoComplete} autoCapitalize="none" spellCheck={false} autoFocus={autoFocus} />
    </Form.Item>
  );
}

export function NameField(): ReactElement {
  const t = useTranslations('glint.common');
  return <Form.Item name="name" label={t('name')} rules={[useRequiredRule()]}><Input autoComplete="name" maxLength={200} /></Form.Item>;
}

/** 新密码 + 确认；字段名固定为 password 与 confirm */
export function NewPasswordFields({ label }: { label: string }): ReactElement {
  const t = useTranslations('glint.localAuth');
  const tr = useTranslations('glint.primitives.reauth');
  const check = (ok: boolean, message: string): Promise<void> => (ok ? Promise.resolve() : Promise.reject(new Error(message)));
  return (
    <>
      <Form.Item name="password" label={label} extra={t('passwordRule', { min: PASSWORD_MIN })} rules={[
        { required: true, message: tr('required') },
        // 不用 antd 的 min / max：它按字符数算，服务端按 string.length 算，遇到表情符号会不一致
        { validator: (_, v: string) => check(!v || v.length >= PASSWORD_MIN, t('errors.passwordTooShort', { min: PASSWORD_MIN })) },
        { validator: (_, v: string) => check(!v || v.length <= PASSWORD_MAX, t('errors.passwordTooLong', { max: PASSWORD_MAX })) },
      ]}>
        <Input.Password autoComplete="new-password" />
      </Form.Item>
      <Form.Item name="confirm" label={t('confirmPassword')} dependencies={['password']} rules={[
        { required: true, message: tr('required') },
        ({ getFieldValue }) => ({ validator: (_, v: string) => check(!v || v === getFieldValue('password'), t('passwordMismatch')) }),
      ]}>
        <Input.Password autoComplete="new-password" />
      </Form.Item>
    </>
  );
}
