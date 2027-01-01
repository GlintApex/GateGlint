import { useState, type ReactElement, type ReactNode } from 'react';
import { Alert, Button, Form, Input, Modal, Typography } from 'antd';
import { useTranslations } from 'next-intl';

export interface ReauthValues { currentPassword: string; otp?: string }

/**
 * 敏感操作的重新验证弹窗：密码 +（已绑定 TOTP 时）验证码。
 * onSubmit 抛错时错误（Error.message）显示在弹窗内并保持打开；
 * 因此抛出的 Error.message 必须由调用方先本地化。非 Error 抛出显示通用文案。
 */
export function ReauthModal({ open, needOtp, title, hint, onSubmit, onCancel, afterClose }: {
  open: boolean; needOtp: boolean; title?: ReactNode; hint?: ReactNode;
  onSubmit: (v: ReauthValues) => Promise<void>; onCancel: () => void; afterClose?: () => void;
}): ReactElement {
  const t = useTranslations('glint.primitives.reauth');
  const tc = useTranslations('glint.common');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const required = [{ required: true, message: t('required') }];
  const submit = async (v: ReauthValues): Promise<void> => {
    if (busy) return;
    setError(null);
    setBusy(true);
    try { await onSubmit({ currentPassword: v.currentPassword, ...(v.otp ? { otp: v.otp } : {}) }); }
    catch (e) { setError(e instanceof Error && e.message ? e.message : t('failed')); }
    finally { setBusy(false); }
  };
  return (
    <Modal open={open} footer={null} destroyOnHidden title={title ?? t('title')} onCancel={onCancel}
      keyboard={!busy} closable={!busy} mask={{ closable: !busy }}
      afterClose={() => { setError(null); afterClose?.(); }}>
      <Typography.Paragraph>{hint ?? t('hint')}</Typography.Paragraph>
      {error && <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} />}
      <Form layout="vertical" onFinish={submit} disabled={busy}>
        <Form.Item name="currentPassword" label={t('password')} htmlFor="reauth-current" rules={required}>
          <Input.Password id="reauth-current" autoComplete="current-password" />
        </Form.Item>
        {needOtp && (
          <Form.Item name="otp" label={t('otp')} htmlFor="reauth-otp" rules={required}>
            <Input id="reauth-otp" autoComplete="one-time-code" />
          </Form.Item>
        )}
        <Button type="primary" htmlType="submit" loading={busy}>{tc('confirm')}</Button>
      </Form>
    </Modal>
  );
}
