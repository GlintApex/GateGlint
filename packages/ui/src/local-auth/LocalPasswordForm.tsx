import { useState, type ReactElement } from 'react';
import { Alert, Button, Form, Input } from 'antd';
import { useTranslations } from 'next-intl';
import { useAuth } from '@glintapex/auth-web';
import { FormSection } from '../page/FormSection';
import { space } from '../theme/tokens';
import type { LocalAuthClient } from './client';
import { NewPasswordFields, useLocalClient, useSubmit } from './form';

/** 改自己的密码；放在账号设置页里。当前设备保持登录，其它设备退出 */
export function LocalPasswordForm({ client }: { client?: LocalAuthClient }): ReactElement {
  const t = useTranslations('glint.localAuth');
  const tr = useTranslations('glint.primitives.reauth');
  const { me } = useAuth();
  const api = useLocalClient(client);
  const [form] = Form.useForm<{ currentPassword: string; password: string }>();
  const { busy, alert, run } = useSubmit(form);
  const [done, setDone] = useState(false);
  const submit = async (v: { currentPassword: string; password: string }): Promise<void> => {
    setDone(false);
    if (await run(() => api.changePassword({ currentPassword: v.currentPassword, newPassword: v.password }))) {
      form.resetFields();
      setDone(true);
    }
  };
  return (
    <FormSection title={t('changePassword')} description={t('changePasswordHint')}>
      {alert}
      {done && <Alert type="success" showIcon title={t('passwordChanged')} style={{ marginBottom: space[3] }} />}
      <Form form={form} name="local-password" layout="vertical" requiredMark={false} scrollToFirstError={{ focus: true }} onFinish={submit} style={{ maxWidth: 420 }}>
        {/* 给密码管理器用：让它知道更新的是哪个账号的密码 */}
        <input type="text" autoComplete="username" value={me?.user.email ?? ''} readOnly hidden />
        <Form.Item name="currentPassword" label={tr('password')} rules={[{ required: true, message: tr('required') }]}>
          <Input.Password autoComplete="current-password" />
        </Form.Item>
        <NewPasswordFields label={t('newPassword')} />
        <Button type="primary" htmlType="submit" loading={busy}>{t('changePassword')}</Button>
      </Form>
    </FormSection>
  );
}
